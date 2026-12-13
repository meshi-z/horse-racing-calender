import { describe, it, expect } from 'vitest';
import {
  extractConfirmedRaceTimesMap,
  isCompatibleExistingRace,
  resolveJraFallbackCondition,
  parseIcs,
  VALID_JRA_GRADES,
} from '../../scripts/parse-races';

describe('parse-races confirmed race time preservation', () => {
  it('is_time_confirmed が true のレースのみ抽出し、ID および 日付_レース名 をキーとするマップを生成すること', () => {
    const existingRaces = [
      {
        id: '2026-jra-jg3-04',
        name: { ja: '阪神ジャンプステークス' },
        date: '2026-09-19',
        start_time: '2026-09-19T02:20:00.000Z',
        is_time_confirmed: true,
      },
      {
        id: '2026-jra-g2-26',
        name: { ja: '産経賞オールカマー' },
        date: '2026-09-20',
        start_time: '2026-09-20T06:45:00.000Z',
        is_time_confirmed: true,
      },
      {
        id: '2026-jra-g1-10',
        name: { ja: '有馬記念' },
        date: '2026-12-27',
        start_time: '2026-12-27T06:40:00.000Z',
        is_time_confirmed: false,
      },
    ];

    const map = extractConfirmedRaceTimesMap(existingRaces);

    // 有馬記念（未確定）は含まれない
    expect(map.has('2026-jra-g1-10')).toBe(false);
    expect(map.has('2026-12-27_有馬記念')).toBe(false);

    // 阪神ジャンプステークス（確定済み）はIDでも 日付_レース名 でも取得可能
    expect(map.has('2026-jra-jg3-04')).toBe(true);
    expect(map.get('2026-jra-jg3-04')).toEqual({
      start_time: '2026-09-19T02:20:00.000Z',
      is_time_confirmed: true,
      date: '2026-09-19',
    });
    expect(map.has('2026-09-19_阪神ジャンプステークス')).toBe(true);
    expect(map.get('2026-09-19_阪神ジャンプステークス')).toEqual({
      start_time: '2026-09-19T02:20:00.000Z',
      is_time_confirmed: true,
      date: '2026-09-19',
    });

    // 産経賞オールカマーも同様
    expect(map.has('2026-jra-g2-26')).toBe(true);
    expect(map.get('2026-jra-g2-26')?.start_time).toBe('2026-09-20T06:45:00.000Z');
    expect(map.get('2026-jra-g2-26')?.date).toBe('2026-09-20');
  });

  it('不正な start_time (NaN) を持つレースは除外されること (Issue #134)', () => {
    const invalidRaces = [
      {
        id: '2026-us-g2-89',
        name: { ja: 'フラワーボウルステークス' },
        date: '2026-09-05',
        start_time: '2026-08-36T21:30:00.000Z',
        is_time_confirmed: true,
      },
      {
        id: '2026-us-g1-01',
        name: { ja: 'ペガサスワールドカップ' },
        date: '2026-01-24',
        start_time: '2026-01-24T22:40:00.000Z',
        is_time_confirmed: true,
      },
    ];

    const map = extractConfirmedRaceTimesMap(invalidRaces);
    expect(map.has('2026-us-g2-89')).toBe(false);
    expect(map.has('2026-09-05_フラワーボウルステークス')).toBe(false);
    expect(map.has('2026-us-g1-01')).toBe(true);
  });

  it('空配列または確定済みレースが存在しない場合は空のマップを返すこと', () => {
    const map = extractConfirmedRaceTimesMap([]);
    expect(map.size).toBe(0);

    const mapUnconfirmed = extractConfirmedRaceTimesMap([
      {
        id: '2026-jra-g1-01',
        name: { ja: 'フェブラリーステークス' },
        date: '2026-02-22',
        start_time: '2026-02-22T06:40:00.000Z',
        is_time_confirmed: false,
      },
    ]);
    expect(mapUnconfirmed.size).toBe(0);
  });

  it('NARレース（ダートグレード・南関重賞・ばんえい等）の確定時刻も同様に保持されること', () => {
    const existingNarRaces = [
      {
        id: '2026-nar-jpn1-01',
        name: { ja: '川崎記念' },
        date: '2026-04-08',
        start_time: '2026-04-08T11:10:00.000Z',
        is_time_confirmed: true,
      },
      {
        id: '2026-nar-local-01',
        name: { ja: '帯広記念' },
        date: '2026-01-02',
        start_time: '2026-01-02T10:45:00.000Z',
        is_time_confirmed: true,
      },
      {
        id: '2026-nar-s1-01',
        name: { ja: '桜花賞' },
        date: '2026-03-25',
        start_time: '2026-03-25T07:30:00.000Z',
        is_time_confirmed: false,
      },
    ];

    const map = extractConfirmedRaceTimesMap(existingNarRaces);

    // 未確定の桜花賞は含まれない
    expect(map.has('2026-nar-s1-01')).toBe(false);

    // 川崎記念（Jpn1）は保持される
    expect(map.has('2026-nar-jpn1-01')).toBe(true);
    expect(map.get('2026-nar-jpn1-01')?.start_time).toBe('2026-04-08T11:10:00.000Z');
    expect(map.get('2026-04-08_川崎記念')?.is_time_confirmed).toBe(true);

    // 帯広記念（ばんえい）は保持される
    expect(map.has('2026-nar-local-01')).toBe(true);
    expect(map.get('2026-nar-local-01')?.start_time).toBe('2026-01-02T10:45:00.000Z');
  });

  it('代替開催（is_rescheduled: true）レースの変更後開催日・当初予定日も保持し、当初予定日キーでも参照できること', () => {
    const map = extractConfirmedRaceTimesMap([
      {
        id: '2027-jra-g3-08',
        name: { ja: 'デイリー杯クイーンカップ' },
        date: '2027-02-15',
        original_date: '2027-02-13',
        is_rescheduled: true,
        start_time: '2027-02-15T06:45:00.000Z',
        is_time_confirmed: true,
      },
    ]);

    const expected = {
      start_time: '2027-02-15T06:45:00.000Z',
      is_time_confirmed: true,
      date: '2027-02-15',
      is_rescheduled: true,
      original_date: '2027-02-13',
    };
    expect(map.get('2027-jra-g3-08')).toEqual(expected);
    expect(map.get('2027-02-15_デイリー杯クイーンカップ')).toEqual(expected);
    expect(map.get('2027-02-13_デイリー杯クイーンカップ')).toEqual(expected);
  });

  it('次年度JRA条件解決で前方一致する「京成杯」と「京成杯オータムハンデキャップ」を誤マッチせず、リステッド(L)を除外判定できること', () => {
    const baseRaces = [
      {
        raceName: '京成杯',
        distance: 2000,
        track_type: 'turf' as const,
        sex_constraint: 'none' as const,
        age_constraint: '3yo' as const,
      },
      {
        raceName: '京成杯オータムH',
        distance: 1600,
        track_type: 'turf' as const,
        sex_constraint: 'none' as const,
        age_constraint: '3yo_and_up' as const,
      },
    ];

    const keisei = resolveJraFallbackCondition(2027, '京成杯', baseRaces);
    expect(keisei.condition.distance).toBe(2000);
    expect(keisei.condition.age_constraint).toBe('3yo');

    const keiseiAh = resolveJraFallbackCondition(2027, '京成杯オータムハンデキャップ', baseRaces);
    expect(keiseiAh.condition.distance).toBe(1600);
    expect(keiseiAh.condition.age_constraint).toBe('3yo_and_up');

    const fukushimaJump = resolveJraFallbackCondition(2027, '福島ジャンプステークス', baseRaces);
    expect(fukushimaJump.condition.distance).toBe(3350);
    expect(fukushimaJump.condition.track_type).toBe('obstacle');

    const parsedIcs = parseIcs([
      'BEGIN:VCALENDAR',
      'BEGIN:VEVENT',
      'DTSTART;VALUE=DATE:20271129',
      'LOCATION:東京競馬場',
      'SUMMARY:フランスギャロ賞キャピタルステークス(L)',
      'END:VEVENT',
      'END:VCALENDAR',
    ].join('\n'));
    expect(parsedIcs).toHaveLength(1);
    expect(parsedIcs[0].grade).toBe('L');
    expect(VALID_JRA_GRADES.has(parsedIcs[0].grade)).toBe(false);
  });

  it('連番IDがずれて別レースになった場合でも isCompatibleExistingRace が誤引き継ぎを防ぎ、複合キーで元レースを特定できること', () => {
    const oldOguri = {
      id: '2027-nar-local-48',
      name: { ja: 'オグリキャップ記念' },
      course: { ja: '笠松' },
      date: '2027-05-27',
      start_time: '2027-05-27T07:35:00.000Z',
      is_time_confirmed: true,
    };
    const newKikusui = {
      date: '2027-04-02',
      name: { ja: '菊水賞' },
      course: { ja: '園田' },
    };
    const nagoyaSpring = {
      date: '2027-02-25',
      name: { ja: 'スプリングカップ' },
      course: { ja: '名古屋' },
    };
    const mizusawaSpring = {
      date: '2027-03-08',
      name: { ja: 'スプリングカップ' },
      course: { ja: '水沢' },
    };

    expect(isCompatibleExistingRace(oldOguri, newKikusui)).toBe(false);
    expect(isCompatibleExistingRace(nagoyaSpring, mizusawaSpring)).toBe(false);
    // 同日または7日以内の異場同名レースでも false を返すこと
    expect(isCompatibleExistingRace(nagoyaSpring, { date: '2027-02-25', name: { ja: 'スプリングカップ' }, course: { ja: '水沢' } })).toBe(false);
    expect(isCompatibleExistingRace(nagoyaSpring, { date: '2027-02-28', name: { ja: 'スプリングカップ' }, course: { ja: '水沢' } })).toBe(false);
    expect(isCompatibleExistingRace(oldOguri, { date: '2027-05-27', name: { ja: 'オグリキャップ記念' }, course: { ja: '笠松' } })).toBe(true);
    expect(isCompatibleExistingRace(oldOguri, { date: '2027-05-28', name: { ja: 'オグリキャップ記念' }, course: { ja: '笠松' } })).toBe(true);

    const map = extractConfirmedRaceTimesMap([oldOguri]);
    expect(map.get('2027-05-27_笠松_オグリキャップ記念')?.start_time).toBe('2027-05-27T07:35:00.000Z');
  });
});
