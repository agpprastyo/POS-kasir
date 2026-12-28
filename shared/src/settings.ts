import { z } from "zod";

/**
 * Body `PUT /settings/branding` dan data `GET /settings/branding`. API menyimpan objek JSON apa adanya
 * (tanpa migrasi), jadi semua field opsional dan key lain dibiarkan (`looseObject`): `app_*`/`footer_text` dibaca web, `store*`/`receiptFooter` dibaca struk.
 */
export const brandingSettings = z.looseObject({
	storeName: z.string().optional(),
	storeAddress: z.string().optional(),
	storePhone: z.string().optional(),
	receiptHeader: z.string().optional(),
	receiptFooter: z.string().optional(),
	showLogo: z.boolean().optional(),
	showCashier: z.boolean().optional(),
	showOrderNumber: z.boolean().optional(),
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

/** Body `PUT /settings/smtp`. `password` opsional: bila kosong, password lama dipertahankan. */
export const smtpSettingsUpdate = z.object({
	host: z.string().trim().min(1).max(255),
	port: z.union([z.literal(465), z.literal(587)]),
	secure: z.boolean(),
	username: z.string().trim().min(1).max(255),
	password: z.string().max(512).optional(),
	clearPassword: z.boolean().optional(),
	fromEmail: z.string().trim().email().max(255),
	fromName: z.string().trim().max(120).optional(),
	dkimSelector: z.string().trim().max(64).optional(),
});

/** Data `GET /settings/smtp` — tidak pernah mengembalikan `password`. */
export const smtpSettingsResponse = z.object({
	host: z.string(),
	port: z.union([z.literal(465), z.literal(587)]),
	secure: z.boolean(),
	username: z.string(),
	passwordSet: z.boolean(),
	fromEmail: z.string(),
	fromName: z.string(),
	dkimSelector: z.string(),
});

export const dnsCheckStatus = z.object({
	status: z.enum(["pass", "missing", "skipped", "error"]),
	record: z.string().optional(),
});

export const smtpDnsCheckResponse = z.object({
	domain: z.string(),
	spf: dnsCheckStatus,
	dkim: dnsCheckStatus,
	dmarc: dnsCheckStatus,
	warnings: z.array(z.string()),
});

export const smtpTestEmailRequest = z.object({
	to: z.string().trim().email().max(255),
});

/** Body `PUT /settings/notifications`. `telegramBotToken` opsional: bila kosong, token lama dipertahankan. */
export const notificationSettingsUpdate = z.object({
	enabled: z.boolean(),
	sendHour: z.number().int().min(0).max(23),
	emailEnabled: z.boolean(),
	emailRecipients: z.array(z.string().trim().email().max(255)).max(10),
	telegramEnabled: z.boolean(),
	telegramBotToken: z.string().trim().max(256).optional(),
	clearTelegramBotToken: z.boolean().optional(),
	telegramChatId: z.string().trim().max(64).optional(),
	includeSales: z.boolean(),
	includeLowStock: z.boolean(),
	includeShifts: z.boolean(),
});

/** Data `GET /settings/notifications` — tidak pernah mengembalikan `telegramBotToken`. */
export const notificationSettingsResponse = z.object({
	enabled: z.boolean(),
	sendHour: z.number().int().min(0).max(23),
	emailEnabled: z.boolean(),
	emailRecipients: z.array(z.string()),
	telegramEnabled: z.boolean(),
	telegramBotTokenSet: z.boolean(),
	telegramChatId: z.string(),
	includeSales: z.boolean(),
	includeLowStock: z.boolean(),
	includeShifts: z.boolean(),
});

/** Body `PUT /settings/tax` dan data `GET /settings/tax`. */
export const taxSettings = z.object({
	enabled: z.boolean(),
	taxRatePercent: z.number().min(0).max(100),
	taxInclusive: z.boolean(),
	serviceChargeEnabled: z.boolean(),
	serviceChargePercent: z.number().min(0).max(100),
});

export const DEFAULT_TAX_SETTINGS: TaxSettings = {
	enabled: false,
	taxRatePercent: 11,
	taxInclusive: false,
	serviceChargeEnabled: false,
	serviceChargePercent: 0,
};

export type BrandingSettings = z.infer<typeof brandingSettings>;
export type PrinterPaperWidth = z.infer<typeof printerPaperWidth>;
export type PrinterPrintMethod = z.infer<typeof printerPrintMethod>;
export type PrinterSettings = z.infer<typeof printerSettings>;
export type LogoUpload = z.infer<typeof logoUpload>;
export type GeneralSettings = z.infer<typeof generalSettings>;
export type MidtransSettingsUpdate = z.infer<typeof midtransSettingsUpdate>;
export type MidtransSettingsResponse = z.infer<typeof midtransSettingsResponse>;
export type SmtpSettingsUpdate = z.infer<typeof smtpSettingsUpdate>;
export type SmtpSettingsResponse = z.infer<typeof smtpSettingsResponse>;
export type SmtpDnsCheckResponse = z.infer<typeof smtpDnsCheckResponse>;
export type SmtpTestEmailRequest = z.infer<typeof smtpTestEmailRequest>;
export type NotificationSettingsUpdate = z.infer<
	typeof notificationSettingsUpdate
>;
export type NotificationSettingsResponse = z.infer<
	typeof notificationSettingsResponse
>;
export type TaxSettings = z.infer<typeof taxSettings>;
