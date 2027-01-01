import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import type { Race } from '../../src/types/race';

describe('public/data/races.json integrity check', () => {
  it('races.json が存在し、PRD v1.19.0 の Race 型に準拠していること', () => {
    const filePath = path.resolve(process.cwd(), 'public/data/races.json');
    expect(fs.existsSync(filePath)).toBe(true);

    const rawData = fs.readFileSync(filePath, 'utf-8');
    const races = JSON.parse(rawData) as Race[];

    expect(Array.isArray(races)).toBe(true);
    expect(races.length).toBeGreaterThan(0);

    const validOrganizations = ['jra', 'nar', 'france_galop', 'bha', 'equibase', 'hkjc', 'hri', 'racing_australia', 'era', 'jcsa'];
    const validGrades = [
      'G1', 'G2', 'G3', 'J.G1', 'J.G2', 'J.G3',
      'Jpn1', 'Jpn2', 'Jpn3', 'S1', 'S2', 'S3', 'local_grade'
    ];
    const validTrackTypes = ['turf', 'dirt', 'obstacle', 'banei', 'aw'];
    const validSexConstraints = ['filly_and_mare', 'colt_and_filly', 'none'];
    const validAgeConstraints = ['2yo', '3yo', '3yo_and_up', '4yo_and_up', '4yo'];
    const validHandicapCodes = ['weight_for_age', 'special_weight', 'set_weight', 'handicap'];
    const validCountryCodes = ['JP', 'FR', 'GB', 'US', 'HK', 'IE', 'AU', 'AE', 'SA'];

    for (const race of races) {
      expect(typeof race.id).toBe('string');
      expect(validOrganizations).toContain(race.organization);
      expect(validCountryCodes).toContain(race.country_code);
      expect(typeof race.name.ja).toBe('string');
      expect(typeof race.name.en).toBe('string');
      expect(race.name.en).not.toMatch(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/);
      expect(race.name.en).not.toBe(race.name.ja);
      expect(validGrades).toContain(race.grade);
      expect(race.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      const [y, m, d] = race.date.split('-').map(Number);
      const dateObj = new Date(Date.UTC(y, m - 1, d));
      expect(dateObj.getUTCFullYear()).toBe(y);
      expect(dateObj.getUTCMonth()).toBe(m - 1);
      expect(dateObj.getUTCDate()).toBe(d);

      expect(typeof race.start_time).toBe('string');
      expect(race.start_time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/);
      expect(isNaN(new Date(race.start_time).getTime())).toBe(false);
      expect(typeof race.is_time_confirmed).toBe('boolean');
      expect(typeof race.course.ja).toBe('string');
      expect(typeof race.course.en).toBe('string');
      expect(typeof race.distance).toBe('number');
      expect(validTrackTypes).toContain(race.track_type);
      expect(validSexConstraints).toContain(race.sex_constraint);
      expect(validAgeConstraints).toContain(race.age_constraint);
      expect(validHandicapCodes).toContain(race.handicap.code);
      expect(typeof race.handicap.ja).toBe('string');
      expect(typeof race.handicap.en).toBe('string');
    }
  });

  it('全レースの英語名 (name.en) に日本語文字が含まれず、正しく英語化されていること', () => {
    const filePath = path.resolve(process.cwd(), 'public/data/races.json');
    const rawData = fs.readFileSync(filePath, 'utf-8');
    const races = JSON.parse(rawData) as Race[];

    for (const race of races) {
      expect(race.name.en).not.toMatch(/[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff]/);
      expect(race.name.en.trim().length).toBeGreaterThan(0);
      expect(race.name.en).not.toBe(race.name.ja);
    }
  });

  it('JRA重賞、NAR重賞（ばんえい含む）、フランス重賞が正しく統合されていること', () => {
    const filePath = path.resolve(process.cwd(), 'public/data/races.json');
    const rawData = fs.readFileSync(filePath, 'utf-8');
    const races = JSON.parse(rawData) as Race[];

    const jraRaces = races.filter((r) => r.organization === 'jra');
    const jra2026 = jraRaces.filter((r) => r.date.startsWith('2026-'));
    const jra2027 = jraRaces.filter((r) => r.date.startsWith('2027-'));
    const narRaces = races.filter((r) => r.organization === 'nar');
    const nar2026 = narRaces.filter((r) => r.date.startsWith('2026-'));
    const nar2027 = narRaces.filter((r) => r.date.startsWith('2027-'));
    const franceRaces = races.filter((r) => r.organization === 'france_galop');

    expect(jra2026.length).toBe(140);
    expect(jra2027.length).toBe(140);
    expect(jraRaces.length).toBe(280);
    expect(nar2026.length).toBe(344);
    expect(nar2027.length).toBe(104);
    expect(narRaces.length).toBe(448);
    expect(franceRaces.filter((r) => r.date.startsWith('2026-')).length).toBe(121);
    expect(franceRaces.filter((r) => r.date.startsWith('2027-')).length).toBe(21);
    expect(franceRaces.length).toBe(142);

    // ばんえい競馬の検証
    const baneiRaces = races.filter((r) => r.track_type === 'banei');
    expect(baneiRaces.filter((r) => r.date.startsWith('2026-')).length).toBe(27);
    expect(baneiRaces.filter((r) => r.date.startsWith('2027-')).length).toBe(9);
    expect(baneiRaces.length).toBe(36);
    for (const r of baneiRaces) {
      expect(r.course.ja).toBe('帯広');
      expect(r.course.en).toBe('Obihiro');
      expect(r.distance).toBe(200);
      expect(r.organization).toBe('nar');
    }

    // ダートグレード競走の検証
    const jpnRaces = races.filter((r) => ['Jpn1', 'Jpn2', 'Jpn3'].includes(r.grade));
    expect(jpnRaces.length).toBeGreaterThan(40);

    // 南関東重賞の検証
    const sRaces = races.filter((r) => ['S1', 'S2', 'S3'].includes(r.grade));
    expect(sRaces.length).toBeGreaterThan(40);

    // オーストラリア重賞の検証
    const australiaRaces = races.filter((r) => r.organization === 'racing_australia');
    expect(australiaRaces.length).toBe(540);
    expect(australiaRaces.filter((r) => r.grade === 'G1').length).toBe(118);
    expect(australiaRaces.filter((r) => r.grade === 'G2').length).toBe(144);
    expect(australiaRaces.filter((r) => r.grade === 'G3').length).toBe(278);
  });

  it('2027年度のJRA・NAR・HKJC・Australia重賞データ（races-2027.json / index.json）が公式番組仕様に準拠していること (Issue #328, #337, #338, #339)', () => {
    const shard2027Path = path.resolve(process.cwd(), 'public/data/races-2027.json');
    const indexPath = path.resolve(process.cwd(), 'public/data/index.json');
    expect(fs.existsSync(shard2027Path)).toBe(true);
    expect(fs.existsSync(indexPath)).toBe(true);

    const races2027 = JSON.parse(fs.readFileSync(shard2027Path, 'utf-8')) as Race[];
    const indexData = JSON.parse(fs.readFileSync(indexPath, 'utf-8'));

    expect(races2027).toHaveLength(593);
    expect(races2027.filter((r) => r.organization === 'jra')).toHaveLength(140);
    expect(races2027.filter((r) => r.organization === 'nar')).toHaveLength(104);
    expect(races2027.filter((r) => r.organization === 'france_galop')).toHaveLength(21);
    expect(races2027.filter((r) => r.organization === 'equibase')).toHaveLength(74);
    expect(races2027.filter((r) => r.organization === 'hkjc')).toHaveLength(22);
    expect(races2027.filter((r) => r.organization === 'racing_australia')).toHaveLength(195);
    expect(races2027.filter((r) => r.organization === 'era')).toHaveLength(28);
    expect(races2027.filter((r) => r.organization === 'jcsa')).toHaveLength(9);
    expect(indexData.yearCounts['2026']).toBe(1681);
    expect(indexData.yearCounts['2027']).toBe(593);
    expect(indexData.totalRaces).toBe(2274);

    // 日付年度整合性、型・スキーマ整合性、リステッド(L)除外
    for (const r of races2027) {
      expect(r.date.startsWith('2027-')).toBe(true);
      expect(typeof r.is_time_confirmed).toBe('boolean');
      if (r.winner) {
        expect(typeof r.winner.name?.ja).toBe('string');
        expect(r.winner.name.ja.trim().length).toBeGreaterThan(0);
      }
      expect(r.name.ja).not.toContain('キャピタルステークス');
    }

    // 新設・移設・条件変更レースのピンポイント検証
    const fukushimaJump = races2027.find((r) => r.name.ja === '福島ジャンプステークス');
    expect(fukushimaJump).toBeDefined();
    expect(fukushimaJump?.date).toBe('2027-07-03');
    expect(fukushimaJump?.course.ja).toBe('福島');
    expect(fukushimaJump?.grade).toBe('J.G3');
    expect(fukushimaJump?.track_type).toBe('obstacle');
    expect(fukushimaJump?.distance).toBe(3350);
    expect(fukushimaJump?.age_constraint).toBe('3yo_and_up');
    expect(fukushimaJump?.name.en).toBe('Fukushima Jump Stakes');

    const elm = races2027.find((r) => r.name.ja === 'エルムステークス');
    expect(elm?.date).toBe('2027-08-01');
    expect(elm?.course.ja).toBe('函館');
    expect(elm?.distance).toBe(1700);

    const milers = races2027.find((r) => r.name.ja === '読売マイラーズカップ');
    expect(milers?.date).toBe('2027-04-25');
    expect(milers?.course.ja).toBe('阪神');
    expect(milers?.distance).toBe(1600);

    const kyotoJump = races2027.find((r) => r.name.ja === '京都ジャンプステークス');
    expect(kyotoJump?.date).toBe('2027-05-15');
    expect(kyotoJump?.age_constraint).toBe('4yo_and_up');

    const kyotoHighJump = races2027.find((r) => r.name.ja === '京都ハイジャンプ');
    expect(kyotoHighJump?.date).toBe('2027-11-06');
    expect(kyotoHighJump?.age_constraint).toBe('3yo_and_up');

    const keiseiAh = races2027.find((r) => r.name.ja === '京成杯オータムハンデキャップ');
    expect(keiseiAh?.distance).toBe(1600);
    expect(keiseiAh?.age_constraint).toBe('3yo_and_up');

    // G2昇格申請中の5競走が一次ソース(ICS)通りG3で登録されていること
    for (const pendingName of ['根岸ステークス', 'オーシャンステークス', 'キーンランドカップ', 'みやこステークス', '武蔵野ステークス']) {
      const target = races2027.find((r) => r.name.ja === pendingName);
      expect(target?.grade, `${pendingName} should remain G3 until approved`).toBe('G3');
    }

    // 2027年度 NAR 主要変更・ダートグレード検証 (Issue #337)
    const jbcClassic = races2027.find((r) => r.name.ja === 'JBCクラシック');
    expect(jbcClassic?.date).toBe('2027-11-03');
    expect(jbcClassic?.course.ja).toBe('大井');
    expect(jbcClassic?.grade).toBe('Jpn1');

    const jbc2yo = races2027.find((r) => r.name.ja === 'JBC2歳優駿');
    expect(jbc2yo?.date).toBe('2027-11-03');
    expect(jbc2yo?.course.ja).toBe('門別');
    expect(jbc2yo?.grade).toBe('Jpn3');

    const oguri = races2027.find((r) => r.name.ja === 'オグリキャップ記念');
    expect(oguri?.date).toBe('2027-05-27');
    expect(oguri?.course.ja).toBe('笠松');
    expect(oguri?.grade).toBe('local_grade');

    const jpnJrGp = races2027.find((r) => r.name.ja === 'ジャパンジュニアグランプリ');
    expect(jpnJrGp?.date).toBe('2027-11-25');
    expect(jpnJrGp?.course.ja).toBe('園田');
    expect(jpnJrGp?.grade).toBe('Jpn2');

    const goldTrophy = races2027.find((r) => r.name.ja === 'ゴールドトロフィー');
    expect(goldTrophy?.date).toBe('2027-12-22');
    expect(goldTrophy?.course.ja).toBe('園田');
    expect(goldTrophy?.grade).toBe('Jpn3');
  });
});
