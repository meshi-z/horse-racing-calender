import type { ConfirmedRaceTime } from './jra-syutsuba';
import type { RaceOutput } from '../update-race-times';
import type { SportingLifeMeetingItem, SportingLifeRaceItem } from './uk-syutsuba';
import { fetchWithRetry, tokenizeEnglish } from './uk-syutsuba';

export type { ConfirmedRaceTime };

/**
 * UAE（湾岸標準時 GST: UTC+4、夏時間なし）現地時刻から UTC ISO 8601 および JST HH:mm 表記を生成
 */
export function parseUaeTimeToIsoAndJst(
  dateYmd: string,
  timeLocal: string
): {
  utcIso: string;
  timeJst: string;
  rawTime: string;
} {
  const parts = timeLocal.split(':').map(Number);
  const hours = parts[0];
  const minutes = parts[1];
  const seconds = parts.length > 2 ? parts[2] : 0;

  // GST は通年 UTC+4
  const utcOffsetHours = 4;

  const [y, m, d] = dateYmd.split('-').map(Number);
  const utcTimestamp = Date.UTC(y, m - 1, d, hours - utcOffsetHours, minutes, seconds, 0);
  const utcDate = new Date(utcTimestamp);
  const utcIso = utcDate.toISOString();

  // JST は UTC+9
  const jstTimestamp = utcTimestamp + 9 * 3600 * 1000;
  const jstDate = new Date(jstTimestamp);
  const jstHours = String(jstDate.getUTCHours()).padStart(2, '0');
  const jstMinutes = String(jstDate.getUTCMinutes()).padStart(2, '0');
  const timeJst = `${jstHours}:${jstMinutes}`;

  return {
    utcIso,
    timeJst,
    rawTime: `${timeJst} JST`,
  };
}

/**
 * UAE重賞レース名とSporting Life出馬表レース名のマッチング判定
 */
export function uaeRaceMatches(targetName: string, candidateName: string): boolean {
  const targetTokens = tokenizeEnglish(targetName);
  const candidateTokens = tokenizeEnglish(candidateName);
  const candidateSet = new Set(candidateTokens);

  if (targetTokens.length === 0) return false;

  // 固有単語がすべて candidate に含まれているかチェック
  if (targetTokens.every((t) => candidateSet.has(t))) {
    return true;
  }

  // 結合文字列による部分一致チェック（複合名やスペース揺れ対策）
  const joinedCandidate = candidateTokens.join('');
  const joinedTarget = targetTokens.join('');
  if (joinedTarget.length >= 4 && joinedCandidate.includes(joinedTarget)) {
    return true;
  }

  return false;
}

/**
 * UAE競馬場名の一致判定
 */
export function uaeCourseMatches(targetCourseEn: string, candidateCourse: string): boolean {
  const normTarget = targetCourseEn.toLowerCase().replace(/[^a-z0-9]/g, '');
  const normCand = candidateCourse.toLowerCase().replace(/[^a-z0-9]/g, '');
  return normTarget === normCand || normCand.includes(normTarget) || normTarget.includes(normCand);
}

/**
 * Sporting Life の当日 racecards JSON から UAE 対象レースの確定発走時刻を抽出
 */
export function parseSportingLifeUaeRacecardsJson(
  meetings: SportingLifeMeetingItem[],
  targetRaces: RaceOutput[],
  targetDateYmd: string
): ConfirmedRaceTime[] {
  const confirmed: ConfirmedRaceTime[] = [];

  for (const targetRace of targetRaces) {
    const enName = targetRace.name.en || '';
    const jaName = targetRace.name.ja || '';
    const targetCourseEn = targetRace.course.en || '';

    let matchedRace: SportingLifeRaceItem | null = null;

    for (const meeting of meetings) {
      const meetingCourseName = meeting.meeting_summary?.course?.name || '';
      const courseMatch = targetCourseEn ? uaeCourseMatches(targetCourseEn, meetingCourseName) : true;

      for (const rc of meeting.races || []) {
        const rcCourse = rc.course_name || meetingCourseName;
        const currentCourseMatch = courseMatch || (targetCourseEn ? uaeCourseMatches(targetCourseEn, rcCourse) : true);

        if (currentCourseMatch && uaeRaceMatches(enName, rc.name)) {
          matchedRace = rc;
          break;
        }
      }
      if (matchedRace) break;
    }

    if (matchedRace && matchedRace.time) {
      const { utcIso, timeJst, rawTime } = parseUaeTimeToIsoAndJst(targetDateYmd, matchedRace.time);
      confirmed.push({
        raceName: jaName,
        date: targetDateYmd,
        timeJst,
        rawTime,
        raceId: targetRace.id,
        utcIso,
        sourceUrl: `https://www.sportinglife.com/racing/racecards/${targetDateYmd}`,
      });
    }
  }

  return confirmed;
}

export interface FetchUaeConfirmedOptions {
  targetRaces: RaceOutput[];
  fixtures?: Record<string, SportingLifeMeetingItem[]>;
  delayMs?: number;
}

/**
 * UAE競馬（ERA / Dubai Racing Club）の確定発走予定時刻を取得
 */
export async function fetchUaeConfirmedRaceTimes(
  options: FetchUaeConfirmedOptions
): Promise<ConfirmedRaceTime[]> {
  const { targetRaces, fixtures, delayMs = 300 } = options;
  if (!targetRaces || targetRaces.length === 0) return [];

  const dateMap = new Map<string, RaceOutput[]>();
  for (const r of targetRaces) {
    const list = dateMap.get(r.date) || [];
    list.push(r);
    dateMap.set(r.date, list);
  }

  const allConfirmed: ConfirmedRaceTime[] = [];

  for (const [dateYmd, racesOnDate] of dateMap.entries()) {
    let meetingsData: SportingLifeMeetingItem[] | null = null;

    if (fixtures && fixtures[dateYmd]) {
      meetingsData = fixtures[dateYmd];
    } else {
      const url = `https://www.sportinglife.com/api/horse-racing/racing/racecards/${dateYmd}`;
      try {
        console.log(`[UAE Syutsuba] Fetching Sporting Life racecards for ${dateYmd}...`);
        const res = await fetchWithRetry(url);
        if (res.ok) {
          meetingsData = (await res.json()) as SportingLifeMeetingItem[];
        } else {
          console.warn(`[UAE Syutsuba] HTTP ${res.status} when fetching ${url}`);
        }
      } catch (err) {
        console.warn(`[UAE Syutsuba] Failed to fetch Sporting Life racecards for ${dateYmd}: ${(err as Error).message}`);
      }

      if (delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, delayMs));
      }
    }

    if (meetingsData) {
      const confirmedOnDate = parseSportingLifeUaeRacecardsJson(meetingsData, racesOnDate, dateYmd);
      allConfirmed.push(...confirmedOnDate);
    }
  }

  return allConfirmed;
}
