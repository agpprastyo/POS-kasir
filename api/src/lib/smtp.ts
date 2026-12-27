import type { SmtpDnsCheckResponse } from "@lokakas/shared";

// Minimal Workers-compatible SMTP + DNS-over-HTTPS helper (zero extra dependencies).

export interface SmtpConfig {
	host: string;
	port: 465 | 587;
	secure: boolean;
	username: string;
	password: string;
	fromEmail: string;
	fromName?: string;
}

export interface MailMessage {
	to: string;
	subject: string;
	text: string;
	html?: string;
}

const FREE_EMAIL_DOMAINS = new Set([
	"gmail.com",
	"yahoo.com",
	"yahoo.co.id",
	"outlook.com",
	"hotmail.com",
	"live.com",
]);

function stripCrlf(value: string): string {
	return value.replace(/[\r\n]+/g, " ").trim();
}

function dotStuff(body: string): string {
	return body.replace(/\r?\n/g, "\r\n").replace(/(^|\r\n)\./g, "$1..");
}

export function buildMimeMessage(from: string, msg: MailMessage): string {
	const safeFrom = stripCrlf(from);
	const safeTo = stripCrlf(msg.to);
	const safeSubject = stripCrlf(msg.subject);
	const headers = [
		`From: ${safeFrom}`,
		`To: ${safeTo}`,
		`Subject: ${safeSubject}`,
		`Date: ${new Date().toUTCString()}`,
		"MIME-Version: 1.0",
	];

	if (msg.html) {
		const boundary = `lokakas-${crypto.randomUUID().replace(/-/g, "")}`;
		headers.push(`Content-Type: multipart/alternative; boundary="${boundary}"`);
		const parts = [
			`--${boundary}`,
			'Content-Type: text/plain; charset="utf-8"',
			"",
			msg.text,
			`--${boundary}`,
			'Content-Type: text/html; charset="utf-8"',
			"",
			msg.html,
			`--${boundary}--`,
		].join("\r\n");
		return `${headers.join("\r\n")}\r\n\r\n${dotStuff(parts)}`;
	}

	headers.push('Content-Type: text/plain; charset="utf-8"');
	return `${headers.join("\r\n")}\r\n\r\n${dotStuff(msg.text)}`;
}

interface DohAnswer {
	data?: string;
}

async function queryTxt(
	name: string,
	fetchFn: typeof fetch,
): Promise<string[]> {
	const url = `https://cloudflare-dns.com/dns-query?name=${encodeURIComponent(name)}&type=TXT`;
	const res = await fetchFn(url, {
		headers: { accept: "application/dns-json" },
	});
	if (!res.ok) throw new Error(`DoH HTTP ${res.status}`);
	const json = (await res.json()) as { Answer?: DohAnswer[] };
	return (json.Answer ?? [])
		.map((a) => (a.data ?? "").replace(/^"|"$/g, "").replace(/"\s*"/g, ""))
		.filter(Boolean);
}

export async function checkEmailDns(
	fromEmail: string,
	dkimSelector: string | undefined,
	username: string | undefined,
	fetchFn: typeof fetch = fetch,
): Promise<SmtpDnsCheckResponse> {
	const domain = fromEmail.split("@")[1]?.toLowerCase() ?? "";
	const warnings: string[] = [];

	if (FREE_EMAIL_DOMAINS.has(domain)) {
		warnings.push("free_email_domain");
	}
	if (username?.includes("@")) {
		const userDomain = username.split("@")[1]?.toLowerCase() ?? "";
		if (userDomain && domain && userDomain !== domain) {
			warnings.push("from_username_domain_mismatch");
		}
	}

	let spf: SmtpDnsCheckResponse["spf"] = { status: "missing" };
	let dkim: SmtpDnsCheckResponse["dkim"] = { status: "skipped" };
	let dmarc: SmtpDnsCheckResponse["dmarc"] = { status: "missing" };

	if (domain) {
		try {
			const txt = await queryTxt(domain, fetchFn);
			const rec = txt.find((r) => r.toLowerCase().startsWith("v=spf1"));
			spf = rec ? { status: "pass", record: rec } : { status: "missing" };
		} catch {
			spf = { status: "error" };
		}

		try {
			const txt = await queryTxt(`_dmarc.${domain}`, fetchFn);
			const rec = txt.find((r) => r.toLowerCase().startsWith("v=dmarc1"));
			dmarc = rec ? { status: "pass", record: rec } : { status: "missing" };
		} catch {
			dmarc = { status: "error" };
		}

		if (dkimSelector?.trim()) {
			try {
				const txt = await queryTxt(
					`${dkimSelector.trim()}._domainkey.${domain}`,
					fetchFn,
				);
				const rec = txt.find((r) => r.toLowerCase().includes("v=dkim1"));
				dkim = rec ? { status: "pass", record: rec } : { status: "missing" };
			} catch {
				dkim = { status: "error" };
			}
		}
	}

	return { domain, spf, dkim, dmarc, warnings };
}

interface CloudflareSocket {
	readable: ReadableStream<Uint8Array>;
	writable: WritableStream<Uint8Array>;
	startTls?: () => CloudflareSocket;
	close: () => Promise<void>;
}

async function connectSocket(
	host: string,
	port: number,
	secureTransport: "on" | "starttls",
): Promise<CloudflareSocket> {
	const mod = (await import("cloudflare:sockets")) as {
		connect: (
			addr: { hostname: string; port: number },
			opts: { secureTransport: "on" | "starttls"; allowHalfOpen: boolean },
		) => CloudflareSocket;
	};
	return mod.connect(
		{ hostname: host, port },
		{ secureTransport, allowHalfOpen: false },
	);
}

/** Sends an email via SMTP (port 465 TLS or 587 STARTTLS) using cloudflare:sockets. */
export async function sendMail(
	config: SmtpConfig,
	msg: MailMessage,
): Promise<void> {
	const encoder = new TextEncoder();
	const decoder = new TextDecoder();
	let socket = await connectSocket(
		config.host,
		config.port,
		config.secure || config.port === 465 ? "on" : "starttls",
	);

	const openStreams = () => ({
		reader: socket.readable.getReader(),
		writer: socket.writable.getWriter(),
	});

	let { reader, writer } = openStreams();

	const readResponse = async (): Promise<string> => {
		let buf = "";
		while (true) {
			const { value, done } = await reader.read();
			if (done) break;
			buf += decoder.decode(value, { stream: true });
			const lines = buf.split("\r\n");
			const lastComplete =
				lines.length >= 2 ? (lines[lines.length - 2] ?? "") : "";
			if (/^\d{3} /.test(lastComplete)) return buf;
		}
		return buf;
	};

	const sendCmd = async (cmd: string, expectCode: string): Promise<string> => {
		await writer.write(encoder.encode(`${cmd}\r\n`));
		const res = await readResponse();
		if (!res.includes(expectCode)) {
			// Never include password or full AUTH payloads in errors.
			const safeCmd = cmd.startsWith("AUTH") ? "AUTH" : cmd.split(" ")[0];
			throw new Error(`SMTP ${safeCmd} failed: ${res.trim().slice(0, 120)}`);
		}
		return res;
	};

	try {
		await readResponse();
		await sendCmd("EHLO lokakas.local", "250");

		if (!config.secure && config.port === 587 && socket.startTls) {
			await sendCmd("STARTTLS", "220");
			reader.releaseLock();
			writer.releaseLock();
			socket = socket.startTls();
			({ reader, writer } = openStreams());
			await sendCmd("EHLO lokakas.local", "250");
		}

		await sendCmd("AUTH LOGIN", "334");
		await writer.write(encoder.encode(`${btoa(config.username)}\r\n`));
		await readResponse();
		await writer.write(encoder.encode(`${btoa(config.password)}\r\n`));
		const authRes = await readResponse();
		if (!authRes.includes("235")) {
			throw new Error("SMTP authentication failed");
		}

		await sendCmd(`MAIL FROM:<${stripCrlf(config.fromEmail)}>`, "250");
		await sendCmd(`RCPT TO:<${stripCrlf(msg.to)}>`, "250");
		await sendCmd("DATA", "354");

		const fromHeader = config.fromName
			? `${stripCrlf(config.fromName)} <${stripCrlf(config.fromEmail)}>`
			: stripCrlf(config.fromEmail);
		const mime = buildMimeMessage(fromHeader, msg);
		await writer.write(encoder.encode(`${mime}\r\n.\r\n`));
		const dataRes = await readResponse();
		if (!dataRes.includes("250")) {
			throw new Error(`SMTP DATA failed: ${dataRes.trim().slice(0, 120)}`);
		}
		await writer.write(encoder.encode("QUIT\r\n")).catch(() => {});
	} finally {
		reader.releaseLock();
		writer.releaseLock();
		await socket.close().catch(() => {});
	}
}
