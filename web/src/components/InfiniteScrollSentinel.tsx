import { Loader2 } from "lucide-react";
import { useEffect, useRef } from "react";

interface InfiniteScrollSentinelProps {
	hasMore: boolean;
	isLoading: boolean;
	onLoadMore: () => void;
}

/**
 * Mobile-only IntersectionObserver sentinel that triggers `onLoadMore`
 * when scrolled into view for true infinite scroll lists.
 */
export function InfiniteScrollSentinel({
	hasMore,
	isLoading,
	onLoadMore,
}: InfiniteScrollSentinelProps) {
	const sentinelRef = useRef<HTMLDivElement | null>(null);

	useEffect(() => {
		const el = sentinelRef.current;
		if (!el || !hasMore || isLoading) return;

		const observer = new IntersectionObserver(
			(entries) => {
				if (entries[0]?.isIntersecting) {
					onLoadMore();
				}
			},
			{ rootMargin: "200px" },
		);

		observer.observe(el);
		return () => observer.disconnect();
	}, [hasMore, isLoading, onLoadMore]);

	if (!hasMore && !isLoading) return null;

	return (
		<div
			ref={sentinelRef}
			className="flex items-center justify-center py-4 md:hidden"
		>
			{isLoading && (
				<Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
			)}
		</div>
	);
}
