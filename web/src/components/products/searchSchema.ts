import { z } from "zod";

/** Search params of `/product`; the detail route carries them so "back" restores the list. */
export const productsSearchSchema = z.object({
	page: z.number().catch(1),
	limit: z.number().min(1).catch(10),
	search: z.string().optional(),
	category: z.number().optional(),
	tab: z.enum(["active", "trash"]).catch("active"),
});
