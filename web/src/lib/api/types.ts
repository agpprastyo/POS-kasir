/** UI order type; the API calls `takeaway` `take_away` (see `toCreateOrderPayload`). */
export type UiOrderType = "dine_in" | "takeaway";

export type UserProfile = {
	avatar?: string;
	created_at?: string;
	deleted_at?: string;
	email?: string;
	id?: string;
	is_active?: boolean;
	/** Role name from the session (can be a custom name). */
	role?: string;
	roleId?: string;
	permissions?: string[];
	updated_at?: string;
	username?: string;
};

export type LoginRequest = { email: string; password: string };

export type LoginResponse = {
	Token?: string;
	expired_at?: string;
	profile?: UserProfile;
	refresh_token?: string;
};

export type UpdatePasswordRequest = {
	new_password: string;
	old_password: string;
};

export type CancelOrderRequest = {
	cancellation_notes?: string;
	cancellation_reason_id: number;
};

export type RefundOrderRequest = { reason: string };

export type UpdateOrderItemRequest = {
	options?: { product_option_id: string }[];
	product_id: string;
	quantity: number;
};

export type MidtransPaymentResponse = {
	actions?: { method?: string; name?: string; url?: string }[];
	expiry_time?: string;
	gross_amount?: string;
	order_id?: string;
	qr_string?: string;
	transaction_id?: string;
};

export type PaymentMethodType = "cash" | "qris" | "manual";

export type PaymentMethodResponse = {
	id?: number;
	name?: string;
	type?: PaymentMethodType;
	isActive?: boolean;
	is_active?: boolean;
	sortOrder?: number;
	config?: string | null;
	createdAt?: string;
	updatedAt?: string;
	created_at?: string;
};

export type CancellationReasonResponse = {
	created_at?: string;
	description?: string;
	id?: number;
	is_active?: boolean;
	reason?: string;
};

/** Error body of the auth endpoints (better-auth): `error` is a string or object. */
export type ApiErrorResponse = { message?: string; error?: unknown };
