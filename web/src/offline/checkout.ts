import { adjustStock } from "./catalog-cache";
import { type EnqueueInput, enqueue, OutboxLimitError } from "./outbox";
import { refreshCount, syncNow } from "./queue";

/**
 * Offline cash checkout (docs/offline-mode.md "Alur enqueue"): the sale is
 * committed to the outbox first, then the cached stock is decremented (display
 * only). Callers clear the cart only after this resolves `ok`. Dynamic-import only.
 */
export type CashSale = Pick<
	EnqueueInput,
	"userId" | "payload" | "snapshot" | "clientOrderId"
>;

// ponytail: random 4 digits, a display label only (the key is clientOrderId); a rare repeat among <= 50 queued sales is tolerable.
const localRef = () =>
	`OFF-${String(Math.floor(Math.random() * 1e4)).padStart(4, "0")}`;

export async function queueCashSale(sale: CashSale) {
	let queued: Awaited<ReturnType<typeof enqueue>>;
	try {
		queued = await enqueue({ ...sale, localRef: localRef() });
	} catch (e) {
		if (e instanceof OutboxLimitError)
			return { ok: false as const, reason: e.reason };
		throw e;
	}
	// The sale is committed: a failure below (display stock, count, sync) must not reject it.
	try {
		await adjustStock(sale.payload.items);
		await refreshCount();
		// Offline the `online` event is the trigger; syncing now would only fail.
		if (navigator.onLine) void syncNow();
	} catch {}
	return { ok: true as const, ...queued };
}
