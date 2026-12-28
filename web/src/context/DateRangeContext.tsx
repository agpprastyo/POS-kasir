import {
	createContext,
	type ReactNode,
	useCallback,
	useContext,
	useMemo,
	useState,
} from "react";

const STORAGE_KEY = "lokakas_date_range";

export interface DateRange {
	start: string;
	end: string;
}

interface DateRangeContextValue {
	dateRange: DateRange;
	setStartDate: (start: string) => void;
	setEndDate: (end: string) => void;
	setDateRange: (range: DateRange | ((prev: DateRange) => DateRange)) => void;
}

function getTodayIso(): string {
	return new Date().toLocaleDateString("en-CA", {
		timeZone: "Asia/Jakarta",
	});
}

function readInitialRange(): DateRange {
	const today = getTodayIso();
	try {
		const raw = sessionStorage.getItem(STORAGE_KEY);
		if (!raw) return { start: today, end: today };
		const parsed = JSON.parse(raw) as Partial<DateRange>;
		if (
			typeof parsed.start === "string" &&
			typeof parsed.end === "string" &&
			parsed.start &&
			parsed.end
		) {
			return { start: parsed.start, end: parsed.end };
		}
	} catch {
		// private mode or unavailable sessionStorage
	}
	return { start: today, end: today };
}

function persistRange(range: DateRange): void {
	try {
		sessionStorage.setItem(STORAGE_KEY, JSON.stringify(range));
	} catch {
		// ignore storage quota / private mode errors
	}
}

const DateRangeContext = createContext<DateRangeContextValue | undefined>(
	undefined,
);

export function DateRangeProvider({ children }: { children: ReactNode }) {
	const [dateRange, setDateRangeState] = useState<DateRange>(readInitialRange);

	const setDateRange = useCallback(
		(range: DateRange | ((prev: DateRange) => DateRange)) => {
			setDateRangeState((prev) => {
				const next = typeof range === "function" ? range(prev) : range;
				persistRange(next);
				return next;
			});
		},
		[],
	);

	const setStartDate = useCallback((start: string) => {
		setDateRangeState((prev) => {
			const next = { ...prev, start };
			persistRange(next);
			return next;
		});
	}, []);

	const setEndDate = useCallback((end: string) => {
		setDateRangeState((prev) => {
			const next = { ...prev, end };
			persistRange(next);
			return next;
		});
	}, []);

	const value = useMemo(
		() => ({ dateRange, setStartDate, setEndDate, setDateRange }),
		[dateRange, setStartDate, setEndDate, setDateRange],
	);

	return (
		<DateRangeContext.Provider value={value}>
			{children}
		</DateRangeContext.Provider>
	);
}

export function useDateRange(): DateRangeContextValue {
	const ctx = useContext(DateRangeContext);
	if (!ctx) {
		throw new Error("useDateRange must be used within a DateRangeProvider");
	}
	return ctx;
}
