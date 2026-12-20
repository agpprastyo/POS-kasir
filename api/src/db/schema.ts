import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

const timestamp = () =>
	text("created_at").notNull().default(sql`(datetime('now'))`);

const updatedTimestamp = () =>
	text("updated_at").notNull().default(sql`(datetime('now'))`);

/** Custom RBAC roles (#129). `permissions` holds names from the fixed list in `shared/`. */
export const roles = sqliteTable("roles", {
	id: text("id").primaryKey(),
	name: text("name").notNull().unique(),
	permissions: text("permissions", { mode: "json" })
		.$type<string[]>()
		.notNull()
		.default([]),
	isSystem: integer("is_system", { mode: "boolean" }).notNull().default(false),
	createdAt: timestamp(),
	updatedAt: updatedTimestamp(),
});

// Better Auth core tables (with POS role & active status)
// ponytail: `role` (name) is the legacy column kept in sync with `roleId` for the
// stage-1 web client; drop it in stage 2 (#357) once web reads permissions.
// Migration 0007 creates `role_id` without the FK below (D1 remote keeps
// foreign_keys ON, where ADD COLUMN ... REFERENCES with a non-NULL default is
// rejected); the app enforces role existence instead (see 0007_rbac.sql).
export const user = sqliteTable("user", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	email: text("email").notNull().unique(),
	emailVerified: integer("email_verified", { mode: "boolean" })
		.notNull()
		.default(false),
	image: text("image"),
	role: text("role").notNull().default("cashier"),
	roleId: text("role_id")
		.notNull()
		.default("role-cashier")
		.references(() => roles.id),
	isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const session = sqliteTable(
	"session",
	{
		id: text("id").primaryKey(),
		expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
		token: text("token").notNull().unique(),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
		ipAddress: text("ip_address"),
		userAgent: text("user_agent"),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
	},
	(table) => [index("idx_session_user_id").on(table.userId)],
);

export const account = sqliteTable(
	"account",
	{
		id: text("id").primaryKey(),
		accountId: text("account_id").notNull(),
		providerId: text("provider_id").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		accessToken: text("access_token"),
		refreshToken: text("refresh_token"),
		idToken: text("id_token"),
		accessTokenExpiresAt: integer("access_token_expires_at", {
			mode: "timestamp_ms",
		}),
		refreshTokenExpiresAt: integer("refresh_token_expires_at", {
			mode: "timestamp_ms",
		}),
		scope: text("scope"),
		password: text("password"),
		createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
		updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
	},
	(table) => [index("idx_account_user_id").on(table.userId)],
);

export const verification = sqliteTable("verification", {
	id: text("id").primaryKey(),
	identifier: text("identifier").notNull(),
	value: text("value").notNull(),
	expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
	createdAt: integer("created_at", { mode: "timestamp_ms" }),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }),
});

export const categories = sqliteTable("categories", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	name: text("name").notNull().unique(),
	description: text("description"),
	createdAt: timestamp(),
	updatedAt: updatedTimestamp(),
});

export const products = sqliteTable(
	"products",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		categoryId: integer("category_id").references(() => categories.id),
		imageUrl: text("image_url"),
		price: integer("price").notNull(),
		costPrice: integer("cost_price").notNull().default(0),
		stock: integer("stock").notNull().default(0),
		barcode: text("barcode"),
		sku: text("sku"),
		deletedAt: text("deleted_at"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		index("idx_products_deleted_at").on(table.deletedAt),
		uniqueIndex("uq_products_barcode").on(table.barcode),
		uniqueIndex("uq_products_sku").on(table.sku),
	],
);

export const productOptions = sqliteTable(
	"product_options",
	{
		id: text("id").primaryKey(),
		productId: text("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		additionalPrice: integer("additional_price").notNull().default(0),
		imageUrl: text("image_url"),
		deletedAt: text("deleted_at"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		index("idx_product_options_deleted_at").on(table.deletedAt),
		index("idx_product_options_product_id").on(table.productId),
	],
);

export const stockHistory = sqliteTable(
	"stock_history",
	{
		id: text("id").primaryKey(),
		productId: text("product_id")
			.notNull()
			.references(() => products.id),
		userId: text("user_id").references(() => user.id),
		changeAmount: integer("change_amount").notNull(),
		previousStock: integer("previous_stock").notNull(),
		newStock: integer("new_stock").notNull(),
		reason: text("reason").notNull(),
		createdAt: timestamp(),
	},
	(table) => [index("idx_stock_history_product_id").on(table.productId)],
);

export const paymentMethods = sqliteTable("payment_methods", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	name: text("name").notNull().unique(),
	isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
	createdAt: timestamp(),
	updatedAt: updatedTimestamp(),
});

export const cancellationReasons = sqliteTable("cancellation_reasons", {
	id: integer("id").primaryKey({ autoIncrement: true }),
	reason: text("reason").notNull().unique(),
	description: text("description"),
	isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
	createdAt: timestamp(),
	updatedAt: updatedTimestamp(),
});

export const promotions = sqliteTable(
	"promotions",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		description: text("description"),
		discountType: text("discount_type", {
			enum: ["percentage", "fixed"],
		}).notNull(),
		discountValue: integer("discount_value").notNull(),
		maxDiscountAmount: integer("max_discount_amount"),
		minOrderAmount: integer("min_order_amount").notNull().default(0),
		startDate: text("start_date"),
		endDate: text("end_date"),
		isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
		deletedAt: text("deleted_at"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [index("idx_promotions_deleted_at").on(table.deletedAt)],
);

export const customers = sqliteTable("customers", {
	id: text("id").primaryKey(),
	name: text("name").notNull(),
	phone: text("phone").unique(),
	email: text("email"),
	address: text("address"),
	points: integer("points").notNull().default(0),
	createdAt: timestamp(),
	updatedAt: updatedTimestamp(),
});

export const shifts = sqliteTable(
	"shifts",
	{
		id: text("id").primaryKey(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id),
		startTime: text("start_time").notNull().default(sql`(datetime('now'))`),
		endTime: text("end_time"),
		startingCash: integer("starting_cash").notNull().default(0),
		endingCash: integer("ending_cash"),
		expectedCash: integer("expected_cash"),
		status: text("status", { enum: ["open", "closed"] })
			.notNull()
			.default("open"),
		notes: text("notes"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		index("idx_shifts_user_status").on(table.userId, table.status),
		uniqueIndex("uq_shifts_one_open_per_user")
			.on(table.userId)
			.where(sql`status = 'open'`),
	],
);

export const cashTransactions = sqliteTable(
	"cash_transactions",
	{
		id: text("id").primaryKey(),
		shiftId: text("shift_id")
			.notNull()
			.references(() => shifts.id),
		userId: text("user_id")
			.notNull()
			.references(() => user.id),
		amount: integer("amount").notNull(),
		type: text("type", { enum: ["in", "out"] }).notNull(),
		category: text("category").notNull(),
		description: text("description"),
		createdAt: timestamp(),
	},
	(table) => [index("idx_cash_transactions_shift_id").on(table.shiftId)],
);

export const orders = sqliteTable(
	"orders",
	{
		id: text("id").primaryKey(),
		orderNumber: text("order_number").notNull().unique(),
		userId: text("user_id").references(() => user.id),
		customerId: text("customer_id").references(() => customers.id),
		shiftId: text("shift_id").references(() => shifts.id),
		type: text("type", { enum: ["dine_in", "take_away", "delivery"] })
			.notNull()
			.default("dine_in"),
		status: text("status", {
			enum: ["open", "in_progress", "ready", "paid", "cancelled", "refunded"],
		})
			.notNull()
			.default("open"),
		grossTotal: integer("gross_total").notNull().default(0),
		discountAmount: integer("discount_amount").notNull().default(0),
		netTotal: integer("net_total").notNull().default(0),
		appliedPromotionId: text("applied_promotion_id").references(
			() => promotions.id,
		),
		paymentMethodId: integer("payment_method_id").references(
			() => paymentMethods.id,
		),
		cashReceived: integer("cash_received"),
		changeDue: integer("change_due"),
		cancellationReasonId: integer("cancellation_reason_id").references(
			() => cancellationReasons.id,
		),
		cancellationNotes: text("cancellation_notes"),
		clientCreatedAt: text("client_created_at"),
		clientOrderId: text("client_order_id"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		index("idx_orders_status_created_at").on(table.status, table.createdAt),
		index("idx_orders_shift_id").on(table.shiftId),
		uniqueIndex("uq_orders_client_order_id")
			.on(table.clientOrderId)
			.where(sql`client_order_id IS NOT NULL`),
	],
);

export const orderItems = sqliteTable(
	"order_items",
	{
		id: text("id").primaryKey(),
		orderId: text("order_id")
			.notNull()
			.references(() => orders.id, { onDelete: "cascade" }),
		productId: text("product_id")
			.notNull()
			.references(() => products.id),
		productName: text("product_name").notNull(),
		quantity: integer("quantity").notNull().default(1),
		priceAtSale: integer("price_at_sale").notNull(),
		costPriceAtSale: integer("cost_price_at_sale").notNull().default(0),
		subtotal: integer("subtotal").notNull(),
		discountAmount: integer("discount_amount").notNull().default(0),
		netSubtotal: integer("net_subtotal").notNull(),
	},
	(table) => [index("idx_order_items_order_id").on(table.orderId)],
);

export const orderItemOptions = sqliteTable(
	"order_item_options",
	{
		id: text("id").primaryKey(),
		orderItemId: text("order_item_id")
			.notNull()
			.references(() => orderItems.id, { onDelete: "cascade" }),
		productOptionId: text("product_option_id")
			.notNull()
			.references(() => productOptions.id),
		optionName: text("option_name").notNull(),
		priceAtSale: integer("price_at_sale").notNull(),
	},
	(table) => [
		index("idx_order_item_options_order_item_id").on(table.orderItemId),
	],
);

export const idempotencyKeys = sqliteTable(
	"idempotency_keys",
	{
		userId: text("user_id").notNull(),
		route: text("route").notNull(),
		key: text("key").notNull(),
		status: text("status", { enum: ["in_progress", "done"] }).notNull(),
		responseStatus: integer("response_status"),
		responseBody: text("response_body"),
		createdAt: integer("created_at").notNull(),
		// Nullable: rows from before the hardening have neither value.
		claimToken: text("claim_token"),
		requestHash: text("request_hash"),
	},
	(table) => [
		primaryKey({ columns: [table.userId, table.route, table.key] }),
		index("idx_idempotency_keys_created_at").on(table.createdAt),
	],
);

export const settings = sqliteTable("settings", {
	key: text("key").primaryKey(),
	value: text("value").notNull(),
	updatedAt: updatedTimestamp(),
});

export const activityLogs = sqliteTable(
	"activity_logs",
	{
		id: text("id").primaryKey(),
		userId: text("user_id").references(() => user.id),
		actionType: text("action_type").notNull(),
		entityType: text("entity_type").notNull(),
		entityId: text("entity_id").notNull(),
		details: text("details"),
		createdAt: timestamp(),
	},
	(table) => [
		index("idx_activity_logs_entity").on(table.entityType, table.entityId),
		index("idx_activity_logs_created_at").on(table.createdAt),
	],
);
