import fs from 'node:fs';
import path from 'node:path';

/**
 * GitHub 仓库云端 JSON 数据持久化引擎（零外部依赖，兼容 Render Free 免费实例重启不丢数据！）
 *
 * 环境变量配置：
 * - GITHUB_TOKEN      : GitHub Fine-grained PAT (需要目标仓库 Contents: Read and Write 权限)
 * - GITHUB_REPO       : "用户名/仓库名" (例如 "alice/fishing-master-data")
 * - GITHUB_BRANCH     : 存储分支，默认 "data"（强烈建议使用独立分支 data，避免写数据触发 Render 主分支重新部署！）
 * - GITHUB_DATA_PATH  : 仓库内数据文件路径，默认 "data/profiles.json"
 *
 * 未配置 GITHUB_TOKEN / GITHUB_REPO 时，自动无缝降级为本地 ./data/profiles.json 磁盘持久化。
 */
export class GitHubStorage {
  constructor({ localFilePath } = {}) {
    this.token = (process.env.GITHUB_TOKEN || '').trim();
    this.repo = (process.env.GITHUB_REPO || '').trim();
    this.branch = (process.env.GITHUB_BRANCH || 'data').trim();
    this.dataPath = (process.env.GITHUB_DATA_PATH || 'data/profiles.json').trim().replace(/^\/+/, '');

    this.enabled = Boolean(this.token && this.repo && this.repo.includes('/'));
    this.localFilePath = localFilePath || path.join(process.cwd(), 'data', 'profiles.json');

    this.remoteSha = null;
    this.lastSyncAt = null;
    this.lastError = null;
    this.dirty = false;
    this.syncing = false;
    this.syncTimer = null;
    this.debounceMs = Number(process.env.GITHUB_SYNC_INTERVAL_MS) || 12_000;
  }

  getStatus() {
    return {
      mode: this.enabled ? 'github' : 'local',
      repo: this.enabled ? this.repo : null,
      branch: this.enabled ? this.branch : null,
      dataPath: this.enabled ? this.dataPath : 'data/profiles.json',
      lastSyncAt: this.lastSyncAt,
      lastError: this.lastError
    };
  }

  _headers() {
    return {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${this.token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'FishingMaster-Render-Server/2.0',
      'Content-Type': 'application/json'
    };
  }

  _apiUrl(subpath) {
    return `https://api.github.com/repos/${this.repo}${subpath}`;
  }

  /**
   * 启动时从 GitHub（优先）与本地磁盘加载并合并玩家历史档案
   */
  async load() {
    let localData = {};
    try {
      if (fs.existsSync(this.localFilePath)) {
        const raw = fs.readFileSync(this.localFilePath, 'utf8');
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed.profiles === 'object') {
          localData = parsed.profiles;
        }
      }
    } catch (err) {
      console.warn('[Storage] 读取本地备份失败:', err.message);
    }

    if (!this.enabled) {
      console.log('[Storage] 当前运行在本地磁盘持久化模式 (配置 GITHUB_TOKEN + GITHUB_REPO 后自动启用 GitHub 云存档)');
      return localData;
    }

    try {
      await this._ensureBranchExists();
      const remote = await this._fetchRemoteFile();
      if (remote && remote.data && typeof remote.data.profiles === 'object') {
        this.remoteSha = remote.sha;
        this.lastSyncAt = new Date().toISOString();
        this.lastError = null;
        console.log(
          `[GitHubStorage] 已从 GitHub (${this.repo}@${this.branch}:${this.dataPath}) 加载 ${Object.keys(remote.data.profiles).length} 条玩家云端档案`
        );
        return this._mergeProfileMaps(localData, remote.data.profiles);
      }
      console.log(`[GitHubStorage] 远端文件尚不存在，将在首次保存时自动创建 ${this.repo}@${this.branch}:${this.dataPath}`);
      return localData;
    } catch (err) {
      this.lastError = err.message;
      console.error('[GitHubStorage] 加载远端档案失败，临时使用本地数据:', err.message);
      return localData;
    }
  }

  /**
   * 标记脏数据并节流落盘（本地立刻/高频落盘，GitHub 每 12 秒合并提交一次防止 API 限流）
   */
  scheduleSave(getPayloadFn) {
    this._latestPayloadFn = getPayloadFn;
    this.dirty = true;
    this._saveLocalNow(getPayloadFn());

    if (!this.enabled) return;
    if (!this.syncTimer) {
      this.syncTimer = setTimeout(() => {
        this.syncTimer = null;
        this.flushToGitHub().catch(() => {});
      }, this.debounceMs);
    }
  }

  _saveLocalNow(payload) {
    try {
      fs.mkdirSync(path.dirname(this.localFilePath), { recursive: true });
      fs.writeFileSync(this.localFilePath, JSON.stringify(payload, null, 2), 'utf8');
    } catch (err) {
      console.warn('[Storage] 本地写盘失败:', err.message);
    }
  }

  async flushToGitHub(force = false) {
    if (!this.enabled) return;
    if (!this.dirty && !force) return;
    if (this.syncing) return;
    if (!this._latestPayloadFn) return;

    this.syncing = true;
    this.dirty = false;
    const payload = this._latestPayloadFn();
    this._saveLocalNow(payload);

    try {
      await this._putRemoteWithRetry(payload, 0);
      this.lastSyncAt = new Date().toISOString();
      this.lastError = null;
    } catch (err) {
      this.lastError = err.message;
      this.dirty = true; // 下次重试
      console.error('[GitHubStorage] 同步至 GitHub 失败:', err.message);
    } finally {
      this.syncing = false;
      // 若同步期间又有新改动，安排下一轮同步
      if (this.dirty && !this.syncTimer) {
        this.syncTimer = setTimeout(() => {
          this.syncTimer = null;
          this.flushToGitHub().catch(() => {});
        }, this.debounceMs);
      }
    }
  }

  async _ensureBranchExists() {
    // 1. 先检查目标分支是否已存在
    const refRes = await fetch(this._apiUrl(`/git/ref/heads/${encodeURIComponent(this.branch)}`), {
      headers: this._headers()
    });
    if (refRes.ok) return;

    if (refRes.status !== 404) {
      throw new Error(`检查分支 ${this.branch} 失败: HTTP ${refRes.status}`);
    }

    // 2. 分支不存在时，自动基于仓库默认分支创建（如 data 分支）
    const repoRes = await fetch(this._apiUrl(''), { headers: this._headers() });
    if (!repoRes.ok) {
      throw new Error(`读取仓库元信息失败: HTTP ${repoRes.status}`);
    }
    const repoInfo = await repoRes.json();
    const defaultBranch = repoInfo.default_branch || 'main';

    const baseRefRes = await fetch(this._apiUrl(`/git/ref/heads/${encodeURIComponent(defaultBranch)}`), {
      headers: this._headers()
    });
    if (!baseRefRes.ok) {
      throw new Error(`读取默认分支 ${defaultBranch} SHA 失败: HTTP ${baseRefRes.status}`);
    }
    const baseRef = await baseRefRes.json();
    const baseSha = baseRef?.object?.sha;
    if (!baseSha) return;

    const createRes = await fetch(this._apiUrl('/git/refs'), {
      method: 'POST',
      headers: this._headers(),
      body: JSON.stringify({
        ref: `refs/heads/${this.branch}`,
        sha: baseSha
      })
    });
    if (!createRes.ok && createRes.status !== 422) {
      throw new Error(`自动创建分支 ${this.branch} 失败: HTTP ${createRes.status}`);
    }
    console.log(`[GitHubStorage] 已自动创建独立云存档分支: ${this.branch}`);
  }

  async _fetchRemoteFile() {
    const url = this._apiUrl(`/contents/${this.dataPath}?ref=${encodeURIComponent(this.branch)}`);
    const res = await fetch(url, { headers: this._headers() });
    if (res.status === 404) return null;
    if (!res.ok) {
      throw new Error(`GitHub GET HTTP ${res.status}`);
    }
    const json = await res.json();
    const decoded = Buffer.from(json.content || '', 'base64').toString('utf8');
    return {
      sha: json.sha,
      data: JSON.parse(decoded)
    };
  }

  async _putRemoteWithRetry(payload, attempt) {
    const body = {
      message: `chore(data): sync ${Object.keys(payload.profiles || {}).length} player profiles [${new Date().toISOString()}]`,
      content: Buffer.from(JSON.stringify(payload, null, 2), 'utf8').toString('base64'),
      branch: this.branch
    };
    if (this.remoteSha) {
      body.sha = this.remoteSha;
    }

    const res = await fetch(this._apiUrl(`/contents/${this.dataPath}`), {
      method: 'PUT',
      headers: this._headers(),
      body: JSON.stringify(body)
    });

    if (res.ok) {
      const saved = await res.json();
      this.remoteSha = saved?.content?.sha || this.remoteSha;
      return;
    }

    // 409/422 通常是远端 SHA 变更，拉取最新远端合并后自动重试一次
    if ((res.status === 409 || res.status === 422) && attempt < 1) {
      const latest = await this._fetchRemoteFile();
      if (latest) {
        this.remoteSha = latest.sha;
        const merged = {
          ...payload,
          profiles: this._mergeProfileMaps(latest.data?.profiles || {}, payload.profiles || {})
        };
        return this._putRemoteWithRetry(merged, attempt + 1);
      }
    }

    const errText = await res.text().catch(() => '');
    throw new Error(`GitHub PUT HTTP ${res.status}: ${errText.slice(0, 160)}`);
  }

  _mergeProfileMaps(baseMap, incomingMap) {
    const out = { ...baseMap };
    for (const [id, inc] of Object.entries(incomingMap || {})) {
      const prev = out[id];
      if (!prev || (inc.updatedAt || 0) >= (prev.updatedAt || 0)) {
        out[id] = {
          ...(prev || {}),
          ...inc,
          fishStats: { ...(prev?.fishStats || {}), ...(inc.fishStats || {}) }
        };
      }
    }
    return out;
  }
}
