import { z } from "zod";

/**
 * Body `PUT /settings/branding` dan data `GET /settings/branding`. API menyimpan objek JSON apa adanya
 * (tanpa migrasi), jadi semua field opsional dan key lain dibiarkan (`looseObject`): `app_*`/`footer_text` dibaca web, `store*`/`receiptFooter` dibaca struk.
 */
export const brandingSettings = z.looseObject({
	storeName: z.string().optional(),
	storeAddress: z.string().optional(),
	storePhone: z.string().optional(),
	receiptFooter: z.string().optional(),
	app_name: z.string().optional(),
	app_logo: z.string().optional(),
	footer_text: z.string().optional(),
});

export const printerPaperWidth = z.enum(["58mm", "80mm"]);
export const printerPrintMethod = z.enum(["BE", "FE"]);

/** Body `PUT /settings/printer` dan data `GET /settings/printer` (default: `mode`, `paperWidth`). */
export const printerSettings = z.looseObject({
	mode: z.string().optional(),
	paperWidth: z.number().optional(),
	connection: z.string().optional(),
	paper_width: printerPaperWidth.optional(),
	auto_print: z.boolean().optional(),
	print_method: printerPrintMethod.optional(),
});

/** Data `POST /settings/branding/logo`. */
export const logoUpload = z.object({ logoUrl: z.string() });

/** Body `PUT /settings/general` dan data `GET /settings/general`. */
export const generalSettings = z.object({
	appName: z.string().trim().min(1).max(100),
	timezone: z.string().trim().min(1).max(64).default("Asia/Jakarta"),
});

/** Body `PUT /settings/midtrans`. `serverKey` opsional: bila kosong/tidak dikirim, kunci lama dipertahankan. */
export const midtransSettingsUpdate = z.object({
	isProduction: z.boolean(),
	serverKey: z.string().trim().max(256).optional(),
	clearServerKey: z.boolean().optional(),
});

/** Data `GET /settings/midtrans` — tidak pernah mengembalikan `serverKey`. */
export const midtransSettingsResponse = z.object({
	isProduction: z.boolean(),
	serverKeySet: z.boolean(),
	source: z.enum(["db", "env", "none"]),
});

export type BrandingSettings = z.infer<typeof brandingSettings>;
export type PrinterPaperWidth = z.infer<typeof printerPaperWidth>;
export type PrinterPrintMethod = z.infer<typeof printerPrintMethod>;
export type PrinterSettings = z.infer<typeof printerSettings>;
export type LogoUpload = z.infer<typeof logoUpload>;
export type GeneralSettings = z.infer<typeof generalSettings>;
export type MidtransSettingsUpdate = z.infer<typeof midtransSettingsUpdate>;
export type MidtransSettingsResponse = z.infer<typeof midtransSettingsResponse>;
