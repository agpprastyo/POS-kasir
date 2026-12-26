import { DurableObject } from "cloudflare:workers";

/**
 * @deprecated Replaced by HTTP polling (#671/#672/#673). Kept as a no-op stub
 * exported from `lokakas-api/embed` for one release so host Workers can drop
 * their `ORDER_SYNC_DO` binding without a breaking change.
 */
export class OrderSyncDO extends DurableObject<Env> {
	async fetch(): Promise<Response> {
		return new Response("OrderSyncDO is deprecated; use HTTP polling.", {
			status: 410,
		});
	}
}
