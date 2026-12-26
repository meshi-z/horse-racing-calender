import { describe, it, expect } from 'vitest';
import { loadSaudiRaceMaster, getSaudiRaces } from '../../scripts/lib/saudi-races';
import { getRaceOriginLanguage } from '../../src/libs/raceLanguage';
import type { Race } from '../../src/types/race';

describe('saudi-races', () => {
  it('src/data/saudi_race_master.json が正しく読み込まれ必須プロパティを持つこと', () => {
    const master = loadSaudiRaceMaster();
    expect(master.venues['King Abdulaziz']).toBeDefined();
    expect(master.races.length).toBeGreaterThanOrEqual(9);

    const ids = new Set<string>();
    for (const race of master.races) {
      expect(race.id).toMatch(/^2027-sa-g[123]-\d{2}$/);
      expect(ids.has(race.id)).toBe(false);
      ids.add(race.id);

      expect(race.organization).toBe('jcsa');
      expect(race.country_code).toBe('SA');
      expect(race.name.ja).toBeTruthy();
      expect(race.name.en).toBeTruthy();
      expect(race.name.fr).toBeTruthy();
      expect(race.name.zh).toBeTruthy();
      expect(race.date).toMatch(/^2027-\d{2}-\d{2}$/);
      expect(race.start_time).toMatch(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.000Z$/);
      expect(race.course.en).toBe('King Abdulaziz');
      expect(race.distance).toBeGreaterThan(0);
      expect(['turf', 'dirt']).toContain(race.track_type);
      // 一次ソース未確定のため初期状態は未確定時刻
      expect(race.is_time_confirmed).toBe(false);
    }
  });

  it('Saudi Derby が2027年に G2 として登録されていること', () => {
    const master = loadSaudiRaceMaster();
    const saudiDerby = master.races.find((r) => r.name.en === 'Saudi Derby');
    expect(saudiDerby).toBeDefined();
    expect(saudiDerby?.grade).toBe('G2');
    expect(saudiDerby?.date).toBe('2027-02-06');
    expect(saudiDerby?.distance).toBe(1600);
    expect(saudiDerby?.track_type).toBe('dirt');
  });

  it('The Saudi Cup が G1・1800m・dirt・2027-02-06 で登録されていること', () => {
    const master = loadSaudiRaceMaster();
    const saudiCup = master.races.find((r) => r.name.en === 'The Saudi Cup');
    expect(saudiCup).toBeDefined();
    expect(saudiCup?.grade).toBe('G1');
    expect(saudiCup?.date).toBe('2027-02-06');
    expect(saudiCup?.distance).toBe(1800);
    expect(saudiCup?.track_type).toBe('dirt');
  });

  it('getSaudiRaces で confirmedTimesMap の確定時刻が正しくマージされること', () => {
    const master = loadSaudiRaceMaster();
    const confirmedMap = new Map([
      [
        '2027-sa-g1-02',
        {
          start_time: '2027-02-06T17:40:00.000Z',
          is_time_confirmed: true,
        },
      ],
    ]);

    const races = getSaudiRaces(master, confirmedMap);
    const saudiCup = races.find((r) => r.id === '2027-sa-g1-02');
    expect(saudiCup?.start_time).toBe('2027-02-06T17:40:00.000Z');
    expect(saudiCup?.is_time_confirmed).toBe(true);
  });

  it('SA / jcsa の原語判定が英語 (en) になること', () => {
    const mockRace = {
      id: '2027-sa-g1-02',
      organization: 'jcsa',
      country_code: 'SA',
    } as Race;
    expect(getRaceOriginLanguage(mockRace)).toBe('en');
  });
});
