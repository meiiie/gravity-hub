import { DurableObject } from 'cloudflare:workers';

export interface RelayHttpRequestPayload {
  method: string;
  path: string;
  headers: Record<string, string>;
  bodyB64: string;
}

export interface RelayHttpResponsePayload {
  status: number;
  headers: Record<string, string>;
  bodyB64: string;
}

interface PendingHttp {
  resolve: (res: RelayHttpResponsePayload) => void;
  reject: (err: Error) => void;
  timer: ReturnType<typeof setTimeout>;
}

const HTTP_TUNNEL_TIMEOUT_MS = 35_000;

/**
 * Per-device WebSocket Hibernation Durable Object.
 * Holds 1 outbound WebSocket from the user's PC (`tag: "agent"`) and N browser/phone
 * WebSockets (`tag: "client:<cid>"`), hibernating at $0 duration cost while idle.
 */
export class DeviceRelayDO extends DurableObject<unknown> {
  private pendingHttp = new Map<string, PendingHttp>();

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    // Respond automatically to lightweight client/agent pings without waking the DO
    this.ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong'));
  }

  async isOnline(): Promise<{ online: boolean; clientCount: number }> {
    const agents = this.getOpenAgentSockets();
    const all = this.ctx.getWebSockets();
    return {
      online: agents.length > 0,
      clientCount: Math.max(0, all.length - this.ctx.getWebSockets('agent').length),
    };
  }

  async disconnectAll(reason = 'Device revoked'): Promise<void> {
    for (const ws of this.ctx.getWebSockets()) {
      try {
        ws.close(4001, reason);
      } catch {
        // ignore
      }
    }
    this.rejectAllPending(new Error(reason));
  }

  async proxyHttp(req: RelayHttpRequestPayload): Promise<RelayHttpResponsePayload> {
    const agent = this.getAgentSocket();
    if (!agent) {
      return {
        status: 503,
        headers: { 'content-type': 'application/json; charset=utf-8' },
        bodyB64: btoa(JSON.stringify({ error: 'device_offline' })),
      };
    }

    const reqId = crypto.randomUUID();
    return new Promise<RelayHttpResponsePayload>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingHttp.delete(reqId);
        resolve({
          status: 504,
          headers: { 'content-type': 'application/json; charset=utf-8' },
          bodyB64: btoa(JSON.stringify({ error: 'device_timeout' })),
        });
      }, HTTP_TUNNEL_TIMEOUT_MS);

      this.pendingHttp.set(reqId, { resolve, reject, timer });

      try {
        agent.send(
          JSON.stringify({
            t: 'http_req',
            id: reqId,
            method: req.method,
            path: req.path,
            headers: req.headers,
            bodyB64: req.bodyB64,
          })
        );
      } catch {
        clearTimeout(timer);
        this.pendingHttp.delete(reqId);
        resolve({
          status: 503,
          headers: { 'content-type': 'application/json; charset=utf-8' },
          bodyB64: btoa(JSON.stringify({ error: 'device_offline' })),
        });
      }
    });
  }

  override async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const upgrade = request.headers.get('Upgrade');
    if (!upgrade || upgrade.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket upgrade', { status: 426 });
    }

    const role = url.searchParams.get('role');
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);

    if (role === 'agent') {
      // Replace any stale agent connection cleanly
      for (const old of this.ctx.getWebSockets('agent')) {
        try {
          old.close(1000, 'Replaced by newer agent connection');
        } catch {
          // ignore
        }
      }
      this.ctx.acceptWebSocket(server, ['agent']);
      server.serializeAttachment({ role: 'agent', connectedAt: Date.now() });
      return new Response(null, { status: 101, webSocket: client });
    }

    if (role === 'client') {
      const agent = this.getAgentSocket();
      if (!agent) {
        return Response.json({ error: 'device_offline' }, { status: 503 });
      }
      const cid = crypto.randomUUID();
      const query = url.searchParams.get('q') ?? '';
      this.ctx.acceptWebSocket(server, ['client', `client:${cid}`]);
      server.serializeAttachment({ role: 'client', cid, connectedAt: Date.now() });
      try {
        agent.send(JSON.stringify({ t: 'ws_open', cid, query }));
      } catch {
        server.close(1011, 'Agent unreachable');
      }
      return new Response(null, { status: 101, webSocket: client });
    }

    return new Response('Unknown role', { status: 400 });
  }

  override async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const text = typeof message === 'string' ? message : new TextDecoder().decode(message);
    const att = ws.deserializeAttachment() as { role?: string; cid?: string } | null;

    if (att?.role === 'agent') {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(text) as Record<string, unknown>;
      } catch {
        return;
      }

      if (msg.t === 'http_res' && typeof msg.id === 'string') {
        const entry = this.pendingHttp.get(msg.id);
        if (entry) {
          clearTimeout(entry.timer);
          this.pendingHttp.delete(msg.id);
          entry.resolve({
            status: typeof msg.status === 'number' ? msg.status : 502,
            headers:
              msg.headers && typeof msg.headers === 'object'
                ? (msg.headers as Record<string, string>)
                : {},
            bodyB64: typeof msg.bodyB64 === 'string' ? msg.bodyB64 : '',
          });
        }
        return;
      }

      if (msg.t === 'ws_msg' && typeof msg.cid === 'string' && typeof msg.data === 'string') {
        const target = this.ctx.getWebSockets(`client:${msg.cid}`)[0];
        if (target) {
          try {
            target.send(msg.data);
          } catch {
            // client closed
          }
        }
        return;
      }

      if (msg.t === 'ws_close' && typeof msg.cid === 'string') {
        const target = this.ctx.getWebSockets(`client:${msg.cid}`)[0];
        if (target) {
          try {
            target.close(1000, 'Upstream closed');
          } catch {
            // ignore
          }
        }
        return;
      }
      return;
    }

    // Client -> Agent WebSocket message forwarding
    if (att?.role === 'client' && att.cid) {
      const agent = this.getAgentSocket();
      if (!agent) {
        try {
          ws.close(1011, 'Device went offline');
        } catch {
          // ignore
        }
        return;
      }
      try {
        agent.send(JSON.stringify({ t: 'ws_msg', cid: att.cid, data: text }));
      } catch {
        // ignore
      }
    }
  }

  override async webSocketClose(ws: WebSocket): Promise<void> {
    const att = ws.deserializeAttachment() as { role?: string; cid?: string } | null;
    if (att?.role === 'agent') {
      // Only reject & close clients if no newer OPEN agent socket replaced this one
      if (this.getOpenAgentSockets().filter((s) => s !== ws).length === 0) {
        this.rejectAllPending(new Error('Device disconnected'));
        for (const c of this.ctx.getWebSockets('client')) {
          try {
            c.close(1011, 'Device disconnected');
          } catch {
            // ignore
          }
        }
      }
    } else if (att?.role === 'client' && att.cid) {
      const agent = this.getAgentSocket();
      if (agent) {
        try {
          agent.send(JSON.stringify({ t: 'ws_close', cid: att.cid }));
        } catch {
          // ignore
        }
      }
    }
  }

  override async webSocketError(ws: WebSocket): Promise<void> {
    await this.webSocketClose(ws);
  }

  private getOpenAgentSockets(): WebSocket[] {
    return this.ctx.getWebSockets('agent').filter((s) => s.readyState === 1);
  }

  private getAgentSocket(): WebSocket | null {
    const list = this.getOpenAgentSockets();
    return list.length > 0 ? list[list.length - 1] : null;
  }

  private rejectAllPending(err: Error): void {
    for (const [, p] of this.pendingHttp) {
      clearTimeout(p.timer);
      p.resolve({
        status: 503,
        headers: { 'content-type': 'application/json; charset=utf-8' },
        bodyB64: btoa(JSON.stringify({ error: err.message })),
      });
    }
    this.pendingHttp.clear();
  }
}
