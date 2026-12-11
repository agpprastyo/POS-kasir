export type UserRole = "admin" | "manager" | "cashier";

export interface AuthUser {
	id: string;
	name: string;
	email: string;
	role: UserRole;
	image?: string | null;
}

export interface WorkerEnv extends Env {
	BETTER_AUTH_SECRET: string;
	BETTER_AUTH_URL?: string;
	MIDTRANS_SERVER_KEY?: string;
	MIDTRANS_IS_PRODUCTION?: string;
	TURNSTILE_SECRET?: string;
}

export interface AppEnv {
	Bindings: WorkerEnv;
	Variables: {
		user: AuthUser;
	};
}
