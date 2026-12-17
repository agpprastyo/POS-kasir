import { adjustStock } from "./catalog-cache";
import { type EnqueueInput, enqueue, OutboxLimitError } from "./outbox";
import { refreshCount, syncNow } from "./queue";

/**
 * Offline cash checkout (docs/offline-mode.md "Alur enqueue"): the sale is
 * committed to the outbox first, then the cached stock is decremented (display
 * only). Callers clear the cart only after this resolves `ok`. Dynamic-import only.
 */
export type CashSale = Pick<EnqueueInput, "userId" | "payload" | "snapshot">;

// ponytail: random 4 digits, a display label only (the key is clientOrderId); a rare repeat among <= 50 queued sales is tolerable.
const localRef = () =>
	`OFF-${String(Math.floor(Math.random() * 1e4)).padStart(4, "0")}`;

export async function queueCashSale(sale: CashSale) {
	try {
		const { entry, persisted } = await enqueue({
			...sale,
			localRef: localRef(),
		});
		await adjustStock(sale.payload.items);
		await refreshCount();
		// Offline the `online` event is the trigger; syncing now would only fail.
		if (navigator.onLine) void syncNow();
		return { ok: true as const, entry, persisted };
	} catch (e) {
		if (e instanceof OutboxLimitError)
			return { ok: false as const, reason: e.reason };
		throw e;
	}
}
