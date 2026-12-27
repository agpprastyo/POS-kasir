export interface EmailMessage {
	to: string;
	subject: string;
	text: string;
	html?: string;
}

export type SendEmail = (msg: EmailMessage) => Promise<void>;

export interface EmailLayoutOptions {
	appName: string;
	title: string;
	preheader: string;
	bodyHtml: string;
	cta: { label: string; url: string };
	footer: string;
}

const FONT_STACK =
	'-apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';

export function escapeHtml(value: string): string {
	return value
		.replaceAll("&", "&amp;")
		.replaceAll("<", "&lt;")
		.replaceAll(">", "&gt;")
		.replaceAll('"', "&quot;")
		.replaceAll("'", "&#39;");
}

/**
 * Shared email-safe layout (table-based, inline CSS, Swiss-Industrial 0px radius).
 * Colours match `design/tokens.css` as literal hex so clients do not need web fonts or images.
 */
export function renderEmailLayout({
	appName,
	title,
	preheader,
	bodyHtml,
	cta,
	footer,
}: EmailLayoutOptions): string {
	const safeApp = escapeHtml(appName);
	const safeTitle = escapeHtml(title);
	const safePreheader = escapeHtml(preheader);
	const safeLabel = escapeHtml(cta.label);
	const safeUrl = escapeHtml(cta.url);
	const safeFooter = escapeHtml(footer);

	return [
		"<!doctype html>",
		'<html lang="id">',
		"<head>",
		'<meta charset="utf-8">',
		'<meta name="viewport" content="width=device-width,initial-scale=1">',
		'<meta name="color-scheme" content="light dark">',
		'<meta name="supported-color-schemes" content="light dark">',
		`<title>${safeTitle}</title>`,
		"<style>",
		"@media (prefers-color-scheme: dark) {",
		"  .email-bg { background-color: #09090b !important; }",
		"  .email-card { background-color: #18181b !important; border-color: #3f3f46 !important; }",
		"  .email-divider { border-color: #3f3f46 !important; }",
		"  .email-ink { color: #f4f4f5 !important; }",
		"  .email-muted { color: #a1a1aa !important; }",
		"  .email-link { color: #fb923c !important; }",
		"  .email-mark-bg { background-color: #f4f4f5 !important; }",
		"  .email-mark-l { background-color: #09090b !important; }",
		"}",
		"</style>",
		"</head>",
		`<body class="email-bg" style="margin:0;padding:0;background-color:#f2f1ec;font-family:${FONT_STACK};color:#09090b;-webkit-font-smoothing:antialiased;">`,
		`<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${safePreheader}</div>`,
		`<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-bg" style="background-color:#f2f1ec;padding:32px 16px;">`,
		"<tr>",
		'<td align="center">',
		'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" class="email-card" style="max-width:560px;background-color:#ffffff;border:1px solid #b0b0b8;border-radius:0;">',
		"<tr>",
		'<td class="email-divider" style="padding:20px 28px;border-bottom:1px solid #b0b0b8;">',
		'<table role="presentation" cellpadding="0" cellspacing="0" border="0">',
		"<tr>",
		'<td style="padding-right:10px;vertical-align:middle;">',
		'<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="28" height="28" class="email-mark-bg" style="width:28px;height:28px;background-color:#09090b;border-collapse:collapse;">',
		'<tr style="height:6px;"><td colspan="5" style="font-size:0;line-height:0;">&nbsp;</td></tr>',
		'<tr style="height:6px;">',
		'<td width="7" style="width:7px;font-size:0;line-height:0;">&nbsp;</td>',
		'<td width="4" class="email-mark-l" style="width:4px;background-color:#f2f1ec;font-size:0;line-height:0;">&nbsp;</td>',
		'<td width="4" style="width:4px;font-size:0;line-height:0;">&nbsp;</td>',
		'<td width="6" style="width:6px;background-color:#ea580c;font-size:0;line-height:0;">&nbsp;</td>',
		'<td width="7" style="width:7px;font-size:0;line-height:0;">&nbsp;</td>',
		"</tr>",
		'<tr style="height:7px;">',
		'<td width="7" style="font-size:0;line-height:0;">&nbsp;</td>',
		'<td width="4" class="email-mark-l" style="background-color:#f2f1ec;font-size:0;line-height:0;">&nbsp;</td>',
		'<td colspan="3" style="font-size:0;line-height:0;">&nbsp;</td>',
		"</tr>",
		'<tr style="height:4px;">',
		'<td width="7" style="font-size:0;line-height:0;">&nbsp;</td>',
		'<td colspan="3" class="email-mark-l" style="background-color:#f2f1ec;font-size:0;line-height:0;">&nbsp;</td>',
		'<td width="7" style="font-size:0;line-height:0;">&nbsp;</td>',
		"</tr>",
		'<tr style="height:5px;"><td colspan="5" style="font-size:0;line-height:0;">&nbsp;</td></tr>',
		"</table>",
		"</td>",
		'<td style="vertical-align:middle;">',
		`<span class="email-ink" style="font-size:15px;font-weight:700;letter-spacing:0.04em;text-transform:uppercase;color:#09090b;">${safeApp}</span>`,
		"</td>",
		"</tr>",
		"</table>",
		"</td>",
		"</tr>",
		"<tr>",
		'<td style="padding:28px;">',
		`<h1 class="email-ink" style="margin:0 0 16px 0;font-size:20px;line-height:1.3;font-weight:700;color:#09090b;">${safeTitle}</h1>`,
		bodyHtml,
		'<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 20px 0;">',
		"<tr>",
		'<td style="background-color:#ea580c;border-radius:0;">',
		`<a href="${safeUrl}" style="display:inline-block;padding:12px 24px;font-size:14px;font-weight:700;color:#09090b;text-decoration:none;border-radius:0;">${safeLabel}</a>`,
		"</td>",
		"</tr>",
		"</table>",
		'<p class="email-muted" style="margin:0 0 6px 0;font-size:12px;line-height:1.5;color:#52525b;">Jika tombol tidak berfungsi, salin dan buka tautan berikut di browser Anda:</p>',
		`<p style="margin:0;font-size:12px;line-height:1.5;word-break:break-all;"><a href="${safeUrl}" class="email-link" style="color:#c2410c;text-decoration:underline;">${safeUrl}</a></p>`,
		"</td>",
		"</tr>",
		"<tr>",
		'<td class="email-divider" style="padding:16px 28px;border-top:1px solid #b0b0b8;">',
		`<p class="email-muted" style="margin:0;font-size:12px;line-height:1.5;color:#52525b;">${safeFooter}</p>`,
		"</td>",
		"</tr>",
		"</table>",
		'<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;">',
		"<tr>",
		'<td style="padding:14px 4px 0 4px;">',
		`<p class="email-muted" style="margin:0;font-size:11px;line-height:1.5;color:#52525b;text-align:center;">&copy; ${safeApp} &middot; Email ini dikirim otomatis, mohon tidak membalas.</p>`,
		"</td>",
		"</tr>",
		"</table>",
		"</td>",
		"</tr>",
		"</table>",
		"</body>",
		"</html>",
	].join("\n");
}

export function resetPasswordEmail(
	appName: string,
	to: string,
	name: string,
	url: string,
): EmailMessage {
	const safeName = escapeHtml(name);
	const safeApp = escapeHtml(appName);
	return {
		to,
		subject: `Atur ulang kata sandi ${appName}`,
		text: `Halo ${name},\n\nKami menerima permintaan untuk mengatur ulang kata sandi akun ${appName} Anda. Buka tautan berikut untuk memilih kata sandi baru:\n\n${url}\n\nTautan berlaku 1 jam. Jika Anda tidak memintanya, abaikan email ini; kata sandi Anda tidak berubah.\n`,
		html: renderEmailLayout({
			appName,
			title: "Atur ulang kata sandi",
			preheader: `Tautan untuk mengatur ulang kata sandi akun ${appName} Anda (berlaku 1 jam).`,
			bodyHtml: [
				`<p class="email-ink" style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#09090b;">Halo ${safeName},</p>`,
				`<p class="email-ink" style="margin:0;font-size:14px;line-height:1.6;color:#09090b;">Kami menerima permintaan untuk mengatur ulang kata sandi akun ${safeApp} Anda. Gunakan tombol di bawah ini untuk memilih kata sandi baru.</p>`,
			].join("\n"),
			cta: { label: "Atur ulang kata sandi", url },
			footer:
				"Tautan berlaku 1 jam. Jika Anda tidak memintanya, abaikan email ini; kata sandi Anda tidak berubah.",
		}),
	};
}

export function verifyEmailEmail(
	appName: string,
	to: string,
	name: string,
	url: string,
): EmailMessage {
	const safeName = escapeHtml(name);
	const safeApp = escapeHtml(appName);
	return {
		to,
		subject: `Verifikasi email ${appName}`,
		text: `Halo ${name},\n\nBuka tautan berikut untuk memverifikasi alamat email akun ${appName} Anda:\n\n${url}\n\nTautan berlaku 1 jam. Jika Anda tidak merasa mendaftar, abaikan email ini.\n`,
		html: renderEmailLayout({
			appName,
			title: "Verifikasi alamat email",
			preheader: `Verifikasi alamat email untuk akun ${appName} Anda (berlaku 1 jam).`,
			bodyHtml: [
				`<p class="email-ink" style="margin:0 0 12px 0;font-size:14px;line-height:1.6;color:#09090b;">Halo ${safeName},</p>`,
				`<p class="email-ink" style="margin:0;font-size:14px;line-height:1.6;color:#09090b;">Buka tombol di bawah ini untuk memverifikasi alamat email akun ${safeApp} Anda.</p>`,
			].join("\n"),
			cta: { label: "Verifikasi email", url },
			footer:
				"Tautan berlaku 1 jam. Jika Anda tidak merasa mendaftar, abaikan email ini.",
		}),
	};
}
