/// <reference types="@cloudflare/vitest-pool-workers" />
import { env, SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";
import { buildEscPosReceipt } from "../src/lib/escpos";

describe("POS-Kasir Worker", () => {
  it("builds valid ESC/POS base64 receipt for Web Bluetooth", () => {
    const result = buildEscPosReceipt({
      orderNumber: "ORD-TEST-01",
      createdAt: "2026-12-06T12:00:00.000Z",
      type: "dine_in",
      cashierName: "kasir1",
      storeName: "Toko Contoh",
      items: [
        { name: "Kopi Susu", quantity: 2, priceAtSale: 18000, netSubtotal: 36000 },
      ],
      grossTotal: 36000,
      discountAmount: 0,
      netTotal: 36000,
      cashReceived: 50000,
      changeDue: 14000,
      paymentMethod: "Tunai",
    });

    expect(result.escposBase64).toBeTruthy();
    expect(result.textPreview).toContain("Toko Contoh");
    expect(result.textPreview).toContain("ORD-TEST-01");
  });

  it("rejects unauthenticated requests to protected endpoints", async () => {
    const res = await SELF.fetch("http://example.com/api/v1/products");
    expect(res.status).toBe(401);
  });

  it("returns 426 on /api/v1/ws without websocket upgrade when authenticated or 401 without token", async () => {
    const res = await SELF.fetch("http://example.com/api/v1/ws");
    expect(res.status).toBe(401);
  });

  it("can call OrderSyncDO RPC broadcastOrderEvent", async () => {
    const stub = (env as unknown as Env).ORDER_SYNC_DO.getByName("test-store");
    const count = await stub.broadcastOrderEvent({
      type: "order:created",
      orderId: "ord-1",
      orderNumber: "ORD-1",
      status: "open",
      timestamp: new Date().toISOString(),
    });
    expect(count).toBe(0);
  });
});
