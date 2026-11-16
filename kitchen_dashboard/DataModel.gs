// シート定義・全体で使う定数群。
// 本締めデータの24列ワイド形式→FactDataへの変換、FactData→ダッシュボード表示用データへの変換は
// Aggregation.gs / DataImport.gs 側で、ここで定義する定数・勘定科目ラベルを使って行う。

var SHEET_HEADERS = {
  StoreMaster: ['storeName', 'storeCode', 'ka', 'saKoju', 'kantaki', 'tsusho', 'jiritsu', 'restaurant', 'note', 'isUnclassified'],
  FactData: ['fiscalYear', 'monthLabel', 'calYear', 'calMonth', 'storeName',
    'salesActual', 'salesBudget', 'mfgCostActual', 'mfgCostBudget',
    'laborCostActual', 'laborCostBudget', 'officeCostActual', 'officeCostBudget',
    'opProfitActual', 'opProfitBudget', 'isFinal'],
  ImportLog: ['importedAt', 'summary', 'warnings']
};

var YEARS = [2020, 2021, 2022, 2023, 2024, 2025, 2026];
var FTYPES = ['サ高住', '看多機', '通所', '自立型', 'レストラン'];
var KA_LIST = ['一課', '二課', '三課', '未分類'];
// 会計年度は7月始まり（本締めデータの列順と一致）
var MONTHS_ALL = ['7月', '8月', '9月', '10月', '11月', '12月', '1月', '2月', '3月', '4月', '5月', '6月'];
var KA_COLOR = { '一課': '#3182bd', '二課': '#e6550d', '三課': '#31a354', '未分類': '#999999' };

// 本締めデータの「勘定科目名」列と突き合わせる5指標。コードでなく名称で突き合わせる。
// (年度によって科目コード体系が変わる可能性があるため、科目名のほうが安定)
var ACCOUNT_LABELS = {
  sales: '売上高',
  mfgCost: '製造原価',
  laborCost: '労務費',
  officeCost: '事務・消耗品費',
  opProfit: '営業損益'
};

// 既存ダッシュボード仕様を踏襲し、売上100千円未満の月は分析対象から除外する
// （開業前・休止月などのノイズを除くため）
var SALES_FLOOR = 100;

// fiscalYear + monthLabel（例: 2022, '11月'）から実暦年・実暦月を求める。
// 7〜12月はその年度の暦年そのまま、1〜6月は年度+1の暦年になる。
function monthInfo_(fiscalYear, monthLabel) {
  var monthNum = parseInt(monthLabel, 10);
  var isFirstHalf = monthNum >= 7;
  return { calYear: isFirstHalf ? fiscalYear : fiscalYear + 1, calMonth: monthNum };
}

// FactDataの1行が分析対象として有効かどうかの共通判定（Aggregation.gs / Forecast.gs で共用）。
// ・本締め未確定の月は除外
// ・売上がSALES_FLOOR未満の月は除外（開業前・休止月などのノイズ）
// ・製造原価または労務費が0以下の月は異常値として散布図・各種集計・予測のいずれからも除外
function isAnalyzableFactRow_(r) {
  return r.isFinal
    && Number(r.salesActual) >= SALES_FLOOR
    && Number(r.mfgCostActual) > 0
    && Number(r.laborCostActual) > 0;
}

function getRequiredProperty_(key) {
  var v = PropertiesService.getScriptProperties().getProperty(key);
  if (!v) throw new Error('スクリプトプロパティ "' + key + '" が未設定です。Setup.gs の setup() を実行してください。');
  return v;
}
