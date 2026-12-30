export const CUSTOMER_DISPLAY_CHANNEL = "lokakas-customer-display";

export interface CustomerDisplayItem {
	name: string;
	quantity: number;
	unitPrice: number;
	lineTotal: number;
}

export interface CustomerDisplaySnapshot {
	items: CustomerDisplayItem[];
	subtotal: number;
	discount: number;
	total: number;
	status: "idle" | "active" | "paid";
	updatedAt: number;
}

export function createEmptyDisplaySnapshot(): CustomerDisplaySnapshot {
	return {
		items: [],
		subtotal: 0,
		discount: 0,
		total: 0,
		status: "idle",
		updatedAt: Date.now(),
	};
}

function getChannel(): BroadcastChannel | null {
	if (typeof BroadcastChannel === "undefined") return null;
	return new BroadcastChannel(CUSTOMER_DISPLAY_CHANNEL);
}

/**
 * Publishes the current POS cart snapshot to any open customer display window.
 * No-ops safely when BroadcastChannel is unavailable.
 */
export function publishCustomerDisplay(
	snapshot: CustomerDisplaySnapshot,
): boolean {
	const channel = getChannel();
	if (!channel) return false;
	try {
		channel.postMessage(snapshot);
		return true;
	} finally {
		channel.close();
	}
}

/**
 * Subscribes to POS cart snapshots from a customer display window.
 * Returns an unsubscribe function.
 */
export function subscribeCustomerDisplay(
	onMessage: (snapshot: CustomerDisplaySnapshot) => void,
): () => void {
	const channel = getChannel();
	if (!channel) return () => {};
	const handler = (event: MessageEvent<CustomerDisplaySnapshot>) => {
		if (event.data && Array.isArray(event.data.items)) {
			onMessage(event.data);
		}
	};
	channel.addEventListener("message", handler);
	return () => {
		channel.removeEventListener("message", handler);
		channel.close();
	};
}
