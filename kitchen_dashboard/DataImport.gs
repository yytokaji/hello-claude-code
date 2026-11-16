// Google Drive for Desktop で同期されたフォルダ(DRIVE_IMPORT_FOLDER_ID)から
// 課分類・看多機の有無・本締めデータの3つのxlsxを検出し、スプレッドシートへ取り込む。
//
// xlsxはSpreadsheetAppで直接開けないため、Advanced Drive Service(Drive API v2)の
// Files.copy({convert:true}) で一度Googleスプレッドシート形式に変換してから読む。
// 変換後のシートは「変換済みアーカイブ」フォルダに残し、取込履歴の監査用に保持する。
//
// 本締めデータは年度ごとに全件が入っているため、差分更新ではなく毎回全件入れ替えする
// （StoreMaster / FactData をクリアしてから書き直す）。

function importAll() {
  var folderId = getRequiredProperty_('DRIVE_IMPORT_FOLDER_ID');
  var folder = DriveApp.getFolderById(folderId);
  var archiveFolderId = getOrCreateImportArchiveFolder_(folder);

  var kaFile = findLatestFileByNamePart_(folder, '課分類');
  var kantakiFile = findLatestFileByNamePart_(folder, '看多機');
  var honjimeFile = findLatestFileByNamePart_(folder, '本締め');

  var warnings = [];
  if (!kaFile) warnings.push('課分類ファイルが見つかりません（ファイル名に「課分類」を含めてください）');
  if (!kantakiFile) warnings.push('看多機の有無ファイルが見つかりません（ファイル名に「看多機」を含めてください）');
  if (!honjimeFile) throw new Error('本締めデータファイルが見つかりません。インポートフォルダを確認してください。');

  var storeMasterRows = {};
  if (kaFile) mergeKaClassification_(convertXlsxToSheet_(kaFile, archiveFolderId), storeMasterRows);
  if (kantakiFile) mergeFacilityInfo_(convertXlsxToSheet_(kantakiFile, archiveFolderId), storeMasterRows);

  var honjimeSs = convertXlsxToSheet_(honjimeFile, archiveFolderId);
  var factRows = parseHonjime_(honjimeSs, storeMasterRows, warnings);

  clearSheetData('StoreMaster');
  appendRowObjects('StoreMaster', Object.keys(storeMasterRows).map(function (n) { return storeMasterRows[n]; }));

  clearSheetData('FactData');
  appendRowObjects('FactData', factRows);

  var summary = '店舗' + Object.keys(storeMasterRows).length + '件、月次レコード' + factRows.length + '件を取込みました。';
  appendRowObject('ImportLog', { importedAt: new Date(), summary: summary, warnings: warnings.join(' / ') });

  return { summary: summary, warnings: warnings };
}

function findLatestFileByNamePart_(folder, namePart) {
  var it = folder.getFiles();
  var best = null;
  while (it.hasNext()) {
    var f = it.next();
    var name = f.getName();
    // "~$〇〇.xlsx" はExcelでファイルを開いている間に作られるロックファイル（中身は数百バイトのダミー）。
    // ファイル名に対象の文字列を含み、かつ本体より更新日時が新しくなりがちなので誤検出しないよう除外する。
    if (name.indexOf('~$') === 0) continue;
    if (name.indexOf(namePart) !== -1) {
      if (!best || f.getLastUpdated() > best.getLastUpdated()) best = f;
    }
  }
  return best;
}

function getOrCreateImportArchiveFolder_(parentFolder) {
  var name = '変換済みアーカイブ';
  var it = parentFolder.getFoldersByName(name);
  if (it.hasNext()) return it.next().getId();
  return parentFolder.createFolder(name).getId();
}

// Drive.Files.copy({convert:true}) は大きい・シート数の多いxlsx（本締めデータ等）で
// "Conversion of the uploaded content to the requested output type is not supported."
// というエラーになることがある。Files.insert（ファイルの中身を新規アップロードしつつ変換）の方が
// 安定するため、コピーではなくBlobの再アップロードで変換する。
function convertXlsxToSheet_(file, destFolderId) {
  var resource = {
    title: '【変換】' + file.getName() + '_' + Utilities.formatDate(new Date(), 'Asia/Tokyo', 'yyyyMMdd_HHmmss'),
    mimeType: MimeType.GOOGLE_SHEETS,
    parents: [{ id: destFolderId }]
  };
  var blob = file.getBlob();
  var converted = Drive.Files.insert(resource, blob, { convert: true });
  return SpreadsheetApp.openById(converted.id);
}

function ensureStoreRow_(storeMasterRows, name) {
  if (!storeMasterRows[name]) {
    storeMasterRows[name] = {
      storeName: name, storeCode: '', ka: '未分類',
      saKoju: false, kantaki: false, tsusho: false, jiritsu: false, restaurant: false,
      note: '', isUnclassified: false
    };
  }
  return storeMasterRows[name];
}

// 【厨房】課分類.xlsx（シート「店舗形態」）: 部門名（略） → 直営厨房一課/二課/三課 の〇
function mergeKaClassification_(ss, storeMasterRows) {
  var sheet = ss.getSheets()[0];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var nameIdx = headers.indexOf('部門名（略）');
  var kaCols = { '直営厨房一課': '一課', '直営厨房二課': '二課', '直営厨房三課': '三課' };
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var name = row[nameIdx];
    if (!name) continue;
    var rec = ensureStoreRow_(storeMasterRows, name);
    Object.keys(kaCols).forEach(function (col) {
      var idx = headers.indexOf(col);
      if (idx !== -1 && row[idx]) rec.ka = kaCols[col];
    });
  }
}

// 【厨房】看多機の有無.xlsx（シート「店舗形態」）: 部門名（略） → サ高住/看多機/通所/自立型/レストランの〇 + 備考
function mergeFacilityInfo_(ss, storeMasterRows) {
  var sheet = ss.getSheets()[0];
  var values = sheet.getDataRange().getValues();
  var headers = values[0];
  var nameIdx = headers.indexOf('部門名（略）');
  var flagCols = { 'サ高住': 'saKoju', '看多機': 'kantaki', '通所': 'tsusho', '自立型': 'jiritsu', 'レストラン': 'restaurant' };
  var noteIdx = headers.indexOf('備考');
  for (var i = 1; i < values.length; i++) {
    var row = values[i];
    var name = row[nameIdx];
    if (!name) continue;
    var rec = ensureStoreRow_(storeMasterRows, name);
    Object.keys(flagCols).forEach(function (col) {
      var idx = headers.indexOf(col);
      if (idx !== -1) rec[flagCols[col]] = !!row[idx];
    });
    if (noteIdx !== -1 && row[noteIdx]) rec.note = row[noteIdx];
  }
}

// 【厨房】本締めデータ.xlsx: 年度別シート（2020年度〜）。各行=店舗×勘定科目、
// 予算7月〜予算6月・実績7月〜実績6月の24列ワイド形式を、
// (店舗, 年度, 月)ごとの5指標（売上/製造原価/労務費/事務消耗品費/営業損益）× 予算/実績 に変換する。
function parseHonjime_(ss, storeMasterRows, warnings) {
  var reverseLabels = {};
  Object.keys(ACCOUNT_LABELS).forEach(function (k) { reverseLabels[ACCOUNT_LABELS[k]] = k; });

  var factMap = {};

  ss.getSheets().forEach(function (sheet) {
    var fy = parseInt(sheet.getName(), 10);
    if (!fy) return; // 「年度」を含まないシートは無視
    var values = sheet.getDataRange().getValues();
    if (values.length < 2) return;
    var headers = values[0];
    var nameIdx = headers.indexOf('部門名（略）');
    var acctNameIdx = headers.indexOf('勘定科目名');
    var codeIdx = headers.indexOf('部門コード');
    var monthCols = MONTHS_ALL.map(function (m) {
      return { month: m, budgetIdx: headers.indexOf('予算' + m), actualIdx: headers.indexOf('実績' + m) };
    });

    for (var i = 1; i < values.length; i++) {
      var row = values[i];
      var storeName = row[nameIdx];
      var acctName = row[acctNameIdx];
      if (!storeName || !acctName) continue;
      var metricKey = reverseLabels[acctName];
      if (!metricKey) continue; // 対象5指標以外の勘定科目は無視

      var storeRec = ensureStoreRow_(storeMasterRows, storeName);
      if (!storeRec.storeCode && codeIdx !== -1 && row[codeIdx]) storeRec.storeCode = row[codeIdx];

      monthCols.forEach(function (mc) {
        if (mc.budgetIdx === -1 || mc.actualIdx === -1) return;
        var key = storeName + '__' + fy + '__' + mc.month;
        if (!factMap[key]) {
          var info = monthInfo_(fy, mc.month);
          factMap[key] = {
            fiscalYear: fy, monthLabel: mc.month, calYear: info.calYear, calMonth: info.calMonth,
            storeName: storeName,
            salesActual: 0, salesBudget: 0, mfgCostActual: 0, mfgCostBudget: 0,
            laborCostActual: 0, laborCostBudget: 0, officeCostActual: 0, officeCostBudget: 0,
            opProfitActual: 0, opProfitBudget: 0, isFinal: true
          };
        }
        var rec = factMap[key];
        rec[metricKey + 'Actual'] += Number(row[mc.actualIdx]) || 0;
        rec[metricKey + 'Budget'] += Number(row[mc.budgetIdx]) || 0;
      });
    }
  });

  var factRows = Object.keys(factMap).map(function (k) { return factMap[k]; });

  // 課分類・看多機マスタに存在しない店舗（本締めデータにのみ存在）は「未分類」として表示に含める
  Object.keys(storeMasterRows).forEach(function (name) {
    var rec = storeMasterRows[name];
    if (rec.ka === '未分類' && !rec.saKoju && !rec.kantaki && !rec.tsusho && !rec.jiritsu && !rec.restaurant) {
      rec.isUnclassified = true;
    }
  });
  var newlyUnclassified = Object.keys(storeMasterRows).filter(function (n) { return storeMasterRows[n].isUnclassified; });
  if (newlyUnclassified.length) {
    warnings.push('未分類店舗(' + newlyUnclassified.length + '件、課分類・看多機マスタ未登録): ' + newlyUnclassified.join('・'));
  }

  // 店舗ごとに最新月（直近の本締め未確定の可能性がある月）を判定し、
  // 実績が0なのに予算が入っている場合は未確定として分析対象から除外する
  var latestRankByStore = {};
  factRows.forEach(function (r) {
    var rank = r.calYear * 100 + r.calMonth;
    if (!latestRankByStore[r.storeName] || rank > latestRankByStore[r.storeName]) {
      latestRankByStore[r.storeName] = rank;
    }
  });
  factRows.forEach(function (r) {
    var rank = r.calYear * 100 + r.calMonth;
    if (rank === latestRankByStore[r.storeName] && r.salesActual === 0 && r.salesBudget > 0) {
      r.isFinal = false;
    }
  });

  return factRows;
}
