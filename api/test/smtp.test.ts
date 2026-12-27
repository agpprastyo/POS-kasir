import { describe, expect, it, vi } from "vitest";
import { buildMimeMessage, checkEmailDns } from "../src/lib/smtp";

describe("smtp helper (#131)", () => {
	it("builds plain text MIME message and strips CRLF from headers", () => {
		const raw = buildMimeMessage("Toko <noreply@example.com>", {
			to: "user@example.com\r\nBcc: evil@example.com",
			subject: "Tes\r\nInjected: 1",
			text: "Halo\n.titik",
		});
		expect(raw).toContain("From: Toko <noreply@example.com>");
		expect(raw).toContain("To: user@example.com Bcc: evil@example.com");
		expect(raw).toContain("Subject: Tes Injected: 1");
		expect(raw).toContain("..titik");
	});

	it("builds multipart/alternative MIME message when html is provided", () => {
		const raw = buildMimeMessage("noreply@example.com", {
			to: "user@example.com",
			subject: "Test HTML",
			text: "Plain body",
			html: "<p>HTML body</p>",
		});
		expect(raw).toContain("multipart/alternative");
		expect(raw).toContain("Plain body");
		expect(raw).toContain("<p>HTML body</p>");
	});

	it("parses SPF, DKIM, and DMARC records via DoH", async () => {
		const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
			const url = String(input);
			let data = "";
			if (url.includes("_dmarc.example.com")) data = '"v=DMARC1; p=none"';
			else if (url.includes("sel1._domainkey.example.com"))
				data = '"v=DKIM1; k=rsa; p=abc"';
			else data = '"v=spf1 include:spf.brevo.com ~all"';
			return new Response(JSON.stringify({ Answer: [{ data }] }), {
				status: 200,
				headers: { "content-type": "application/dns-json" },
			});
		});

		const res = await checkEmailDns(
			"noreply@example.com",
			"sel1",
			"smtp@example.com",
			fetchMock as unknown as typeof fetch,
		);
		expect(res.domain).toBe("example.com");
		expect(res.spf.status).toBe("pass");
		expect(res.dkim.status).toBe("pass");
		expect(res.dmarc.status).toBe("pass");
		expect(res.warnings).toEqual([]);
	});

	it("warns on free email domain and username domain mismatch", async () => {
		const fetchMock = vi.fn(
			async () =>
				new Response(JSON.stringify({ Answer: [] }), {
					status: 200,
					headers: { "content-type": "application/dns-json" },
				}),
		);

		const res = await checkEmailDns(
			"shop@gmail.com",
			undefined,
			"api@other.com",
			fetchMock as unknown as typeof fetch,
		);
		expect(res.spf.status).toBe("missing");
		expect(res.dkim.status).toBe("skipped");
		expect(res.dmarc.status).toBe("missing");
		expect(res.warnings).toContain("free_email_domain");
		expect(res.warnings).toContain("from_username_domain_mismatch");
	});
});
