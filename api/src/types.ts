import type { Permission } from "@lokakas/shared";
import type {
	WorkspaceFeatures,
	WorkspaceFeaturesResolver,
} from "./lib/features";

export type { Permission };

export interface AuthUser {
	id: string;
	name: string;
	email: string;
	/** Role row id (`roles.id`); satu user satu role (#129). */
	roleId: string;
	/** Nama role dari tabel `roles` (bisa kustom). Kolom legacy `users.role` sudah dihapus (#357). */
	role: string;
	permissions: Permission[];
	isSuperAdmin: boolean;
	image?: string | null;
}

export interface WorkerEnv extends Env {
	BETTER_AUTH_SECRET: string;
	BETTER_AUTH_URL?: string;
	MIDTRANS_SERVER_KEY?: string;
	MIDTRANS_IS_PRODUCTION?: string;
	TURNSTILE_SECRET?: string;
	/** Web OAuth client ID = `aud` of the Google ID token (#520). Unset = Google sign-in off. No client secret needed for the ID-token path. */
	GOOGLE_CLIENT_ID?: string;
	/** Set to "true" to let new users create their own workspace on first sign-in (#544). Default off. */
	ALLOW_WORKSPACE_SIGNUP?: string;
	/** Encrypts every D1 backup (#132). Missing = backups fail closed. */
	BACKUP_PASSPHRASE?: string;
}

export interface AppEnv {
	Bindings: WorkerEnv;
	Variables: {
		user: AuthUser;
		/** Workspace for this request; `createWorkspaceDb` throws when unset (#529). `requireAuth` sets it (header, session, only membership; #540). */
		workspaceId?: string;
		/** Set by `requireSession` (workspace routes only). */
		auth: { userId: string; sessionId: string };
		/** Set only when `createApp({ featureResolver })` is used. */
		features?: Record<string, boolean>;
		/** Set by `createApp({ workspaceFeatures })`; read by the helpers in `lib/features.ts`. */
		workspaceFeaturesResolver?: WorkspaceFeaturesResolver;
		/** Per-request memo of the resolved `WorkspaceFeatures` (`lib/features.ts`). */
		workspaceFeaturesMemo?: Promise<WorkspaceFeatures>;
		/** Set once a helper ran before `workspaceId` was set (misorder log, `lib/features.ts`). */
		workspaceFeaturesWarned?: boolean;
	};
}
