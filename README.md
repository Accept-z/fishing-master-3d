# 千炮捕鱼 3D · 东海神龙六人联机版（Render + GitHub 云存档部署版）

一款支持 **最多 6 名好友同桌实时联机** 的 3D 视差电玩城捕鱼网页游戏，内置全屏 3D 联机主大厅、**GitHub 仓库云端数据持久化**、16 种 3D 海洋与神话生物（含美人鱼、聚宝黄金蟾、幽冥巨章、300 倍东海黄金神龙）、4 大全房随机奇遇事件，以及「街机抢鱼 ⇄ 合作分红」实时切换开关。

## 核心亮点

- **全屏 3D 联机主大厅**：
  - 3 大常驻主题渔场（`8888 珊瑚浅湾欢乐场`、`6666 深海遗迹千炮场`、`9999 神龙禁域至尊场`）+ 好友 6 人专属自建房 + 邀请链接直达（`?room=XXXX`）。
  - 内置 **每日签到领 10,000 金币**、**全服云端富豪榜 TOP 12**、**跨设备云存档码恢复** 与 **16 种生物图鉴音效试听**。
- **实时 3D 立体海底 & 高燃机甲 UI**：
  - 鼠标驱动裸眼 3D 视差、3D 透视神殿巨柱与晶簇塔、中央倾斜旋转 3D 法阵、4 套 4K 实景海底一键秒切。
  - 左侧实时滚分 `JACKPOT 彩金池`、千炮红金过载控制台、警示斜纹 BOSS 预警横幅与数字疾速滚动爆金转盘。
- **GitHub 云端数据持久化（零数据库费用）**：
  - 通过 GitHub Contents API 自动将所有玩家的金币、等级、经验、每日签到与 16 种图鉴同步到你指定仓库的独立 **`data` 分支**（`data/profiles.json`），Render 免费实例重启或休眠也绝不丢存档！
  - 程序会自动创建 `data` 分支，彻底避免写入数据触发 Render 主分支 `main` 重复构建。

---

## 本地运行

```bash
npm install
npm start
```

访问 `http://127.0.0.1:8080`（如需同机双开测多人，第二个标签页可访问 `http://127.0.0.1:8080/?multi=1`）。

---

## 3 分钟部署到 Render + 配置 GitHub 云端存档

### 第一步：推送代码到你的 GitHub 仓库
在 GitHub 新建一个仓库（公开或私有均可，例如 `你的用户名/fishing-master-3d`），然后在本项目文件夹执行：

```bash
git remote add origin https://github.com/你的用户名/fishing-master-3d.git
git push -u origin main
```

### 第二步：创建 GitHub 云存档 Token（Fine-grained PAT）
1. 打开 [GitHub Fine-grained Personal Access Tokens](https://github.com/settings/personal-access-tokens/new)。
2. **Repository access** 选择 **Only select repositories** → 选中你的 `fishing-master-3d` 仓库（或单独建的数据仓库）。
3. 在 **Repository permissions** 中将 **Contents** 设为 **Read and write**，点击生成并复制 `github_pat_...` Token。

### 第三步：在 Render.com 一键部署
1. 登录 [Render Dashboard](https://dashboard.render.com/)，点击 **New +** → **Blueprint**（自动识别本项目的 `render.yaml`），选择你的 GitHub 仓库。
2. 填入两个环境变量（其余已预填好）：
   - `GITHUB_TOKEN`：粘贴第二步生成的 `github_pat_...`
   - `GITHUB_REPO`：填写 `你的用户名/fishing-master-3d`
   - *(已默认预设 `GITHUB_BRANCH=data`、`GITHUB_DATA_PATH=data/profiles.json`，服务首次启动会自动创建 `data` 分支存放云存档，不会触发主分支重部署！)*
3. 点击 **Apply** 等待约 1 分钟构建完成，打开 Render 分配的 `https://xxxx.onrender.com` 网址：
   - 大厅左上角亮起绿标 **`GitHub 云存档 · 你的用户名/fishing-master-3d`** 即表示云端存储已生效！
   - 也可访问 `https://xxxx.onrender.com/healthz` 查看实时健康状态与云端同步时间。
