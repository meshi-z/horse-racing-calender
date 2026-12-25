import { describe, it, expect } from 'vitest';
import {
  parseUaeTimeToIsoAndJst,
  uaeRaceMatches,
  uaeCourseMatches,
  parseSportingLifeUaeRacecardsJson,
} from '../../scripts/lib/uae-syutsuba';
import type { RaceOutput } from '../../scripts/update-race-times';

describe('UAE Syutsuba & Time Conversion (uae-syutsuba)', () => {
  it('converts GST (UTC+4, no DST) to UTC ISO and JST accurately', () => {
    const result = parseUaeTimeToIsoAndJst('2027-03-27', '20:35');
    expect(result.utcIso).toBe('2027-03-27T16:35:00.000Z');
    expect(result.timeJst).toBe('01:35');
    expect(result.rawTime).toBe('01:35 JST');
  });

  it('matches UAE race names ignoring sponsor prefixes', () => {
    expect(
      uaeRaceMatches('Dubai World Cup', 'Dubai World Cup Sponsored By Emirates Airline (Group 1)')
    ).toBe(true);
    expect(
      uaeRaceMatches('Al Maktoum Challenge', 'Al Maktoum Challenge presented by Longines (Group 1)')
    ).toBe(true);
    expect(uaeRaceMatches('Dubai Turf', 'Dubai Sheema Classic')).toBe(false);
  });

  it('matches Meydan course name', () => {
    expect(uaeCourseMatches('Meydan', 'Meydan')).toBe(true);
    expect(uaeCourseMatches('Meydan', 'Ascot')).toBe(false);
  });

  it('extracts confirmed race times from Sporting Life fixture JSON', () => {
    const targetRaces: RaceOutput[] = [
      {
        id: '2027-ae-g1-07',
        organization: 'era',
        country_code: 'AE',
        name: { ja: 'ドバイワールドカップ', en: 'Dubai World Cup' },
        grade: 'G1',
        date: '2027-03-27',
        start_time: '2027-03-27T16:35:00.000Z',
        is_time_confirmed: false,
        course: { ja: 'メイダン', en: 'Meydan' },
        distance: 2000,
        track_type: 'dirt',
        sex_constraint: 'none',
        age_constraint: '3yo_and_up',
        handicap: { code: 'weight_for_age', ja: '定量', en: 'Weight for Age' },
      },
    ];

    const meetings = [
      {
        meeting_summary: { course: { name: 'Meydan' } },
        races: [
          {
            name: 'Dubai World Cup Sponsored By Emirates Airline',
            course_name: 'Meydan',
            date: '2027-03-27',
            time: '20:30',
          },
        ],
      },
    ];

    const confirmed = parseSportingLifeUaeRacecardsJson(meetings, targetRaces, '2027-03-27');
    expect(confirmed).toHaveLength(1);
    expect(confirmed[0].raceId).toBe('2027-ae-g1-07');
    expect(confirmed[0].utcIso).toBe('2027-03-27T16:30:00.000Z');
    expect(confirmed[0].timeJst).toBe('01:30');
  });
});
