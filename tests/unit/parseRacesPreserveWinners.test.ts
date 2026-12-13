import { describe, it, expect } from 'vitest';
import { extractRaceWinnersMap, reconcileRaceWinnersMaster } from '../../scripts/parse-races';

describe('parse-races race winner preservation', () => {
  it('winner を持つレースのみ抽出し、ID および 日付_レース名 をキーとするマップを生成すること', () => {
    const existingRaces = [
      {
        id: '2026-jra-g1-10',
        name: { ja: '日本ダービー' },
        date: '2026-05-31',
        winner: {
          name: { ja: 'ロブチェン', en: 'Lovcen' },
          jockey: { ja: '松山弘平', en: 'Kohei Matsuyama' },
          horse_number: 17,
          time: '2:22.7',
        },
      },
      {
        id: '2026-jra-g1-24',
        name: { ja: '有馬記念' },
        date: '2026-12-27',
        // winner なし
      },
    ];

    const map = extractRaceWinnersMap(existingRaces);

    // 有馬記念（winner なし）は含まれない
    expect(map.has('2026-jra-g1-24')).toBe(false);
    expect(map.has('2026-12-27_有馬記念')).toBe(false);

    // 日本ダービー（winner あり）はIDでも 日付_レース名 でも取得可能
    expect(map.has('2026-jra-g1-10')).toBe(true);
    expect(map.get('2026-jra-g1-10')?.name.ja).toBe('ロブチェン');
    expect(map.has('2026-05-31_日本ダービー')).toBe(true);
    expect(map.get('2026-05-31_日本ダービー')?.name.ja).toBe('ロブチェン');
  });

  it('winner が空オブジェクトまたは name を持たない場合は除外されること', () => {
    const invalidRaces = [
      {
        id: '2026-jra-g1-01',
        name: { ja: 'フェブラリーステークス' },
        date: '2026-02-22',
        winner: {} as any,
      },
    ];

    const map = extractRaceWinnersMap(invalidRaces);
    expect(map.has('2026-jra-g1-01')).toBe(false);
  });

  it('日付_競馬場_レース名 の複合キーでも勝ち馬を保持でき、異場同名や連番IDずれ時にも混同しないこと', () => {
    const map = extractRaceWinnersMap([
      {
        id: '2027-nar-local-26',
        name: { ja: 'スプリングカップ' },
        course: { ja: '名古屋' },
        date: '2027-02-25',
        winner: { name: { ja: 'テストホースA' } },
      },
    ]);

    expect(map.get('2027-02-25_名古屋_スプリングカップ')?.name.ja).toBe('テストホースA');
    expect(map.get('2027-03-08_水沢_スプリングカップ')).toBeUndefined();
  });

  it('連番IDがずれた際、reconcileRaceWinnersMaster が race_winners.json のキーを新IDへ移行し、2回目の再ビルドでも誤混入しないこと', () => {
    const initialWinnersMaster = {
      '2027-nar-local-48': { name: { ja: 'オグリウィナー' } },
    };
    const oldRaces = [
      {
        id: '2027-nar-local-48',
        date: '2027-05-27',
        name: { ja: 'オグリキャップ記念' },
        course: { ja: '笠松' },
      },
    ];
    const newRacesAfterSpringAppend = [
      {
        id: '2027-nar-local-48',
        date: '2027-04-02',
        name: { ja: '菊水賞' },
        course: { ja: '園田' },
      },
      {
        id: '2027-nar-local-83',
        date: '2027-05-27',
        name: { ja: 'オグリキャップ記念' },
        course: { ja: '笠松' },
      },
    ];

    // 1回目の再ビルド: local-48 から local-83 へ付け替わる
    const first = reconcileRaceWinnersMaster(initialWinnersMaster, oldRaces, newRacesAfterSpringAppend);
    expect(first.changed).toBe(true);
    expect(first.reconciled['2027-nar-local-48']).toBeUndefined();
    expect(first.reconciled['2027-nar-local-83']?.name.ja).toBe('オグリウィナー');

    // 2回目の再ビルド: 更新後の状態でも菊水賞 (local-48) に勝ち馬が混入せず、変更なし (changed: false) となる
    const second = reconcileRaceWinnersMaster(first.reconciled, newRacesAfterSpringAppend, newRacesAfterSpringAppend);
    expect(second.changed).toBe(false);
    expect(second.reconciled['2027-nar-local-48']).toBeUndefined();
    expect(second.reconciled['2027-nar-local-83']?.name.ja).toBe('オグリウィナー');
  });
});
