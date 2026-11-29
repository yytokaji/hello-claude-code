# 厨房データ分析ダッシュボード (kitchen_dashboard)

直営厨房の店舗別・月次の売上／製造原価／労務費／事務消耗品費／営業損益を可視化する Google Apps Script (GAS) 製ウェブアプリ。
かつてのスタンドアロン HTML（`kitchen_scatter (7).html`）を、スプレッドシートからデータを読み込む自動更新型のダッシュボードに置き換えたもの。

## 主な機能

- **ダッシュボード（ホームタブ）**: 店舗を選択すると KPI、翌月予測、同種店舗との比較、ランキングを表示
- **翌月予測**: 店舗×指標ごとに 3 手法をバックテストし、誤差（MAPE）が最小の手法を自動採用。採用手法と推定誤差率も表示
- **分析タブ（全 8 種）**: 製造原価×売上 / 労務費×売上 / 事務消耗品費×売上 / 計算機 / 月次データ / ランキング / 季節性 / 経年トレンド（予実比較・バブル・費用構成は非表示。描画コードは残している）
- **フィルター**: 左サイドバー（年度・月・課・施設種別・店舗）は初期非表示。「▤ フィルター」ボタンで開閉
- **データ自動取込**: Google Drive 上の 3 つの xlsx から毎月自動でスプレッドシートへ取り込み（画面の「今すぐ取込」ボタンで手動再取込も可）

## 構成

| ファイル | 役割 |
|---|---|
| `Code.gs` | `doGet`、テンプレート描画、エラーページ |
| `Api.gs` | `google.script.run` 用 API（`api_getForecast`, `api_triggerImport`）。例外は投げず `{ok, data\|error}` を返す |
| `DataImport.gs` | Drive の xlsx を検出・変換し、`StoreMaster` / `FactData` / `ImportLog` に取込 |
| `DataModel.gs` | シート定義、定数（年度・課・施設形態・勘定科目）、分析対象行の判定 |
| `Aggregation.gs` | シートからフロント用データ（`buildBootstrapData`）を組み立て |
| `Forecast.gs` | 翌月予測（季節平均 / 季節平均+トレンド補正 / 線形回帰） |
| `SheetDB.gs` | スプレッドシートを簡易 DB として扱う共通レイヤー |
| `Setup.gs` | 初期セットアップ用関数（手動実行） |
| `Page_Dashboard.html` | メインページ |
| `Partial_*.html` | スタイル・サイドバー・ダッシュボード本体・各種スクリプトの部品 |
| `appsscript.json` | マニフェスト（V8、Asia/Tokyo、Advanced Drive Service v2、ドメイン内公開） |

フロントエンドは Chart.js 4.4.1 / hammer.js / chartjs-plugin-zoom（cdnjs）を使用。

## データフロー

```
Drive 同期フォルダ（xlsx 3種）
   │  importAll()  ※毎月5日 5:00 (Asia/Tokyo) に自動実行
   ▼
データ用スプレッドシート（StoreMaster / FactData / ImportLog）
   │  buildBootstrapData() / computeForecastsForStore()
   ▼
ウェブアプリ（doGet → Page_Dashboard.html）
```

### 取込元ファイル

Google Drive for Desktop で同期したフォルダ（スクリプトプロパティ `DRIVE_IMPORT_FOLDER_ID`）内から、**ファイル名の一部**で最新の 1 件ずつを検出する。

| ファイル名に含む文字列 | 内容 |
|---|---|
| `課分類` | 部門名（略）→ 直営厨房一課／二課／三課 |
| `看多機` | 部門名（略）→ サ高住／看多機／通所／自立型／レストラン、備考 |
| `本締め` | 年度別シート（2020年度〜）の 店舗×勘定科目、予算7月〜6月・実績7月〜6月の 24 列ワイド形式 |

- 本締めデータが無い場合はエラー。課分類・看多機が無い場合は警告のみ
- Excel のロックファイル（`~$` 始まり）は除外
- xlsx は `Drive.Files.insert({convert:true})` で Google スプレッドシートに変換して読む。変換後ファイルはフォルダ内「変換済みアーカイブ」に残す
- 毎回**全件入れ替え**（差分更新ではない）

### 対象の勘定科目（名称で突き合わせ）

売上高 / 製造原価 / 労務費 / 事務・消耗品費 / 営業損益

### 分析対象から除外する月

以下は散布図・集計・予測のすべてから除外される。

- 本締め未確定の月（各店舗の最新月で実績売上 0 かつ予算あり）
- 売上が 100（千円）未満の月（開業前・休止月など）
- 製造原価または労務費が 0 以下の月（異常値）

### 未分類店舗

本締めデータにのみ存在し、課分類・看多機マスタに無い店舗は `未分類` として `StoreMaster` に保持されるが、ダッシュボードの表示・集計からは除外される（取込時の警告には店舗名を出力）。

## 予測ロジック（`Forecast.gs`）

対象は各店舗の直近実績の次の暦月。会計年度は 7 月始まり。

1. **季節平均法**: 過去の同月実績の平均
2. **季節平均＋トレンド補正**: 季節平均 × 直近 3 か月の前年同月比成長率の平均
3. **時系列線形回帰**: 月インデックスの回帰直線を 1 点先へ延長

直近最大 6 か月でバックテストして MAPE が最小の手法を採用する。履歴が 3 件未満の場合は直近値をそのまま返す。

## セットアップ

`clasp run` は環境の制約で使えないため、Apps Script エディタの「実行」ボタンから行う。

1. `setup()` … データ用スプレッドシートを作成（ID は `SPREADSHEET_ID` に保存）
2. Google Drive for Desktop で対象フォルダを Drive に同期
3. 同期されたフォルダの ID を調べ、`setImportFolderId('フォルダID')` を実行
4. `importAll()` を実行し、3 ファイルが正しく取り込まれるか確認
5. `createMonthlyImportTrigger()` … 毎月 5 日 5:00 の自動取込を有効化

データ未取込やセットアップ漏れの場合、ウェブアプリはエラーメッセージ付きのページを表示する。

## デプロイ

[clasp](https://github.com/google/clasp) を使用。`.claspignore` により `appsscript.json` / `*.gs` / `*.html` のみがアップロードされる。

```
clasp push
clasp deploy --deploymentId <デプロイID>
```

- 公開 URL を変えないため、**必ず既存のデプロイ ID を指定して**デプロイすること（新規デプロイを作らない）
- `clasp push` はまれに反映されないことがあるため、`clasp pull` で差分確認してからデプロイすると安全
- アクセス権: ドメイン内ユーザー（`access: DOMAIN`）、実行ユーザー: デプロイした本人（`executeAs: USER_DEPLOYING`）

| 項目 | 値 |
|---|---|
| scriptId | `1ip3Np1JkJDlAxa9PZL1YfaRAxUYifVRiXsPC_ZfE8jMhOE1pDP0xpOou` |
| デプロイ ID | `AKfycbw3U80IX_iAmFXLjGUicMb-5ff7jPrWFEunb_9dzjRFz4cOQXpgpEmIyonS_Hu5FrAJLA` |

## 実装上の注意

- **CacheService は使わない**: 1 キー 100KB 制限を全店舗データが超えるため、リクエストごとにシートから組み立てる（`readAllRows` はリクエスト内キャッシュあり）
- **iframe 制約**: クライアントスクリプトは `googleusercontent.com` のサンドボックス iframe 内で動くため、`window.top` 遷移や `baseUrl` 付き `pushState` は使えない
- フロントへ渡す店舗データは `p=[売上, 製造原価, 労務費, 年度, 月, 事務消耗品費, 営業損益, 予算値…]` の配列形式（旧 HTML のロジックとの互換のため。`p[0..6]` が実績、`p[7..11]` が予算）
