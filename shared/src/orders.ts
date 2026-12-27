import { z } from "zod";

export const orderType = z.enum(["dine_in", "take_away", "delivery"]);
export type OrderType = z.infer<typeof orderType>;

export const orderStatus = z.enum([
	"open",
	"in_progress",
	"ready",
	"paid",
	"cancelled",
	"refunded",
]);
export type OrderStatus = z.infer<typeof orderStatus>;

/** Body `POST /orders`. */
export const orderCreate = z.object({
	type: orderType.default("dine_in"),
	customerId: z.string().optional(),
	items: z
		.array(
			z.object({
				productId: z.string(),
				quantity: z.number().int().positive(),
				optionIds: z.array(z.string()).optional(),
				/** Optional per-line note (e.g. "no sugar"). Trimmed; whitespace-only stored as null. */
				note: z.string().trim().max(200).optional(),
			}),
		)
		.min(1),
	/** Offline: waktu transaksi asli (ISO 8601). Server tolak > now + 5 menit atau > 24 jam lalu. */
	clientCreatedAt: z.iso.datetime({ offset: true }).optional(),
	/** Offline: ID order dari klien; dikirim ulang = order yang sama. */
	clientOrderId: z.string().min(1).max(100).optional(),
});

/** Body `POST /orders/:id/update-status`. */
export const orderUpdateStatus = z.object({ status: orderStatus });

/** Body `POST /orders/:id/apply-promotion`; `null` removes the promotion. */
export const orderApplyPromotion = z.object({
	promotionId: z.string().min(1).nullable(),
});

/** Body `POST /orders/:id/pay/manual`. */
export const payManual = z.object({
	paymentMethodId: z.number().int().positive().optional(),
	cashReceived: z.number().int().nonnegative().optional(),
});

/** Body `POST /orders/:id/cancel`. Both fields optional; the route also requires the reason to be active. */
export const orderCancel = z.object({
	cancellationReasonId: z.number().int().positive().optional(),
	cancellationNotes: z.string().max(500).optional(),
});

/** Body of the unauthenticated Midtrans webhook (`POST /orders/midtrans-notification`). */
export const midtransNotification = z.object({
	order_id: z.string().min(1),
	status_code: z.string().min(1),
	gross_amount: z.string().min(1),
	signature_key: z.string().min(1),
	transaction_status: z.string().min(1),
	fraud_status: z.string().optional(),
});

/** Data of `POST /orders/:id/pay/midtrans` (Midtrans Snap reply). */
export const midtransSnap = z.object({
	token: z.string(),
	redirect_url: z.string(),
});

/** Baris di respons `GET/POST /orders...` (kolom tabel `orders`). */
export const order = z.object({
	id: z.string(),
	orderNumber: z.string(),
	userId: z.string().nullable(),
	customerId: z.string().nullable(),
	shiftId: z.string().nullable(),
	type: orderType,
	status: orderStatus,
	grossTotal: z.number().int(),
	discountAmount: z.number().int(),
	netTotal: z.number().int(),
	appliedPromotionId: z.string().nullable(),
	paymentMethodId: z.number().int().nullable(),
	cashReceived: z.number().int().nullable(),
	changeDue: z.number().int().nullable(),
	cancellationReasonId: z.number().int().nullable(),
	cancellationNotes: z.string().nullable(),
	clientCreatedAt: z.string().nullable().optional(),
	clientOrderId: z.string().nullable().optional(),
	createdAt: z.string(),
	updatedAt: z.string(),
});

/** Baris item order (kolom tabel `order_items`). */
export const orderItem = z.object({
	id: z.string(),
	orderId: z.string(),
	productId: z.string(),
	productName: z.string(),
	quantity: z.number().int(),
	priceAtSale: z.number().int(),
	costPriceAtSale: z.number().int(),
	subtotal: z.number().int(),
	discountAmount: z.number().int(),
	netSubtotal: z.number().int(),
	note: z.string().nullable().optional(),
});

/** Respons `GET /orders/:id`, `POST /orders`, `POST /orders/:id/apply-promotion`. */
export const orderWithItems = order.extend({ items: z.array(orderItem) });

export type Order = z.infer<typeof order>;
export type OrderItem = z.infer<typeof orderItem>;
export type OrderWithItems = z.infer<typeof orderWithItems>;
export type OrderCreate = z.input<typeof orderCreate>;
export type OrderUpdateStatus = z.infer<typeof orderUpdateStatus>;
export type OrderApplyPromotion = z.infer<typeof orderApplyPromotion>;
export type OrderCancel = z.infer<typeof orderCancel>;
export type PayManual = z.infer<typeof payManual>;
export type MidtransNotification = z.infer<typeof midtransNotification>;
export type MidtransSnap = z.infer<typeof midtransSnap>;
