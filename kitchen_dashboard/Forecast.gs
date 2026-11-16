// 店舗×指標ごとの翌月予測。
// 「季節平均法」「季節平均＋直近トレンド補正」「時系列線形回帰」の3手法を直近実績でバックテストし、
// 最も誤差(MAPE)の小さい手法を自動採用する。予測値と併せて採用手法・推定誤差率を返し、
// ユーザーが予測の信頼度を判断できるようにする。

function computeForecastsForStore(storeName) {
  var facts = readAllRows('FactData').filter(function (r) {
    return r.storeName === storeName && r.isFinal && Number(r.salesActual) >= SALES_FLOOR;
  });
  facts.sort(function (a, b) { return (a.calYear - b.calYear) || (a.calMonth - b.calMonth); });

  if (!facts.length) {
    return { metrics: {}, nextFiscalYear: null, nextMonthLabel: null, historyCount: 0 };
  }

  var last = facts[facts.length - 1];
  var next = nextCalendarMonth_(last.calYear, last.calMonth);

  var metrics = {};
  Object.keys(ACCOUNT_LABELS).forEach(function (key) {
    var series = facts.map(function (r) { return Number(r[key + 'Actual']); });
    metrics[key] = forecastSeries_(series, facts);
  });

  return {
    metrics: metrics,
    nextFiscalYear: next.fiscalYear,
    nextMonthLabel: next.monthLabel,
    historyCount: facts.length
  };
}

function nextCalendarMonth_(calYear, calMonth) {
  var nm = calMonth === 12 ? 1 : calMonth + 1;
  var ny = calMonth === 12 ? calYear + 1 : calYear;
  var fiscalYear = nm >= 7 ? ny : ny - 1;
  return { fiscalYear: fiscalYear, monthLabel: nm + '月', calYear: ny, calMonth: nm };
}

function forecastSeries_(series, facts) {
  var n = series.length;
  if (n < 3) {
    return { value: Math.round(series[n - 1]), method: 'last_value', mape: null };
  }

  var methods = {
    seasonal: function (upToIdx) { return seasonalNaive_(series, facts, upToIdx); },
    seasonalTrend: function (upToIdx) { return seasonalWithTrend_(series, facts, upToIdx); },
    linear: function (upToIdx) { return linearExtrapolate_(series, upToIdx); }
  };

  var backtestWindow = Math.min(6, n - 2);
  var errors = { seasonal: [], seasonalTrend: [], linear: [] };

  for (var t = n - backtestWindow; t < n; t++) {
    if (t < 2) continue;
    var actual = series[t];
    Object.keys(methods).forEach(function (name) {
      var pred = methods[name](t);
      if (pred !== null && pred !== undefined && actual !== 0) {
        errors[name].push(Math.abs((actual - pred) / actual));
      }
    });
  }

  var mape = {};
  Object.keys(errors).forEach(function (name) {
    mape[name] = errors[name].length
      ? errors[name].reduce(function (a, b) { return a + b; }, 0) / errors[name].length
      : Infinity;
  });

  var best = Object.keys(mape).reduce(function (a, b) { return mape[a] <= mape[b] ? a : b; });
  var finalValue = methods[best](n);
  if (finalValue === null || finalValue === undefined) finalValue = series[n - 1];

  return {
    value: Math.round(finalValue),
    method: best,
    mape: isFinite(mape[best]) ? Math.round(mape[best] * 1000) / 10 : null
  };
}

// 季節平均法: 対象月と同じ月(monthLabel)の過去実績平均
function seasonalNaive_(series, facts, upToIdx) {
  var targetMonth = upToIdx < facts.length ? facts[upToIdx].monthLabel : nextCalendarMonth_(facts[facts.length - 1].calYear, facts[facts.length - 1].calMonth).monthLabel;
  var vals = [];
  for (var i = 0; i < upToIdx; i++) if (facts[i].monthLabel === targetMonth) vals.push(series[i]);
  if (!vals.length) return null;
  return vals.reduce(function (a, b) { return a + b; }, 0) / vals.length;
}

// 季節平均＋直近トレンド補正: 季節平均を直近の前年同月比成長率で補正する
function seasonalWithTrend_(series, facts, upToIdx) {
  var base = seasonalNaive_(series, facts, upToIdx);
  if (base === null) return null;
  var recentN = Math.min(3, upToIdx);
  if (recentN < 1) return base;
  var growthRatios = [];
  for (var i = upToIdx - recentN; i < upToIdx; i++) {
    if (i < 12) continue;
    var prevYear = series[i - 12];
    if (prevYear) growthRatios.push(series[i] / prevYear);
  }
  if (!growthRatios.length) return base;
  var avgGrowth = growthRatios.reduce(function (a, b) { return a + b; }, 0) / growthRatios.length;
  return base * avgGrowth;
}

// 時系列線形回帰: 月インデックスを説明変数とした回帰直線を1点先まで延長する
function linearExtrapolate_(series, upToIdx) {
  if (upToIdx < 3) return null;
  var xs = [], ys = [];
  for (var i = 0; i < upToIdx; i++) { xs.push(i); ys.push(series[i]); }
  var reg = linearRegression_(xs, ys);
  if (!reg) return null;
  return reg.slope * upToIdx + reg.intercept;
}

function linearRegression_(xArr, yArr) {
  var n = xArr.length; if (n < 2) return null;
  var sx = xArr.reduce(function (a, b) { return a + b; }, 0), sy = yArr.reduce(function (a, b) { return a + b; }, 0);
  var sxy = xArr.reduce(function (a, b, i) { return a + b * yArr[i]; }, 0), sxx = xArr.reduce(function (a, b) { return a + b * b; }, 0);
  var denom = n * sxx - sx * sx; if (denom === 0) return null;
  var slope = (n * sxy - sx * sy) / denom;
  var intercept = (sy - slope * sx) / n;
  return { slope: slope, intercept: intercept };
}
