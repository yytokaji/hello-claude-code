function getWebAppUrl() {
  return ScriptApp.getService().getUrl();
}

function include(filename, data) {
  var template = HtmlService.createTemplateFromFile(filename);
  template.data = data || {};
  return template.evaluate().getContent();
}

function renderPage(templateName, data) {
  var template = HtmlService.createTemplateFromFile(templateName);
  template.data = data;
  return template.evaluate()
    .setTitle('厨房データ分析ダッシュボード')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function doGet(e) {
  var baseUrl = getWebAppUrl();
  try {
    return renderPage('Page_Dashboard', {
      baseUrl: baseUrl,
      bootstrap: buildBootstrapData()
    });
  } catch (err) {
    return HtmlService.createHtmlOutput(
      '<div style="font-family:sans-serif;padding:24px;line-height:1.6">' +
      '<h2>エラーが発生しました</h2><p>' + escapeHtml_(err.message) + '</p>' +
      '<p>管理者は Apps Script エディタで <code>setup()</code> を実行済みか確認してください。' +
      'データ未取込の場合は <code>importAll()</code> を一度手動実行してください。</p></div>'
    );
  }
}

function escapeHtml_(value) {
  return String(value === undefined || value === null ? '' : value)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
