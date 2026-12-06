import { DurableObject } from "cloudflare:workers";

export interface OrderSyncEvent {
  type:
    | "order:created"
    | "order:updated"
    | "order:paid"
    | "order:cancelled"
    | "order:refunded"
    | "order:status_changed";
  orderId: string;
  orderNumber?: string;
  status?: string;
  payload?: unknown;
  timestamp: string;
}

/**
 * Durable Object for real-time WebSocket order synchronization across
 * cashier terminals and kitchen displays using the WebSocket Hibernation API.
 */
export class OrderSyncDO extends DurableObject<Env> {
  async fetch(request: Request): Promise<Response> {
    const upgradeHeader = request.headers.get("Upgrade");
    if (upgradeHeader !== "websocket") {
      return new Response("Expected Upgrade: websocket", { status: 426 });
    }

    const pair = new WebSocketPair();
    const client = pair[0];
    const server = pair[1];

    this.ctx.acceptWebSocket(server);
    server.send(
      JSON.stringify({
        type: "connected",
        message: "Connected to POS Order Sync",
        timestamp: new Date().toISOString(),
      })
    );

    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * RPC method called by Worker routes to broadcast order updates to all connected clients.
   */
  async broadcastOrderEvent(event: OrderSyncEvent): Promise<number> {
    const message = JSON.stringify(event);
    const sockets = this.ctx.getWebSockets();
    let sent = 0;

    for (const ws of sockets) {
      try {
        ws.send(message);
        sent++;
      } catch {
        // Stale socket will be cleaned up on close/error
      }
    }

    return sent;
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    if (typeof message === "string" && message === "ping") {
      ws.send(JSON.stringify({ type: "pong", timestamp: new Date().toISOString() }));
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    ws.close(code, reason);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    ws.close(1011, "WebSocket error");
  }
}
