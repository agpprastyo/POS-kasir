import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";

import en from "./locales/en.json";
import id from "./locales/id.json";

i18n
	.use(LanguageDetector)
	.use(initReactI18next)
	.init({
		resources: {
			en: { translation: en },
			id: { translation: id },
		},
		fallbackLng: "id",
		supportedLngs: ["id", "en"],
		interpolation: {
			escapeValue: false,
		},
		detection: {
			order: ["path", "localStorage", "navigator"],
			lookupFromPathIndex: 0,
			caches: ["localStorage"],
		},
	});

const syncLang = (lng?: string) => {
	if (typeof document !== "undefined")
		document.documentElement.lang = lng?.startsWith("en") ? "en" : "id";
};
syncLang(i18n.language);
i18n.on("languageChanged", syncLang);

export default i18n;
