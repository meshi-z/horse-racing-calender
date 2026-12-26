import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  detectUserRegion,
  getDefaultOrganizationsForRegion,
  getInitialOrganizations,
  saveOrganizationsPreference,
  ORGANIZATIONS_STORAGE_KEY,
  LEGACY_ORGANIZATION_STORAGE_KEY,
} from '../../src/libs/geolocation';

describe('geolocation', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  afterEach(() => {
    localStorage.clear();
    vi.restoreAllMocks();
  });

  describe('detectUserRegion', () => {
    it('タイムゾーンが Asia/Tokyo または Japan の場合は JP を返すこと', () => {
      expect(detectUserRegion({ timeZone: 'Asia/Tokyo' })).toBe('JP');
      expect(detectUserRegion({ timeZone: 'Japan' })).toBe('JP');
    });

    it('タイムゾーンが Europe/Paris やフランス海外領土の場合は FR を返すこと', () => {
      expect(detectUserRegion({ timeZone: 'Europe/Paris' })).toBe('FR');
      expect(detectUserRegion({ timeZone: 'Indian/Reunion' })).toBe('FR');
      expect(detectUserRegion({ timeZone: 'Pacific/Tahiti' })).toBe('FR');
    });

    it('タイムゾーンが Europe/* かつ 言語がフランス語の場合は FR を返すこと', () => {
      expect(detectUserRegion({ timeZone: 'Europe/Brussels', language: 'fr-BE' })).toBe('FR');
    });

    it('タイムゾーンが Europe/London または GB の場合は GB を返すこと', () => {
      expect(detectUserRegion({ timeZone: 'Europe/London' })).toBe('GB');
      expect(detectUserRegion({ timeZone: 'GB' })).toBe('GB');
      expect(detectUserRegion({ timeZone: 'GB-Eire' })).toBe('GB');
    });

    it('タイムゾーンが Europe/* かつ 言語が en-GB の場合は GB を返すこと', () => {
      expect(detectUserRegion({ timeZone: 'Europe/Dublin', language: 'en-GB' })).toBe('GB');
    });

    it('アイルランド (IE) のタイムゾーンまたは言語を判定できること', () => {
      expect(detectUserRegion({ timeZone: 'Europe/Dublin' })).toBe('IE');
      expect(detectUserRegion({ timeZone: 'Eire' })).toBe('IE');
      expect(detectUserRegion({ timeZone: '', language: 'en-IE' })).toBe('IE');
      expect(detectUserRegion({ timeZone: '', language: 'ga-IE' })).toBe('IE');
    });

    it('香港 (HK) のタイムゾーンまたは言語を判定できること', () => {
      expect(detectUserRegion({ timeZone: 'Asia/Hong_Kong' })).toBe('HK');
      expect(detectUserRegion({ timeZone: 'Hongkong' })).toBe('HK');
      expect(detectUserRegion({ timeZone: '', language: 'zh-HK' })).toBe('HK');
      expect(detectUserRegion({ timeZone: '', language: 'en-HK' })).toBe('HK');
    });

    it('UAE (AE) およびサウジアラビア (SA) のタイムゾーンまたは言語を判定できること', () => {
      expect(detectUserRegion({ timeZone: 'Asia/Dubai' })).toBe('AE');
      expect(detectUserRegion({ timeZone: 'Asia/Dubai', language: 'en-AU' })).toBe('AE');
      expect(detectUserRegion({ timeZone: 'Asia/Qatar', language: 'ar-AE' })).toBe('AE');
      expect(detectUserRegion({ timeZone: '', language: 'ar-AE' })).toBe('AE');
      expect(detectUserRegion({ timeZone: 'Asia/Riyadh' })).toBe('SA');
      expect(detectUserRegion({ timeZone: 'Asia/Riyadh', language: 'en-AU' })).toBe('SA');
      expect(detectUserRegion({ timeZone: 'Asia/Kuwait', language: 'ar-SA' })).toBe('SA');
      expect(detectUserRegion({ timeZone: '', language: 'ar-SA' })).toBe('SA');
    });

    it('タイムゾーンが America/New_York などの米国タイムゾーンの場合は US を返すこと', () => {
      expect(detectUserRegion({ timeZone: 'America/New_York' })).toBe('US');
      expect(detectUserRegion({ timeZone: 'America/Chicago' })).toBe('US');
      expect(detectUserRegion({ timeZone: 'America/Los_Angeles' })).toBe('US');
      expect(detectUserRegion({ timeZone: 'US/Pacific' })).toBe('US');
    });

    it('タイムゾーンが存在しない場合、言語設定から推定すること', () => {
      expect(detectUserRegion({ timeZone: '', language: 'ja-JP' })).toBe('JP');
      expect(detectUserRegion({ timeZone: '', language: 'fr-FR' })).toBe('FR');
      expect(detectUserRegion({ timeZone: '', language: 'en-GB' })).toBe('GB');
      expect(detectUserRegion({ timeZone: '', language: 'en-US' })).toBe('US');
    });

    it('オーストラリア (AU) のタイムゾーンまたは言語を判定できること', () => {
      expect(detectUserRegion({ timeZone: 'Australia/Sydney' })).toBe('AU');
      expect(detectUserRegion({ timeZone: 'Australia/Melbourne' })).toBe('AU');
      expect(detectUserRegion({ timeZone: '', language: 'en-AU' })).toBe('AU');
    });

    it('該当しない地域の場合は OTHER を返すこと', () => {
      expect(detectUserRegion({ timeZone: 'Asia/Seoul', language: 'ko-KR' })).toBe('OTHER');
      expect(detectUserRegion({ timeZone: 'America/Sao_Paulo', language: 'pt-BR' })).toBe('OTHER');
    });

    it('エラーが発生した場合は OTHER にフォールバックすること', () => {
      const faultyContext = {
        get timeZone(): string {
          throw new Error('timezone access error');
        },
      };
      expect(detectUserRegion(faultyContext)).toBe('OTHER');
    });
  });

  describe('getDefaultOrganizationsForRegion', () => {
    it('JP の場合は [jra, nar] を返すこと (日本国内重賞)', () => {
      expect(getDefaultOrganizationsForRegion('JP')).toEqual(['jra', 'nar']);
    });

    it('FR の場合は [france_galop] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('FR')).toEqual(['france_galop']);
    });

    it('GB の場合は [bha] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('GB')).toEqual(['bha']);
    });

    it('IE の場合は [hri] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('IE')).toEqual(['hri']);
    });

    it('HK の場合は [hkjc] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('HK')).toEqual(['hkjc']);
    });

    it('AE の場合は [era] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('AE')).toEqual(['era']);
    });

    it('SA の場合は [jcsa] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('SA')).toEqual(['jcsa']);
    });

    it('US の場合は [equibase] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('US')).toEqual(['equibase']);
    });

    it('AU の場合は [racing_australia] を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('AU')).toEqual(['racing_australia']);
    });

    it('OTHER の場合は [] (すべて) を返すこと', () => {
      expect(getDefaultOrganizationsForRegion('OTHER')).toEqual([]);
    });
  });

  describe('getInitialOrganizations', () => {
    it('localStorage に新キーの有効な設定が保存されている場合はそれを最優先で返すこと', () => {
      localStorage.setItem(ORGANIZATIONS_STORAGE_KEY, JSON.stringify(['france_galop', 'bha']));
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual(['france_galop', 'bha']);

      localStorage.setItem(ORGANIZATIONS_STORAGE_KEY, JSON.stringify([]));
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual([]);
    });

    it('localStorage に旧キーの設定が存在する場合はマイグレーションして返すこと', () => {
      localStorage.setItem(LEGACY_ORGANIZATION_STORAGE_KEY, 'france_galop');
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual(['france_galop']);

      localStorage.setItem(LEGACY_ORGANIZATION_STORAGE_KEY, 'all');
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual([]);
    });

    it('localStorage に無効な値がある場合は地域判定へフォールバックすること', () => {
      localStorage.setItem(ORGANIZATIONS_STORAGE_KEY, 'invalid_json');
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual(['jra', 'nar']);
      expect(getInitialOrganizations({ timeZone: 'Europe/Paris' })).toEqual(['france_galop']);

      localStorage.setItem(ORGANIZATIONS_STORAGE_KEY, JSON.stringify(['invalid_org']));
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual(['jra', 'nar']);
    });

    it('localStorage に何も保存されていない場合は地域判定に従うこと', () => {
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual(['jra', 'nar']);
      expect(getInitialOrganizations({ timeZone: 'Europe/London' })).toEqual(['bha']);
      expect(getInitialOrganizations({ timeZone: 'Europe/Dublin' })).toEqual(['hri']);
      expect(getInitialOrganizations({ timeZone: 'Europe/Paris' })).toEqual(['france_galop']);
      expect(getInitialOrganizations({ timeZone: 'America/New_York' })).toEqual(['equibase']);
      expect(getInitialOrganizations({ timeZone: 'Asia/Hong_Kong' })).toEqual(['hkjc']);
      expect(getInitialOrganizations({ timeZone: 'Australia/Sydney' })).toEqual(['racing_australia']);
      expect(getInitialOrganizations({ timeZone: 'Asia/Dubai' })).toEqual(['era']);
      expect(getInitialOrganizations({ timeZone: 'Asia/Riyadh' })).toEqual(['jcsa']);
      expect(getInitialOrganizations({ timeZone: 'Asia/Seoul' })).toEqual([]);
    });

    it('localStorage に保存された era / jcsa も有効な主催者として復元されること', () => {
      localStorage.setItem(ORGANIZATIONS_STORAGE_KEY, JSON.stringify(['era', 'jcsa']));
      expect(getInitialOrganizations({ timeZone: 'Asia/Tokyo' })).toEqual(['era', 'jcsa']);
    });
  });

  describe('saveOrganizationsPreference', () => {
    it('選択された主催者配列を localStorage に JSON として保存すること', () => {
      saveOrganizationsPreference(['nar', 'jra']);
      expect(localStorage.getItem(ORGANIZATIONS_STORAGE_KEY)).toBe(JSON.stringify(['nar', 'jra']));

      saveOrganizationsPreference(['france_galop']);
      expect(localStorage.getItem(ORGANIZATIONS_STORAGE_KEY)).toBe(JSON.stringify(['france_galop']));

      saveOrganizationsPreference([]);
      expect(localStorage.getItem(ORGANIZATIONS_STORAGE_KEY)).toBe(JSON.stringify([]));
    });
  });
});
