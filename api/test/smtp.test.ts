import { describe, expect, it, vi } from "vitest";
import { buildMimeMessage, checkEmailDns, sendMail } from "../src/lib/smtp";

const mockConnect = vi.fn();
vi.mock("cloudflare:sockets", () => ({
	connect: (...args: unknown[]) => mockConnect(...args),
}));

function createMockSocket(responses: string[], withStartTls = false) {
	const encoder = new TextEncoder();
	let idx = 0;
	const written: string[] = [];
	const makeStreams = () => ({
		readable: new ReadableStream<Uint8Array>({
			pull(controller) {
				const next = responses[idx++];
				if (next === undefined) {
					controller.close();
					return;
				}
				controller.enqueue(encoder.encode(`${next}\r\n`));
			},
		}),
		writable: new WritableStream<Uint8Array>({
			write(chunk) {
				written.push(new TextDecoder().decode(chunk));
			},
		}),
	});

	const socket: {
		readable: ReadableStream<Uint8Array>;
		writable: WritableStream<Uint8Array>;
		startTls?: () => typeof socket;
		close: () => Promise<void>;
	} = {
		...makeStreams(),
		close: vi.fn(async () => {}),
	};
	if (withStartTls) {
		socket.startTls = vi.fn(() => ({
			...makeStreams(),
			close: socket.close,
		}));
	}
	return { socket, written };
}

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

	it("returns error status when DoH HTTP fails", async () => {
		const fetchMock = vi.fn(async () => new Response("err", { status: 500 }));
		const res = await checkEmailDns(
			"noreply@example.com",
			"sel1",
			undefined,
			fetchMock as unknown as typeof fetch,
		);
		expect(res.spf.status).toBe("error");
		expect(res.dmarc.status).toBe("error");
		expect(res.dkim.status).toBe("error");
	});

	it("sends mail over TLS (465) and STARTTLS (587)", async () => {
		const tls = createMockSocket([
			"220 ready",
			"250-hello",
			"250 OK",
			"334 VXNlcm5hbWU6",
			"334 UGFzc3dvcmQ6",
			"235 ok",
			"250 ok",
			"250 ok",
			"354 go",
			"250 queued",
		]);
		mockConnect.mockResolvedValueOnce(tls.socket);

		await sendMail(
			{
				host: "smtp.example.com",
				port: 465,
				secure: true,
				username: "u",
				password: "p",
				fromEmail: "noreply@example.com",
				fromName: "Toko",
			},
			{ to: "to@example.com", subject: "Hi", text: "Body" },
		);
		expect(tls.written.join("")).toContain("AUTH LOGIN");
		expect(tls.written.join("")).toContain("From: Toko <noreply@example.com>");
		expect(tls.socket.close).toHaveBeenCalled();

		const startTls = createMockSocket(
			[
				"220 ready",
				"250 OK",
				"220 go tls",
				"250 OK",
				"334 VXNlcm5hbWU6",
				"334 UGFzc3dvcmQ6",
				"235 ok",
				"250 ok",
				"250 ok",
				"354 go",
				"250 queued",
			],
			true,
		);
		mockConnect.mockResolvedValueOnce(startTls.socket);
		await sendMail(
			{
				host: "smtp.example.com",
				port: 587,
				secure: false,
				username: "u",
				password: "p",
				fromEmail: "noreply@example.com",
			},
			{ to: "to@example.com", subject: "Hi", text: "Body" },
		);
		expect(startTls.socket.startTls).toHaveBeenCalled();
	});

	it("redacts AUTH errors and handles authentication/DATA failures", async () => {
		const cmdFail = createMockSocket(["220 ready", "250 OK", "500 nope"]);
		mockConnect.mockResolvedValueOnce(cmdFail.socket);
		await expect(
			sendMail(
				{
					host: "smtp.example.com",
					port: 465,
					secure: true,
					username: "u",
					password: "secret",
					fromEmail: "a@example.com",
				},
				{ to: "b@example.com", subject: "S", text: "B" },
			),
		).rejects.toThrow("SMTP AUTH failed");

		const authFail = createMockSocket([
			"220 ready",
			"250 OK",
			"334 u",
			"334 p",
			"535 bad",
		]);
		mockConnect.mockResolvedValueOnce(authFail.socket);
		await expect(
			sendMail(
				{
					host: "smtp.example.com",
					port: 465,
					secure: true,
					username: "u",
					password: "secret",
					fromEmail: "a@example.com",
				},
				{ to: "b@example.com", subject: "S", text: "B" },
			),
		).rejects.toThrow("SMTP authentication failed");

		const dataFail = createMockSocket([
			"220 ready",
			"250 OK",
			"334 u",
			"334 p",
			"235 ok",
			"250 ok",
			"250 ok",
			"354 go",
			"550 rejected",
		]);
		mockConnect.mockResolvedValueOnce(dataFail.socket);
		await expect(
			sendMail(
				{
					host: "smtp.example.com",
					port: 465,
					secure: true,
					username: "u",
					password: "secret",
					fromEmail: "a@example.com",
				},
				{ to: "b@example.com", subject: "S", text: "B" },
			),
		).rejects.toThrow("SMTP DATA failed");
	});
});
