/** Event types emitted by api/src/durable-objects/OrderSyncDO.ts. */
export function ordersQueryKeyForEvent(type: string): string[] | null {
	return type.startsWith("order:") ? ["orders"] : null;
}
