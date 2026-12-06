import { ConfirmedRaceTime } from './jra-syutsuba';
import type { RaceOutput } from '../update-race-times';

export type { ConfirmedRaceTime };

const HK_STOP_WORDS = new Set([
  'THE',
  'OF',
  'AND',
  'IN',
  'AT',
  'A',
  'AN',
  'FOR',
  'HANDICAP',
  'STAKES',
  'RACE',
  'GROUP',
  'GRADE',
  'ONE',
  'TWO',
  'THREE',
]);

const HK_SPONSORS = [
  'FWD',
  'BOCHK PRIVATE WEALTH',
  'BOCHK PRIVATE BANKING',
  'BOCHK',
  'LONGINES',
  'BMW',
  'CITI',
  'STANDARD CHARTERED',
  'SA SA',
  'HKSAR',
];

const HK_ZH_SPONSORS = [
  '富衛保險',
  '中銀香港私人財富',
  '中銀香港私人銀行',
  '中銀香港',
  '浪琴',
  '寶馬',
  '花旗銀行',
  '渣打',
  '莎莎',
  '特區',
];

/**
 * 指数バックオフ付きfetch
 */
export async function fetchWithRetry(
  url: string,
  init?: RequestInit,
  maxRetries = 3,
  baseDelayMs = 1000,
  fetchImpl: typeof fetch = fetch
): Promise<Response> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      const res = await fetchImpl(url, {
        headers: {
          'User-Agent':
            'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Safari/537.36',
          Accept: 'application/json, text/html, */*',
          'Accept-Language': 'en-US,en;q=0.9,zh-HK;q=0.8,zh;q=0.7',
        },
        ...init,
      });
      if (res.ok) {
        return res;
      }
      if (res.status >= 500 && res.status < 600) {
        throw new Error(`HTTP ${res.status}: ${res.statusText}`);
      }
      return res;
    } catch (err) {
      lastError = err;
      if (attempt < maxRetries) {
        const delay = baseDelayMs * Math.pow(2, attempt - 1);
        console.warn(
          `[HK Syutsuba] Fetch error for ${url} (attempt ${attempt}/${maxRetries}): ${(err as Error).message}. Retrying in ${delay}ms...`
        );
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }
  throw lastError;
}

/**
 * 香港現地時刻（HH:mm または HH:mm:ss）から UTC ISO 8601 文字列および JST HH:mm 表記を生成
 * 香港時間 (HKT) は UTC+8 固定（通年夏時間なし、HKT - 8時間 = UTC、JST = HKT + 1時間）
 */
export function parseHkTimeToIsoAndJst(
  dateYmd: string,
  timeLocal: string
): {
  utcIso: string;
  timeJst: string;
  rawTime: string;
} {
  const parts = timeLocal.trim().split(':').map(Number);
  const hours = parts[0] || 0;
  const minutes = parts[1] || 0;
  const seconds = parts[2] || 0;

  const [y, m, d] = dateYmd.split('-').map(Number);
  const utcDate = new Date(Date.UTC(y, m - 1, d, hours - 8, minutes, seconds));

  // JST は UTC+9 (HKT + 1h)
  const jstDate = new Date(utcDate.getTime() + 9 * 3600 * 1000);
  const jstH = String(jstDate.getUTCHours()).padStart(2, '0');
  const jstM = String(jstDate.getUTCMinutes()).padStart(2, '0');

  return {
    utcIso: utcDate.toISOString(),
    timeJst: `${jstH}:${jstM}`,
    rawTime: timeLocal.trim(),
  };
}

const HK_ALIASES: [RegExp, string][] = [
  [/QUEEN\s+ELIZABETH\s+II/g, 'QEII'],
  [/QUEEN\s+ELIZABETH\s+2/g, 'QEII'],
  [/QE2\b/g, 'QEII'],
  [/CHAMPIONS\s*&\s*CHATER/g, 'CHAMPIONS CHATER'],
  [/HONG\s+KONG\s+SPECIAL\s+ADMINISTRATIVE\s+REGION/g, 'HKSAR'],
  [/CHIEF\s+EXECUTIVE\s*S/g, 'CHIEF EXECUTIVE'],
];

/**
 * レース名文字列を正規化（小文字化、記号除去、スポンサー名除去、エイリアス統一）
 */
export function normalizeHkRaceName(name: string): string {
  let normalized = name.toUpperCase();
  for (const sponsor of HK_SPONSORS) {
    normalized = normalized.replace(sponsor, '');
  }
  for (const [pattern, replacement] of HK_ALIASES) {
    normalized = normalized.replace(pattern, replacement);
  }
  return normalized
    .replace(/[^A-Z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodeHtmlEntities(str: string): string {
  return str
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>');
}

function toCoreHkPhrase(name: string): string {
  const withoutParens = decodeHtmlEntities(name).replace(/\([^)]*\)/g, ' ');
  const normalized = normalizeHkRaceName(withoutParens);
  return normalized
    .split(' ')
    .filter((t) => t.length >= 2 && !HK_STOP_WORDS.has(t))
    .join(' ');
}

function normalizeHkZhName(name: string): string {
  let cleaned = decodeHtmlEntities(name)
    .replace(/^第\s*\d+\s*場\s*[-–—]\s*/, '')
    .replace(/\([^)]*\)|（[^）]*）/g, '')
    .replace(/讓賽$/g, '')
    .trim();
  for (const sponsor of HK_ZH_SPONSORS) {
    cleaned = cleaned.replace(sponsor, '');
  }
  return cleaned.replace(/\s+/g, '').trim();
}

/**
 * レース名が一致するか判定（英語名、繁体字中国語名、主要フレーズ境界一致）
 */
export function hkRaceMatches(
  targetEn: string,
  candidateName: string,
  targetZh?: string
): boolean {
  if (!candidateName) return false;

  // 1. 中国語文字が含まれる場合の正規化コア名一致
  if (targetZh && /[\u4e00-\u9fff]/.test(candidateName)) {
    const normTargetZh = normalizeHkZhName(targetZh);
    const normCandZh = normalizeHkZhName(candidateName);
    if (normTargetZh && normCandZh) {
      if (normCandZh === normTargetZh) return true;
      if (normTargetZh !== '短途錦標' && normCandZh.endsWith(normTargetZh)) {
        return true;
      }
    }
  }

  // 2. 英語コアフレーズ一致（同日複数重賞・類似名ハンデ戦の誤マッチ防止）
  const coreTarget = toCoreHkPhrase(targetEn);
  const coreCandidate = toCoreHkPhrase(candidateName);
  if (!coreTarget || !coreCandidate) return false;

  if (coreTarget === coreCandidate) return true;

  // 未登録の冠スポンサーが先頭についた場合のみ許容（例: "XXXX CELEBRATION CUP"）
  if (coreCandidate.endsWith(` ${coreTarget}`)) {
    if (coreTarget === 'SPRINT CUP' && coreCandidate.includes('CENTENARY')) {
      return false;
    }
    return true;
  }

  return false;
}

/**
 * 競馬場名が一致するか判定（Sha Tin, Happy Valley）
 */
export function hkCourseMatches(targetCourse: string, candidateCourse: string): boolean {
  if (!targetCourse || !candidateCourse) return true;
  const cTarget = targetCourse.toLowerCase();
  const cCand = candidateCourse.toLowerCase();

  if (cTarget.includes('sha tin') || cTarget.includes('シャティン') || cTarget.includes('沙田')) {
    return cCand.includes('sha tin') || cCand.includes('st') || cCand.includes('沙田');
  }
  if (cTarget.includes('happy valley') || cTarget.includes('ハッピーバレー') || cTarget.includes('跑馬地')) {
    return cCand.includes('happy valley') || cCand.includes('hv') || cCand.includes('跑馬地');
  }
  return true;
}

export interface HkjcRaceItem {
  raceNo: number;
  raceName: string;
  raceNameZh?: string;
  time: string; // "14:45" (HKT)
  course?: string;
  distance?: number;
  date?: string; // "2026-12-13"
  isLowerClass?: boolean; // Class 2〜5 下級条件戦フラグ
}

const EN_MONTH_MAP: Record<string, string> = {
  january: '01',
  february: '02',
  march: '03',
  april: '04',
  may: '05',
  june: '06',
  july: '07',
  august: '08',
  september: '09',
  october: '10',
  november: '11',
  december: '12',
};

function parseHkjcHeaderDate(text: string): string | undefined {
  const enMatch = text.match(
    /\b(January|February|March|April|May|June|July|August|September|October|November|December)\s+(\d{1,2}),\s*(\d{4})\b/i
  );
  if (enMatch) {
    const mm = EN_MONTH_MAP[enMatch[1].toLowerCase()];
    const dd = enMatch[2].padStart(2, '0');
    return `${enMatch[3]}-${mm}-${dd}`;
  }
  const zhMatch = text.match(/(\d{4})年\s*(\d{1,2})月\s*(\d{1,2})日/);
  if (zhMatch) {
    return `${zhMatch[1]}-${zhMatch[2].padStart(2, '0')}-${zhMatch[3].padStart(2, '0')}`;
  }
  return undefined;
}

/**
 * HKJC RaceCard HTML から同日ローカル開催（ST / HV）の RaceNo リンク一覧を抽出
 * ※ Racecourse=S1, S2 等の海外サイマルキャスト中継リンクは除外する
 */
export function extractHkjcLocalRaceLinks(
  html: string,
  expectedDateYmd: string
): Array<{ courseCode: 'ST' | 'HV'; raceNo: number }> {
  const expectedUrlDate = expectedDateYmd.replace(/-/g, '/');
  const linkRegex =
    /href=["'](?:\?|(?:[^"']*\/)?RaceCard\.aspx\?)racedate=(\d{4}\/\d{2}\/\d{2})&(?:amp;)?Racecourse=(ST|HV)&(?:amp;)?RaceNo=(\d+)["']/gi;
  const seen = new Set<number>();
  const results: Array<{ courseCode: 'ST' | 'HV'; raceNo: number }> = [];

  let match: RegExpExecArray | null;
  while ((match = linkRegex.exec(html)) !== null) {
    const [, urlDate, course, noStr] = match;
    if (urlDate !== expectedUrlDate) continue;
    const raceNo = parseInt(noStr, 10);
    if (!isNaN(raceNo) && raceNo > 0 && !seen.has(raceNo)) {
      seen.add(raceNo);
      results.push({
        courseCode: course.toUpperCase() as 'ST' | 'HV',
        raceNo,
      });
    }
  }

  return results.sort((a, b) => a.raceNo - b.raceNo);
}

/**
 * HKJC出馬表HTMLからレース一覧を抽出
 */
export function parseHkjcHtml(html: string, expectedDateYmd?: string): HkjcRaceItem[] {
  const races: HkjcRaceItem[] = [];

  // パターン1（現行HKJC仕様）: <div class="f_fs13"> レースヘッダブロック
  // 例: <div class="f_fs13" ...><span class="font_wb" />Race 8 - THE LONGINES HONG KONG CUP</span><br>Sunday, December 13, 2026, Sha Tin, 16:50<br>Turf, "A" Course, 2000M, Good<br>...</div>
  const divRegex = /<div[^>]*class=["'][^"']*\bf_fs13\b[^"']*["'][^>]*>([\s\S]*?)<\/div>/gi;
  let divMatch: RegExpExecArray | null;

  while ((divMatch = divRegex.exec(html)) !== null) {
    const blockHtml = divMatch[1];
    const lines = blockHtml
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .split(/<br\s*\/?>/i)
      .map((line) => decodeHtmlEntities(line.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim())
      .filter(Boolean);

    if (lines.length < 2) continue;

    let raceNo: number | undefined;
    let raceName: string | undefined;
    let raceNameZh: string | undefined;

    const enTitleMatch = lines[0].match(/^Race\s*(\d+)\s*[-–—]\s*(.+)$/i);
    const zhTitleMatch = lines[0].match(/^第\s*(\d+)\s*場\s*[-–—]\s*(.+)$/);

    if (enTitleMatch) {
      raceNo = parseInt(enTitleMatch[1], 10);
      raceName = enTitleMatch[2].trim();
    } else if (zhTitleMatch) {
      raceNo = parseInt(zhTitleMatch[1], 10);
      raceName = zhTitleMatch[2].trim();
      raceNameZh = raceName;
    }

    if (!raceNo || !raceName) continue;

    const restText = lines.slice(1).join(' | ');
    const parsedDate = parseHkjcHeaderDate(restText);
    if (expectedDateYmd && parsedDate && parsedDate !== expectedDateYmd) {
      continue;
    }

    const timeMatch = lines[1].match(/\b([012]?\d:[0-5]\d)\b/) || restText.match(/\b([012]?\d:[0-5]\d)\b/);
    if (!timeMatch) continue;

    let course: string | undefined;
    if (/Sha\s*Tin|沙田/i.test(restText)) {
      course = 'Sha Tin';
    } else if (/Happy\s*Valley|跑馬地/i.test(restText)) {
      course = 'Happy Valley';
    }

    const distMatch = restText.match(/\b(\d{3,4})\s*(?:M\b|米)/i);
    const distance = distMatch ? parseInt(distMatch[1], 10) : undefined;
    const isLowerClass = /\bClass\s*[2-5]\b/i.test(restText) || /第[二三四五]班/.test(restText);

    races.push({
      raceNo,
      raceName,
      ...(raceNameZh ? { raceNameZh } : {}),
      time: timeMatch[1],
      ...(course ? { course } : {}),
      ...(distance ? { distance } : {}),
      ...(parsedDate ? { date: parsedDate } : {}),
      ...(isLowerClass ? { isLowerClass: true } : {}),
    });
  }

  if (races.length > 0) {
    return races;
  }

  // パターン2（フォールバック）: テーブル行形式
  const rowRegex = /<tr[^>]*>([\s\S]*?)<\/tr>/gi;
  let rowMatch: RegExpExecArray | null;

  while ((rowMatch = rowRegex.exec(html)) !== null) {
    const rowHtml = rowMatch[1];
    const timeMatch = rowHtml.match(/\b([012]?\d:[0-5]\d)\b/);
    if (!timeMatch) continue;

    const noMatch = rowHtml.match(/Race\s*(\d+)/i) || rowHtml.match(/>\s*(\d{1,2})\s*</);
    const raceNo = noMatch ? parseInt(noMatch[1], 10) : races.length + 1;

    const cellTexts = rowHtml
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .split(/<\/?td[^>]*>/i)
      .map((c) => decodeHtmlEntities(c.replace(/<[^>]+>/g, '')).trim())
      .filter(Boolean);

    const raceName = cellTexts.find(
      (text) =>
        text.length > 3 &&
        !/^\d+$/.test(text) &&
        !/^\d{1,2}:\d{2}$/.test(text) &&
        !/^Race\s*\d+$/i.test(text)
    );

    if (raceName) {
      races.push({
        raceNo,
        raceName,
        time: timeMatch[1],
      });
    }
  }

  return races;
}

/**
 * HKJC の出馬表アイテム群から対象レースの確定発走時刻を抽出
 */
export function parseHkjcRacecards(
  raceItems: HkjcRaceItem[],
  targetRaces: RaceOutput[],
  targetDateYmd: string
): ConfirmedRaceTime[] {
  const confirmed: ConfirmedRaceTime[] = [];

  for (const targetRace of targetRaces) {
    const enName = targetRace.name.en || '';
    const jaName = targetRace.name.ja || '';
    const zhName = (targetRace.name as any).zh || '';
    const targetCourse = targetRace.course.en || targetRace.course.ja || '';

    const candidates = raceItems.filter((item) => {
      if (item.isLowerClass) return false;
      if (item.date && item.date !== targetDateYmd) return false;
      const courseOk = item.course ? hkCourseMatches(targetCourse, item.course) : true;
      if (!courseOk) return false;
      if (item.distance && targetRace.distance && item.distance !== targetRace.distance) {
        return false;
      }
      return hkRaceMatches(enName, item.raceName, zhName || item.raceNameZh);
    });

    // コア英語フレーズ完全一致を優先
    const coreTarget = toCoreHkPhrase(enName);
    const matched =
      candidates.find((item) => toCoreHkPhrase(item.raceName) === coreTarget) || candidates[0];

    if (matched && matched.time) {
      const { utcIso, timeJst, rawTime } = parseHkTimeToIsoAndJst(targetDateYmd, matched.time);
      const isHappyValley =
        (targetCourse + (matched.course || '')).toLowerCase().includes('happy valley') ||
        targetCourse.includes('跑馬地') ||
        targetCourse.includes('ハッピーバレー');
      const courseCode = isHappyValley ? 'HV' : 'ST';
      const raceNoParam = matched.raceNo ? `&RaceNo=${matched.raceNo}` : '';

      confirmed.push({
        raceName: jaName,
        date: targetDateYmd,
        timeJst,
        rawTime,
        raceId: targetRace.id,
        utcIso,
        sourceUrl: `https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=${targetDateYmd.replace(/-/g, '/')}&Racecourse=${courseCode}${raceNoParam}`,
      });
    }
  }

  return confirmed;
}

export interface FetchHkConfirmedOptions {
  targetRaces: RaceOutput[];
  fixtures?: Record<string, HkjcRaceItem[] | string>; // アイテム配列またはHTML
  delayMs?: number;
  fetchImpl?: typeof fetch;
}

/**
 * 香港競馬（HKJC）の確定発走予定時刻を取得
 */
export async function fetchHkConfirmedRaceTimes(
  options: FetchHkConfirmedOptions
): Promise<ConfirmedRaceTime[]> {
  const { targetRaces, fixtures, delayMs = 200, fetchImpl = fetch } = options;
  if (!targetRaces || targetRaces.length === 0) return [];

  const dateMap = new Map<string, RaceOutput[]>();
  for (const r of targetRaces) {
    const list = dateMap.get(r.date) || [];
    list.push(r);
    dateMap.set(r.date, list);
  }

  const allConfirmed: ConfirmedRaceTime[] = [];

  for (const [dateYmd, racesOnDate] of dateMap.entries()) {
    let raceItems: HkjcRaceItem[] = [];

    if (fixtures && fixtures[dateYmd]) {
      const fixtureData = fixtures[dateYmd];
      if (typeof fixtureData === 'string') {
        raceItems = parseHkjcHtml(fixtureData, dateYmd);
      } else {
        raceItems = fixtureData;
      }
    } else {
      const urlDate = dateYmd.replace(/-/g, '/');
      const baseUrl = `https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=${urlDate}`;
      try {
        console.log(`[HK Syutsuba] Fetching HKJC racecard for ${dateYmd}...`);
        const res = await fetchWithRetry(baseUrl, undefined, 3, 1000, fetchImpl);
        if (res.ok) {
          const firstHtml = await res.text();
          const initialItems = parseHkjcHtml(firstHtml, dateYmd);
          const byRaceNo = new Map<number, HkjcRaceItem>();
          for (const item of initialItems) {
            byRaceNo.set(item.raceNo, item);
          }

          // 同日ローカル開催（ST / HV）の未取得 RaceNo ページを巡回収集
          const linkedRaces = extractHkjcLocalRaceLinks(firstHtml, dateYmd);
          for (const link of linkedRaces) {
            if (byRaceNo.has(link.raceNo)) continue;
            if (delayMs > 0) {
              await new Promise((resolve) => setTimeout(resolve, delayMs));
            }
            const raceUrl = `${baseUrl}&Racecourse=${link.courseCode}&RaceNo=${link.raceNo}`;
            try {
              const raceRes = await fetchWithRetry(raceUrl, undefined, 2, 500, fetchImpl);
              if (raceRes.ok) {
                const raceHtml = await raceRes.text();
                for (const parsed of parseHkjcHtml(raceHtml, dateYmd)) {
                  byRaceNo.set(parsed.raceNo, parsed);
                }
              }
            } catch (err) {
              console.warn(
                `[HK Syutsuba] Failed to fetch Race ${link.raceNo} for ${dateYmd}: ${(err as Error).message}`
              );
            }
          }

          raceItems = Array.from(byRaceNo.values()).sort((a, b) => a.raceNo - b.raceNo);
        } else {
          console.warn(`[HK Syutsuba] HTTP ${res.status} when fetching ${baseUrl}`);
        }
      } catch (err) {
        console.warn(`[HK Syutsuba] Failed to fetch HKJC racecard for ${dateYmd}: ${(err as Error).message}`);
      }

      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    if (raceItems.length > 0) {
      const confirmedOnDate = parseHkjcRacecards(raceItems, racesOnDate, dateYmd);
      allConfirmed.push(...confirmedOnDate);
    }
  }

  return allConfirmed;
}
