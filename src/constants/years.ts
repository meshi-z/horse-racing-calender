export const AVAILABLE_YEARS = [2026, 2027] as const;

export type AvailableYear = (typeof AVAILABLE_YEARS)[number];

export const DEFAULT_YEAR: AvailableYear = 2026;

const rawBaseUrl = typeof import.meta !== 'undefined' && import.meta.env?.BASE_URL ? import.meta.env.BASE_URL : '/';
export const BASE_URL = rawBaseUrl.endsWith('/') ? rawBaseUrl : `${rawBaseUrl}/`;
export const DEFAULT_DATA_URL = `${BASE_URL}data/races.json`;

/**
 * 指定年度の Sharding JSON ファイル URL を生成
 */
export function getYearDataUrl(year: number, customBaseUrl?: string): string {
  const base = customBaseUrl ?? BASE_URL;
  const norm = base.endsWith('/') ? base : `${base}/`;
  return `${norm}data/races-${year}.json`;
}

/**
 * 指定された年がサポートされている利用可能年度かを判定するタイプガード
 */
export function isAvailableYear(year: number): year is AvailableYear {
  return AVAILABLE_YEARS.includes(year as AvailableYear);
}

/**
 * 実行環境がスタンドアロン（PWA / ホーム画面アプリ起動中）かどうかを判定
 */
export function checkIsStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  const isMatchMediaStandalone = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const isNavigatorStandalone = Boolean(
    (window.navigator as Navigator & { standalone?: boolean })?.standalone
  );
  return isMatchMediaStandalone || isNavigatorStandalone;
}

/**
 * システム日時に対応するサポート年度を解決する（範囲外の場合は DEFAULT_YEAR）
 */
export function resolveSystemYear(currentDate: Date = new Date()): AvailableYear {
  const currentSystemYear = currentDate.getFullYear();
  return isAvailableYear(currentSystemYear) ? currentSystemYear : DEFAULT_YEAR;
}

/**
 * 初回アクセス時の年度判定ロジック
 * 1. スタンドアロン（PWA / ホーム画面アプリ）起動時は ?year= を無視しシステム現在年を採用
 * 2. 通常ブラウザでは URLクエリパラメータ（?year=YYYY）があれば最優先（利用可能年度に含まれる場合）
 * 3. なければ現在日時（システム日時）と AVAILABLE_YEARS を照合（範囲外なら DEFAULT_YEAR）
 */
export function resolveInitialYear(
  searchQuery?: string,
  currentDate: Date = new Date(),
  isStandalone: boolean = checkIsStandalone()
): AvailableYear {
  if (!isStandalone && typeof searchQuery === 'string') {
    const params = new URLSearchParams(searchQuery);
    const yearParam = params.get('year');
    if (yearParam) {
      const parsed = parseInt(yearParam, 10);
      if (isAvailableYear(parsed)) {
        return parsed;
      }
    }
  }

  return resolveSystemYear(currentDate);
}

/**
 * 現在のURLのクエリパラメータ ?year=YYYY を同期・正規化する
 * - スタンドアロン起動時、またはシステム現在年と一致する場合は ?year パラメータを削除
 * - 通常ブラウザでシステム現在年以外のサポート年度が指定された場合のみ ?year=YYYY を付与
 */
export function syncYearToUrl(
  year: number,
  currentDate: Date = new Date(),
  isStandalone: boolean = checkIsStandalone()
): void {
  if (typeof window === 'undefined' || !window.location) return;
  try {
    const url = new URL(window.location.href);
    const systemYear = resolveSystemYear(currentDate);
    if (isStandalone || !isAvailableYear(year) || year === systemYear) {
      if (url.searchParams.has('year')) {
        url.searchParams.delete('year');
        window.history.replaceState(null, '', url.toString());
      }
      return;
    }

    if (url.searchParams.get('year') !== String(year)) {
      url.searchParams.set('year', String(year));
      window.history.replaceState(null, '', url.toString());
    }
  } catch {
    // ignore
  }
}
