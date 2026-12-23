import { and, type Column, eq, type SQL, sql } from "drizzle-orm";
import type { Context } from "hono";
import { createDb } from "../db";
import type { AppEnv } from "../types";

export const DEFAULT_WORKSPACE_ID = "default";

/** Durable Object name for order sync: one room per workspace, so events never cross workspaces. `default` keeps its pre-workspace name so live sockets and a rolling deploy stay in one room. */
export const orderSyncName = (workspaceId: string | undefined) => {
	if (!workspaceId) throw new Error("workspaceId not set on request context");
	return workspaceId === DEFAULT_WORKSPACE_ID
		? "default-store"
		: `order-sync:${workspaceId}`;
};

/**
 * Insertion order (`rowid`) of a table. Adding `workspace_id` to a predicate makes SQLite
 * walk a `(workspace_id, ...)` index, so a list without ORDER BY silently changes order;
 * pass this to `orderBy` to keep the pre-workspace order (integer-id tables can use `id`).
 */
export const byRowid = (table: object) => sql`${table}.rowid`;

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
 * not rewritten: add `workspace_id = ${db.workspaceId}` there. `insert().select()` on a
 * scoped table throws; use `db.insertSelect()` and select `workspace_id` yourself.
 *
 * The workspace comes from `c.get("workspaceId")` (single injection point, set by
 * `requireAuth`: header, then session, then the only membership; #540). Fail closed: a route outside
 * `requireAuth` must `c.set("workspaceId", ...)` itself, else this throws.
 */
export function createWorkspaceDb(c: Context<AppEnv>) {
	return createWorkspaceDbFor(c.env.DB, c.get("workspaceId"));
}

/** Same scoping without a request context (activity log, backup settings, bootstrap). `workspaceId` must be explicit. */
export function createWorkspaceDbFor(
	d1: D1Database,
	workspaceId: string | undefined,
) {
	if (!workspaceId) throw new Error("workspaceId not set on request context");
	const raw = createDb(d1);
	const scopeOf = (table: unknown) => {
		const col = (table as Table).workspaceId;
		return col ? eq(col, workspaceId) : undefined;
	};
	const scoped = <T extends Where>(query: T, table: unknown): T => {
		const scope = scopeOf(table);
		if (!scope) return query;
		const keep = (q: object): object =>
			hook(q, {
				where: (call, [cond]) =>
					keep(call(and(scope, cond as SQL | undefined)) as object),
				// a join returns a new builder: keep the scope on it too
				innerJoin: (call, args) => keep(call(...args) as object),
				leftJoin: (call, args) => keep(call(...args) as object),
				rightJoin: (call, args) => keep(call(...args) as object),
				fullJoin: (call, args) => keep(call(...args) as object),
			});
		return keep(query.where(scope) as object) as T;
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
				select: (call, args) => {
					if ((table as Table).workspaceId)
						throw new Error(
							"insert().select() is unscoped: use db.insertSelect()",
						);
					return call(...args);
				},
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
		/** Unscoped `INSERT ... SELECT`; the query must produce `workspace_id` (= `db.workspaceId`) itself. */
		insertSelect: ((table: Parameters<typeof raw.insert>[0], query: SQL) =>
			raw.insert(table).select(query)) as (
			table: Parameters<typeof raw.insert>[0],
			query: SQL,
		) => ReturnType<ReturnType<typeof raw.insert>["select"]>,
		batch: raw.batch.bind(raw),
	};
}

export type WorkspaceDb = ReturnType<typeof createWorkspaceDb>;
