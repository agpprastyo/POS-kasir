import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { isForbiddenError } from "@/lib/api/errors";

type ListQuery = {
	isPending: boolean;
	isFetching: boolean;
	error: { message?: string } | null;
};

/** List body: first load shows a loading row, a refetch dims the old rows in place, a failure shows inside this area. */
export function ListArea({
	query,
	children,
}: {
	query: ListQuery;
	children: ReactNode;
}) {
	const { t } = useTranslation();
	if (query.error || query.isPending) {
		return (
			<div
				role={query.error ? "alert" : "status"}
				className="rounded-sharp border bg-card p-6 text-center text-sm text-muted-foreground"
			>
				{query.error
					? t("common.error.load_failed", { message: query.error.message })
					: t("common.loading")}
			</div>
		);
	}
	return (
		<div
			aria-busy={query.isFetching}
			className={query.isFetching ? "opacity-60" : undefined}
		>
			{children}
		</div>
	);
}

/** Route loader helper: await only on first entry; later navigations refetch in place. A failed load shows in ListArea, except 403, which still goes to the friendly forbidden page (router defaultErrorComponent). */
export const prefetchList = (p: Promise<unknown>, cause: string) => {
	if (cause !== "enter") {
		p.catch(() => {});
		return undefined;
	}
	return p.catch((e) => {
		if (isForbiddenError(e)) throw e;
	});
};
