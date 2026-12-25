// Deep icon imports keep the eager chunk off the 1600-icon barrel (see vite.config.ts `eager`).
declare module "lucide-react/dist/esm/icons/*" {
	const icon: import("lucide-react").LucideIcon;
	export default icon;
}
