import CircleCheckIcon from "lucide-react/dist/esm/icons/circle-check";
import Loader2Icon from "lucide-react/dist/esm/icons/loader-circle";
import OctagonXIcon from "lucide-react/dist/esm/icons/octagon-x";
import XIcon from "lucide-react/dist/esm/icons/x";
import { useEffect, useState } from "react";
import {
	subscribeToasts,
	type ToastItem,
	toast,
	toasterMounted,
} from "@/lib/toast";

const Toaster = () => {
	const [items, setItems] = useState<ToastItem[]>([]);

	useEffect(() => {
		const unsubscribe = subscribeToasts(setItems);
		toasterMounted();
		return unsubscribe;
	}, []);

	if (items.length === 0) return null;

	return (
		<section
			aria-label="Notifications"
			className="toaster pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-2"
		>
			{items.map((item) => (
				<div
					key={item.id}
					data-sonner-toast=""
					data-type={item.type}
					role={item.type === "error" ? "alert" : "status"}
					style={item.style}
					className="cn-toast pointer-events-auto flex items-center gap-2.5 rounded-sharp border border-border bg-popover px-3.5 py-2.5 text-sm text-popover-foreground"
				>
					{item.type === "success" && (
						<CircleCheckIcon className="size-4 shrink-0" />
					)}
					{item.type === "error" && (
						<OctagonXIcon className="size-4 shrink-0 text-destructive" />
					)}
					{item.type === "loading" && (
						<Loader2Icon className="size-4 shrink-0 animate-spin" />
					)}
					<div className="min-w-0 flex-1">
						<div>{item.message}</div>
						{item.description && (
							<div className="mt-0.5 text-xs text-muted-foreground">
								{item.description}
							</div>
						)}
					</div>
					{item.action && (
						<button
							type="button"
							onClick={() => {
								item.action?.onClick();
								toast.dismiss(item.id);
							}}
							className="shrink-0 rounded-sharp border border-border px-2 py-1 text-xs font-medium hover:bg-muted"
						>
							{item.action.label}
						</button>
					)}
					<button
						type="button"
						aria-label="Close"
						onClick={() => toast.dismiss(item.id)}
						className="shrink-0 p-0.5 text-muted-foreground hover:text-foreground"
					>
						<XIcon className="size-3.5" />
					</button>
				</div>
			))}
		</section>
	);
};

export { Toaster };
export default Toaster;
