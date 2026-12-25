import type { Shift } from "@pos-kasir/shared";
import type React from "react";
import { createContext, useContext, useState } from "react";
import { useAuth } from "@/context/AuthContext";
import { useGetCurrentShift } from "@/hooks/useShift";
import { useRBAC } from "@/lib/auth/rbac";

interface ShiftContextType {
	shift: Shift | null | undefined;
	isLoading: boolean;
	isShiftOpen: boolean;
	openShiftModalOpen: boolean;
	setOpenShiftModalOpen: (open: boolean) => void;
	closeShiftModalOpen: boolean;
	setCloseShiftModalOpen: (open: boolean) => void;
	refreshShift: () => void;
}

const ShiftContext = createContext<ShiftContextType | undefined>(undefined);

export const ShiftProvider: React.FC<{ children: React.ReactNode }> = ({
	children,
}) => {
	const { isAuthenticated } = useAuth();
	const { canAccessApi } = useRBAC();
	const {
		data: shift,
		isLoading,
		refetch,
	} = useGetCurrentShift({
		enabled: isAuthenticated && canAccessApi("GET", "/shifts/current"),
	});

	const [openShiftModalOpen, setOpenShiftModalOpen] = useState(false);
	const [closeShiftModalOpen, setCloseShiftModalOpen] = useState(false);

	const isShiftOpen = !!shift;

	return (
		<ShiftContext.Provider
			value={{
				shift,
				isLoading,
				isShiftOpen,
				openShiftModalOpen,
				setOpenShiftModalOpen,
				closeShiftModalOpen,
				setCloseShiftModalOpen,
				refreshShift: refetch,
			}}
		>
			{children}
		</ShiftContext.Provider>
	);
};

export const useShiftContext = () => {
	const context = useContext(ShiftContext);
	if (!context) {
		throw new Error("useShiftContext must be used within a ShiftProvider");
	}
	return context;
};
