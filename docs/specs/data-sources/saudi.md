# サウジアラビア競馬（JCSA）データ仕様書 (Saudi Arabia Data Specifications)

本ドキュメントは、サウジアラビア（Jockey Club of Saudi Arabia: JCSA 統轄、2026–2027シーズン後半の主要国際重賞）に関するデータ仕様書です。

---

## 1. 基本メタ情報 (Metadata)

| 項目 | 設定値 / 仕様 | 備考 |
| :--- | :--- | :--- |
| **国コード (`country_code`)** | `"SA"` | ISO 3166-1 alpha-2 (大文字2文字) |
| **主催者コード (`organization`)** | `"jcsa"` | `Organization` 型識別子 (小文字) |
| **原語・対応言語 (`languages`)** | `ja`, `en`, `fr`, `zh` | `LocalizedText` に格納される言語（原語判定は英語 `'en'` 扱い） |
| **レースID採番ルール (`id`)** | `{YYYY}-sa-{grade}-{index}` | 例: `2027-sa-g1-02`（サウジカップ） |
| **格付け体系 (`grades`)** | `G1`, `G2`, `G3` | 正規化後の `Grade` 値（純血アラブ国際重賞 G1 PA も `G1` として収録） |
| **マスタファイルパス** | `src/data/saudi_race_master.json` | 辞書・基本情報マスタ |
| **生成・ビルドモジュール** | `scripts/lib/saudi-races.ts` | `scripts/parse-races.ts` より `years.includes(2027)` 時に統合 |

---

## 2. データソース一覧 (Data Sources)

| 分類 | ソース元 / URL | 取得形式 | 用途 |
| :--- | :--- | :--- | :--- |
| **年間日程 / 条件書** | JCSA公式ポータル (`https://jcsa.sa/`) / Issuu *The Saudi Cup 2027 Schedule & Conditions*・*SC2027 Race Conditions* | Web / PDF (Issuu) | 開催日、距離、馬場、格付け、出走条件の抽出 |
| **格付け・出走条件** | IFHA Part II リスト (`ICSC-PartII_SaudiArabia.pdf`) | PDF | 国際格付けの確認（2027年版公開後に照合予定） |
| **確定発走時刻・結果** | 開催週マスタ更新・バックフィル運用（下記第5章参照） | 手動検証 / JSON | 発走時刻・確定勝者の反映 |

### 先行対応スコープ（Issue #352）
- **対象期間**: 2027年1月〜4月（2026–2027シーズン後半）
- **収録競走（9レース）**:
  - 二聖モスクの守護者カップ (G3, 2027-01-08, 1800m Dirt)
  - アルムニーファカップ (G1 PA, 2027-02-05, 2100m Turf)
  - サウジカップ (G1, 2027-02-06, 1800m Dirt)
  - ネオムターフカップ (G1, 2027-02-06, 2100m Turf)
  - オバイヤアラビアンクラシック (G1 PA, 2027-02-06, 2000m Dirt)
  - レッドシーターフハンデキャップ (G2, 2027-02-06, 3000m Turf)
  - 1351ターフスプリント (G2, 2027-02-06, 1351m Turf)
  - リヤドダートスプリント (G2, 2027-02-06, 1200m Dirt)
  - サウジダービー (**2027年より G2 昇格**, 2027-02-06, 1600m Dirt)
- **後半対応（予定）**: IFHA Part II Saudi Arabia 2027年版公開後の照合および 2027年10月〜12月分の追補。

---

## 3. タイムゾーン & 発走時刻仕様 (Timezone & Schedule)

- **現地タイムゾーン**: アラビア標準時（Arabia Standard Time, 略称: `AST`, **`UTC+3`**）
- **夏時間（DST）規則**: **なし**（通年固定 `UTC+3`）
- **UTC変換式**:
  - `UTC = AST - 3時間`
  - 例: 現地 `20:00 AST` → `17:00:00.000Z`（日本時間 JST `26:00` = 翌日 `02:00`）
- **標準推定発走時刻（マスタ初期値）**:
  - 未確定レースは `is_time_confirmed: false` とし、ナイター／夕方開催の目安時刻（`18:00 AST` = `15:00:00.000Z` またはサウジカップデー `20:00 AST` = `17:00:00.000Z`）を仮置きする。
  - 一次ソースで確定発走時刻が公表されるまで確定フラグを立てない（空値・一次ソース原則）。

---

## 4. 競馬場 & 馬場種別仕様 (Courses & Tracks)

### 4.1 登録競馬場一覧
| 競馬場名 (日本語) | 英語表記 (`en`) | フランス語 (`fr`) | 繁体字中国語 (`zh`) | 特徴 |
| :--- | :--- | :--- | :--- | :--- |
| キングアブドゥルアズィーズ | King Abdulaziz | King Abdulaziz | 國王阿卜杜勒阿齊茲 | リヤド所在。ダート・芝の国際仕様コース |

### 4.2 馬場種別 (`track_type`) & 特殊競走仕様
- **採用馬場種別**: `dirt`（ダート）, `turf`（芝）
- **純血アラブ国際重賞**: `Al Mneefah Cup`（G1 PA）および `Obaiya Arabian Classic`（G1 PA）は純血アラブ限定戦（4歳以上）。本アプリのスキーマでは `grade: "G1"`, `age_constraint: "4yo_and_up"` として収録する。
- **公式サイトリンク（`official_url`）**: 個別レース単位の恒久URLが保証できないため、空値原則に基づき未設定（`undefined`）とする。

---

## 5. 確定発走時刻・レース結果取得方針 (RaceTimeFetcher / RaceResultFetcher)

- **自動一括取得の制約**:
  - `jcsa.sa` の番組表・出走条件書は Issuu 埋め込み / PDF 中心であり、Sporting Life Racecards API にもリヤド開催が収録されていないことを実測確認済み。
- **採用方針（第2案: マスタ更新・バックフィル運用）**:
  - 対象となる国際重賞は年間9競走（2月上旬のサウジカップデー中心）と限定的なため、スタブ実装は行わず、開催週に JCSA 公式・JRA海外馬券発売発表・公認国際メディア（Equibase / Racing Post / TDN 等）を参照し、`src/data/saudi_race_master.json` および `src/data/race_winners.json` を更新して `npm run data:build` で反映する運用を採用する。
- **将来の拡張**:
  - `jcsa.sa` の Overnight / Results API が公開・安定取得可能となった段階で `JcsaRaceTimeFetcher` / `JcsaRaceResultFetcher` の実装を検討する。
