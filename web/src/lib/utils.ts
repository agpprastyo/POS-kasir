import { type ClassValue, clsx } from "clsx";
import { format } from "date-fns/format";
import { enUS } from "date-fns/locale/en-US";
import { id as idID } from "date-fns/locale/id";
import i18n from "i18next";
import type { Area } from "react-easy-crop";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

const isEn = () => i18n.language?.startsWith("en");

export const intlLocale = () => (isEn() ? "en-US" : "id-ID");

export const formatNumber = (n: number) => n.toLocaleString(intlLocale());

export const formatDate = (date: Date | string | number) => {
	return format(new Date(date), "d MMM yyyy", {
		locale: isEn() ? enUS : idID,
	});
};

export const formatDateTime = (date: Date | string | number) => {
	return format(new Date(date), "d MMM yyyy HH:mm", {
		locale: isEn() ? enUS : idID,
	});
};

export const formatTime = (date: Date | string | number) => {
	return format(new Date(date), "HH:mm");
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
