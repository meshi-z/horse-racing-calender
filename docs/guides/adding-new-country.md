# 新しい国の競馬（海外競馬）追加 開発・運用ガイド

本ドキュメントは、`horse-racing-calendar` に新しい国・地域の競馬（イギリス、アメリカ、オーストラリア、香港など）を統合する際に、データ選定からマスタ作成、確定時刻・結果バッチ、UI拡張、多言語化、テストまでをスムーズかつ安全に進めるための開発・運用ガイドです。

先行事例である **フランス競馬（France Galop / PMU対応: #64, #65, #66, #73, #77）** およびその後の **オーストラリア競馬（Racing Australia対応）** で培われた設計パターンと実装実績に基づき、各ステップの手順・コード例・注意点を網羅しています。

---

## 目次 (Table of Contents)

1. [全体アーキテクチャ & 開発ライフサイクル](#1-全体アーキテクチャ--開発ライフサイクル)
2. [Step 1: 一次データソースの選定 & 仕様調査](#2-step-1-一次データソースの選定--仕様調査)
   - [2.4 国別データ仕様書の作成（標準テンプレート）](#24-国別データ仕様書の作成標準テンプレート)
3. [Step 2: スキーマ・型定義の拡張 (`src/types/race.ts`)](#3-step-2-スキーマ型定義の拡張-srctypesracets)
4. [Step 3: レースマスタ作成 & パイプライン統合](#4-step-3-レースマスタ作成--パイプライン統合)
5. [Step 4: 確定発走時刻自動取得バッチ（`RaceTimeFetcher`）の実装](#5-step-4-確定発走時刻自動取得バッチracetimefetcherの実装)
6. [Step 5: レース結果・勝ち馬自動取得バッチ（`RaceResultFetcher`）の実装](#6-step-5-レース結果勝ち馬自動取得バッチraceresultfetcherの実装)
7. [Step 6: フロントエンド & デザインシステム対応](#7-step-6-フロントエンド--デザインシステム対応)
8. [Step 7: 多言語対応（i18n）& 免責事項の整備](#8-step-7-多言語対応i18n--免責事項の整備)
9. [Step 8: テスト・品質検証 & リリース](#9-step-8-テスト品質検証--リリース)
10. [実践ケーススタディ（フランス競馬追加のTips & 注意点）](#10-実践ケーススタディフランス競馬追加のtips--注意点)
11. [次期展開候補国クイックリファレンス](#11-次期展開候補国クイックリファレンス)

---

## 1. 全体アーキテクチャ & 開発ライフサイクル

本サービスにおける海外競馬データ統合は、以下の3大柱によって構成されています。

```mermaid
flowchart TD
    subgraph DataPipeline["1. データ生成パイプライン (ビルド時)"]
        SourcePDF["公式PDF / カレンダー"] --> MasterJSON["src/data/{country}_race_master.json"]
        WinnersMaster["src/data/race_winners.json"] --> MainBuild["scripts/parse-races.ts (npm run data:build)"]
        MasterJSON --> ParserScript["scripts/lib/{country}-races.ts"]
        ParserScript --> MainBuild
        MainBuild --> Sharding["scripts/lib/race-sharding.ts<br>(syncShardedRaceFiles)"]
        Sharding --> OutputRaces["public/data/races-YYYY.json / index.json / races.json"]
    end

    subgraph BatchPipeline["2. 確定時刻・結果自動更新パイプライン (定期実行)"]
        CronTrigger["GitHub Actions (cron)"] --> UpdateBatch["scripts/update-race-times.ts<br>scripts/update-race-results.ts"]
        OfficialAPI["現地公式出馬表 / リザルト API・Web"] --> Fetcher["{Country}RaceTimeFetcher<br>{Country}RaceResultFetcher"]
        Fetcher --> UpdateBatch
        UpdateBatch --> PreserveGuard["確定時刻保護 & 早期終了ガード"]
        PreserveGuard --> Sharding
        UpdateBatch --> WinnersMaster
    end

    subgraph FrontendApp["3. フロントエンド & UI (ブラウザ / PWA)"]
        OutputRaces --> UIStore["Zustand Store (useRaceStore)"]
        UIStore --> FilterBar["FilterBar (主催者・競馬場・馬場)"]
        UIStore --> RaceCard["RaceCard (国コードバッジ・主催者タグ)"]
        UIStore --> CalendarView["CalendarView (月間カレンダー)"]
        UIStore --> RaceDetailDialog["RaceDetailDialog (原語併記・出走条件)"]
    end
```

### 追加作業の標準フェーズ（推奨PR分割）
1回のPRで全作業を行うとレビュー負荷が高くなるため、以下の5フェーズに分割して進めることを推奨します。

| Phase | 作業内容 | 対象PR・Issue例 |
| :--- | :--- | :--- |
| **Phase 1** | PRD更新、各国データ仕様書作成 (`docs/specs/data-sources/{country}.md`)、スキーマ定義 (`src/types/race.ts`) | #64, #101, #109, #121, #192 |
| **Phase 2** | レースマスタ作成、データ抽出、統合ビルドスクリプト組み込み | #65, #102, #110, #122, #193 |
| **Phase 3** | 確定時刻自動取得フェッチャー (`RaceTimeFetcher`) 実装、Actions統合、過去実績補完 | #73, #86, #104, #112, #124, #194 |
| **Phase 4** | レース結果・勝ち馬自動取得フェッチャー (`RaceResultFetcher`) 実装、Actions統合、過去勝ち馬バックフィル | #138, #147, #159, #195 |
| **Phase 5** | UI拡張（FilterBar, RaceCard, CalendarView, RaceDetailDialog, officialUrl, geolocation, countryBadge, i18n, 免責事項） | #66, #103, #111, #123, #196, #197 |

---

> [!IMPORTANT]
> **ドキュメント分冊化方針（PRD肥大化防止ルール）**:
> 新規国を追加する際、取得元URL、競馬場コード、出馬表API構造等の詳細な技術仕様（How）は `docs/PRD.md` に直接書き込まず、必ず **`docs/specs/data-sources/{country}.md`** を新規作成してそこに記述してください。`docs/PRD.md` はプロダクト要求（What/Why）およびロードマップのみを簡潔に更新します。

---

## 2. Step 1: 一次データソースの選定 & 仕様調査

最初に対象国の競馬に関する公式一次情報を収集・精査します。

### 2.1 格付けとレース仕様の確定（IFHAリスト）
- **参照元**: **IFHA（国際競馬統轄機関連盟: International Federation of Horseracing Authorities）** の「International Cataloguing Standards Book (Part I / Part II)」
- **確認項目**:
  - 対象国における対象年（例: 2026年）の重賞一覧（G1, G2, G3）
  - 正式英語レース名
  - 開催競馬場（Venue）
  - コース距離（m または Furlongs: 1F = 約201.168m）
  - 馬場種別（芝 `turf` / ダート `dirt` / オールウェザー `aw`）
  - 出走資格（性別・年齢制限: `3yo`, `4yo_and_up`, `filly_and_mare` 等）
  - 負担重量種別（馬齢重量 `weight_for_age`, 別定 `special_weight`, 定量 `set_weight`, ハンデ `handicap` 等）

### 2.2 年間開催カレンダーの入手
- 現地公式統轄団体（フランスなら France Galop、イギリスなら BHA、香港なら HKJC）が発行する年間開催スケジュール（カレンダーPDF、CSV、ICSファイル）を入手し、各重賞の開催予定日（日付）を特定します。

### 2.3 タイムゾーンと夏時間（DST: Daylight Saving Time）
- 海外レースの発走時刻は **現地時間（Local Time）** で発表されます。
- システム内部ではすべて **ISO 8601 UTC（例: `2026-10-04T14:05:00.000Z`）** で統一して保持するため、現地の標準時と夏時間切替日を必ず把握します。
  - **例（ヨーロッパ / フランス・イギリス等）**: 3月最終日曜〜10月最終日曜が夏時間（DST）。
  - 推定発走時刻をマスタに設定する際、夏時間期（CEST: UTC+2）と冬時間期（CET: UTC+1）で正確なUTCを算出します。

### 2.4 国別データ仕様書の作成（標準テンプレート）
調査が完了したら、実装を始める前に **`docs/specs/data-sources/{country}.md`** を新規作成します。
プロジェクト全体のフォーマット統一を保つため、必ず以下の標準テンプレート（全5章構成）をコピーして作成してください。

```markdown
# {国・地域名}（{主催団体名}）データ仕様書 ({Country} Data Specifications)

本ドキュメントは、{国・地域名}（{主催団体名}統轄、{対象レース概要}）に関するデータ仕様書です。

---

## 1. 基本メタ情報 (Metadata)

| 項目 | 設定値 / 仕様 | 備考 |
| :--- | :--- | :--- |
| **国コード (`country_code`)** | `"{CODE}"` | ISO 3166-1 alpha-2 (大文字2文字) |
| **主催者コード (`organization`)** | `"{org}"` | `Organization` 型識別子 (小文字) |
| **原語・対応言語 (`languages`)** | `ja`, `en`, ... | `LocalizedText` に格納される言語 |
| **レースID採番ルール (`id`)** | `{YYYY}-{org}-{grade}-{index}` | 例: `2026-au-g1-01` |
| **格付け体系 (`grades`)** | `G1`, `G2`, `G3` | 正規化後の `Grade` 値 |
| **マスタファイルパス** | `src/data/{country}_race_master.json` | 辞書・基本情報マスタ |
| **生成・ビルドモジュール** | `scripts/lib/{country}-races.ts` | `scripts/parse-races.ts` より統合 |

---

## 2. データソース一覧 (Data Sources)

| 分類 | ソース元 / URL | 取得形式 | 用途 |
| :--- | :--- | :--- | :--- |
| **年間日程 / カレンダー** | 公式スケジュールURL / PDF / ICS | ... | 開催日、レース一覧の抽出 |
| **格付け・出走条件** | IFHA Part I リスト等 | PDF | グレード、出走資格、斤量、距離、馬場 |
| **出馬表・確定発走時刻** | 公式出馬表Web / REST API | ... | 開催直前の確定時刻取得 |
| **過去実績補完データ** | マスタ / 公式アーカイブ | JSON | 開催済みレースのバックフィル |

---

## 3. タイムゾーン & 発走時刻仕様 (Timezone & Schedule)

- **現地タイムゾーン**: {タイムゾーン名}（略称: `{TZ}`, UTCオフセット）
- **夏時間（DST）規則**:
  - 夏時間の有無、適用期間
  - 冬時間 / 夏時間の切り替えロジック
- **UTC変換式**:
  - 現地時刻 → ISO 8601 UTC 文字列の算出規則
- **標準推定発走時刻（マスタ初期値）**:
  - 昼間開催 / ナイター開催 / 主要G1競走の発走目安時刻

---

## 4. 競馬場 & 馬場種別仕様 (Courses & Tracks)

### 4.1 登録競馬場一覧
| 競馬場名 (日本語) | 英語表記 (`en`) | 原語表記 (あれば) | 区分 / 州 / 特徴 |
| :--- | :--- | :--- | :--- |
| ... | ... | ... | ... |

### 4.2 馬場種別 (`track_type`) & 特殊競走仕様
- **採用馬場種別**: `turf` (芝), `dirt` (ダート), `aw` (オールウェザー) 等
- **特殊条件**: 直線コース、障害、特定年齢制限（`4yo` 等）の取り扱い

---

## 5. 確定発走時刻自動取得バッチ仕様 (RaceTimeFetcher)

- **プロバイダー名**: `{Country}RaceTimeFetcher`
- **実装ファイル**: `scripts/lib/{country}-syutsuba.ts`, `scripts/update-race-times.ts`
- **対象開催ウィンドウ**: 基準日（JST）から直近 {N} 日間
- **CLI実行コマンド**: `npm run data:update-times -- --org {org}`
- **定期実行スケジュール**: GitHub Actions での定期実行枠
- **名寄せ・照合アルゴリズム**:
  - レース名の表記揺れ吸収（冠名、定冠詞、グレード表記等の正規化除去）
  - 競馬場名・開催日との複合マッチング
```

---

## 3. Step 2: スキーマ・型定義の拡張 (`src/types/race.ts`)

TypeScript の型定義を拡張し、新しい国・主催者・言語を型安全に扱えるようにします。

### 3.1 `src/types/race.ts` の変更箇所

```typescript
// 1. 国コード（ISO 3166-1 alpha-2）の追加
export type CountryCode = 'JP' | 'FR' | 'GB' | 'US' | 'HK' | 'AU' | 'IE';

// 2. 主催者（Organization）識別子の追加
export type Organization =
  | 'jra'
  | 'nar'
  | 'france_galop'
  | 'bha'
  | 'equibase'
  | 'hkjc'
  | 'hri'
  | 'racing_australia'
  | 'overseas';

// 3. 多言語原語プロパティの拡張（必要に応じて）
export type LocalizedText = {
  ja: string;
  en: string;
  fr?: string;
  zh?: string;
};

// 4. 新たな特殊馬場種別があれば TrackType に追加
export type TrackType = 'turf' | 'dirt' | 'obstacle' | 'banei' | 'aw';

// 5. FilterState は複数選択の organizations: Organization[] を保持（型定義の追加変更は原則不要）
export type FilterState = {
  organizations: Organization[];
  searchQuery: string;
  // ...
};
```

---

## 4. Step 3: レースマスタ作成 & パイプライン統合

### 4.1 マスタJSONの作成 (`src/data/{country}_race_master.json`)
最新の `src/data/australia_race_master.json` をテンプレートとして作成します。

```json
{
  "venues": {
    "Flemington": {
      "ja": "フレミントン",
      "en": "Flemington",
      "zh": "費明頓",
      "fr": "Flemington"
    }
  },
  "races": [
    {
      "id": "2026-au-g1-01",
      "organization": "racing_australia",
      "country_code": "AU",
      "name": {
        "ja": "メルボルンカップ",
        "en": "Melbourne Cup"
      },
      "grade": "G1",
      "date": "2026-11-03",
      "start_time": "2026-11-03T04:00:00.000Z",
      "is_time_confirmed": false,
      "course": {
        "ja": "フレミントン",
        "en": "Flemington"
      },
      "distance": 3200,
      "track_type": "turf",
      "sex_constraint": "none",
      "age_constraint": "3yo_and_up",
      "handicap": {
        "code": "handicap",
        "ja": "ハンデ",
        "en": "Handicap"
      }
    }
  ]
}
```

### 4.2 レースIDの命名規則
ID体系は一意性を担保するため、以下の規則で統一します。
`{YYYY}-{country}-{grade}-{2桁インデックス}`
- 例: `2026-uk-g1-01`, `2026-us-g1-05`, `2026-hk-g1-02`, `2026-au-g1-01`

### 4.3 抽出・変換モジュール (`scripts/lib/{country}-races.ts`)
`scripts/lib/australia-races.ts` をテンプレートに、`load{Country}RaceMaster(rootDir)` と `get{Country}Races(master, confirmedTimesMap)` を実装します。

> [!IMPORTANT]
> **確定発走時刻の引き継ぎ（`confirmedTimesMap`）**:
> `get{Country}Races` は必ず `confirmedTimesMap` を第2引数に受け取り、既存データに保存済みの確定発走時刻・代替開催日（`is_rescheduled` / `original_date`）を上書きせずに引き継いでください。

```typescript
import fs from 'node:fs';
import path from 'node:path';
import type { RaceOutput } from '../parse-races';

export function loadCountryRaceMaster(rootDir: string = process.cwd()): CountryMasterData {
  const masterPath = path.join(rootDir, 'src', 'data', '{country}_race_master.json');
  if (!fs.existsSync(masterPath)) {
    throw new Error(`[Country Races] Master file not found at: ${masterPath}`);
  }
  return JSON.parse(fs.readFileSync(masterPath, 'utf8')) as CountryMasterData;
}

export function getCountryRaces(
  master: CountryMasterData,
  confirmedTimesMap?: Map<string, ConfirmedRaceTimeRecord>
): RaceOutput[] {
  return master.races.map((r) => {
    const confirmed = confirmedTimesMap?.get(r.id);
    // 確定済みの発走時刻・代替開催日があれば優先して引き継ぐ
    return {
      ...r,
      start_time: confirmed?.start_time ?? r.start_time,
      is_time_confirmed: confirmed?.is_time_confirmed ?? r.is_time_confirmed,
    };
  });
}
```

### 4.4 メインビルダーへの統合 (`scripts/parse-races.ts`)
`scripts/parse-races.ts` に新規国の `load{Country}RaceMaster(rootDir)` / `get{Country}Races(master, confirmedTimesMap)` を追加し、他国レースとマージします。

ビルド末尾の `syncShardedRaceFiles(racesOutput, path.dirname(publicOutPath))`（`scripts/lib/race-sharding.ts`）により、以下3種類のファイルが同時に生成・同期されます。
- `public/data/races-YYYY.json`（フロントエンドが年度ごとに読み込むシャードファイル）
- `public/data/index.json`（年度一覧・件数インデックス）
- `public/data/races.json`（後方互換・バッチ処理用の結合版）

```bash
# マージ生成のテスト
npm run data:build
```

---

## 5. Step 4: 確定発走時刻自動取得バッチ（`RaceTimeFetcher`）の実装

レース開催週に確定発走時刻（出馬表確定時）を自動取得し、`public/data/races.json` および年度別シャード（`races-YYYY.json` / `index.json`）を更新するフェッチャーを構築します。

### 5.1 スクレイパー/APIクライアントの実装 (`scripts/lib/{country}-syutsuba.ts`)
- 現地公式API（例: PMU API, Sporting Life, Racing Australia 等）または出馬表HTMLを取得します。
- **耐障害性**: 指数バックオフ付きリトライ（`fetchWithRetry`）を必ず組み込みます。
- **レース名マッチング**: 冠名スポンサー名（例: "Qatar Prix de l'Arc de Triomphe" vs "Prix de l'Arc de Triomphe"）の揺らぎを吸収する正規化ロジックを実装します。

### 5.2 プロバイダーの実装と登録 (`scripts/update-race-times.ts`)

```typescript
export function getCountryUpcomingWindowRange(refDateStr: string, windowDays = 7) {
  // 既存の getFranceUpcomingWindowRange / getUkUpcomingWindowRange 等と同様に算出
}

export class CountryRaceTimeFetcher implements RaceTimeFetcher {
  readonly organization = '{org}';

  getTargetWindowRaces(races: RaceOutput[], refDate: string): RaceOutput[] {
    const { startDate, endDate } = getCountryUpcomingWindowRange(refDate, 7);
    return races.filter(
      (r) =>
        r.organization === this.organization &&
        ((r.date >= startDate && r.date <= endDate) ||
          (r.original_date && r.original_date >= startDate && r.original_date <= endDate))
    );
  }

  async fetchConfirmedTimes(targetRaces: RaceOutput[], refDate?: string): Promise<ConfirmedRaceTime[]> {
    const { fetchCountryConfirmedRaceTimes } = await import('./lib/{country}-syutsuba');
    return await fetchCountryConfirmedRaceTimes({ targetRaces, refDate });
  }
}

// DEFAULT_FETCHERS に登録
export const DEFAULT_FETCHERS: Record<string, RaceTimeFetcher> = {
  jra: new JraRaceTimeFetcher(),
  // ...
  '{org}': new CountryRaceTimeFetcher(),
};
```

> [!NOTE]
> **エイリアス重複実行の自動防止**:
> `updateRaceTimes()` は `--org` 未指定時に `seenOrganizations` で `fetcher.organization` を重複除外するため、`DEFAULT_FETCHERS` に短縮別名（例: `uk`, `us`, `hk`, `ie`, `au`）を登録しても同一主催者が複数回実行されることはありません。

### 5.3 GitHub Actions ワークフローへのスケジュール追加 (`.github/workflows/update-race-times.yml`)
対象国の出走確定タイミングおよび現地発走時間帯に合わせて、cron スケジュールを追加します。
- 例: 欧州レースの場合、日本時間夜間（21:30 JST 等）に追加。

### 5.4 過去レース実績のバックフィル（重要）
年度途中（例: 9月）に新規国を追加した場合、1月〜8月に終了したレースは出馬表バッチでは取得できません。
1. 現地公式の年間リザルトから確定実績発走時刻を収集。
2. `src/data/{country}_race_master.json` 内の該当過去レースに正確な `start_time`（UTC）と `"is_time_confirmed": true` を埋め込み。
3. `npm run data:build` を実行して `public/data/races.json` および `races-YYYY.json` / `index.json` に反映。

---

## 6. Step 5: レース結果・勝ち馬自動取得バッチ（`RaceResultFetcher`）の実装

レース終了後に公式リザルトから確定着順、勝ち馬（馬名・騎手・走破タイム・馬番）を自動取得し、`src/data/race_winners.json` および `public/data/races.json`（とシャードファイル）に反映するフェッチャーを構築します。

> [!IMPORTANT]
> **公式サイトリンク（`official_url`）に関する運用方針 (Issue #190)**:
> 過去の動的URL推測生成（日付や競馬場、レース番号からの組み立て等）はデッドリンクや別レース誤リンク事故を引き起こすリスクがあるため、**確度が100%担保・検証されたレース（JRA G1確定結果マスタ等）以外への公式リンク作成は完全廃止** されました。
> 新規国のレースにおいても、恒久的かつ100%正確なリンク生成が担保できない場合は `official_url` を付与せず、未設定（`undefined`）のまま保持してください（空値原則・Null Value Principle）。UI上ではリンクボタン・アイコンが安全に非表示となります。

### 6.1 リザルト取得クライアントの実装 (`scripts/lib/{country}-results.ts`)
- 公式結果APIやリザルトページから、対象日の確定結果を取得します。
- 一次ソース原則・空値原則（Null Value Principle）に基づき、架空データや推測による補完を一切排除し、公式発表値のみを抽出します。
- レース結果取得の責務は勝ち馬データ（`RaceWinner`: 馬名・騎手・タイム・馬番）の確定に専念させます。

### 6.2 プロバイダーの実装と登録 (`scripts/update-race-results.ts`)

```typescript
export class CountryRaceResultFetcher implements RaceResultFetcher {
  readonly organization = '{org}';

  getTargetPastRaces(
    races: RaceOutput[],
    refDate: string,
    options?: { refTimeIso?: string; daysAgo?: number; force?: boolean }
  ): RaceOutput[] {
    const targets = getTargetPastRacesForResults(races, refDate, options);
    return targets.filter((r) => r.organization === this.organization);
  }

  async fetchResults(targetRaces: RaceOutput[]): Promise<Map<string, RaceWinner>> {
    return await fetchCountryResults(targetRaces);
  }
}

// DEFAULT_RESULT_FETCHERS に登録
export const DEFAULT_RESULT_FETCHERS: Record<string, RaceResultFetcher> = {
  // ...
  '{org}': new CountryRaceResultFetcher(),
};
```

### 6.3 GitHub Actions ワークフローへのスケジュール追加 (`.github/workflows/update-race-results.yml`)
対象国のレース終了時間帯に合わせて、cron スケジュールを追加します。

### 6.4 過去開催済みレースの勝ち馬バックフィル
年度途中の追加時、既開催レースの勝ち馬情報（馬名、騎手、タイム、馬番）を公式アーカイブから精査し、勝ち馬の正本である **`src/data/race_winners.json`** に登録して `npm run data:build` を実行します（`scripts/parse-races.ts` の `reconcileRaceWinnersMaster` によりID変動時の整合も自動で維持されます）。
※ 上記の運用方針に従い、恒久的かつ100%検証済みのリンクでない限り `official_url` は付与しません。

---

## 7. Step 6: フロントエンド & デザインシステム対応

### 7.1 `FilterBar.tsx` の拡張 (`src/components/shared/FilterBar.tsx`)
1. **主催者グループ (`ORGANIZATION_GROUPS`)**:
   該当地域のグループ（または新規地域グループ）に `{ value: '{org}', labelKey: 'filter.org{Country}' }` を追加します。
2. **海外判定フラグ (`hasOverseas`)**:
   `FilterBar.tsx` 内の `hasOverseas` 判定配列に新規 `organization` を追加します（未追加だと新国選択時に AW / 障害フィルターが表示されません）。
3. **競馬場グループ (`COURSE_GROUPS`)**:
   競馬場選択ドロップダウンの定義は **`src/libs/i18n.ts` の `COURSE_GROUPS`** にあります。ここに新規国のグループを追加します。
4. **馬場種別**:
   必要に応じて既存チップ（`turf`, `dirt`, `aw`, `obstacle`, `banei`）との対応を確認します。

### 7.2 必須共通モジュールの更新
- **`src/libs/officialUrl.ts`**: `OFFICIAL_SOURCE_NAMES` に新規 `organization` の多言語表示名を追加します（`Record<Organization, ...>` のため未追加だと型エラーになります）。
- **`src/libs/geolocation.ts`**: `VALID_ORGANIZATIONS` に新規 `organization` を追加します（未追加だと `localStorage` に保存したフィルター選択がリロード時に復元されません）。必要に応じて `detectUserRegion` / `getDefaultOrganizationsForRegion` も更新します。
- **`src/libs/countryBadge.ts`**: 新規国コードのバッジ配色を `COUNTRY_BADGE_CLASSES` に追加します（`RaceCard.tsx`, `RaceDetailDialog.tsx`, `ConfirmedTimeHelpDialog.tsx`, `CalendarView.tsx` の全コンポーネントへ一括反映されます）。

### 7.3 レース名表示・原語併記の統一仕様 (`src/libs/raceLanguage.ts`)

レースカード（`src/components/shared/RaceCard.tsx`）およびレース詳細ダイアログ（`src/components/shared/RaceDetailDialog.tsx`）では、言語が増加しても画面が煩雑化せず、かつ直感的に把握できるよう、以下の**統一多言語表示ルール**（`getRaceDisplayNames(race, currentLang)`）を厳格に適用します。

| 項目 | 表示ルール |
| :--- | :--- |
| **メイン表示 (Primary)** | **現在の選択言語（UI言語）** でのレース名。 |
| **サブ表示 (Secondary)** | **レース開催国の原語（Origin Language）** でのレース名。<br>ただし、**選択言語と原語が一致する場合は「英語（en）」** を表示。 |
| **同一文字列の非表示** | メイン表示とサブ表示の文字列が完全一致する場合（大文字・小文字、前後の空白を除いて同値の場合）、**サブ表示を自動的に非表示（省略）** とする。 |

#### 原語（Origin Language）の判定ロジック
`src/libs/raceLanguage.ts` 内の `getRaceOriginLanguage(race)` に、新規追加国の判定を追加します:
- フランス (`FR` / `france_galop`): `'fr'`
- 日本 (`JP` / `jra` / `nar`): `'ja'`
- イギリス (`GB` / `bha`)、アメリカ (`US` / `equibase`)、アイルランド (`IE` / `hri`)、オーストラリア (`AU` / `racing_australia`): `'en'`
- 香港 (`HK` / `hkjc`): `'zh'`

### 7.4 検索エンジンの拡張 (`src/store/useRaceStore.ts`)
フィルター検索時、新しい原語プロパティ（例: `race.name.de` 等）でも部分一致検索できるように **`filterRaces`** を更新します（既存の `ja`, `en`, `fr`, `zh` は対応済み）。

---

## 8. Step 7: 多言語対応（i18n）& 免責事項の整備

### 8.1 多言語対応（i18n）の整備

多言語対応には、「① 既存辞書（ja/en/fr/zh）への競馬用語追加（必須）」と、「② サイト自体のUI言語（新言語）追加（オプション・発展）」の2段階があります。

#### 8.1.1 既存UI辞書への新国キー追加（必須）
`src/libs/i18n.ts` の全対応言語辞書（`ja`, `en`, `fr`, `zh`）に以下を追加します:
- `filter.org{Country}`: 主催者名（例: `オーストラリア (Racing Australia)` / `Australia (Racing Australia)`）
- `COURSE_GROUPS` の競馬場エントリ（全対応言語の対訳）
- 必要に応じて `confirmedTimeHelp.schedules.{key}`（`ConfirmedTimeHelpDialog.tsx` の `SCHEDULE_CONFIG` と同期）

#### 8.1.2 サイトUIの母国語（新言語）サポート（オプション・発展）
新設国の母国語をサイト全体のUI言語として正式サポートする場合は、以下のサイト規模拡張を行います:

1. **他国レース名のデータ作成方針（フォールバックとカバー範囲）**:
   > [!IMPORTANT]
   > **他国の全地方重賞まで新言語のレース名を用意・保守する必要はありません。**
   > - **地方重賞等のフォールバック**: 他言語データがないレースは、`getLocalizedText` により自動的に **英語（`en`）へフォールバック** します（`name[lang] || name.en || name.ja`）。
   > - **主要G1への名称追加**: 世界的に著名な **主要G1（日本ダービー、ジャパンカップ、有馬記念、天皇賞など）** についてのみ、その言語の公式・慣用名称をマスタ／パース処理（`scripts/parse-races.ts` 等）で追加します。
2. **言語ストアの拡張 (`src/store/useLanguageStore.ts`)**:
   - `Language` 型への新言語追加。
   - `getInitialLanguage()` でのブラウザ言語（`navigator.language`）判定の追加。
3. **新言語UI辞書の新設 (`src/libs/i18n.ts`)**:
   - `translations.{lang}` を定義し、全UI文言の対訳を網羅。
   - **PWAインストール時アプリ名称（必須）**: `app.appName`（短縮名）および `app.appFullName`（正式名）を登録（`src/libs/pwaMetadata.ts` がメタタグへ動的同期）。
   - `tests/unit/i18n.test.ts` で既存言語辞書とのキー完全一致（パリティ）を自動検証。
4. **言語切替UIの選択肢追加 (`src/components/shared/Header.tsx`)**:
   - Shadcn UI `Select` コンポーネントに新言語の `<SelectItem>` を追加。
5. **メタ情報・ロケールの同期 (`index.html`)**:
   - Schema.org JSON-LD の `inLanguage`、OGP（`og:locale:alternate`）、サイト別名（`alternateName`）を更新。
6. **テストの拡充**:
   - `useLanguageStore.test.ts`, `Header.test.tsx`, `i18n.test.ts`, `raceLanguage.test.ts`, `pwaMetadata.test.ts` の言語切り替えテストを更新。

### 8.2 免責事項・データ出典の追記 (`DisclaimerDialog.tsx` & `i18n.ts`)
- **非公式ファンサイト注記**: 新規統轄団体と本アプリが無関係である旨を追記。
- **データ出典**: 新規団体の公式発表データを利用・加工している旨を明記。
- **商標・知的財産権**: 新規団体の権利帰属を追記。

### 8.3 SEO & メタ情報（`index.html` / OGP / PWA Manifest）の更新
海外競馬や対象国の追加に合わせて、検索エンジンへの最適化（SEO）およびSNSシェア（OGP）の文言・構造化データを適宜更新します。

1. **`index.html` のメタタグ**: `<meta name="description">`, `<meta name="keywords">`, OGP / Twitter Card, JSON-LD 構造化データ。
2. **`vite.config.ts` (PWA Manifest) およびホーム画面メタ情報**: `manifest.description` や新言語追加時の `app.appName` / `app.appFullName` を更新し、`tests/unit/pwaMetadata.test.ts` を追加・更新。

---

## 9. Step 8: テスト・品質検証 & リリース

### 9.1 必要な単体テスト一覧
新規追加時は、以下の単体テストを必ず作成・拡充します。

1. **マスタ・データ整合性テスト (`tests/unit/{country}Races.test.ts`)**:
   - 全レースが必須プロパティ（ID、名前、日付、UTC時刻、コース、距離）を保持していること。
   - レースIDが一意であること。
2. **確定時刻スクレイパー/フェッチャーテスト (`tests/unit/{country}Syutsuba.test.ts`)**:
   - 出馬表レスポンス（フィクスチャ）から確定時刻が正しく抽出・ISO変換されること。
   - タイムゾーン（夏時間・冬時間）が正確にUTC変換されること。
   - リトライ機構が動作すること。
3. **結果取得スクレイパー/フェッチャーテスト (`tests/unit/{country}Results.test.ts`, `tests/unit/updateRaceResults.test.ts`)**:
   - 公式結果から勝ち馬情報が正しく抽出され、年次・レース名の誤マッチがないこと。
4. **バッチ統合テスト (`tests/unit/updateRaceTimes.test.ts`)**:
   - `--org` オプションで正常に実行でき、`--org` 未指定時に重複実行されないこと。
5. **共通ロジックテスト**:
   - `tests/unit/geolocation.test.ts`: 新規 `organization` が `localStorage` から復元されること。
   - `tests/unit/officialUrl.test.ts`: 新規 `organization` の公式ソース名が返却されること。
6. **UIコンポーネントテスト**:
   - `FilterBar.test.tsx`: 新規主催者フィルターの切替、競馬場グループ選択、海外馬場チップ表示。
   - `RaceCard.test.tsx` / `RaceDetailDialog.test.tsx` / `CalendarView.test.tsx`: 国コードバッジや原語表記。
   - `useRaceStore.test.ts`: 新規国のレースが検索・フィルタリングできること。
7. **SEO・メタ設定テスト (`tests/unit/seo.test.ts`)**:
   - `index.html` の meta タグや JSON-LD、OGP を更新した場合は期待値も同期。

### 9.2 運用ドキュメント・短縮コマンドの更新
- **`docs/batch-schedules.md`**: 新規国の確定時刻・結果バッチの cron スケジュールを追記。
- **`package.json`**（任意）: `data:update-times:{code}` / `data:update-results:{code}` のような短縮スクリプトを追加すると手動確認が容易になります。

### 9.3 品質チェックリスト
作業完了時は、リポジトリ規約に基づき以下のコマンドをすべてパスすることを確認します。

```bash
# 1. TypeScript 型検査 (エラー 0 件)
npm run type-check

# 2. 全単体・統合テスト (すべて PASS)
npm test

# 3. プロダクションビルド検証 (正常完了 & バンドル生成)
npm run build

# 4. 公式PRD仕様書HTMLの再生成
npm run docs:html
```

---

## 10. 実践ケーススタディ（フランス競馬追加のTips & 注意点）

フランス競馬（France Galop）を追加した際に実際に直面した課題と解決策です。次回以降の追加時に参考にしてください。

### ① 夏時間切替日による時差のズレ
- **課題**: フランスでは10月最終日曜日に夏時間（UTC+2）から冬時間（UTC+1）に切り替わります。同じ「現地15:00発走」でも、10月上旬は `13:00 UTC`、11月上旬は `14:00 UTC` となり、日本時間（JST）との時差が変わります。
- **対策**: 日付ベースで `isSummerTime(date)` を判定するヘルパーを実装し、マスタ作成スクリプトおよびスクレイパーで厳密にUTCオフセットを算出しました。

### ② スポンサー冠名によるレース名の表記揺れ
- **課題**: 公式カレンダーや出馬表では、スポンサー名が付加されたり省略されたりします（例: `Qatar Prix de l'Arc de Triomphe` vs `Prix de l'Arc de Triomphe`）。
- **対策**: スポンサー名や定冠詞（`DE`, `DU`, `LE`, `LA` 等）を除去・正規化してマッチングする `normalizeRaceName()` 関数を導入しました。

### ③ レース中止・廃止の公式アナウンス
- **課題**: 年初スケジュールに記載されていたペネロープ賞（Prix Penelope）が、フランスギャロの公式発表により開催廃止となっていました。
- **対策**: 単に年間PDFを盲信するだけでなく、現地公式アナウンスを確認し、廃止レースはマスタから適切に除外（または代替設定）しました。

### ④ 多言語表示ルールの確立（サブ表示増加の防止とフォールバック方針）
- **課題**: サイトUI言語を増やす際、レースカードのサブ言語を単純に羅列すると画面が肥大化し視認性が悪化する。また、他国（日本等）の全地方重賞まで新言語の辞書を作成・保守するのは非現実的。
- **対策**:
  1. **表示ルール**: メイン＝選択言語、サブ＝開催国原語（選択言語と原語が同じ場合は英語）。メインとサブの文字列が一致する場合はサブを自動非表示化。
  2. **辞書範囲**: 地方重賞等は英語フォールバックで吸収し、世界的な主要G1（日本ダービー、ジャパンカップ、有馬記念、天皇賞等）のみ新言語名称を整備する方針を確立。

---

## 11. 次期展開候補国クイックリファレンス

今後の機能拡張（ロードマップ）で予定されている主要国の基本情報です。

| 国・地域 | 統轄団体 / 公式元 | 国コード | 主要競馬場 | タイムゾーン | 想定馬場 | ステータス |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| **フランス (France)** | France Galop | `FR` | Longchamp, Chantilly, Deauville, Saint-Cloud | CET (UTC+1) / CEST (UTC+2) | 芝 (Turf), オールウェザー (AW) | **対応済み (v1.19.0)** |
| **イギリス (UK)** | British Horseracing Authority (BHA) | `GB` | Ascot, Newmarket, Epsom, York, Doncaster, Goodwood | GMT (UTC+0) / BST (UTC+1) | 芝 (Turf), オールウェザー (AW) | **対応済み (v1.23.0)** |
| **アメリカ (USA)** | The Jockey Club / Equibase | `US` | Churchill Downs, Belmont Park, Saratoga, Santa Anita, Del Mar | ET / CT / MT / PT (夏時間あり) | ダート (Dirt), 芝 (Turf) | **対応済み (v1.28.0)** |
| **香港 (HK)** | Hong Kong Jockey Club (HKJC) | `HK` | 沙田 (Sha Tin), 快活谷 (Happy Valley) | HKT (UTC+8, 通年固定) | 芝 (Turf), オールウェザー (AW) | **対応済み (v1.30.0)** |
| **アイルランド (Ireland)** | Horse Racing Ireland (HRI) | `IE` | Curragh, Leopardstown, Punchestown, Fairyhouse | GMT (UTC+0) / IST (UTC+1) | 芝 (Turf), 障害 (Obstacle) | **対応済み (v1.33.0)** |
| **オーストラリア (AUS)** | Racing Australia | `AU` | Flemington, Randwick, Caulfield, Rosehill, Moonee Valley | AEST (UTC+10) / AEDT (UTC+11) ※南半球 | 芝 (Turf) | **対応済み (v1.44.0)** |
| **サウジアラビア (KSA)** | Jockey Club of Saudi Arabia (JCSA) | `SA` | King Abdulaziz (Riyadh) | AST (UTC+3, 通年固定) | ダート (Dirt), 芝 (Turf) | **対応中 (2027前半・#352)** |
| **UAE (ドバイ)** | Emirates Racing Authority (ERA) | `AE` | Meydan, Jebel Ali, Abu Dhabi | GST (UTC+4, 通年固定) | ダート (Dirt), 芝 (Turf) | 次期候補 |
