import { describe, expect, it } from "vitest";
import {
	resetPasswordEmail,
	verifyEmailEmail,
} from "../src/lib/emailTemplates";

const URL_RESET =
	"https://app.example.com/api/auth/reset-password/tok_123?a=1&b=2";
const URL_VERIFY =
	"https://app.example.com/api/auth/verify-email?token=tok_456&cb=/";

describe("HTML auth email templates (#667)", () => {
	// PNTC: MAIL-P02
	it.each([
		["reset password", resetPasswordEmail, URL_RESET, "Atur ulang kata sandi"],
		["verify email", verifyEmailEmail, URL_VERIFY, "Verifikasi alamat email"],
	])(
		"MAIL-P02 %s returns email-safe HTML with CTA button, fallback link, and plain text",
		(_label, build, url, title) => {
			const msg = build("LokaKas", "budi@example.com", "Budi", url);
			expect(msg.to).toBe("budi@example.com");
			expect(msg.text).toContain("Halo Budi");
			expect(msg.text).toContain(url);

			const html = msg.html ?? "";
			expect(html).toContain('lang="id"');
			expect(html).toContain(`<title>${title}</title>`);
			expect(html).toContain("prefers-color-scheme: dark");
			// Design tokens from design/tokens.css as literal hex.
			expect(html).toContain("#f2f1ec");
			expect(html).toContain("#ffffff");
			expect(html).toContain("#09090b");
			expect(html).toContain("#b0b0b8");
			expect(html).toContain("#ea580c");

			const escapedUrl = url.replaceAll("&", "&amp;");
			// Once as CTA href, once as visible fallback text (also clickable).
			const hrefMatches = html.match(
				new RegExp(
					`href="${escapedUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}"`,
					"g",
				),
			);
			expect(hrefMatches).toHaveLength(2);
			expect(html).toContain(`>${escapedUrl}</a>`);

			// No script, no external src, no CSS url().
			expect(html.toLowerCase()).not.toContain("<script");
			expect(html).not.toMatch(/\ssrc\s*=/i);
			expect(html).not.toMatch(/url\s*\(/i);
		},
	);

	// PNTC: MAIL-N05
	it("MAIL-N05 escapes hostile HTML in name and appName", () => {
		const hostileName = `<script>alert("x")</script> & 'y'`;
		const hostileApp = `<b>LokaKas</b> & "POS"`;
		for (const build of [resetPasswordEmail, verifyEmailEmail]) {
			const msg = build(hostileApp, "u@example.com", hostileName, URL_RESET);
			const html = msg.html ?? "";
			expect(html).not.toContain("<script>");
			expect(html).not.toContain("<b>LokaKas</b>");
			expect(html).toContain(
				"&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt; &amp; &#39;y&#39;",
			);
			expect(html).toContain(
				"&lt;b&gt;LokaKas&lt;/b&gt; &amp; &quot;POS&quot;",
			);
		}
	});

	// PNTC: MAIL-N06
	it("MAIL-N06 plain text part keeps the working URL for hosts ignoring html", () => {
		const reset = resetPasswordEmail(
			"LokaKas",
			"u@example.com",
			"Sari",
			URL_RESET,
		);
		const verify = verifyEmailEmail(
			"LokaKas",
			"u@example.com",
			"Sari",
			URL_VERIFY,
		);
		expect(reset.text).toContain(URL_RESET);
		expect(verify.text).toContain(URL_VERIFY);
	});
});
