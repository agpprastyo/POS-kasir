import { userRole } from "@pos-kasir/shared";
import * as z from "zod";

/** Form validator: peran dari shared; teks error hanya pesan i18n (tanpa pesan bawaan zod). Password wajib saat membuat. */
export const userFormSchema = (
	msg: { username: string; email: string; password: string },
	isEdit: boolean,
) =>
	z.object({
		username: z.string().min(1, msg.username),
		email: z.email(msg.email),
		password: isEdit ? z.string() : z.string().min(6, msg.password),
		role: userRole,
	});
