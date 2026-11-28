import { useTranslation } from 'react-i18next';

export function LanguageSwitch() {
  const { t, i18n } = useTranslation();
  return (
    <div className="language" role="group" aria-label={t('language')}>
      <button type="button" lang="en" aria-label="English" aria-pressed={i18n.language === 'en'} onClick={() => void i18n.changeLanguage('en')}>EN</button>
      <button type="button" lang="ru" aria-label="Русский" aria-pressed={i18n.language === 'ru'} onClick={() => void i18n.changeLanguage('ru')}>RU</button>
    </div>
  );
}
