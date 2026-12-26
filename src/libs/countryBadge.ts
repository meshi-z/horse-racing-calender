import type { CountryCode } from '@/types/race';

const DEFAULT_COUNTRY_BADGE_CLASS =
  'border-slate-500/40 text-slate-700 dark:text-slate-300 bg-slate-50/50 dark:bg-slate-900/40';

const COUNTRY_BADGE_CLASSES: Partial<Record<CountryCode, string>> = {
  FR: 'border-indigo-500/40 text-indigo-700 dark:text-indigo-300 bg-indigo-50/60 dark:bg-indigo-950/40',
  GB: 'border-sky-500/40 text-sky-800 dark:text-sky-300 bg-sky-50/60 dark:bg-sky-950/40',
  US: 'border-blue-600/40 text-blue-800 dark:text-blue-300 bg-blue-50/60 dark:bg-blue-950/40',
  HK: 'border-red-600/40 text-red-800 dark:text-red-300 bg-red-50/60 dark:bg-red-950/40',
  IE: 'border-green-600/40 text-green-800 dark:text-green-300 bg-green-50/60 dark:bg-green-950/40',
  AU: 'border-amber-600/40 text-amber-800 dark:text-amber-300 bg-amber-50/60 dark:bg-amber-950/40',
  AE: 'border-emerald-600/40 text-emerald-800 dark:text-emerald-300 bg-emerald-50/60 dark:bg-emerald-950/40',
  SA: 'border-teal-600/40 text-teal-800 dark:text-teal-300 bg-teal-50/60 dark:bg-teal-950/40',
};

/**
 * 国コードに対応するバッジの配色クラスを返す
 */
export function getCountryBadgeClassName(countryCode?: CountryCode): string {
  return (countryCode && COUNTRY_BADGE_CLASSES[countryCode]) || DEFAULT_COUNTRY_BADGE_CLASS;
}
