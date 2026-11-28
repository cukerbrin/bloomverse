import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

export function Brand() {
  const { t } = useTranslation();
  return (
    <Link className="brand" to="/" aria-label={t('backHome')}>
      <span className="brand-mark"><svg viewBox="0 0 42 44" aria-hidden="true" focusable="false"><path d="M7 37h28V22C35 12 29 6 21 6S7 12 7 22v15Z" fill="none" stroke="currentColor" strokeWidth="1.4"/><path d="M21 34V16m0 13c-8-1-11-5-10-10 6 0 9 4 10 10Zm0-4c1-7 4-9 10-11 1 5-2 9-10 11Z" fill="currentColor" stroke="currentColor" strokeWidth="1.2" strokeLinejoin="round"/><circle cx="21" cy="11" r="1.35" fill="currentColor"/></svg></span>
      <span>BLOOMVERSE</span>
    </Link>
  );
}
