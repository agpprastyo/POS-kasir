import { describe, expect, it } from "vitest";
import { buildEscPosReceipt } from "../src/lib/escpos";

describe("buildEscPosReceipt", () => {
	it("builds base64 ESC/POS commands and text preview with all optional sections", () => {
		const result = buildEscPosReceipt({
			orderNumber: "ORD-001",
			createdAt: "2027-01-02T10:30:00.000Z",
			type: "dine_in",
			cashierName: "Budi",
			storeName: "Toko Kopi",
			storeAddress: "Jl. Merdeka 1",
			storePhone: "08123456789",
			receiptHeader: "Selamat Datang",
			receiptFooter: "Sampai jumpa",
			showCashier: true,
			showOrderNumber: true,
			items: [
				{
					name: "Kopi Susu",
					quantity: 2,
					priceAtSale: 15000,
					netSubtotal: 30000,
					options: [
						{ name: "Extra Shot", priceAtSale: 5000 },
						{ name: "Less Ice", priceAtSale: 0 },
					],
				},
			],
			grossTotal: 30000,
			discountAmount: 5000,
			serviceChargeAmount: 1000,
			taxAmount: 2600,
			netTotal: 28600,
			paymentMethod: "Tunai",
			cashReceived: 30000,
			changeDue: 1400,
		});

		const decoded = atob(result.escposBase64);
		expect(decoded).toContain("Toko Kopi");
		expect(decoded).toContain("Jl. Merdeka 1");
		expect(decoded).toContain("08123456789");
		expect(decoded).toContain("Selamat Datang");
		expect(decoded).toContain("ORD-001");
		expect(decoded).toContain("Budi");
		expect(decoded).toContain("Kopi Susu");
		expect(decoded).toContain("Extra Shot");
		expect(decoded).toContain("Less Ice");
		expect(decoded).toContain("Diskon");
		expect(decoded).toContain("Layanan");
		expect(decoded).toContain("Pajak");
		expect(decoded).toContain("Tunai");
		expect(decoded).toContain("Kembali");
		expect(decoded).toContain("Sampai jumpa");
		expect(result.textPreview).toContain("2x Kopi Susu");
	});

	it("omits optional sections when disabled or zero and uses default footer", () => {
		const result = buildEscPosReceipt({
			orderNumber: "ORD-002",
			createdAt: "2027-01-02T11:00:00.000Z",
			type: "take_away",
			cashierName: "Siti",
			storeName: "Toko Teh",
			showCashier: false,
			showOrderNumber: false,
			items: [
				{
					name: "Teh Tarik",
					quantity: 1,
					priceAtSale: 10000,
					netSubtotal: 10000,
				},
			],
			grossTotal: 10000,
			discountAmount: 0,
			netTotal: 10000,
		});

		const decoded = atob(result.escposBase64);
		expect(decoded).toContain("Toko Teh");
		expect(decoded).not.toContain("Kasir:");
		expect(decoded).not.toContain("No:");
		expect(decoded).not.toContain("Diskon");
		expect(decoded).not.toContain("Layanan");
		expect(decoded).not.toContain("Pajak");
		expect(decoded).toContain("Terima kasih atas kunjungan Anda!");
	});
});
