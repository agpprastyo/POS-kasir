import { type ClassValue, clsx } from "clsx";
import i18n from "i18next";
import { twMerge } from "tailwind-merge";

export interface Area {
	x: number;
	y: number;
	width: number;
	height: number;
}

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

const isEn = () => i18n.language?.startsWith("en");

export const intlLocale = () => (isEn() ? "en-US" : "id-ID");

export const formatNumber = (n: number) => n.toLocaleString(intlLocale());

// Intl instead of date-fns: keeps ~25 KB gzip out of the initial chunk.
const dateParts = (date: Date | string | number, time: boolean) => {
	const p: Record<string, string> = {};
	for (const x of new Intl.DateTimeFormat(intlLocale(), {
		day: "numeric",
		month: "short",
		year: "numeric",
		...(time && { hour: "2-digit", minute: "2-digit", hourCycle: "h23" }),
	}).formatToParts(new Date(date)))
		p[x.type] = x.value;
	return p;
};

export const formatDate = (date: Date | string | number) => {
	const p = dateParts(date, false);
	return `${p.day} ${p.month} ${p.year}`;
};

export const formatDateTime = (date: Date | string | number) => {
	const p = dateParts(date, true);
	return `${p.day} ${p.month} ${p.year} ${p.hour}:${p.minute}`;
};

export const formatTime = (date: Date | string | number) => {
	const d = new Date(date);
	return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
};

export function readFile(file: File) {
	return new Promise((resolve) => {
		const reader = new FileReader();
		reader.addEventListener("load", () => resolve(reader.result), false);
		reader.readAsDataURL(file);
	});
}

export const createImage = (url: string): Promise<HTMLImageElement> =>
	new Promise((resolve, reject) => {
		const image = new Image();
		image.addEventListener("load", () => resolve(image));
		image.addEventListener("error", (error) => reject(error));
		image.setAttribute("crossOrigin", "anonymous");
		image.src = url;
	});

export async function getCroppedImg(
	imageSrc: string,
	pixelCrop: Area,
): Promise<Blob> {
	const image = await createImage(imageSrc);
	const canvas = document.createElement("canvas");
	const ctx = canvas.getContext("2d");

	if (!ctx) {
		throw new Error("No 2d context");
	}

	canvas.width = pixelCrop.width;
	canvas.height = pixelCrop.height;

	ctx.drawImage(
		image,
		pixelCrop.x,
		pixelCrop.y,
		pixelCrop.width,
		pixelCrop.height,
		0,
		0,
		pixelCrop.width,
		pixelCrop.height,
	);

	return new Promise((resolve, reject) => {
		canvas.toBlob((blob) => {
			if (!blob) {
				reject(new Error("Canvas is empty"));
				return;
			}
			resolve(blob);
		}, "image/jpeg");
	});
}

export const formatRupiah = (number: number) => {
	return new Intl.NumberFormat("id-ID", {
		style: "currency",
		currency: "IDR",
		minimumFractionDigits: 0,
	}).format(number);
};
