// google.script.run から呼ばれる関数は例外を投げず、必ず { ok, data|error } を返す
// （event_meal2 / onboarding_checklist と同じ apiResult() パターン）。
function apiResult(fn) {
  try {
    return { ok: true, data: fn() };
  } catch (err) {
    return { ok: false, error: err.message };
  }
}

function api_getForecast(storeName) {
  return apiResult(function () {
    return computeForecastsForStore(storeName);
  });
}

function api_triggerImport() {
  return apiResult(function () {
    return importAll();
  });
}
