export class SocketClient {
  constructor(handlers = {}) {
    this.handlers = handlers;
    this.ws = null;
    this.connected = false;
    this.pingMs = 0;
    this.pingTimer = null;
    this.reconnectTimer = null;
    this.lastJoinPayload = null;
  }

  connect() {
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const url = `${proto}//${window.location.host}/ws`;
    const ws = new WebSocket(url);
    this.ws = ws;

    ws.addEventListener('open', () => {
      this.connected = true;
      this.handlers.onConnectionChange?.(true);

      // 若此前在房间内（网络闪断或 Render 唤醒重连），自动恢复回原房间与原座位
      if (this.lastJoinPayload) {
        this.send(this.lastJoinPayload);
      } else {
        this.send({ type: 'list_rooms' });
      }

      clearInterval(this.pingTimer);
      this.pingTimer = setInterval(() => {
        this.send({ type: 'ping', clientTs: Date.now() });
      }, 15_000);
      this.send({ type: 'ping', clientTs: Date.now() });
    });

    ws.addEventListener('message', (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }

      if (msg.type === 'pong' && msg.clientTs) {
        this.pingMs = Math.max(1, Date.now() - msg.clientTs);
        this.handlers.onPing?.(this.pingMs);
        return;
      }

      if (msg.type === 'room_joined' && this.lastJoinPayload) {
        // 建房成功后转为按该房号重连，避免断线重复建新房
        this.lastJoinPayload = {
          ...this.lastJoinPayload,
          type: 'join_room',
          roomCode: msg.roomCode,
          quickJoin: false
        };
      }

      this.handlers.onMessage?.(msg);
    });

    ws.addEventListener('close', () => {
      this.connected = false;
      clearInterval(this.pingTimer);
      this.handlers.onConnectionChange?.(false);

      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = setTimeout(() => this.connect(), 1800);
    });

    ws.addEventListener('error', () => {
      // 交由 close 统一触发重连
    });
  }

  send(payload) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(payload));
      return true;
    }
    return false;
  }

  createRoom(params) {
    const payload = { type: 'create_room', ...params };
    this.lastJoinPayload = payload;
    this.send(payload);
  }

  joinRoom(params) {
    const payload = { type: 'join_room', ...params };
    this.lastJoinPayload = payload;
    this.send(payload);
  }

  leaveRoom() {
    this.lastJoinPayload = null;
    this.send({ type: 'leave_room' });
  }
}
