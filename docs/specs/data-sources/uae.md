# UAE（ドバイ / Emirates Racing Authority）データ仕様書 (UAE Data Specifications)

本ドキュメントは、UAE（ドバイ）競馬（Emirates Racing Authority: ERA統轄、Dubai Racing Club: DRC主催）の2027年1月〜3月開催分（2026–2027シーズン後半：Dubai Racing Carnival 主要重賞、Fashion Friday、Emirates Super Saturday、Dubai World Cup Night 計28競走）に関するデータ仕様書です。

---

## 1. 基本メタ情報 (Metadata)

| 項目 | 設定値 / 仕様 | 備考 |
| :--- | :--- | :--- |
| **国コード (`country_code`)** | `"AE"` | ISO 3166-1 alpha-2 |
| **主催者コード (`organization`)** | `"era"` | `Organization` 型識別子 |
| **原語・対応言語 (`languages`)** | `ja`, `en`, `fr`, `zh` | 日本語通称、英語正式名、仏語、繁体字中国語 |
| **レースID採番ルール (`id`)** | `{YYYY}-ae-{grade}-{index}` | 例: `2027-ae-g1-02` (Al Maktoum Challenge), `2027-ae-g1-07` (Dubai World Cup) |
| **格付け体系 (`grades`)** | `G1`, `G2`, `G3` | IFHA Part I 国際重賞（2027年1月〜3月確認済み28競走: G1=7, G2=11, G3=10） |
| **マスタファイルパス** | `src/data/uae_race_master.json` | 日英仏中辞書、メイダン競馬場マスタ、推定発走時刻 |
| **生成・ビルドモジュール** | `scripts/lib/uae-races.ts`, `scripts/parse-races.ts` | 静的マスタと確定時刻キャッシュを統合 |

---

## 2. データソース一覧 (Data Sources)

ERA公式（`emiratesracing.com`）は接続タイムアウト、DRC公式（`dubairacingclub.com`）は Cloudflare 配下で自動取得ブロックリスクがあるため、直接スクレイピングに依存せず以下のハイブリッド構成を採用する。

| 分類 | ソース元 / URL | 取得形式 | 用途 |
| :--- | :--- | :--- | :--- |
| **番組マスタ（静的）** | `src/data/uae_race_master.json`（IFHA Part I UAE、DRC公式 Condition Book / 公認2026–2027カレンダー参照） | JSON | 開催日、格付け、距離、馬場、出走条件、多言語名称 |
| **出馬表・確定発走時刻** | `https://www.sportinglife.com/api/horse-racing/racing/racecards/{date}` | REST API (JSON) | Sporting Life 出馬表API（`Meydan` 開催収録）からの確定発走時刻取得 |
| **レース結果・勝ち馬** | `https://www.sportinglife.com/api/horse-racing/racing/racecards/{date}` | REST API (JSON) | Sporting Life リザルトJSONからの勝ち馬・騎手・馬番・タイム取得 |

> [!NOTE]
> **先行対応スコープ（2027年1月〜3月開催分）と未収録レースについて**:
> - 今回スコープでは、公式日程・距離・馬場・格付けが直接確認できたメイダン競馬場開催の国際重賞28競走を収録している。
> - `Jebel Ali Mile (G3)` 等、2027年の確定開催日が未確認の競走は一次ソース原則・空値原則に基づき推測補完せず未収録とし、確定情報が確認でき次第追補する。
> - 2027年10月〜12月分（2027–2028シーズン前半）は、IFHA Part I UAE 2027年版公開後の後半対応で追加する。
> - `official_url` は恒久的な100%正確なリンク生成を担保できないため未設定（`undefined`）のまま保持する。

---

## 3. タイムゾーン & 発走時刻仕様 (Timezone & Schedule)

- **現地タイムゾーン**: 湾岸標準時（GST: Gulf Standard Time, **UTC+4**）
- **夏時間（DST）規則**: なし（通年 UTC+4 固定）
- **UTC変換式**:
  - `GST - 4時間 = UTC`（日本時間 JST 比: `UTC + 9時間 = JST`、時差 5時間）
  - 例: 現地 `20:30 GST` → `16:30:00.000Z` → `翌01:30 JST`
- **標準推定発走時刻（マスタ初期値、`is_time_confirmed: false`）**:
  - Dubai Racing Carnival（ナイター開催）: 現地 `17:30〜21:00 GST` 目安（`13:30〜17:00 UTC`）
  - Dubai World Cup Night（2027年3月27日）: 現地 `15:45〜20:35 GST` 目安（`11:45〜16:35 UTC`）

---

## 4. 競馬場 & 馬場種別仕様 (Courses & Tracks)

### 4.1 登録競馬場一覧
| 競馬場名 (日本語) | 英語表記 (`en`) | 仏語表記 (`fr`) | 繁体字表記 (`zh`) | 主な開催競走 |
| :--- | :--- | :--- | :--- | :--- |
| **メイダン** | Meydan | Meydan | 美丹 | Dubai Racing Carnival、Fashion Friday、Emirates Super Saturday、Dubai World Cup Night |
| **ジェベルアリ** | Jebel Ali | Jebel Ali | 傑貝阿里 | Jebel Ali Mile（日程確認後の追補対象） |
| **アブダビ** | Abu Dhabi | Abu Dhabi | 阿布達比 | Abu Dhabi開催（追補対象） |

### 4.2 馬場種別 (`track_type`) & 特殊競走仕様
- **採用馬場種別**:
  - `turf` (芝): ドバイシーマクラシック、ドバイターフ、アルクォズスプリント、ジェベルハッタ等
  - `dirt` (ダート): ドバイワールドカップ、UAEダービー、ドバイゴールデンシャヒーン、アルマクトゥームチャレンジ等

---

## 5. 確定発走時刻・レース結果自動取得バッチ仕様

### 5.1 確定発走時刻バッチ (`RaceTimeFetcher`)
- **プロバイダー名**: `UaeRaceTimeFetcher`
- **実装ファイル**: `scripts/lib/uae-syutsuba.ts`, `scripts/update-race-times.ts`
- **対象開催ウィンドウ**: 基準日（JST）から直近7日間の開催予定レース（`getNarUpcomingWindowRange` を再利用）
- **CLI実行コマンド**: `npm run data:update-times:ae`（または `--org era`）
- **定期実行スケジュール**:
  - 毎日 21:30 JST（既存海外重賞確認枠）
  - 毎日 07:30 JST（夜間開催後の最終確認枠）
- **名寄せ・照合アルゴリズム**:
  - `uk-syutsuba.ts` の `ukRaceMatches` / `ukCourseMatches` / `parseSportingLifeRacecardsJson` / `fetchUkConfirmedRaceTimes` をそのまま再利用し、スポンサー冠名や表記揺れを吸収して照合（コース名が空文字の場合は誤マッチ防止のため `false`）。
  - ※Sporting Life API の `time` フィールドは **UTC** で提供されることを実測確認済み（2026-03-28 Meydan Dubai World Cup `time: "16:45"` = `20:45 GST`）のため、GST オフセット減算は行わず `parseUkTimeToIsoAndJst` をそのまま利用する。

### 5.2 レース結果バッチ (`RaceResultFetcher`)
- **プロバイダー名**: `UaeRaceResultFetcher`
- **実装ファイル**: `scripts/update-race-results.ts`（`parseSportingLifeResultsJson` を再利用）
- **CLI実行コマンド**: `npm run data:update-results:ae`（または `--org era`）
- **定期実行スケジュール**:
  - 毎日 07:30 JST（ドバイ夜間開催終了後の確定結果取得枠）
