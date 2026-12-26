import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';
import { loadFranceRaceMaster, getFranceRaces } from '../../scripts/lib/france-races';
import type { Race } from '../../src/types/race';

describe('France Races Pipeline and Master Data (Issue #65)', () => {
  const rootDir = process.cwd();

  it('france_race_master.json が正常にロードでき、会場情報と2026年の121の重賞レース（平地＋障害）が含まれること', () => {
    const master = loadFranceRaceMaster(rootDir);
    expect(master.venues).toBeDefined();
    expect(Object.keys(master.venues).length).toBeGreaterThanOrEqual(11);
    expect(master.venues['ParisLongchamp']).toEqual({
      ja: 'パリロンシャン',
      en: 'ParisLongchamp',
      fr: 'ParisLongchamp',
    });
    expect(master.venues['Chantilly']).toEqual({
      ja: 'シャンティイ',
      en: 'Chantilly',
      fr: 'Chantilly',
    });
    expect(master.venues['Auteuil']).toEqual({
      ja: 'オートゥイユ',
      en: 'Auteuil',
      fr: 'Auteuil',
    });

    const races2026 = master.races.filter((r) => r.date.startsWith('2026-'));
    expect(races2026).toHaveLength(121);
  });

  it('2026年のグレード別のレース数が正確であること (G1: 36, G2: 24, G3: 61)', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races2026 = master.races.filter((r) => r.date.startsWith('2026-'));
    const g1 = races2026.filter((r) => r.grade === 'G1');
    const g2 = races2026.filter((r) => r.grade === 'G2');
    const g3 = races2026.filter((r) => r.grade === 'G3');

    expect(g1).toHaveLength(36);
    expect(g2).toHaveLength(24);
    expect(g3).toHaveLength(61);
  });

  it('全レースが型安全なスキーマ要件を満たしていること', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races = getFranceRaces(master, new Map());

    for (const r of races) {
      expect(r.id).toMatch(/^202[67]-france-(g1|g2|g3)-\d{2}$/);
      expect(r.organization).toBe('france_galop');
      expect(r.country_code).toBe('FR');
      expect(r.name.ja).toBeTruthy();
      expect(r.name.en).toBeTruthy();
      expect(r.name.fr).toBeTruthy();
      expect(r.date).toMatch(/^202[67]-\d{2}-\d{2}$/);
      expect(r.start_time).toMatch(/^202[67]-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/);
      expect(typeof r.is_time_confirmed).toBe('boolean');
      expect(r.course.ja).toBeTruthy();
      expect(r.course.en).toBeTruthy();
      expect(r.distance).toBeGreaterThan(0);
      expect(['turf', 'aw', 'obstacle']).toContain(r.track_type);
      expect(['none', 'filly_and_mare', 'colt_and_filly']).toContain(r.sex_constraint);
      expect(['2yo', '3yo', '3yo_and_up', '4yo_and_up', '4yo']).toContain(r.age_constraint);
      expect(r.handicap.code).toBe('weight_for_age');
    }

    // 2026年過去レース（<= 2026-09-20）はすべて確定ステータス、未来レースは未確定であること
    const races2026 = races.filter((r) => r.date.startsWith('2026-'));
    const pastRaces = races2026.filter((r) => r.date <= '2026-09-20');
    const futureRaces = races2026.filter((r) => r.date > '2026-09-20');
    expect(pastRaces).toHaveLength(92);
    expect(pastRaces.every((r) => r.is_time_confirmed === true)).toBe(true);
    expect(futureRaces).toHaveLength(29);
    expect(futureRaces.every((r) => r.is_time_confirmed === false)).toBe(true);
  });

  it('凱旋門賞をはじめとする主要G1レースの情報が正しく設定されていること', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races = getFranceRaces(master, new Map());

    // 凱旋門賞
    const arc = races.find((r) => r.name.ja === '凱旋門賞');
    expect(arc).toBeDefined();
    expect(arc?.name.en).toBe("Prix de l'Arc de Triomphe");
    expect(arc?.name.fr).toBe("Prix de l'Arc de Triomphe");
    expect(arc?.grade).toBe('G1');
    expect(arc?.date).toBe('2026-10-04');
    expect(arc?.start_time).toBe('2026-10-04T14:05:00.000Z'); // CEST 16:05 -> UTC 14:05
    expect(arc?.course.ja).toBe('パリロンシャン');
    expect(arc?.distance).toBe(2400);
    expect(arc?.track_type).toBe('turf');

    // ジョッケクリュブ賞（仏ダービー）
    const derby = races.find((r) => r.name.ja.includes('仏ダービー'));
    expect(derby).toBeDefined();
    expect(derby?.name.en).toBe('Prix du Jockey Club');
    expect(derby?.grade).toBe('G1');
    expect(derby?.date).toBe('2026-05-31');
    expect(derby?.course.ja).toBe('シャンティイ');
    expect(derby?.distance).toBe(2100);

    // ディアヌ賞（仏オークス）
    const diane = races.find((r) => r.name.ja.includes('仏オークス'));
    expect(diane).toBeDefined();
    expect(diane?.name.en).toBe('Prix de Diane');
    expect(diane?.grade).toBe('G1');
    expect(diane?.date).toBe('2026-06-14');
    expect(diane?.course.ja).toBe('シャンティイ');
    expect(diane?.sex_constraint).toBe('filly_and_mare');

    // ジャック・ル・マロワ賞
    const marois = races.find((r) => r.name.ja === 'ジャック・ル・マロワ賞');
    expect(marois).toBeDefined();
    expect(marois?.grade).toBe('G1');
    expect(marois?.date).toBe('2026-08-16');
    expect(marois?.course.ja).toBe('ドーヴィル');
    expect(marois?.distance).toBe(1600);
  });

  it('馬場種別AW（All Weather）のレースが正しく設定されていること', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races = getFranceRaces(master, new Map());

    const awRaces = races.filter((r) => r.track_type === 'aw');
    expect(awRaces.length).toBeGreaterThanOrEqual(2);
    expect(awRaces.some((r) => r.name.ja === 'ミエスク賞')).toBe(true);
    expect(awRaces.some((r) => r.name.ja === 'トマ・ブリョン賞')).toBe(true);
  });

  it('夏時間（CEST: UTC+2）と冬時間（CET: UTC+1）が正確に start_time に反映されていること', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races = getFranceRaces(master, new Map());

    // 夏時間のレース (2026-10-04, 16:05 CEST -> 14:05 UTC)
    const summerRace = races.find((r) => r.date === '2026-10-04' && r.name.ja === '凱旋門賞');
    expect(summerRace?.start_time).toBe('2026-10-04T14:05:00.000Z');

    // 冬時間のレース (2026-11-11, 15:15 CET -> 14:15 UTC)
    const winterRace = races.find((r) => r.date === '2026-11-11');
    expect(winterRace?.start_time).toBe('2026-11-11T14:15:00.000Z');
  });

  it('パリ大障害、オートゥイユ大ハードル、ラ・エ・ジュグラ賞等のオートゥイユ障害G1競走が正しく設定されていること', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races = getFranceRaces(master, new Map());

    // パリ大障害 (Grand Steeple-Chase de Paris)
    const grandSteeple = races.find((r) => r.name.en === 'Grand Steeple-Chase de Paris');
    expect(grandSteeple).toBeDefined();
    expect(grandSteeple?.name.ja).toBe('パリ大障害');
    expect(grandSteeple?.grade).toBe('G1');
    expect(grandSteeple?.track_type).toBe('obstacle');
    expect(grandSteeple?.course.ja).toBe('オートゥイユ');
    expect(grandSteeple?.course.en).toBe('Auteuil');
    expect(grandSteeple?.distance).toBe(6000);
    expect(grandSteeple?.date).toBe('2026-05-17');

    // オートゥイユ大ハードル (Grande Course de Haies d'Auteuil)
    const grandeCourse = races.find((r) => r.name.en === "Grande Course de Haies d'Auteuil");
    expect(grandeCourse).toBeDefined();
    expect(grandeCourse?.name.ja).toBe('オートゥイユ大ハードル');
    expect(grandeCourse?.grade).toBe('G1');
    expect(grandeCourse?.track_type).toBe('obstacle');
    expect(grandeCourse?.distance).toBe(5100);
    expect(grandeCourse?.date).toBe('2026-06-07');

    // ラ・エ・ジュグラ賞 (Prix La Haye Jousselin)
    const hayeJousselin = races.find((r) => r.name.en === 'Prix La Haye Jousselin');
    expect(hayeJousselin).toBeDefined();
    expect(hayeJousselin?.name.ja).toBe('ラエジュグラ賞');
    expect(hayeJousselin?.grade).toBe('G1');
    expect(hayeJousselin?.track_type).toBe('obstacle');
    expect(hayeJousselin?.distance).toBe(5500);
    expect(hayeJousselin?.date).toBe('2026-11-08');

    // 4歳障害G1 (フェルディナン・デュフォー賞)
    const ferdinand = races.find((r) => r.name.en === 'Prix Ferdinand Dufaure');
    expect(ferdinand).toBeDefined();
    expect(ferdinand?.grade).toBe('G1');
    expect(ferdinand?.track_type).toBe('obstacle');
    expect(ferdinand?.age_constraint).toBe('4yo');
  });

  it('public/data/races.json に全レースが保存され、JRA/NARにJP、FranceにFRが付与されていること', () => {
    const racesPath = path.join(rootDir, 'public', 'data', 'races.json');
    expect(fs.existsSync(racesPath)).toBe(true);
    const races: Race[] = JSON.parse(fs.readFileSync(racesPath, 'utf8'));

    expect(races.length).toBeGreaterThanOrEqual(1263);

    const jraRaces = races.filter((r) => r.organization === 'jra');
    const narRaces = races.filter((r) => r.organization === 'nar');
    const franceRaces = races.filter((r) => r.organization === 'france_galop');

    expect(jraRaces.filter((r) => r.date.startsWith('2026-'))).toHaveLength(140);
    expect(jraRaces.filter((r) => r.date.startsWith('2027-'))).toHaveLength(140);
    expect(jraRaces).toHaveLength(280);
    expect(narRaces.filter((r) => r.date.startsWith('2026-'))).toHaveLength(344);
    expect(narRaces.filter((r) => r.date.startsWith('2027-'))).toHaveLength(104);
    expect(narRaces).toHaveLength(448);
    expect(franceRaces.filter((r) => r.date.startsWith('2026-'))).toHaveLength(121);
    expect(franceRaces.filter((r) => r.date.startsWith('2027-'))).toHaveLength(21);
    expect(franceRaces).toHaveLength(142);

    expect(jraRaces.every((r) => r.country_code === 'JP')).toBe(true);
    expect(narRaces.every((r) => r.country_code === 'JP')).toBe(true);
    expect(franceRaces.every((r) => r.country_code === 'FR')).toBe(true);
  });

  it('フォワ賞（Prix Foy）の日程・発走時刻が 2026-09-06 17:35 CEST (15:35 UTC) に正しく設定されていること (Issue #134)', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races = getFranceRaces(master, new Map());

    const foy = races.find((r) => r.id === '2026-france-g2-19');
    expect(foy).toBeDefined();
    expect(foy?.name.ja).toBe('フォワ賞');
    expect(foy?.name.en).toBe('Prix Foy');
    expect(foy?.grade).toBe('G2');
    expect(foy?.date).toBe('2026-09-06');
    expect(foy?.start_time).toBe('2026-09-06T15:35:00.000Z');
    expect(foy?.is_time_confirmed).toBe(true);
    expect(foy?.course.ja).toBe('パリロンシャン');

    // ニエル賞・ヴェルメイユ賞・ムーランドロンシャン賞と同日開催であること
    const niel = races.find((r) => r.name.en === 'Prix Niel');
    const vermeille = races.find((r) => r.name.en === 'Prix Vermeille');
    const moulin = races.find((r) => r.name.en === 'Prix du Moulin de Longchamp');
    expect(niel?.date).toBe('2026-09-06');
    expect(vermeille?.date).toBe('2026-09-06');
    expect(moulin?.date).toBe('2026-09-06');
  });

  it('2027年1〜3月分および確定済み主要G1日程（21競走）が正しく設定され、races-2027.json に統合されていること (Issue #341)', () => {
    const master = loadFranceRaceMaster(rootDir);
    const races2027 = getFranceRaces(master, new Map()).filter((r) => r.date.startsWith('2027-'));

    expect(races2027).toHaveLength(21);
    expect(races2027.filter((r) => r.grade === 'G1')).toHaveLength(20);
    expect(races2027.filter((r) => r.grade === 'G3')).toHaveLength(1);
    expect(races2027.every((r) => r.is_time_confirmed === false)).toBe(true);
    expect(races2027.every((r) => !r.winner)).toBe(true);

    // 2027年Q1 (1〜3月) 重賞: エクスビュリ賞 (CET)
    const exbury = races2027.find((r) => r.id === '2027-france-g3-01');
    expect(exbury?.date).toBe('2027-03-21');
    expect(exbury?.name.en).toBe("Prix d'Exbury");
    expect(exbury?.start_time).toBe('2027-03-21T15:00:00.000Z');

    // 確定済み主要G1日程
    const byId = new Map(races2027.map((r) => [r.id, r]));
    expect(byId.get('2027-france-g1-01')?.date).toBe('2027-05-02'); // Prix Ganay
    expect(byId.get('2027-france-g1-02')?.date).toBe('2027-05-16'); // Poule d'Essai des Poulains
    expect(byId.get('2027-france-g1-03')?.date).toBe('2027-05-16'); // Poule d'Essai des Pouliches
    expect(byId.get('2027-france-g1-04')?.date).toBe('2027-05-23'); // Grand Steeple-Chase de Paris
    expect(byId.get('2027-france-g1-05')?.date).toBe('2027-06-06'); // Prix du Jockey Club
    expect(byId.get('2027-france-g1-06')?.date).toBe('2027-06-20'); // Prix de Diane
    expect(byId.get('2027-france-g1-07')?.date).toBe('2027-07-04'); // Grand Prix de Saint-Cloud
    expect(byId.get('2027-france-g1-08')?.date).toBe('2027-07-14'); // Grand Prix de Paris
    expect(byId.get('2027-france-g1-16')?.date).toBe('2027-10-03'); // Prix de l'Arc de Triomphe
    expect(byId.get('2027-france-g1-17')?.date).toBe('2027-11-13'); // Prix Cambaceres
    expect(byId.get('2027-france-g1-19')?.date).toBe('2027-11-14'); // Prix La Haye Jousselin

    // public/data/races-2027.json への統合確認
    const races2027Path = path.join(rootDir, 'public', 'data', 'races-2027.json');
    const all2027: Race[] = JSON.parse(fs.readFileSync(races2027Path, 'utf8'));
    const fr2027 = all2027.filter((r) => r.organization === 'france_galop');
    expect(fr2027).toHaveLength(21);
    expect(fr2027.every((r) => r.country_code === 'FR')).toBe(true);
  });
});

