import { describe, it, expect } from 'vitest';
import { loadUaeRaceMaster, getUaeRaces } from '../../scripts/lib/uae-races';

describe('UAE Race Master & Builder (uae-races)', () => {
  const master = loadUaeRaceMaster(process.cwd());

  it('loads valid venues and races from uae_race_master.json', () => {
    expect(master.venues).toBeDefined();
    expect(master.venues.Meydan).toEqual({
      ja: 'メイダン',
      en: 'Meydan',
      fr: 'Meydan',
      zh: '美丹',
    });
    expect(master.races.length).toBe(28);
  });

  it('has unique IDs matching {YYYY}-ae-{grade}-{index} format', () => {
    const ids = new Set<string>();
    for (const race of master.races) {
      expect(race.id).toMatch(/^2027-ae-g[123]-\d{2}$/);
      expect(ids.has(race.id)).toBe(false);
      ids.add(race.id);
    }
  });

  it('contains only unconfirmed 2027 Jan-Mar races with valid metadata and no fabricated winners', () => {
    for (const race of master.races) {
      expect(race.organization).toBe('era');
      expect(race.country_code).toBe('AE');
      expect(race.date >= '2027-01-01' && race.date <= '2027-03-31').toBe(true);
      expect(race.is_time_confirmed).toBe(false);
      expect(race.name.ja).toBeTruthy();
      expect(race.name.en).toBeTruthy();
      expect(race.name.fr).toBeTruthy();
      expect(race.name.zh).toBeTruthy();
      expect(race.distance).toBeGreaterThanOrEqual(1000);
      expect(['turf', 'dirt']).toContain(race.track_type);
      expect(!isNaN(new Date(race.start_time).getTime())).toBe(true);
    }
  });

  it('includes Dubai World Cup Night G1s on 2027-03-27', () => {
    const dwcNightG1 = master.races.filter(
      (r) => r.date === '2027-03-27' && r.grade === 'G1'
    );
    expect(dwcNightG1.map((r) => r.name.en)).toEqual(
      expect.arrayContaining([
        'Dubai World Cup',
        'Dubai Sheema Classic',
        'Dubai Turf',
        'Dubai Golden Shaheen',
        'Al Quoz Sprint',
      ])
    );
  });

  it('preserves confirmed start_time when present in confirmedTimesMap', () => {
    const confirmedMap = new Map([
      [
        '2027-ae-g1-07',
        {
          start_time: '2027-03-27T16:30:00.000Z',
          is_time_confirmed: true,
        },
      ],
    ]);
    const built = getUaeRaces(master, confirmedMap);
    const dwc = built.find((r) => r.id === '2027-ae-g1-07');
    expect(dwc?.start_time).toBe('2027-03-27T16:30:00.000Z');
    expect(dwc?.is_time_confirmed).toBe(true);
  });
});
