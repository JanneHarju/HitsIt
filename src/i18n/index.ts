import i18n from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import { initReactI18next } from "react-i18next";
import en from "./locales/en";
import fi from "./locales/fi";

export const LANGUAGE_KEY = "hitsIt.lang";

const syncDocument = () => {
  if (typeof document === "undefined") return;
  document.documentElement.lang = i18n.resolvedLanguage ?? "fi";
  document.title = i18n.t("app.title");
};

void i18n
  .use(LanguageDetector)
  .use(initReactI18next)
  .init({
    resources: { fi: { translation: fi }, en: { translation: en } },
    supportedLngs: ["fi", "en"],
    nonExplicitSupportedLngs: true,
    fallbackLng: "en",
    interpolation: { escapeValue: false },
    detection: {
      order: ["localStorage", "navigator"],
      lookupLocalStorage: LANGUAGE_KEY,
      caches: ["localStorage"],
    },
    initAsync: false,
  });

i18n.on("languageChanged", syncDocument);
syncDocument();

export default i18n;
