import { Loader2, Upload, User } from "lucide-react";
import { type ReactNode, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ImageCropperDialog } from "@/components/common/ImageCropperDialog";
import { Alert, AlertDescription } from "@/components/ui/alert.tsx";
import {
	Avatar,
	AvatarFallback,
	AvatarImage,
} from "@/components/ui/avatar.tsx";
import { Button } from "@/components/ui/button.tsx";
import {
	Card,
	CardContent,
	CardDescription,
	CardFooter,
	CardHeader,
	CardTitle,
} from "@/components/ui/card.tsx";
import { useImageCropper } from "@/hooks/use-image-cropper";
import { useUpdateAvatarMutation } from "@/lib/api/query/auth.ts";

export function UpdateAvatarCard({
	currentAvatar,
	username,
}: {
	currentAvatar?: string;
	username?: string;
}) {
	const { t } = useTranslation();
	const [preview, setPreview] = useState<string | null>(null);
	const [selectedFile, setSelectedFile] = useState<File | null>(null);
	const [message, setMessage] = useState<{
		type: "success" | "error";
		text: string;
	} | null>(null);

	const cropper = useImageCropper();
	const fileInputRef = useRef<HTMLInputElement>(null);
	const mutation = useUpdateAvatarMutation();

	const handleCropSuccess = (file: File) => {
		setSelectedFile(file);
		setPreview(URL.createObjectURL(file));
		setMessage(null);
	};

	const handleSave = async () => {
		if (!selectedFile) return;
		try {
			await mutation.mutateAsync(selectedFile);
			setMessage({ type: "success", text: t("account.avatar.success") });
			setPreview(null);
			setSelectedFile(null);
			if (fileInputRef.current) fileInputRef.current.value = "";
		} catch {
			setMessage({ type: "error", text: t("account.avatar.error") });
		}
	};

	return (
		<>
			<Card className="pb-0">
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<User className="h-5 w-5" /> {t("account.avatar.title")}
					</CardTitle>
					<CardDescription>{t("account.avatar.description")}</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col items-center gap-6 sm:flex-row sm:items-center">
					<Avatar className="size-24 shrink-0 border border-hairline">
						{(preview || currentAvatar) && (
							<AvatarImage
								src={preview || currentAvatar}
								alt={username ?? ""}
							/>
						)}
						<AvatarFallback className="bg-panel font-mono text-2xl font-medium text-foreground">
							{username?.slice(0, 2).toUpperCase() ?? "US"}
						</AvatarFallback>
					</Avatar>

					<div className="flex flex-col items-center gap-2 sm:items-start">
						<input
							ref={fileInputRef}
							type="file"
							accept="image/*"
							onChange={cropper.onFileChange}
							className="sr-only"
						/>
						<Button
							type="button"
							variant="outline"
							className="h-11 rounded-none"
							onClick={() => fileInputRef.current?.click()}
						>
							<Upload className="mr-2 h-4 w-4" />
							{t("account.avatar.choose_file")}
						</Button>
						<span className="max-w-xs truncate text-xs text-muted-foreground">
							{selectedFile ? selectedFile.name : t("account.avatar.no_file")}
						</span>
					</div>

					{message &&
						((
							<Alert
								variant={
									(message.type === "error" ? "destructive" : "default") as
										| "default"
										| "destructive"
								}
								className={
									message.type === "success"
										? "border-primary text-primary"
										: ""
								}
							>
								<AlertDescription>{message.text}</AlertDescription>
							</Alert>
						) as ReactNode)}
				</CardContent>
				<CardFooter className="justify-end border-t border-hairline px-6 py-4">
					<Button
						className="h-11 rounded-none"
						onClick={handleSave}
						disabled={!selectedFile || mutation.isPending}
					>
						{mutation.isPending ? (
							<Loader2 className="mr-2 h-4 w-4 animate-spin" />
						) : (
							<Upload className="mr-2 h-4 w-4" />
						)}
						{t("account.avatar.upload_button")}
					</Button>
				</CardFooter>
			</Card>

			<ImageCropperDialog
				open={cropper.isDialogOpen}
				onOpenChange={cropper.setIsDialogOpen}
				imageSrc={cropper.imageSrc}
				crop={cropper.crop}
				zoom={cropper.zoom}
				setCrop={cropper.setCrop}
				setZoom={cropper.setZoom}
				onCropComplete={cropper.onCropComplete}
				onSave={() => cropper.onCropSave(handleCropSuccess)}
				aspectRatio={1}
			/>
		</>
	);
}
