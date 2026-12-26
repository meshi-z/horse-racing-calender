export type LocalizedText = {
  ja: string;
  en: string;
  fr?: string;
  zh?: string;
};

export type CountryCode = 'JP' | 'FR' | 'GB' | 'US' | 'HK' | 'AU' | 'IE' | 'AE' | 'SA';
export type Organization = 'jra' | 'nar' | 'france_galop' | 'bha' | 'equibase' | 'hkjc' | 'hri' | 'racing_australia' | 'era' | 'jcsa' | 'overseas';
export type TrackType = 'turf' | 'dirt' | 'obstacle' | 'banei' | 'aw';
export type SexConstraint = 'filly_and_mare' | 'colt_and_filly' | 'none';
export type AgeConstraint = '2yo' | '3yo' | '3yo_and_up' | '4yo_and_up' | '4yo';
export type Grade =
  | 'G1'
  | 'G2'
  | 'G3'
  | 'J.G1'
  | 'J.G2'
  | 'J.G3'
  | 'Jpn1'
  | 'Jpn2'
  | 'Jpn3'
  | 'S1'
  | 'S2'
  | 'S3'
  | 'local_grade';
export type HandicapCode = 'weight_for_age' | 'special_weight' | 'set_weight' | 'handicap';

export type Handicap = {
  code: HandicapCode;
  ja: string;
  en: string;
};

export type LocalizedWinnerName = {
  ja: string;
  en?: string;
  fr?: string;
  zh?: string;
};

export interface RaceWinner {
  name: LocalizedWinnerName;        // 勝ち馬名（日・英・仏・中、空値原則に基づき日以外は未設定可）
  jockey?: LocalizedWinnerName;     // 騎手名（オプション、空値原則に基づき日以外は未設定可）
  horse_number?: number;            // 馬番（オプション）
  time?: string;                    // 走破タイム（オプション、例: "2:24.1"）
}

export type Race = {
  id: string;
  organization: Organization;
  country_code?: CountryCode; // ISO 3166-1 alpha-2 (例: "JP", "FR", "GB")
  name: LocalizedText;
  grade: Grade;
  date: string; // YYYY-MM-DD
  start_time: string; // UTC ISO 8601 (例: "2026-02-22T06:40:00.000Z")
  is_time_confirmed: boolean;
  is_rescheduled?: boolean;
  original_date?: string; // YYYY-MM-DD
  course: LocalizedText;
  distance: number;
  track_type: TrackType;
  sex_constraint: SexConstraint;
  age_constraint: AgeConstraint;
  handicap: Handicap;
  winner?: RaceWinner;
  official_url?: string; // 各競馬主催者・出馬表等の公式URL
  race_number?: number; // 当日のレース番号（例: 11R -> 11）
};

export type DistanceCategory = 'sprint' | 'mile' | 'intermediate' | 'long';

export type FilterState = {
  organizations: Organization[];
  searchQuery: string;
  grades: Grade[];
  trackTypes: TrackType[];
  sexConstraints: SexConstraint[];
  ageConstraints: AgeConstraint[];
  courses: string[];
  distanceCategories: DistanceCategory[];
  yearMonth: { year: number; month: number } | null;
};
