// FactData/StoreMaster(スプレッドシート)から、フロントエンドの kitchen_scatter.html 由来ロジックが
// そのまま使える形（店舗ごとに p=[売上,製造原価,労務費,年度,月,事務消耗品費,営業損益,...予算値] を持つ配列）を組み立てる。
// 既存ロジックは p[0..6] のみを位置参照するため、末尾に予算値(p[7..11])を追加しても後方互換。

// CacheService は1キーあたり100KBまでしか保存できず、全店舗分のデータはすぐにこれを超えるため、
// ここでは使わずに doGet のたびに毎回組み立てる（readAllRows 自体がリクエスト内キャッシュを持つため、
// 1リクエスト内で何度呼んでも実質的なコストは小さい）。
function buildBootstrapData() {
  // 課分類・看多機マスタに登録がなく「未分類」のままの店舗は表示・集計の対象外とする
  var stores = readAllRows('StoreMaster').filter(function (s) { return s.ka !== '未分類'; });
  var facts = readAllRows('FactData');
  var logs = readAllRows('ImportLog');

  var factsByStore = {};
  facts.forEach(function (r) {
    if (!isAnalyzableFactRow_(r)) return;
    if (!factsByStore[r.storeName]) factsByStore[r.storeName] = [];
    factsByStore[r.storeName].push([
      Number(r.salesActual), Number(r.mfgCostActual), Number(r.laborCostActual),
      Number(r.fiscalYear), r.monthLabel, Number(r.officeCostActual), Number(r.opProfitActual),
      Number(r.salesBudget), Number(r.mfgCostBudget), Number(r.laborCostBudget),
      Number(r.officeCostBudget), Number(r.opProfitBudget)
    ]);
  });

  var data = stores.map(function (s) {
    var f = [];
    if (s.saKoju) f.push('サ高住');
    if (s.kantaki) f.push('看多機');
    if (s.tsusho) f.push('通所');
    if (s.jiritsu) f.push('自立型');
    if (s.restaurant) f.push('レストラン');
    return { n: s.storeName, f: f, k: s.ka, p: factsByStore[s.storeName] || [] };
  }).filter(function (d) { return d.p.length > 0; });

  var lastImport = logs.length ? logs[logs.length - 1] : null;

  var result = {
    data: data,
    years: YEARS, ftypes: FTYPES,
    kaList: KA_LIST.filter(function (k) { return k !== '未分類'; }),
    monthsAll: MONTHS_ALL, kaColor: KA_COLOR,
    lastImport: lastImport ? { importedAt: lastImport.importedAt, summary: lastImport.summary, warnings: lastImport.warnings } : null
  };
  return result;
}
