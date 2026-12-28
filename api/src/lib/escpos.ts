export interface PrintableOrder {
	orderNumber: string;
	createdAt: string;
	type: string;
	cashierName: string;
	storeName: string;
	storeAddress?: string;
	storePhone?: string;
	receiptHeader?: string;
	receiptFooter?: string;
	showCashier?: boolean;
	showOrderNumber?: boolean;
	items: Array<{
		name: string;
		quantity: number;
		priceAtSale: number;
		netSubtotal: number;
		options?: Array<{ name: string; priceAtSale: number }>;
	}>;
	grossTotal: number;
	discountAmount: number;
	taxAmount?: number;
	serviceChargeAmount?: number;
	netTotal: number;
	cashReceived?: number | null;
	changeDue?: number | null;
	paymentMethod?: string | null;
}

const ESC = 0x1b;
const GS = 0x1d;
const LF = 0x0a;

function formatRp(amount: number): string {
	return `Rp ${amount.toLocaleString("id-ID")}`;
}

function padLine(left: string, right: string, width = 32): string {
	const space = Math.max(1, width - left.length - right.length);
	return `${left}${" ".repeat(space)}${right}`;
}

/**
 * Builds raw ESC/POS thermal printer commands (58mm / 32-col) and returns base64
 * so a Web Bluetooth client can decode and write chunks directly to the printer characteristic.
 */
export function buildEscPosReceipt(order: PrintableOrder): {
	escposBase64: string;
	textPreview: string;
} {
	const bytes: number[] = [];
	const encoder = new TextEncoder();

	const pushBytes = (...b: number[]) => bytes.push(...b);
	const pushText = (text: string) => {
		const encoded = encoder.encode(text + "\n");
		for (let i = 0; i < encoded.length; i++) bytes.push(encoded[i]!);
	};

	// Initialize printer
	pushBytes(ESC, 0x40);
	// Center align
	pushBytes(ESC, 0x61, 0x01);
	// Bold on
	pushBytes(ESC, 0x45, 0x01);
	pushText(order.storeName);
	pushBytes(ESC, 0x45, 0x00);

	if (order.storeAddress) pushText(order.storeAddress);
	if (order.storePhone) pushText(order.storePhone);
	if (order.receiptHeader) pushText(order.receiptHeader);
	pushText("--------------------------------");

	// Left align
	pushBytes(ESC, 0x61, 0x00);
	if (order.showOrderNumber !== false) {
		pushText(padLine("No:", order.orderNumber));
	}
	pushText(padLine("Tgl:", order.createdAt.slice(0, 16).replace("T", " ")));
	if (order.showCashier !== false) {
		pushText(padLine("Kasir:", order.cashierName));
	}
	pushText(padLine("Tipe:", order.type));
	pushText("--------------------------------");

	for (const item of order.items) {
		pushText(item.name);
		pushText(
			padLine(
				`  ${item.quantity}x ${formatRp(item.priceAtSale)}`,
				formatRp(item.netSubtotal),
			),
		);
		if (item.options) {
			for (const opt of item.options) {
				pushText(
					padLine(
						`  + ${opt.name}`,
						opt.priceAtSale > 0 ? formatRp(opt.priceAtSale) : "",
					),
				);
			}
		}
	}

	pushText("--------------------------------");
	pushText(padLine("Subtotal", formatRp(order.grossTotal)));
	if (order.discountAmount > 0) {
		pushText(padLine("Diskon", `-${formatRp(order.discountAmount)}`));
	}
	if ((order.serviceChargeAmount ?? 0) > 0) {
		pushText(padLine("Layanan", formatRp(order.serviceChargeAmount ?? 0)));
	}
	if ((order.taxAmount ?? 0) > 0) {
		pushText(padLine("Pajak", formatRp(order.taxAmount ?? 0)));
	}
	pushBytes(ESC, 0x45, 0x01);
	pushText(padLine("TOTAL", formatRp(order.netTotal)));
	pushBytes(ESC, 0x45, 0x00);

	if (order.paymentMethod) {
		pushText(padLine("Bayar", order.paymentMethod));
	}
	if (order.cashReceived != null) {
		pushText(padLine("Tunai", formatRp(order.cashReceived)));
	}
	if (order.changeDue != null) {
		pushText(padLine("Kembali", formatRp(order.changeDue)));
	}

	pushText("--------------------------------");
	pushBytes(ESC, 0x61, 0x01);
	pushText(order.receiptFooter ?? "Terima kasih atas kunjungan Anda!");
	pushBytes(LF, LF, LF);
	// Cut paper (partial)
	pushBytes(GS, 0x56, 0x42, 0x00);

	let binary = "";
	for (let i = 0; i < bytes.length; i++) {
		binary += String.fromCharCode(bytes[i]!);
	}

	const previewLines = [
		order.storeName,
		order.orderNumber,
		...order.items.map(
			(i) => `${i.quantity}x ${i.name} = ${formatRp(i.netSubtotal)}`,
		),
		`TOTAL: ${formatRp(order.netTotal)}`,
	];

	return {
		escposBase64: btoa(binary),
		textPreview: previewLines.join("\n"),
	};
}
