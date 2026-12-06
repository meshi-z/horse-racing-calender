import { describe, it, expect } from 'vitest';
import {
  parseHkTimeToIsoAndJst,
  normalizeHkRaceName,
  hkRaceMatches,
  hkCourseMatches,
  parseHkjcHtml,
  extractHkjcLocalRaceLinks,
  parseHkjcRacecards,
  fetchHkConfirmedRaceTimes,
  HkjcRaceItem,
} from '../../scripts/lib/hk-syutsuba';
import {
  getHkUpcomingWindowRange,
  HkRaceTimeFetcher,
  updateRaceTimes,
  RaceOutput,
} from '../../scripts/update-race-times';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

describe('HK Syutsuba utility', () => {
  describe('parseHkTimeToIsoAndJst', () => {
    it('香港現地時刻（HKT: UTC+8）を正確に UTC ISO 8601 文字列および JST HH:mm 表記に変換すること', () => {
      // 16:05 HKT -> 17:05 JST, UTC 08:05
      const result = parseHkTimeToIsoAndJst('2026-04-26', '16:05');
      expect(result.utcIso).toBe('2026-04-26T08:05:00.000Z');
      expect(result.timeJst).toBe('17:05');
      expect(result.rawTime).toBe('16:05');
    });

    it('秒付きの現地時刻を正しく処理できること', () => {
      const result = parseHkTimeToIsoAndJst('2026-01-01', '13:00:00');
      expect(result.utcIso).toBe('2026-01-01T05:00:00.000Z');
      expect(result.timeJst).toBe('14:00');
    });

    it('ナイター開催（跑馬地）の現地時刻を正しく変換できること', () => {
      // 20:50 HKT -> 21:50 JST, UTC 12:50
      const result = parseHkTimeToIsoAndJst('2026-01-07', '20:50');
      expect(result.utcIso).toBe('2026-01-07T12:50:00.000Z');
      expect(result.timeJst).toBe('21:50');
    });
  });

  describe('normalizeHkRaceName', () => {
    it('スポンサー冠名を除去し大文字アルファベットと数字のみに正規化すること', () => {
      expect(normalizeHkRaceName('FWD QEII Cup')).toBe('QEII CUP');
      expect(normalizeHkRaceName('BMW Hong Kong Derby')).toBe('HONG KONG DERBY');
      expect(normalizeHkRaceName('BOCHK Private Wealth Jockey Club Sprint')).toBe('JOCKEY CLUB SPRINT');
      expect(normalizeHkRaceName("Queen's Silver Jubilee Cup")).toBe('QUEEN S SILVER JUBILEE CUP');
      expect(
        normalizeHkRaceName("THE HONG KONG SPECIAL ADMINISTRATIVE REGION CHIEF EXECUTIVE'S CUP")
      ).toBe('THE CHIEF EXECUTIVE CUP');
      expect(normalizeHkRaceName('Citizens Cup')).toBe('CITIZENS CUP');
    });
  });

  describe('hkRaceMatches', () => {
    it('スポンサー付きの出馬表レース名とターゲットレース名が一致すること', () => {
      expect(
        hkRaceMatches('Queen Elizabeth II Cup', 'FWD QEII Cup')
      ).toBe(true);

      expect(
        hkRaceMatches('Hong Kong Derby', 'BMW Hong Kong Derby')
      ).toBe(true);

      expect(
        hkRaceMatches('Jockey Club Mile', 'BOCHK Private Banking Jockey Club Mile')
      ).toBe(true);
    });

    it('繁体字中国語名での完全・部分一致判定ができること', () => {
      expect(
        hkRaceMatches('Queen Elizabeth II Cup', '第8場 - 富衛保險女皇盃', '富衛保險女皇盃')
      ).toBe(true);

      expect(
        hkRaceMatches('Hong Kong Cup', '香港盃 (G1)', '香港盃')
      ).toBe(true);
    });

    it('無関係なレース名には一致しないこと', () => {
      expect(
        hkRaceMatches('Hong Kong Cup', 'Class 3 Handicap', '香港盃')
      ).toBe(false);
    });

    it('同日複数重賞や類似名の競走に誤マッチしないこと (Issue #326)', () => {
      // 香港国際競走 4重賞間の識別
      expect(hkRaceMatches('LONGINES Hong Kong Vase', 'THE LONGINES HONG KONG VASE')).toBe(true);
      expect(hkRaceMatches('LONGINES Hong Kong Sprint', 'THE LONGINES HONG KONG VASE')).toBe(false);
      expect(hkRaceMatches('LONGINES Hong Kong Mile', 'THE LONGINES HONG KONG VASE')).toBe(false);
      expect(hkRaceMatches('LONGINES Hong Kong Cup', 'THE LONGINES HONG KONG VASE')).toBe(false);

      // 前哨戦デー 3重賞間の識別
      expect(hkRaceMatches('BOCHK Private Wealth Jockey Club Sprint', 'THE BOCHK JOCKEY CLUB CUP')).toBe(false);
      expect(hkRaceMatches('BOCHK Private Banking Jockey Club Mile', 'THE BOCHK JOCKEY CLUB CUP')).toBe(false);
      expect(hkRaceMatches('BOCHK Jockey Club Cup', 'THE BOCHK JOCKEY CLUB CUP')).toBe(true);

      // Premier 系・Hong Kong Gold/Classic 系・類似名一般杯の識別
      expect(hkRaceMatches('Premier Cup', 'THE PREMIER PLATE (HANDICAP)')).toBe(false);
      expect(hkRaceMatches('Citi Hong Kong Gold Cup', 'HONG KONG CLASSIC CUP')).toBe(false);
      expect(hkRaceMatches('LONGINES Hong Kong Cup', 'THE HONG KONG CLUB CHALLENGE CUP (HANDICAP)')).toBe(false);
      expect(hkRaceMatches('Sprint Cup', 'THE CENTENARY SPRINT CUP')).toBe(false);
    });
  });

  describe('hkCourseMatches', () => {
    it('シャティン（Sha Tin）の表記ゆれを正しく判定すること', () => {
      expect(hkCourseMatches('Sha Tin', 'Sha Tin')).toBe(true);
      expect(hkCourseMatches('シャティン', 'ST')).toBe(true);
      expect(hkCourseMatches('沙田', 'Sha Tin Racecourse')).toBe(true);
    });

    it('ハッピーバレー（Happy Valley）の表記ゆれを正しく判定すること', () => {
      expect(hkCourseMatches('Happy Valley', 'Happy Valley')).toBe(true);
      expect(hkCourseMatches('ハッピーバレー', 'HV')).toBe(true);
      expect(hkCourseMatches('跑馬地', 'Happy Valley')).toBe(true);
    });

    it('異なる競馬場の場合はfalseを返すこと', () => {
      expect(hkCourseMatches('Sha Tin', 'Happy Valley')).toBe(false);
      expect(hkCourseMatches('ハッピーバレー', 'Sha Tin')).toBe(false);
    });
  });

  describe('parseHkjcHtml', () => {
    it('HKJC出馬表HTMLからレース一覧を抽出し、無関係なテーブル行は誤抽出しないこと', () => {
      const mockHtml = `
        <html>
          <body>
            <div class="f_fs13"><span class="font_wb" />Race 1 - CHINESE CLUB CHALLENGE CUP</span><br>Thursday, January 01, 2026, Sha Tin, 13:00<br>Turf, 1400M, Good<br>Group Three</div>
            <div class="f_fs13"><span class="font_wb" />Race 7 - BAUHINIA SPRINT TROPHY</span><br>Sunday, January 04, 2026, Sha Tin, 16:05<br>Turf, 1000M, Good<br>Group Three</div>
          </body>
        </html>
      `;

      const items = parseHkjcHtml(mockHtml);
      expect(items).toHaveLength(2);
      expect(items[0]).toEqual({
        raceNo: 1,
        raceName: 'CHINESE CLUB CHALLENGE CUP',
        time: '13:00',
        course: 'Sha Tin',
        distance: 1400,
        date: '2026-01-01',
      });
      expect(items[1]).toEqual({
        raceNo: 7,
        raceName: 'BAUHINIA SPRINT TROPHY',
        time: '16:05',
        course: 'Sha Tin',
        distance: 1000,
        date: '2026-01-04',
      });

      // 未公開ページや案内ページに無関係な <tr> テーブルがあっても誤抽出しないこと
      const unrelatedTableHtml = `
        <html><body><table><tr><td>1</td><td>13:00</td><td>Event Info</td></tr></table></body></html>
      `;
      expect(parseHkjcHtml(unrelatedTableHtml, '2026-12-13')).toEqual([]);
    });

    it('現行 HKJC RaceCard の f_fs13 ヘッダブロック（英語・中文・レコードタイム混在）から正確に抽出し、日付不一致は除外すること (Issue #326)', () => {
      // 2行目にグレード・走破レコード (1:58.8) があっても発走時刻 (16:50) を正しく抽出すること
      const realFormatEn = `
        <div class="f_fs13" style="line-height: 20px;"><span class="font_wb" />Race 8 - THE LONGINES HONG KONG CUP</span><br>Group One (Course Record: 1:58.8)<br>Sunday, December 13, 2026, Sha Tin, 16:50<br>Turf, "A" Course, 2000M, Good<br>Prize Money: $40,000,000</div>
      `;
      const enItems = parseHkjcHtml(realFormatEn, '2026-12-13');
      expect(enItems).toEqual([
        {
          raceNo: 8,
          raceName: 'THE LONGINES HONG KONG CUP',
          time: '16:50',
          course: 'Sha Tin',
          distance: 2000,
          date: '2026-12-13',
        },
      ]);

      // 別日のフォールバックHTMLだった場合は除外されること
      expect(parseHkjcHtml(realFormatEn, '2026-12-20')).toEqual([]);

      // 下級クラスハンデ戦の判定と中文フォーマット対応
      const realFormatZh = `
        <div class="f_fs13" style="line-height: 20px;"><span class="font_wb" />第 2 場 - 金馬倫讓賽</span><br>2026年12月6日, 星期日, 沙田, 13:15<br>全天候跑道, 1650米, 好地<br>獎金: $875,000, 評分: 40-0, 第五班</div>
      `;
      const zhItems = parseHkjcHtml(realFormatZh, '2026-12-06');
      expect(zhItems).toEqual([
        {
          raceNo: 2,
          raceName: '金馬倫讓賽',
          raceNameZh: '金馬倫讓賽',
          time: '13:15',
          course: 'Sha Tin',
          distance: 1650,
          date: '2026-12-06',
          isLowerClass: true,
        },
      ]);
    });

    it('extractHkjcLocalRaceLinks がローカル開催 (ST/HV) のみを抽出しサイマルキャスト (S1) 等を除外すること (Issue #326)', () => {
      const htmlWithLinks = `
        <a href="?racedate=2026/12/13&Racecourse=ST&RaceNo=4">R4</a>
        <a href="?racedate=2026/12/13&amp;Racecourse=ST&amp;RaceNo=8">R8</a>
        <a href="?racedate=2026/12/13&Racecourse=S1&RaceNo=1">Simulcast</a>
        <a href="/en-us/local/information/localtrackwork?racedate=2026/12/13&Racecourse=ST&RaceNo=2">Trackwork</a>
        <a href="?racedate=2026/12/06&Racecourse=ST&RaceNo=1">OtherDate</a>
      `;
      expect(extractHkjcLocalRaceLinks(htmlWithLinks, '2026-12-13')).toEqual([
        { courseCode: 'ST', raceNo: 4 },
        { courseCode: 'ST', raceNo: 8 },
      ]);
    });
  });

  describe('parseHkjcRacecards', () => {
    const mockTargetRaces: RaceOutput[] = [
      {
        id: '2026-hk-g1-sample-qeii',
        organization: 'hkjc',
        country_code: 'HK',
        name: {
          ja: 'クイーンエリザベス2世カップ',
          en: 'Queen Elizabeth II Cup',
        },
        grade: 'G1',
        date: '2026-04-26',
        start_time: '2026-04-26T08:00:00.000Z',
        is_time_confirmed: false,
        course: { ja: 'シャティン', en: 'Sha Tin' },
        distance: 2000,
        track_type: 'turf',
        sex_constraint: 'none',
        age_constraint: '3yo_and_up',
        handicap: { code: 'weight_for_age', ja: '定量', en: 'Weight for Age' },
      },
    ];

    it('出馬表アイテムからターゲットレースの確定時刻を生成すること', () => {
      const raceItems: HkjcRaceItem[] = [
        {
          raceNo: 8,
          raceName: 'FWD QEII Cup',
          raceNameZh: '富衛保險女皇盃',
          time: '16:40', // 16:40 HKT -> 08:40 UTC
          course: 'Sha Tin',
        },
      ];

      const confirmed = parseHkjcRacecards(raceItems, mockTargetRaces, '2026-04-26');
      expect(confirmed).toHaveLength(1);
      expect(confirmed[0].raceId).toBe('2026-hk-g1-sample-qeii');
      expect(confirmed[0].utcIso).toBe('2026-04-26T08:40:00.000Z');
      expect(confirmed[0].timeJst).toBe('17:40');
      expect(confirmed[0].rawTime).toBe('16:40');
    });
  });

  describe('fetchHkConfirmedRaceTimes', () => {
    it('fixtures から対象日の確定発走時刻を正しく取得できること', async () => {
      const sampleRace: RaceOutput = {
        id: '2026-hk-g1-sample-derby',
        organization: 'hkjc',
        country_code: 'HK',
        name: {
          ja: '香港ダービー',
          en: 'Hong Kong Derby',
        },
        grade: 'G1',
        date: '2026-03-22',
        start_time: '2026-03-22T08:00:00.000Z',
        is_time_confirmed: false,
        course: { ja: 'シャティン', en: 'Sha Tin' },
        distance: 2000,
        track_type: 'turf',
        sex_constraint: 'none',
        age_constraint: '4yo',
        handicap: { code: 'set_weight', ja: '馬齢', en: 'Set Weight' },
      };

      const fixtures = {
        '2026-03-22': [
          {
            raceNo: 8,
            raceName: 'BMW Hong Kong Derby',
            time: '16:40',
            course: 'Sha Tin',
          },
        ],
      };

      const results = await fetchHkConfirmedRaceTimes({
        targetRaces: [sampleRace],
        fixtures,
      });

      expect(results).toHaveLength(1);
      expect(results[0].raceId).toBe('2026-hk-g1-sample-derby');
      expect(results[0].utcIso).toBe('2026-03-22T08:40:00.000Z');
      expect(results[0].timeJst).toBe('17:40');
    });

    it('全ローカル RaceNo を巡回し、香港国際競走の同日4重賞を誤マッチせず個別に確定取得すること (Issue #326)', async () => {
      const hkirTargets: RaceOutput[] = [
        {
          id: '2026-hk-g1-12',
          organization: 'hkjc',
          country_code: 'HK',
          name: { ja: '香港ヴァーズ', en: 'LONGINES Hong Kong Vase', zh: '浪琴香港瓶' },
          grade: 'G1',
          date: '2026-12-13',
          start_time: '2026-12-13T06:10:00.000Z',
          is_time_confirmed: false,
          course: { ja: 'シャティン', en: 'Sha Tin' },
          distance: 2400,
          track_type: 'turf',
          sex_constraint: 'none',
          age_constraint: '3yo_and_up',
          handicap: { code: 'weight_for_age', ja: '定量', en: 'Weight for Age' },
        },
        {
          id: '2026-hk-g1-13',
          organization: 'hkjc',
          country_code: 'HK',
          name: { ja: '香港スプリント', en: 'LONGINES Hong Kong Sprint', zh: '浪琴香港短途錦標' },
          grade: 'G1',
          date: '2026-12-13',
          start_time: '2026-12-13T06:50:00.000Z',
          is_time_confirmed: false,
          course: { ja: 'シャティン', en: 'Sha Tin' },
          distance: 1200,
          track_type: 'turf',
          sex_constraint: 'none',
          age_constraint: '3yo_and_up',
          handicap: { code: 'weight_for_age', ja: '定量', en: 'Weight for Age' },
        },
        {
          id: '2026-hk-g1-14',
          organization: 'hkjc',
          country_code: 'HK',
          name: { ja: '香港マイル', en: 'LONGINES Hong Kong Mile', zh: '浪琴香港一哩錦標' },
          grade: 'G1',
          date: '2026-12-13',
          start_time: '2026-12-13T08:00:00.000Z',
          is_time_confirmed: false,
          course: { ja: 'シャティン', en: 'Sha Tin' },
          distance: 1600,
          track_type: 'turf',
          sex_constraint: 'none',
          age_constraint: '3yo_and_up',
          handicap: { code: 'weight_for_age', ja: '定量', en: 'Weight for Age' },
        },
        {
          id: '2026-hk-g1-15',
          organization: 'hkjc',
          country_code: 'HK',
          name: { ja: '香港カップ', en: 'LONGINES Hong Kong Cup', zh: '浪琴香港盃' },
          grade: 'G1',
          date: '2026-12-13',
          start_time: '2026-12-13T08:40:00.000Z',
          is_time_confirmed: false,
          course: { ja: 'シャティン', en: 'Sha Tin' },
          distance: 2000,
          track_type: 'turf',
          sex_constraint: 'none',
          age_constraint: '3yo_and_up',
          handicap: { code: 'weight_for_age', ja: '定量', en: 'Weight for Age' },
        },
      ];

      const navLinks = `
        <a href="?racedate=2026/12/13&Racecourse=ST&RaceNo=4">R4</a>
        <a href="?racedate=2026/12/13&Racecourse=ST&RaceNo=5">R5</a>
        <a href="?racedate=2026/12/13&Racecourse=ST&RaceNo=6">R6</a>
        <a href="?racedate=2026/12/13&Racecourse=ST&RaceNo=7">R7</a>
        <a href="?racedate=2026/12/13&Racecourse=ST&RaceNo=8">R8</a>
        <a href="?racedate=2026/12/13&Racecourse=S1&RaceNo=1">Simulcast</a>
      `;

      const pageByUrl: Record<string, string> = {
        'https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=2026/12/13': `
          ${navLinks}
          <div class="f_fs13"><span class="font_wb" />Race 1 - STARTER HANDICAP</span><br>Sunday, December 13, 2026, Sha Tin, 12:25<br>Turf, 1400M, Good<br>Class 4</div>
        `,
        'https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=2026/12/13&Racecourse=ST&RaceNo=4': `
          <div class="f_fs13"><span class="font_wb" />Race 4 - THE LONGINES HONG KONG VASE</span><br>Sunday, December 13, 2026, Sha Tin, 14:10<br>Turf, 2400M, Good<br>Group One</div>
        `,
        'https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=2026/12/13&Racecourse=ST&RaceNo=5': `
          <div class="f_fs13"><span class="font_wb" />Race 5 - THE LONGINES HONG KONG SPRINT</span><br>Sunday, December 13, 2026, Sha Tin, 14:50<br>Turf, 1200M, Good<br>Group One</div>
        `,
        'https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=2026/12/13&Racecourse=ST&RaceNo=6': `
          <div class="f_fs13"><span class="font_wb" />Race 6 - THE HONG KONG CLUB CHALLENGE CUP (HANDICAP)</span><br>Sunday, December 13, 2026, Sha Tin, 15:25<br>Turf, 2000M, Good<br>Class 3</div>
        `,
        'https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=2026/12/13&Racecourse=ST&RaceNo=7': `
          <div class="f_fs13"><span class="font_wb" />Race 7 - THE LONGINES HONG KONG MILE</span><br>Sunday, December 13, 2026, Sha Tin, 16:00<br>Turf, 1600M, Good<br>Group One</div>
        `,
        'https://racing.hkjc.com/racing/information/English/Racing/RaceCard.aspx?RaceDate=2026/12/13&Racecourse=ST&RaceNo=8': `
          <div class="f_fs13"><span class="font_wb" />Race 8 - THE LONGINES HONG KONG CUP</span><br>Sunday, December 13, 2026, Sha Tin, 16:50<br>Turf, 2000M, Good<br>Group One</div>
        `,
      };

      const requestedUrls: string[] = [];
      const mockFetch = (async (input: RequestInfo | URL) => {
        const url = String(input);
        requestedUrls.push(url);
        const body = pageByUrl[url] || '<html></html>';
        return new Response(body, { status: 200 });
      }) as typeof fetch;

      const confirmed = await fetchHkConfirmedRaceTimes({
        targetRaces: hkirTargets,
        delayMs: 0,
        fetchImpl: mockFetch,
      });

      // Simulcast (S1) にはリクエストを送信しないこと
      expect(requestedUrls.some((u) => u.includes('Racecourse=S1'))).toBe(false);
      expect(requestedUrls).toHaveLength(6); // 初回 + R4, R5, R6, R7, R8

      expect(confirmed).toHaveLength(4);
      expect(confirmed.map((c) => ({ id: c.raceId, utc: c.utcIso, jst: c.timeJst }))).toEqual([
        { id: '2026-hk-g1-12', utc: '2026-12-13T06:10:00.000Z', jst: '15:10' },
        { id: '2026-hk-g1-13', utc: '2026-12-13T06:50:00.000Z', jst: '15:50' },
        { id: '2026-hk-g1-14', utc: '2026-12-13T08:00:00.000Z', jst: '17:00' },
        { id: '2026-hk-g1-15', utc: '2026-12-13T08:50:00.000Z', jst: '17:50' },
      ]);
    });

    it('出馬表未公開日の場合は初回1リクエストのみで空配列を返すこと (Issue #326)', async () => {
      const target: RaceOutput = {
        id: '2026-hk-g1-15',
        organization: 'hkjc',
        country_code: 'HK',
        name: { ja: '香港カップ', en: 'LONGINES Hong Kong Cup', zh: '浪琴香港盃' },
        grade: 'G1',
        date: '2026-12-13',
        start_time: '2026-12-13T08:50:00.000Z',
        is_time_confirmed: false,
        course: { ja: 'シャティン', en: 'Sha Tin' },
        distance: 2000,
        track_type: 'turf',
        sex_constraint: 'none',
        age_constraint: '3yo_and_up',
        handicap: { code: 'weight_for_age', ja: '定量', en: 'Weight for Age' },
      };

      let callCount = 0;
      const mockFetch = (async () => {
        callCount++;
        return new Response('<html><body>No racecard published yet</body></html>', { status: 200 });
      }) as typeof fetch;

      const confirmed = await fetchHkConfirmedRaceTimes({
        targetRaces: [target],
        delayMs: 0,
        fetchImpl: mockFetch,
      });

      expect(callCount).toBe(1);
      expect(confirmed).toEqual([]);
    });
  });

  describe('getHkUpcomingWindowRange', () => {
    it('基準日から7日間の範囲を算出すること', () => {
      const { startDate, endDate } = getHkUpcomingWindowRange('2026-09-24');
      expect(startDate).toBe('2026-09-24');
      expect(endDate).toBe('2026-09-30');
    });
  });

  describe('HkRaceTimeFetcher & updateRaceTimes 統合', () => {
    let tmpDir: string;
    let tmpFilePath: string;

    it('updateRaceTimes で香港重賞の未確定時刻が確定値へ更新されること', async () => {
      tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hk-time-test-'));
      tmpFilePath = path.join(tmpDir, 'races.json');

      const sampleRaces: RaceOutput[] = [
        {
          id: '2026-hk-g3-sample-celebration',
          organization: 'hkjc',
          country_code: 'HK',
          name: {
            ja: 'セレブレーションカップ',
            en: 'Celebration Cup',
          },
          grade: 'G3',
          date: '2026-09-27',
          start_time: '2026-09-27T08:05:00.000Z',
          is_time_confirmed: false,
          course: { ja: 'シャティン', en: 'Sha Tin' },
          distance: 1400,
          track_type: 'turf',
          sex_constraint: 'none',
          age_constraint: '3yo_and_up',
          handicap: { code: 'handicap', ja: 'ハンデ', en: 'Handicap' },
        },
      ];

      fs.writeFileSync(tmpFilePath, JSON.stringify(sampleRaces, null, 2), 'utf-8');

      const hkFixtures: Record<string, HkjcRaceItem[]> = {
        '2026-09-27': [
          {
            raceNo: 7,
            raceName: 'Celebration Cup (Handicap)',
            time: '16:10', // 16:10 HKT -> 08:10 UTC (17:10 JST)
            course: 'Sha Tin',
          },
        ],
      };

      const customFetcher = new HkRaceTimeFetcher({ fixtures: hkFixtures });

      const result = await updateRaceTimes({
        filePath: tmpFilePath,
        referenceDate: '2026-09-24',
        organization: 'hkjc',
        fetchers: { hkjc: customFetcher },
      });

      expect(result.updatedRaces).toHaveLength(1);
      expect(result.updatedRaces[0].id).toBe('2026-hk-g3-sample-celebration');
      expect(result.updatedRaces[0].newTime).toBe('2026-09-27T08:10:00.000Z');

      const savedRaces: RaceOutput[] = JSON.parse(fs.readFileSync(tmpFilePath, 'utf-8'));
      expect(savedRaces[0].is_time_confirmed).toBe(true);
      expect(savedRaces[0].start_time).toBe('2026-09-27T08:10:00.000Z');

      // クリーンアップ
      fs.rmSync(tmpDir, { recursive: true, force: true });
    });
  });
});
