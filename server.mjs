import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { RoomManager } from './server/RoomManager.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 8080;
const HOST = process.env.HOST || '0.0.0.0';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg'
};

const roomManager = new RoomManager();

const server = http.createServer((req, res) => {
  const rawUrl = req.url || '/';
  const pathname = decodeURIComponent(rawUrl.split('?')[0]);

  // 健康检查接口（供 Render.com 监控存活 & 检查 GitHub 云存储连接状态）
  if (pathname === '/healthz') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(
      JSON.stringify({
        ok: true,
        rooms: roomManager.rooms.size,
        totalOnline: roomManager.getTotalOnlinePlayers(),
        storage: roomManager.profileStore.getStorageStatus()
      })
    );
    return;
  }

  // 大厅全景接口：公开房间 + GitHub 云端富豪榜 + 存储状态
  if (pathname === '/api/lobby') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify(roomManager.getLobbySnapshot()));
    return;
  }

  if (pathname === '/api/rooms') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ rooms: roomManager.listPublicRooms() }));
    return;
  }

  if (pathname === '/api/leaderboard') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    res.end(JSON.stringify({ leaderboard: roomManager.profileStore.getLeaderboard(20) }));
    return;
  }

  const safeSuffix = path.normalize(pathname === '/' ? '/index.html' : pathname).replace(/^(\.\.[/\\])+/, '');
  const filePath = path.join(__dirname, safeSuffix);

  if (!filePath.startsWith(__dirname)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  // 禁止外部直接下载本地数据目录
  if (safeSuffix.startsWith(`${path.sep}data${path.sep}`) || safeSuffix.startsWith('data/')) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('403 Forbidden');
    return;
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      res.writeHead(err.code === 'ENOENT' ? 404 : 500, {
        'Content-Type': 'text/plain; charset=utf-8'
      });
      res.end(err.code === 'ENOENT' ? '404 Not Found' : '500 Internal Server Error');
      return;
    }

    const ext = path.extname(filePath).toLowerCase();
    const isAsset = pathname.startsWith('/assets/');
    res.writeHead(200, {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Cache-Control': isAsset ? 'public, max-age=86400' : 'no-cache'
    });
    res.end(data);
  });
});

// 与 HTTP 共享同一端口的 WebSocket 服务，无缝兼容 Render https -> wss://
const wss = new WebSocketServer({ server, path: '/ws' });

function sendLobbyState(ws, playerId = null) {
  ws.send(
    JSON.stringify({
      type: 'lobby_state',
      ...roomManager.getLobbySnapshot(playerId || ws.playerId)
    })
  );
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.playerId = null;
  ws.currentRoom = null;

  ws.on('pong', () => {
    ws.isAlive = true;
  });

  // 连接后立即推送大厅全景数据（3大场次 + 在线房间 + 云端富豪榜 + 存储状态）
  sendLobbyState(ws);

  ws.on('message', (raw) => {
    let msg;
    try {
      msg = JSON.parse(String(raw));
    } catch {
      return;
    }

    if (msg.type === 'ping') {
      ws.send(JSON.stringify({ type: 'pong', clientTs: msg.clientTs, serverTs: Date.now() }));
      return;
    }

    if (msg.type === 'list_rooms' || msg.type === 'get_lobby_state') {
      if (msg.playerId) {
        ws.playerId = String(msg.playerId).trim().slice(0, 40);
        // 同步注册或更新玩家云端档案，确保首次进大厅也能出现在全服榜单并获得每日福利状态
        roomManager.profileStore.getOrCreate(ws.playerId, {
          nickname: msg.nickname,
          coins: msg.coins,
          level: msg.level,
          xp: msg.xp,
          totalCaught: msg.totalCaught,
          totalEarned: msg.totalEarned,
          bestSingleWin: msg.bestSingleWin,
          fishStats: msg.fishStats
        });
      }
      sendLobbyState(ws, ws.playerId);
      return;
    }

    if (msg.type === 'claim_daily') {
      const playerId = String(msg.playerId || ws.playerId || '').trim().slice(0, 40);
      if (!playerId) return;
      ws.playerId = playerId;
      const result = roomManager.profileStore.claimDailyBonus(playerId, {
        nickname: msg.nickname,
        coins: msg.coins,
        level: msg.level,
        xp: msg.xp
      });
      ws.send(
        JSON.stringify({
          type: 'daily_result',
          ok: result.ok,
          bonus: result.bonus || 0,
          message: result.ok ? `签到成功！已领取 +${result.bonus.toLocaleString()} 每日金币并同步云端` : result.message,
          profile: roomManager.profileStore.getPublicProfile(playerId)
        })
      );
      sendLobbyState(ws, playerId);
      return;
    }

    if (msg.type === 'restore_profile') {
      const targetId = String(msg.targetPlayerId || '').trim().slice(0, 40);
      const found = roomManager.profileStore.getPublicProfile(targetId);
      if (!found) {
        ws.send(JSON.stringify({ type: 'restore_result', ok: false, message: `未在云端找到存档码「${targetId}」` }));
        return;
      }
      ws.playerId = targetId;
      ws.send(JSON.stringify({ type: 'restore_result', ok: true, profile: found }));
      sendLobbyState(ws, targetId);
      return;
    }

    if (msg.type === 'create_room') {
      if (ws.currentRoom && ws.playerId) {
        ws.currentRoom.removePlayerCompletely(ws.playerId);
      }
      const playerId = String(msg.playerId || `p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      ws.playerId = playerId;

      const room = roomManager.createRoom({
        roomName: String(msg.roomName || '').trim().slice(0, 20),
        isPublic: msg.isPublic !== false,
        lootMode: msg.lootMode === 'coop' ? 'coop' : 'steal'
      });

      const res = room.addOrReconnectPlayer({
        ws,
        playerId,
        nickname: msg.nickname,
        clientCoins: msg.coins,
        clientLevel: msg.level,
        clientXp: msg.xp
      });
      if (res.error) {
        ws.send(JSON.stringify({ type: 'join_error', message: res.error }));
      } else {
        ws.currentRoom = room;
      }
      return;
    }

    if (msg.type === 'join_room') {
      const playerId = String(msg.playerId || `p_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);
      ws.playerId = playerId;

      let targetRoom = null;
      if (msg.quickJoin) {
        targetRoom = roomManager.findQuickJoinRoom();
      } else {
        targetRoom = roomManager.getRoom(msg.roomCode);
      }

      if (!targetRoom) {
        ws.send(JSON.stringify({ type: 'join_error', message: `房间号 ${msg.roomCode} 不存在或已关闭` }));
        return;
      }

      if (ws.currentRoom && ws.currentRoom !== targetRoom) {
        ws.currentRoom.removePlayerCompletely(playerId);
      }

      const res = targetRoom.addOrReconnectPlayer({
        ws,
        playerId,
        nickname: msg.nickname,
        clientCoins: msg.coins,
        clientLevel: msg.level,
        clientXp: msg.xp
      });
      if (res.error) {
        ws.send(JSON.stringify({ type: 'join_error', message: res.error }));
      } else {
        ws.currentRoom = targetRoom;
      }
      return;
    }

    if (msg.type === 'leave_room') {
      if (ws.currentRoom && ws.playerId) {
        ws.currentRoom.removePlayerCompletely(ws.playerId);
        ws.currentRoom = null;
      }
      ws.send(
        JSON.stringify({
          type: 'left_room',
          ...roomManager.getLobbySnapshot(ws.playerId)
        })
      );
      return;
    }

    // 房间内实时游戏指令
    if (ws.currentRoom && ws.playerId) {
      ws.currentRoom.handleMessage(ws.playerId, msg);
    }
  });

  ws.on('close', () => {
    if (ws.currentRoom && ws.playerId) {
      ws.currentRoom.handleDisconnect(ws.playerId, ws);
    }
  });
});

// Render 负载均衡防断连 20s 心跳检测
const heartbeatInterval = setInterval(() => {
  wss.clients.forEach((ws) => {
    if (ws.isAlive === false) {
      return ws.terminate();
    }
    ws.isAlive = false;
    ws.ping();
  });
}, 20_000);

wss.on('close', () => clearInterval(heartbeatInterval));

// Render 停机 / 休眠前强制把最新玩家数据刷写到 GitHub，确保一分金币都不丢！
async function gracefulShutdown(signal) {
  console.log(`[Server] 收到 ${signal}，正在将玩家档案同步至 GitHub/磁盘...`);
  try {
    await roomManager.flushStorage();
  } catch (err) {
    console.error('[Server] 停机落盘异常:', err.message);
  }
  process.exit(0);
}
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
process.on('SIGINT', () => gracefulShutdown('SIGINT'));

// 先加载 GitHub/本地历史存档，再开放 HTTP/WS 端口
roomManager
  .initStorage()
  .catch((err) => console.error('[Server] 初始化存储异常:', err.message))
  .finally(() => {
    server.listen(PORT, HOST, () => {
      const st = roomManager.profileStore.getStorageStatus();
      console.log(
        `捕鱼达人 v2.0 六人联机服务器已启动: http://127.0.0.1:${PORT} [存储模式: ${st.mode}${st.repo ? ` (${st.repo}@${st.branch})` : ''}]`
      );
    });
  });
