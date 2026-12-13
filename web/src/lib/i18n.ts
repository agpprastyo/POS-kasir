import i18n from "i18next";
import { initReactI18next } from "react-i18next";

import en from "./locales/en.json";
import id from "./locales/id.json";

// Inline detector (path -> localStorage -> navigator) replacing
// i18next-browser-languagedetector in the initial chunk.
const pickLng = (v: string | null | undefined) => {
	const s = v?.toLowerCase();
	return s?.startsWith("en") ? "en" : s?.startsWith("id") ? "id" : undefined;
};
const storedLng = () => {
	try {
		return pickLng(localStorage.getItem("i18nextLng"));
	} catch {
		return undefined;
	}
};
const detectLng = (): string | undefined =>
	typeof window === "undefined"
		? undefined
		: (pickLng(location.pathname.split("/")[1]) ??
			storedLng() ??
			pickLng(navigator.language));

i18n.use(initReactI18next).init({
	lng: detectLng(),
	resources: {
		en: { translation: en },
		id: { translation: id },
	},
	fallbackLng: "id",
	supportedLngs: ["id", "en"],
	interpolation: {
		escapeValue: false,
	},
});

const syncLang = (lng?: string) => {
	if (typeof document !== "undefined")
		document.documentElement.lang = lng?.startsWith("en") ? "en" : "id";
};
syncLang(i18n.language);
i18n.on("languageChanged", (lng) => {
	syncLang(lng);
	try {
		localStorage.setItem("i18nextLng", lng.startsWith("en") ? "en" : "id");
	} catch {
		// storage unavailable (private mode); language still applies for the session
	}
});

export default i18n;
