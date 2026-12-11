import { productFields } from "@pos-kasir/shared";
import * as z from "zod";

/** Form validator: shared numeric rules; `name` and `categoryIds` carry i18n messages only (no stacked zod default). */
export const productFormSchema = (msg: { name: string; category: string }) =>
	productFields.omit({ categoryId: true, name: true }).extend({
		name: z.string().min(1, msg.name),
		categoryIds: z.array(z.number()).min(1, msg.category),
	});
