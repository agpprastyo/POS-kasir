import { z } from "zod";
import { paymentMethodType } from "./paymentMethods";

/** Ekspor/pulihkan data satu workspace (JSON). Instance-wide backup tetap di `backups.ts`. */
export const WORKSPACE_BACKUP_FORMAT = "pos-kasir.workspace-export";
export const WORKSPACE_BACKUP_VERSION = 1;
/** Batas body restore (byte) dan baris (per tabel dan total; ekspor yang melebihinya ditolak 413). */
export const WORKSPACE_RESTORE_MAX_BYTES = 4 * 1024 * 1024;
export const WORKSPACE_RESTORE_MAX_ROWS = 10_000;
/** Kunci `settings` yang ikut: tanpa `backup` (instance) dan kunci rahasia (mis. gateway pembayaran). */
export const WORKSPACE_BACKUP_SETTING_KEYS = ["branding", "printer"] as const;

const id = z.string().min(1).max(64);
const text = z.string().max(2000);
const ts = z.string().min(1).max(40);
const int = z.number().int().min(-1e12).max(1e12);
const bool = z.boolean();
const opt = <T extends z.ZodType>(t: T) => t.nullable().optional();

const category = z.strictObject({
	name: text.min(1),
	description: opt(text),
	createdAt: ts,
	updatedAt: ts,
});
const paymentMethod = z.strictObject({
	name: text.min(1),
	type: paymentMethodType.optional(),
	isActive: bool,
	config: opt(text),
	sortOrder: int.min(0).optional(),
	createdAt: ts,
	updatedAt: ts,
});
const cancellationReason = z.strictObject({
	reason: text.min(1),
	description: opt(text),
	isActive: bool,
	createdAt: ts,
	updatedAt: ts,
});
const promotion = z.strictObject({
	id,
	name: text.min(1),
	description: opt(text),
	discountType: z.enum(["percentage", "fixed"]),
	discountValue: int,
	maxDiscountAmount: opt(int),
	minOrderAmount: int,
	startDate: opt(ts),
	endDate: opt(ts),
	isActive: bool,
	deletedAt: opt(ts),
	createdAt: ts,
	updatedAt: ts,
});
const customer = z.strictObject({
	id,
	name: text.min(1),
	phone: opt(text),
	email: opt(text),
	address: opt(text),
	points: int,
	createdAt: ts,
	updatedAt: ts,
});
const product = z.strictObject({
	id,
	name: text.min(1),
	categoryName: opt(text),
	imageUrl: opt(text),
	price: int.min(0),
	costPrice: int.min(0),
	stock: int.min(0),
	barcode: opt(text),
	sku: opt(text),
	deletedAt: opt(ts),
	createdAt: ts,
	updatedAt: ts,
});
const productOption = z.strictObject({
	id,
	productId: id,
	name: text.min(1),
	additionalPrice: int,
	groupName: text.default("default"),
	isRequired: int.default(0),
	maxSelect: int.default(1),
	stock: opt(int),
	imageUrl: opt(text),
	deletedAt: opt(ts),
	createdAt: ts,
	updatedAt: ts,
});
const stockHistory = z.strictObject({
	id,
	productId: id,
	userId: opt(id),
	changeAmount: int,
	previousStock: int,
	newStock: int,
	reason: text,
	createdAt: ts,
});
const shift = z.strictObject({
	id,
	userId: id,
	startTime: ts,
	endTime: opt(ts),
	startingCash: int,
	endingCash: opt(int),
	expectedCash: opt(int),
	status: z.enum(["open", "closed"]),
	notes: opt(text),
	createdAt: ts,
	updatedAt: ts,
});
const cashTransaction = z.strictObject({
	id,
	shiftId: id,
	userId: id,
	amount: int,
	type: z.enum(["in", "out"]),
	category: text,
	description: opt(text),
	createdAt: ts,
});
const order = z.strictObject({
	id,
	orderNumber: text.min(1),
	userId: opt(id),
	customerId: opt(id),
	shiftId: opt(id),
	type: z.enum(["dine_in", "take_away", "delivery"]),
	status: z.enum([
		"open",
		"in_progress",
		"ready",
		"paid",
		"cancelled",
		"refunded",
	]),
	grossTotal: int.min(0),
	discountAmount: int.min(0),
	taxAmount: opt(int.min(0)),
	serviceChargeAmount: opt(int.min(0)),
	tableNumber: opt(z.string()),
	netTotal: int.min(0),
	appliedPromotionId: opt(id),
	paymentMethodName: opt(text),
	cashReceived: opt(int),
	changeDue: opt(int),
	cancellationReason: opt(text),
	cancellationNotes: opt(text),
	clientCreatedAt: opt(ts),
	clientOrderId: opt(text),
	createdAt: ts,
	updatedAt: ts,
});
const orderItem = z.strictObject({
	id,
	orderId: id,
	productId: id,
	productName: text,
	quantity: int.min(0),
	priceAtSale: int.min(0),
	costPriceAtSale: int.min(0),
	subtotal: int.min(0),
	discountAmount: int.min(0),
	netSubtotal: int.min(0),
	note: opt(text),
	kitchenStatus: text.default("pending"),
});
const orderItemOption = z.strictObject({
	id,
	orderItemId: id,
	productOptionId: id,
	optionName: text,
	priceAtSale: int,
});
const setting = z.strictObject({
	key: z.enum(WORKSPACE_BACKUP_SETTING_KEYS),
	value: z
		.string()
		.max(20_000)
		.refine((v) => {
			try {
				JSON.parse(v);
				return true;
			} catch {
				return false;
			}
		}, "value must be JSON"),
	updatedAt: ts,
});

const rows = <T extends z.ZodType>(t: T) =>
	z.array(t).max(WORKSPACE_RESTORE_MAX_ROWS);

export const workspaceBackupData = z.strictObject({
	categories: rows(category),
	paymentMethods: rows(paymentMethod),
	cancellationReasons: rows(cancellationReason),
	promotions: rows(promotion),
	customers: rows(customer),
	products: rows(product),
	productOptions: rows(productOption),
	stockHistory: rows(stockHistory),
	shifts: rows(shift),
	cashTransactions: rows(cashTransaction),
	orders: rows(order),
	orderItems: rows(orderItem),
	orderItemOptions: rows(orderItemOption),
	settings: rows(setting),
});
export type WorkspaceBackupData = z.infer<typeof workspaceBackupData>;

export const workspaceBackupFile = z.strictObject({
	format: z.literal(WORKSPACE_BACKUP_FORMAT),
	version: z.literal(WORKSPACE_BACKUP_VERSION),
	exportedAt: ts,
	data: workspaceBackupData,
});
export type WorkspaceBackupFile = z.infer<typeof workspaceBackupFile>;

/** Hasil restore: jumlah baris per tabel. */
export type WorkspaceRestoreResult = Record<keyof WorkspaceBackupData, number>;
