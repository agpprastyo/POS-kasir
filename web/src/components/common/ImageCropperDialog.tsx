import { Crop as CropIcon } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/components/ui/dialog";
import type { Area } from "@/lib/utils";

interface ImageCropperDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	imageSrc: string | null;
	crop: { x: number; y: number };
	zoom: number;
	setCrop: (crop: { x: number; y: number }) => void;
	setZoom: (zoom: number) => void;
	onCropComplete: (croppedArea: Area, croppedAreaPixels: Area) => void;
	onSave: () => void;
	aspectRatio?: number;
}

const VIEW_SIZE = 240;

export function ImageCropperDialog({
	open,
	onOpenChange,
	imageSrc,
	crop,
	zoom,
	setCrop,
	setZoom,
	onCropComplete,
	onSave,
	aspectRatio = 1,
}: ImageCropperDialogProps) {
	const { t } = useTranslation();
	const [natural, setNatural] = useState<{ w: number; h: number } | null>(null);
	const dragRef = useRef<{
		x: number;
		y: number;
		startX: number;
		startY: number;
	} | null>(null);

	const frameW = aspectRatio >= 1 ? VIEW_SIZE : VIEW_SIZE * aspectRatio;
	const frameH = aspectRatio >= 1 ? VIEW_SIZE / aspectRatio : VIEW_SIZE;

	const emitCrop = useCallback(
		(nat: { w: number; h: number }, c: { x: number; y: number }, z: number) => {
			// Scale image to cover the crop frame at zoom=1, then multiply by zoom.
			const baseScale = Math.max(frameW / nat.w, frameH / nat.h);
			const scale = baseScale * z;
			const dispW = nat.w * scale;
			const dispH = nat.h * scale;
			const maxX = Math.max(0, (dispW - frameW) / 2);
			const maxY = Math.max(0, (dispH - frameH) / 2);
			const cx = Math.max(-maxX, Math.min(maxX, c.x));
			const cy = Math.max(-maxY, Math.min(maxY, c.y));
			const left = (frameW - dispW) / 2 + cx;
			const top = (frameH - dispH) / 2 + cy;
			const px: Area = {
				x: Math.max(0, Math.round(-left / scale)),
				y: Math.max(0, Math.round(-top / scale)),
				width: Math.min(nat.w, Math.round(frameW / scale)),
				height: Math.min(nat.h, Math.round(frameH / scale)),
			};
			onCropComplete(
				{
					x: (px.x / nat.w) * 100,
					y: (px.y / nat.h) * 100,
					width: (px.width / nat.w) * 100,
					height: (px.height / nat.h) * 100,
				},
				px,
			);
		},
		[frameW, frameH, onCropComplete],
	);

	useEffect(() => {
		if (natural && open) emitCrop(natural, crop, zoom);
	}, [natural, open, crop, zoom, emitCrop]);

	const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
		e.currentTarget.setPointerCapture(e.pointerId);
		dragRef.current = {
			x: e.clientX,
			y: e.clientY,
			startX: crop.x,
			startY: crop.y,
		};
	};

	const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
		if (!dragRef.current || !natural) return;
		const baseScale = Math.max(frameW / natural.w, frameH / natural.h);
		const scale = baseScale * zoom;
		const maxX = Math.max(0, (natural.w * scale - frameW) / 2);
		const maxY = Math.max(0, (natural.h * scale - frameH) / 2);
		const nx = dragRef.current.startX + (e.clientX - dragRef.current.x);
		const ny = dragRef.current.startY + (e.clientY - dragRef.current.y);
		setCrop({
			x: Math.max(-maxX, Math.min(maxX, nx)),
			y: Math.max(-maxY, Math.min(maxY, ny)),
		});
	};

	const handlePointerUp = () => {
		dragRef.current = null;
	};

	const baseScale = natural
		? Math.max(frameW / natural.w, frameH / natural.h)
		: 1;
	const scale = baseScale * zoom;

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>{t("common.crop.title")}</DialogTitle>
					<DialogDescription>{t("common.crop.description")}</DialogDescription>
				</DialogHeader>

				<div className="relative flex h-[300px] w-full items-center justify-center overflow-hidden rounded-sharp border bg-muted">
					{imageSrc && (
						<div
							role="img"
							aria-label={t("common.crop.title")}
							className="relative cursor-grab touch-none overflow-hidden border-2 border-primary active:cursor-grabbing"
							style={{ width: frameW, height: frameH }}
							onPointerDown={handlePointerDown}
							onPointerMove={handlePointerMove}
							onPointerUp={handlePointerUp}
							onPointerCancel={handlePointerUp}
						>
							<img
								src={imageSrc}
								alt=""
								draggable={false}
								onLoad={(e) => {
									const img = e.currentTarget;
									setNatural({ w: img.naturalWidth, h: img.naturalHeight });
								}}
								className="pointer-events-none absolute top-1/2 left-1/2 max-w-none select-none"
								style={
									natural
										? {
												width: natural.w * scale,
												height: natural.h * scale,
												transform: `translate(calc(-50% + ${crop.x}px), calc(-50% + ${crop.y}px))`,
											}
										: { width: "100%", height: "100%", objectFit: "cover" }
								}
							/>
						</div>
					)}
				</div>

				<div className="flex items-center space-x-2 pt-2">
					<span className="text-sm text-muted-foreground">
						{t("common.crop.zoom")}
					</span>
					<input
						type="range"
						aria-label={t("common.crop.zoom")}
						value={zoom}
						min={1}
						max={3}
						step={0.1}
						onChange={(e) => setZoom(Number(e.target.value))}
						className="h-11 flex-1 accent-primary"
					/>
				</div>

				<DialogFooter className="sm:justify-between">
					<Button
						variant="secondary"
						onClick={() => onOpenChange(false)}
						type="button"
					>
						{t("common.cancel")}
					</Button>
					<Button onClick={onSave} type="button">
						<CropIcon className="mr-2 h-4 w-4" />
						{t("common.crop.save")}
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}
