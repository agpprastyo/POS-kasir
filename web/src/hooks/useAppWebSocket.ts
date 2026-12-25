import { useCallback, useEffect, useRef, useState } from "react";
import { buildWsUrl } from "@/lib/ws-url";

export const MAX_RECONNECT_ATTEMPTS = 6;
export const STABLE_CONNECTION_MS = 5000;
// Policy violation / app-defined unauthorized codes: retrying cannot help.
const AUTH_CLOSE_CODES = [1008, 4401, 4403];

type WebSocketEvent = {
	type: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	payload: any;
};

export const useAppWebSocket = (
	onMessage: (event: WebSocketEvent) => void,
	enabled = true,
) => {
	const [isConnected, setIsConnected] = useState(false);
	const wsRef = useRef<WebSocket | null>(null);
	const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);
	const stableTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const reconnectCountRef = useRef(0);
	const onMessageRef = useRef(onMessage);
	onMessageRef.current = onMessage;

	const connectRef = useRef<() => void>(() => {});

	const scheduleReconnect = useCallback(() => {
		if (reconnectTimeoutRef.current) {
			clearTimeout(reconnectTimeoutRef.current);
		}

		if (reconnectCountRef.current >= MAX_RECONNECT_ATTEMPTS) {
			console.warn("[WebSocket] Realtime unavailable, giving up reconnecting");
			return;
		}

		// Exponential backoff: 1s, 2s, 4s, 8s, 16s, 30s
		const delay = Math.min(1000 * 2 ** reconnectCountRef.current, 30000);
		reconnectCountRef.current += 1;

		reconnectTimeoutRef.current = setTimeout(() => connectRef.current(), delay);
	}, []);

	const connect = useCallback(() => {
		try {
			const wsUrl = buildWsUrl(
				import.meta.env.VITE_API_BASE as string | undefined,
				window.location.origin,
			);
			const ws = new WebSocket(wsUrl);
			wsRef.current = ws;

			ws.onopen = () => {
				setIsConnected(true);
				// Reset backoff only once the connection proves stable, so a server
				// that accepts then immediately closes cannot cause an endless loop.
				stableTimeoutRef.current = setTimeout(() => {
					reconnectCountRef.current = 0;
				}, STABLE_CONNECTION_MS);
			};

			ws.onmessage = (event) => {
				try {
					const data = JSON.parse(event.data) as WebSocketEvent;
					onMessageRef.current(data);
				} catch (error) {
					console.error("[WebSocket] Error parsing message:", error);
				}
			};

			ws.onclose = (event) => {
				setIsConnected(false);
				if (stableTimeoutRef.current) clearTimeout(stableTimeoutRef.current);
				if (AUTH_CLOSE_CODES.includes(event.code)) return;
				scheduleReconnect();
			};

			ws.onerror = () => {
				ws.close();
			};
		} catch {
			scheduleReconnect();
		}
	}, [scheduleReconnect]);
	connectRef.current = connect;

	useEffect(() => {
		if (!enabled) return;
		connect();

		return () => {
			if (reconnectTimeoutRef.current) {
				clearTimeout(reconnectTimeoutRef.current);
			}
			if (stableTimeoutRef.current) {
				clearTimeout(stableTimeoutRef.current);
			}
			if (wsRef.current) {
				// Prevent onclose from triggering reconnect during unmount cleanup
				wsRef.current.onclose = null;
				wsRef.current.close();
			}
		};
	}, [connect, enabled]);

	return { isConnected };
};
