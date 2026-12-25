export interface EmailMessage {
	to: string;
	subject: string;
	text: string;
}

export type SendEmail = (msg: EmailMessage) => Promise<void>;

export function resetPasswordEmail(
	appName: string,
	to: string,
	name: string,
	url: string,
): EmailMessage {
	return {
		to,
		subject: `Atur ulang kata sandi ${appName}`,
		text: `Halo ${name},\n\nKami menerima permintaan untuk mengatur ulang kata sandi akun ${appName} Anda. Buka tautan berikut untuk memilih kata sandi baru:\n\n${url}\n\nTautan berlaku 1 jam. Jika Anda tidak memintanya, abaikan email ini; kata sandi Anda tidak berubah.\n`,
	};
}

export function verifyEmailEmail(
	appName: string,
	to: string,
	name: string,
	url: string,
): EmailMessage {
	return {
		to,
		subject: `Verifikasi email ${appName}`,
		text: `Halo ${name},\n\nBuka tautan berikut untuk memverifikasi alamat email akun ${appName} Anda:\n\n${url}\n\nTautan berlaku 1 jam. Jika Anda tidak merasa mendaftar, abaikan email ini.\n`,
	};
}
