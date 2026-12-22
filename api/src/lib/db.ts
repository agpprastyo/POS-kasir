import { and, type Column, eq, type SQL } from "drizzle-orm";
import type { Context } from "hono";
import { createDb } from "../db";
import type { AppEnv } from "../types";

export const DEFAULT_WORKSPACE_ID = "default";

type Fn = (...args: unknown[]) => unknown;
type Hooks = Record<string, (call: Fn, args: unknown[]) => unknown>;

/** Wraps a drizzle query builder; `hooks[name]` replaces method `name` (it gets the original call). */
function hook<T extends object>(target: T, hooks: Hooks): T {
	return new Proxy(target, {
		get(t, prop, receiver) {
			const value = Reflect.get(t, prop, receiver);
			const h = typeof prop === "string" ? hooks[prop] : undefined;
			if (!h || typeof value !== "function") return value;
			return (...args: unknown[]) =>
				h((...a) => Reflect.apply(value, receiver, a), args);
		},
	});
}

type Table = { workspaceId?: Column };
type Where = { where(cond: SQL | undefined): unknown };

/**
 * Workspace-scoped drizzle handle (#529). Every select/update/delete on a table with a
 * `workspace_id` column is ANDed with the current workspace (later `.where()` calls cannot
 * drop it), and every `insert().values()` row gets `workspace_id` set. Tables without the
 * column (user, session, account, ...) pass through untouched.
 *
 * Only the table in `from()`/`update()`/`delete()` is scoped; joined tables are matched by
 * id, which is unique across workspaces. Raw `sql` fragments and `insert().select()` are
 * not rewritten: add `workspace_id = ${db.workspaceId}` there.
 *
 * The workspace comes from `c.get("workspaceId")` (single injection point, set by
 * `requireAuth`; session-based selection is #540) and falls back to `default`.
 */
export function createWorkspaceDb(c: Context<AppEnv>) {
	const workspaceId = c.get("workspaceId") ?? DEFAULT_WORKSPACE_ID;
	const raw = createDb(c.env.DB);
	const scopeOf = (table: unknown) => {
		const col = (table as Table).workspaceId;
		return col ? eq(col, workspaceId) : undefined;
	};
	const scoped = <T extends Where>(query: T, table: unknown): T => {
		const scope = scopeOf(table);
		if (!scope) return query;
		return hook(query.where(scope) as T, {
			where: (call, [cond]) => call(and(scope, cond as SQL | undefined)),
		});
	};
	const withWorkspace = (row: unknown) => ({
		...(row as object),
		workspaceId,
	});

	return {
		workspaceId,
		select: ((...args: unknown[]) =>
			hook(Reflect.apply(raw.select, raw, args) as object, {
				from: (call, [table]) => scoped(call(table) as Where, table),
			})) as typeof raw.select,
		insert: ((table: unknown) =>
			hook(Reflect.apply(raw.insert, raw, [table]) as object, {
				values: (call, [rows]) =>
					call(
						!(table as Table).workspaceId
							? rows
							: Array.isArray(rows)
								? rows.map(withWorkspace)
								: withWorkspace(rows),
					),
			})) as typeof raw.insert,
		update: ((table: unknown) =>
			hook(Reflect.apply(raw.update, raw, [table]) as object, {
				set: (call, args) => scoped(call(...args) as Where, table),
			})) as typeof raw.update,
		delete: ((table: unknown) =>
			scoped(
				Reflect.apply(raw.delete, raw, [table]) as Where,
				table,
			)) as typeof raw.delete,
		batch: raw.batch.bind(raw),
	};
}

export type WorkspaceDb = ReturnType<typeof createWorkspaceDb>;
