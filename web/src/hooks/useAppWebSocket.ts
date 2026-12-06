import { useCallback, useEffect, useRef, useState } from "react";
import { buildWsUrl } from "@/lib/ws-url";

const MAX_RECONNECT_ATTEMPTS = 6;

type WebSocketEvent = {
	type: string;
	// biome-ignore lint/suspicious/noExplicitAny: legacy any
	payload: any;
};

export const useAppWebSocket = (onMessage: (event: WebSocketEvent) => void) => {
	const [isConnected, setIsConnected] = useState(false);
	const wsRef = useRef<WebSocket | null>(null);
	const reconnectTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
		null,
	);
	const reconnectCountRef = useRef(0);
	const onMessageRef = useRef(onMessage);
	onMessageRef.current = onMessage;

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
				reconnectCountRef.current = 0; // Reset reconnect count on successful connection
			};

			ws.onmessage = (event) => {
				try {
					const data = JSON.parse(event.data) as WebSocketEvent;
					onMessageRef.current(data);
				} catch (error) {
					console.error("[WebSocket] Error parsing message:", error);
				}
			};

			ws.onclose = () => {
				setIsConnected(false);
				scheduleReconnect();
			};

			ws.onerror = () => {
				ws.close();
			};
		} catch {
			scheduleReconnect();
		}
	}, []);

	const scheduleReconnect = useCallback(() => {
		if (reconnectTimeoutRef.current) {
			clearTimeout(reconnectTimeoutRef.current);
		}

		if (reconnectCountRef.current >= MAX_RECONNECT_ATTEMPTS) {
			console.warn("[WebSocket] Realtime unavailable, giving up reconnecting");
			return;
		}

		// Exponential backoff: 1s, 2s, 4s, 8s, max 30s
		const delay = Math.min(1000 * 2 ** reconnectCountRef.current, 30000);
		reconnectCountRef.current += 1;

		reconnectTimeoutRef.current = setTimeout(() => {
			connect();
		}, delay);
	}, [connect]);

	useEffect(() => {
		connect();

		return () => {
			if (reconnectTimeoutRef.current) {
				clearTimeout(reconnectTimeoutRef.current);
			}
			if (wsRef.current) {
				// Prevent onclose from triggering reconnect during unmount cleanup
				wsRef.current.onclose = null;
				wsRef.current.close();
			}
		};
	}, [connect]);

	return { isConnected };
};
