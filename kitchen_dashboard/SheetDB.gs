// Google Sheets を簡易DBとして扱う共通レイヤー。
// event_meal2 / onboarding_checklist と同じパターン（SpreadsheetApp.openById のキャッシュ、
// シート初回アクセス時の自動作成、1リクエスト内の行キャッシュ）を踏襲する。

var _spreadsheetCache = null;

function getSpreadsheet() {
  if (!_spreadsheetCache) {
    _spreadsheetCache = SpreadsheetApp.openById(getRequiredProperty_('SPREADSHEET_ID'));
  }
  return _spreadsheetCache;
}

function getSheetByName(name) {
  var ss = getSpreadsheet();
  var sheet = ss.getSheetByName(name);
  if (!sheet) {
    if (!SHEET_HEADERS[name]) {
      throw new Error('シート "' + name + '" が見つかりません。Setup.gs の setup() を実行してください。');
    }
    sheet = ss.insertSheet(name);
  }
  if (sheet.getLastRow() < 1) {
    sheet.appendRow(SHEET_HEADERS[name]);
    sheet.setFrozenRows(1);
  }
  return sheet;
}

var _sheetRowsCache = {};

function readAllRows(sheetName) {
  if (_sheetRowsCache.hasOwnProperty(sheetName)) return _sheetRowsCache[sheetName];
  var sheet = getSheetByName(sheetName);
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var rows = [];
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var isEmpty = row.every(function (cell) { return cell === '' || cell === null; });
    if (isEmpty) continue;
    var obj = {};
    for (var j = 0; j < headers.length; j++) obj[headers[j]] = row[j];
    obj._rowIndex = i + 1;
    rows.push(obj);
  }
  _sheetRowsCache[sheetName] = rows;
  return rows;
}

function appendRowObject(sheetName, obj) {
  var sheet = getSheetByName(sheetName);
  var headers = SHEET_HEADERS[sheetName];
  var row = headers.map(function (h) {
    var v = obj[h];
    return (v === undefined || v === null) ? '' : v;
  });
  sheet.appendRow(row);
  delete _sheetRowsCache[sheetName];
}

// 大量行の一括追記（本締めデータの全件書き込みなどで使う。1件ずつ appendRow するより高速）
function appendRowObjects(sheetName, objs) {
  if (!objs || !objs.length) return;
  var sheet = getSheetByName(sheetName);
  var headers = SHEET_HEADERS[sheetName];
  var rows = objs.map(function (obj) {
    return headers.map(function (h) {
      var v = obj[h];
      return (v === undefined || v === null) ? '' : v;
    });
  });
  sheet.getRange(sheet.getLastRow() + 1, 1, rows.length, headers.length).setValues(rows);
  delete _sheetRowsCache[sheetName];
}

// ヘッダー行を残して全データ行を消す（本締めデータ取込時の全件入れ替えに使う）
function clearSheetData(sheetName) {
  var sheet = getSheetByName(sheetName);
  var lastRow = sheet.getLastRow();
  if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, sheet.getLastColumn()).clearContent();
  delete _sheetRowsCache[sheetName];
}
