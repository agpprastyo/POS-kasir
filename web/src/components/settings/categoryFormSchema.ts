import { categoryCreate } from "@pos-kasir/shared";
import * as z from "zod";

/** Form validator: `name` carries the i18n message only (no stacked zod default). */
export const categoryFormSchema = (msg: { name: string }) =>
	categoryCreate.extend({
		name: z.string().min(1, msg.name),
		description: z.string(),
	});
