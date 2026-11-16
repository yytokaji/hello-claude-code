// Apps Script エディタでこのファイルを開き、以下の順で一度だけ手動実行してください。
// （このワークスペースでは clasp run が使えないため、エディタの「実行」ボタンから行う）
//
// 1) setup()                                   … データ保存用スプレッドシートを作成
// 2) Google Drive for Desktop で、デスクトップの対象フォルダをGoogle Driveに同期
// 3) 同期されたDrive上のフォルダIDを調べ、setImportFolderId('フォルダID') を実行
// 4) importAll() を実行し、課分類・看多機の有無・本締めデータが正しく取り込まれるか確認
// 5) createMonthlyImportTrigger() を実行し、毎月自動取込を有効化

function setup() {
  var props = PropertiesService.getScriptProperties();

  if (!props.getProperty('SPREADSHEET_ID')) {
    var ss = SpreadsheetApp.create('厨房データ分析ダッシュボード データ');
    var names = Object.keys(SHEET_HEADERS);
    names.forEach(function (name, index) {
      var sheet = index === 0 ? ss.getSheets()[0].setName(name) : ss.insertSheet(name);
      sheet.appendRow(SHEET_HEADERS[name]);
      sheet.setFrozenRows(1);
    });
    props.setProperty('SPREADSHEET_ID', ss.getId());
    Logger.log('スプレッドシートを作成しました: ' + ss.getUrl());
  }

  Logger.log('setup() 完了。次は Google Drive for Desktop の同期フォルダのIDを setImportFolderId() で設定してください。');
}

function setImportFolderId(folderId) {
  PropertiesService.getScriptProperties().setProperty('DRIVE_IMPORT_FOLDER_ID', folderId);
  Logger.log('DRIVE_IMPORT_FOLDER_ID を設定しました: ' + folderId);
}

function createMonthlyImportTrigger() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'importAll') ScriptApp.deleteTrigger(t);
  });
  // 本締め（月次決算）が確定した後を想定し、毎月5日の午前5時(Asia/Tokyo)に実行する。
  // 本締めが遅れる月がある場合は手動で「今すぐ取込」ボタンから再取込できる。
  ScriptApp.newTrigger('importAll').timeBased().onMonthDay(5).atHour(5).create();
  Logger.log('毎月5日 午前5時(Asia/Tokyo)に importAll を実行するトリガーを作成しました。');
}
