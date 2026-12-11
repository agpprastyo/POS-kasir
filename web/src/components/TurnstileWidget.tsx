import { useEffect, useRef } from "react";

const SCRIPT_SRC =
	"https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

type Turnstile = {
	render: (
		el: HTMLElement,
		opts: {
			sitekey: string;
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
	const box = useRef<HTMLDivElement>(null);
	const widgetId = useRef<string | null>(null);
	const onTokenRef = useRef(onToken);
	onTokenRef.current = onToken;

	useEffect(() => {
		let gone = false;
		loadTurnstile()
			.then((ts) => {
				if (gone || !box.current) return;
				widgetId.current = ts.render(box.current, {
					sitekey: siteKey,
					callback: (token) => onTokenRef.current(token),
					"expired-callback": () => onTokenRef.current(null),
					"error-callback": () => onTokenRef.current(null),
				});
			})
			.catch(() => onTokenRef.current(null));
		return () => {
			gone = true;
			if (widgetId.current) window.turnstile?.remove(widgetId.current);
			widgetId.current = null;
		};
	}, [siteKey]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: resetKey is the trigger
	useEffect(() => {
		if (!widgetId.current) return;
		onTokenRef.current(null);
		window.turnstile?.reset(widgetId.current);
	}, [resetKey]);

	return (
		<div ref={box} data-testid="turnstile" className="flex justify-center" />
	);
}
