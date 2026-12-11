import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";

const SCRIPT_SRC =
	"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
	render: (
		el: HTMLElement,
		opts: {
			sitekey: string;
			language: string;
			callback: (token: string) => void;
			"expired-callback": () => void;
			"error-callback": () => void;
		},
	) => string;
	reset: (id: string) => void;
	remove: (id: string) => void;
};

declare global {
	interface Window {
		turnstile?: Turnstile;
	}
}

let loading: Promise<Turnstile> | undefined;

function loadTurnstile(): Promise<Turnstile> {
	loading ??= new Promise((resolve, reject) => {
		const s = document.createElement("script");
		s.src = SCRIPT_SRC;
		s.async = true;
		s.onload = () =>
			window.turnstile
				? resolve(window.turnstile)
				: reject(new Error("turnstile missing"));
		s.onerror = () => {
			loading = undefined;
			s.remove();
			reject(new Error("turnstile script failed"));
		};
		document.head.appendChild(s);
	});
	return loading;
}

interface TurnstileWidgetProps {
	siteKey: string;
	onToken: (token: string | null) => void;
	/** Bump to reset the widget (token is single use). */
	resetKey: number;
}

export function TurnstileWidget({
	siteKey,
	onToken,
	resetKey,
}: TurnstileWidgetProps) {
	const { t, i18n } = useTranslation();
	const box = useRef<HTMLDivElement>(null);
	const widgetId = useRef<string | null>(null);
	const onTokenRef = useRef(onToken);
	onTokenRef.current = onToken;
	const [status, setStatus] = useState<"waiting" | "ok" | "error">("waiting");
	const [attempt, setAttempt] = useState(0);
	const language = i18n.language?.startsWith("en") ? "en" : "id";

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt re-renders the widget (retry)
	useEffect(() => {
		let gone = false;
		const fail = () => {
			setStatus("error");
			onTokenRef.current(null);
		};
		setStatus("waiting");
		loadTurnstile()
			.then((ts) => {
				if (gone || !box.current) return;
				widgetId.current = ts.render(box.current, {
					sitekey: siteKey,
					language,
					callback: (token) => {
						setStatus("ok");
						onTokenRef.current(token);
					},
					"expired-callback": () => {
						setStatus("waiting");
						onTokenRef.current(null);
					},
					"error-callback": fail,
				});
			})
			.catch(() => {
				if (!gone) fail();
			});
		return () => {
			gone = true;
			if (widgetId.current) window.turnstile?.remove(widgetId.current);
			widgetId.current = null;
		};
	}, [siteKey, language, attempt]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: resetKey is the trigger
	useEffect(() => {
		if (!widgetId.current) return;
		setStatus("waiting");
		onTokenRef.current(null);
		window.turnstile?.reset(widgetId.current);
	}, [resetKey]);

	return (
		<div role="group" aria-label={t("auth.turnstile_label")}>
			<div ref={box} data-testid="turnstile" className="flex justify-center" />
			{status === "waiting" && (
				<p role="status" className="text-center text-sm text-muted-foreground">
					{t("auth.turnstile_waiting")}
				</p>
			)}
			{status === "error" && (
				<div role="alert" className="space-y-2 text-center text-sm">
					<p className="text-destructive">{t("auth.turnstile_load_failed")}</p>
					<Button
						type="button"
						variant="outline"
						size="sm"
						onClick={() => setAttempt((a) => a + 1)}
					>
						{t("auth.turnstile_retry")}
					</Button>
				</div>
			)}
		</div>
	);
}
