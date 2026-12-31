import { sql } from "drizzle-orm";
import {
	index,
	integer,
	primaryKey,
	real,
	sqliteTable,
	text,
	uniqueIndex,
} from "drizzle-orm/sqlite-core";

const timestamp = () =>
	text("created_at").notNull().default(sql`(datetime('now'))`);

const updatedTimestamp = () =>
	text("updated_at").notNull().default(sql`(datetime('now'))`);

// ponytail: no FK to workspaces(id): D1 remote keeps foreign_keys ON and rejects
// ADD COLUMN ... REFERENCES with a non-NULL default (see 0007); the app enforces it.
const workspaceId = () => text("workspace_id").notNull().default("default");

/** Tenant root (#539). Every domain row belongs to one; migration 0011 seeds `default`. */
// ponytail: slug defaults to '' (ADD COLUMN NOT NULL needs a default); the unique index makes a second workspace without an explicit slug fail.
export const workspaces = sqliteTable(
	"workspaces",
	{
		id: text("id").primaryKey(),
		name: text("name").notNull(),
		slug: text("slug").notNull().default(""),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [uniqueIndex("uq_workspaces_slug").on(table.slug)],
);

/** Custom RBAC roles (#129). `permissions` holds names from the fixed list in `shared/`. */
export const roles = sqliteTable(
	"roles",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		name: text("name").notNull(),
		permissions: text("permissions", { mode: "json" })
			.$type<string[]>()
			.notNull()
			.default([]),
		isSystem: integer("is_system", { mode: "boolean" })
			.notNull()
			.default(false),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_roles_workspace_name").on(table.workspaceId, table.name),
	],
);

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
	roleId: text("role_id")
		.notNull()
		.default("role-cashier")
		.references(() => roles.id),
	isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
	twoFactorEnabled: integer("two_factor_enabled", { mode: "boolean" })
		.notNull()
		.default(false),
	createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
	updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
});

export const twoFactor = sqliteTable(
	"two_factor",
	{
		id: text("id").primaryKey(),
		secret: text("secret").notNull(),
		backupCodes: text("backup_codes").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		verified: integer("verified", { mode: "boolean" }).notNull().default(false),
		failedVerificationCount: integer("failed_verification_count")
			.notNull()
			.default(0),
		lockedUntil: integer("locked_until", { mode: "timestamp_ms" }),
	},
	(table) => [index("idx_two_factor_user_id").on(table.userId)],
);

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
		/** Workspace picked with `POST /workspaces/switch` (#540); null = none chosen yet. */
		activeWorkspaceId: text("active_workspace_id"),
	},
	(table) => [index("idx_session_user_id").on(table.userId)],
);

/**
 * Who belongs to which workspace, with their role there (#540). Triggers from migration 0012 keep
 * the `default` workspace row in sync with `user.role_id`; other workspaces are written explicitly.
 * ponytail: no FK on workspace_id/role_id (see `workspaceId` above and 0007).
 */
export const workspaceMembers = sqliteTable(
	"workspace_members",
	{
		workspaceId: text("workspace_id").notNull(),
		userId: text("user_id")
			.notNull()
			.references(() => user.id, { onDelete: "cascade" }),
		roleId: text("role_id").notNull(),
	},
	(table) => [
		uniqueIndex("uq_workspace_members_ws_user").on(
			table.workspaceId,
			table.userId,
		),
		index("idx_workspace_members_user_id").on(table.userId),
	],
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

export const categories = sqliteTable(
	"categories",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		workspaceId: workspaceId(),
		name: text("name").notNull(),
		description: text("description"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_categories_workspace_name").on(
			table.workspaceId,
			table.name,
		),
	],
);

export const products = sqliteTable(
	"products",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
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
		index("idx_products_ws_deleted_at").on(table.workspaceId, table.deletedAt),
		uniqueIndex("uq_products_ws_barcode").on(table.workspaceId, table.barcode),
		uniqueIndex("uq_products_ws_sku").on(table.workspaceId, table.sku),
	],
);

export const productOptions = sqliteTable(
	"product_options",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		productId: text("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		name: text("name").notNull(),
		additionalPrice: integer("additional_price").notNull().default(0),
		groupName: text("group_name").notNull().default("default"),
		isRequired: integer("is_required").notNull().default(0),
		maxSelect: integer("max_select").notNull().default(1),
		stock: integer("stock"),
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
		workspaceId: workspaceId(),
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

export const paymentMethods = sqliteTable(
	"payment_methods",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		workspaceId: workspaceId(),
		name: text("name").notNull(),
		type: text("type", {
			enum: [
				"cash",
				"qris",
				"qris_static",
				"qris_dynamic",
				"ewallet",
				"edc",
				"manual",
			],
		})
			.notNull()
			.default("manual"),
		config: text("config"),
		sortOrder: integer("sort_order").notNull().default(0),
		isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_payment_methods_workspace_name").on(
			table.workspaceId,
			table.name,
		),
	],
);

export const cancellationReasons = sqliteTable(
	"cancellation_reasons",
	{
		id: integer("id").primaryKey({ autoIncrement: true }),
		workspaceId: workspaceId(),
		reason: text("reason").notNull(),
		description: text("description"),
		isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_cancellation_reasons_workspace_reason").on(
			table.workspaceId,
			table.reason,
		),
	],
);

export const promotions = sqliteTable(
	"promotions",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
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
		targetProductIds: text("target_product_ids"),
		targetCategoryIds: text("target_category_ids"),
		targetCustomerIds: text("target_customer_ids"),
		targetCustomerGroupIds: text("target_customer_group_ids"),
		buyProductId: text("buy_product_id"),
		buyQuantity: integer("buy_quantity"),
		freeProductId: text("free_product_id"),
		freeQuantity: integer("free_quantity"),
		daysOfWeek: text("days_of_week"),
		startTime: text("start_time"),
		endTime: text("end_time"),
		usageLimit: integer("usage_limit"),
		usedCount: integer("used_count").notNull().default(0),
		isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
		deletedAt: text("deleted_at"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [index("idx_promotions_deleted_at").on(table.deletedAt)],
);

export const customers = sqliteTable(
	"customers",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		name: text("name").notNull(),
		phone: text("phone"),
		email: text("email"),
		address: text("address"),
		points: integer("points").notNull().default(0),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_customers_workspace_phone").on(
			table.workspaceId,
			table.phone,
		),
	],
);

export const shifts = sqliteTable(
	"shifts",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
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
		uniqueIndex("uq_shifts_ws_one_open_per_user")
			.on(table.workspaceId, table.userId)
			.where(sql`status = 'open'`),
	],
);

export const cashTransactions = sqliteTable(
	"cash_transactions",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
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
		workspaceId: workspaceId(),
		orderNumber: text("order_number").notNull(),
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
		taxAmount: integer("tax_amount").notNull().default(0),
		serviceChargeAmount: integer("service_charge_amount").notNull().default(0),
		tableNumber: text("table_number"),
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
		index("idx_orders_ws_status_created_at").on(
			table.workspaceId,
			table.status,
			table.createdAt,
		),
		index("idx_orders_shift_id").on(table.shiftId),
		uniqueIndex("uq_orders_workspace_order_number").on(
			table.workspaceId,
			table.orderNumber,
		),
		uniqueIndex("uq_orders_ws_client_order_id")
			.on(table.workspaceId, table.clientOrderId)
			.where(sql`client_order_id IS NOT NULL`),
	],
);

export const orderItems = sqliteTable(
	"order_items",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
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
		note: text("note"),
		kitchenStatus: text("kitchen_status").notNull().default("pending"),
	},
	(table) => [index("idx_order_items_order_id").on(table.orderId)],
);

export const orderItemOptions = sqliteTable(
	"order_item_options",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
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
		workspaceId: workspaceId(),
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
		primaryKey({
			columns: [table.workspaceId, table.userId, table.route, table.key],
		}),
		index("idx_idempotency_keys_ws_created_at").on(table.createdAt),
	],
);

export const settings = sqliteTable(
	"settings",
	{
		workspaceId: workspaceId(),
		key: text("key").notNull(),
		value: text("value").notNull(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [primaryKey({ columns: [table.workspaceId, table.key] })],
);

export const activityLogs = sqliteTable(
	"activity_logs",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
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

export const expenses = sqliteTable(
	"expenses",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		date: text("date").notNull(),
		category: text("category").notNull(),
		amount: integer("amount").notNull(),
		note: text("note"),
		userId: text("user_id")
			.notNull()
			.references(() => user.id),
		shiftId: text("shift_id").references(() => shifts.id),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		index("idx_expenses_workspace_date").on(table.workspaceId, table.date),
	],
);

/** Workspace member invitations (#545). */
export const invitations = sqliteTable(
	"invitations",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		email: text("email").notNull(),
		roleId: text("role_id").notNull(),
		token: text("token").notNull().unique(),
		expiresAt: text("expires_at").notNull(),
		acceptedAt: text("accepted_at"),
		revokedAt: text("revoked_at"),
		createdBy: text("created_by")
			.notNull()
			.references(() => user.id),
		createdAt: timestamp(),
	},
	(table) => [
		index("idx_invitations_workspace_id").on(table.workspaceId),
		index("idx_invitations_email").on(table.email),
	],
);

/** Customer receivables / kasbon (#726). */
export const receivables = sqliteTable(
	"receivables",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		customerId: text("customer_id")
			.notNull()
			.references(() => customers.id),
		orderId: text("order_id").references(() => orders.id),
		totalAmount: integer("total_amount").notNull(),
		paidAmount: integer("paid_amount").notNull().default(0),
		status: text("status", { enum: ["unpaid", "partial", "paid"] })
			.notNull()
			.default("unpaid"),
		dueDate: text("due_date"),
		note: text("note"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		index("idx_receivables_workspace_customer").on(
			table.workspaceId,
			table.customerId,
		),
		index("idx_receivables_workspace_status").on(
			table.workspaceId,
			table.status,
		),
	],
);

/** Payments applied to a receivable / kasbon (#726). */
export const receivablePayments = sqliteTable(
	"receivable_payments",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		receivableId: text("receivable_id")
			.notNull()
			.references(() => receivables.id, { onDelete: "cascade" }),
		amount: integer("amount").notNull(),
		paymentMethod: text("payment_method").notNull().default("cash"),
		shiftId: text("shift_id").references(() => shifts.id),
		userId: text("user_id")
			.notNull()
			.references(() => user.id),
		note: text("note"),
		createdAt: timestamp(),
	},
	(table) => [
		index("idx_receivable_payments_receivable").on(table.receivableId),
		index("idx_receivable_payments_workspace").on(table.workspaceId),
	],
);

/** Vouchers / coupon codes with quota and validity window (#729). */
export const vouchers = sqliteTable(
	"vouchers",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		code: text("code").notNull(),
		description: text("description"),
		discountType: text("discount_type", {
			enum: ["percentage", "fixed"],
		}).notNull(),
		discountValue: integer("discount_value").notNull(),
		maxDiscountAmount: integer("max_discount_amount"),
		minOrderAmount: integer("min_order_amount").notNull().default(0),
		usageLimit: integer("usage_limit"),
		usedCount: integer("used_count").notNull().default(0),
		perCustomerLimit: integer("per_customer_limit"),
		targetCustomerIds: text("target_customer_ids"),
		targetCustomerGroupIds: text("target_customer_group_ids"),
		targetProductIds: text("target_product_ids"),
		targetCategoryIds: text("target_category_ids"),
		startDate: text("start_date"),
		endDate: text("end_date"),
		isActive: integer("is_active", { mode: "boolean" }).notNull().default(true),
		deletedAt: text("deleted_at"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_vouchers_workspace_code").on(table.workspaceId, table.code),
		index("idx_vouchers_deleted_at").on(table.deletedAt),
	],
);

/** Customer groups (e.g. reseller, member) with default discount (#730). */
export const customerGroups = sqliteTable(
	"customer_groups",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		name: text("name").notNull(),
		description: text("description"),
		discountType: text("discount_type", {
			enum: ["percentage", "fixed"],
		})
			.notNull()
			.default("percentage"),
		discountValue: integer("discount_value").notNull().default(0),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_customer_groups_workspace_name").on(
			table.workspaceId,
			table.name,
		),
	],
);

/** Raw ingredients / bahan baku for BOM recipes (#734). */
export const ingredients = sqliteTable(
	"ingredients",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		name: text("name").notNull(),
		unit: text("unit").notNull(),
		stock: real("stock").notNull().default(0),
		costPerUnit: integer("cost_per_unit").notNull().default(0),
		minStock: real("min_stock").notNull().default(0),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_ingredients_workspace_name").on(
			table.workspaceId,
			table.name,
		),
	],
);

/** Bill-of-materials recipe linking a product to its ingredients (#734). */
export const productRecipes = sqliteTable(
	"product_recipes",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		productId: text("product_id")
			.notNull()
			.references(() => products.id, { onDelete: "cascade" }),
		ingredientId: text("ingredient_id")
			.notNull()
			.references(() => ingredients.id, { onDelete: "cascade" }),
		quantity: real("quantity").notNull(),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_product_recipes_product_ingredient").on(
			table.productId,
			table.ingredientId,
		),
	],
);

/** Suppliers / pemasok master data (#735). */
export const suppliers = sqliteTable(
	"suppliers",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		name: text("name").notNull(),
		phone: text("phone"),
		email: text("email"),
		address: text("address"),
		note: text("note"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_suppliers_workspace_name").on(
			table.workspaceId,
			table.name,
		),
	],
);

/** Purchase orders to suppliers (#735). */
export const purchaseOrders = sqliteTable(
	"purchase_orders",
	{
		id: text("id").primaryKey(),
		workspaceId: workspaceId(),
		supplierId: text("supplier_id")
			.notNull()
			.references(() => suppliers.id),
		poNumber: text("po_number").notNull(),
		status: text("status", {
			enum: ["draft", "ordered", "received", "cancelled"],
		})
			.notNull()
			.default("draft"),
		totalAmount: integer("total_amount").notNull().default(0),
		note: text("note"),
		orderedAt: text("ordered_at"),
		receivedAt: text("received_at"),
		createdAt: timestamp(),
		updatedAt: updatedTimestamp(),
	},
	(table) => [
		uniqueIndex("uq_purchase_orders_workspace_number").on(
			table.workspaceId,
			table.poNumber,
		),
		index("idx_purchase_orders_workspace_status").on(
			table.workspaceId,
			table.status,
		),
	],
);
