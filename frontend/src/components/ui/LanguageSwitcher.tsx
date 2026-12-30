import { useTranslation } from "react-i18next";
import type { UiLanguage } from "../../types";

const LANGUAGES: readonly UiLanguage[] = ["EN", "HI", "TE"];

export function LanguageSwitcher({
  onChange,
}: {
  onChange: (lang: UiLanguage) => void;
}) {
  const { i18n } = useTranslation();

  return (
    <div className="lang-switcher" role="group" aria-label="Language switcher">
      {LANGUAGES.map((lang) => (
        <button
          key={lang}
          type="button"
          className={`lang-btn ${i18n.language === lang ? "active" : ""}`}
          aria-pressed={i18n.language === lang}
          onClick={() => onChange(lang)}
        >
          {lang}
        </button>
      ))}
    </div>
  );
}
