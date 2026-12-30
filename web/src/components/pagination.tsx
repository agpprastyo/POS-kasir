import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button.tsx";
import type { Pagination } from "@/lib/api/adapters";

interface NewPaginationProps {
	pagination: Partial<Pagination> | undefined;
	onClickPrev: () => void;
	onClickNext: () => void;
	onLoadMore?: () => void;
	isLoadingMore?: boolean;
}

export function NewPagination({
	pagination,
	onClickPrev,
	onClickNext,
	onLoadMore,
	isLoadingMore = false,
}: NewPaginationProps) {
	const { t } = useTranslation();

	const currentPage = pagination?.current_page || 1;
	const totalPage = pagination?.total_page || 1;

	if (!pagination || totalPage <= 1) {
		return null;
	}

	const isFirstPage = currentPage <= 1;
	const isLastPage = currentPage >= totalPage;

	return (
		<>
			<div className="flex flex-col gap-2 md:hidden">
				<div className="text-center font-mono text-xs text-muted-foreground tabular-nums">
					{t("pagination.page_info", {
						current: currentPage,
						total: totalPage,
					})}
				</div>
				<div className="grid grid-cols-1 gap-2">
					{!isLastPage && (
						<Button
							variant="outline"
							className="h-11 w-full"
							onClick={onLoadMore ?? onClickNext}
							disabled={isLoadingMore}
						>
							{t("pagination.load_more")}
						</Button>
					)}
					{!isFirstPage && (
						<Button
							variant="ghost"
							className="h-11 w-full"
							onClick={onClickPrev}
							disabled={isLoadingMore}
						>
							{t("pagination.previous")}
						</Button>
					)}
				</div>
			</div>

			<div className="hidden items-center justify-end gap-2 md:flex">
				<div className="font-mono text-sm text-muted-foreground tabular-nums">
					{t("pagination.page_info", {
						current: currentPage,
						total: totalPage,
					})}
				</div>
				<Button
					variant="outline"
					size="sm"
					onClick={onClickPrev}
					disabled={isFirstPage}
				>
					{t("pagination.previous")}
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={onClickNext}
					disabled={isLastPage}
				>
					{t("pagination.next")}
				</Button>
			</div>
		</>
	);
}
