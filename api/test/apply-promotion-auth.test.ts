/// <reference types="@cloudflare/vitest-pool-workers" />
import { SELF } from "cloudflare:test";
import { describe, expect, it } from "vitest";

describe("POST /orders/:id/apply-promotion without a session", () => {
	it("ORD-N24 answers 401", async () => {
		const res = await SELF.fetch(
			"http://localhost:8787/api/v1/orders/any/apply-promotion",
			{
				method: "POST",
				headers: {
					"Content-Type": "application/json",
					Origin: "http://localhost:5173",
				},
				body: JSON.stringify({ promotionId: null }),
			},
		);
		expect(res.status).toBe(401);
	});
});
