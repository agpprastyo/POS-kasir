import { customerFields } from "@pos-kasir/shared";
import * as z from "zod";

/** Form validator: field kosong boleh; `name` dan `email` hanya membawa pesan i18n (tanpa pesan bawaan zod). */
export const customerFormSchema = (msg: { name: string; email: string }) =>
	z.object({
		name: z.string().min(1, msg.name),
		email: z
			.string()
			.refine(
				(v) => v === "" || customerFields.shape.email.safeParse(v).success,
				msg.email,
			),
		phone: z.string(),
		address: z.string(),
	});
