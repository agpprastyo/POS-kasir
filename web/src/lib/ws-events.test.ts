import { describe, expect, it } from "vitest";
import { ordersQueryKeyForEvent } from "@/lib/ws-events";

describe("ordersQueryKeyForEvent", () => {
	it.each([
		"order:created",
		"order:updated",
		"order:paid",
		"order:cancelled",
		"order:refunded",
		"order:status_changed",
	])("%s invalidates orders", (type) => {
		expect(ordersQueryKeyForEvent(type)).toEqual(["orders"]);
	});

	it.each(["connected", "pong", "ORDER_CREATED", ""])(
		"%s does not invalidate",
		(type) => {
			expect(ordersQueryKeyForEvent(type)).toBeNull();
		},
	);
});
