/**
 * ============================================================================
 * MASTER METERING SUITE v19.2 â€” TARIFF-AWARE TRIPLET & n8n 3-AI BRIDGE
 * Audits master metering sheets, validates kWh/WBP/LWBP triplets, and bridges to the n8n 3-AI audit pipeline.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
- ==============================================================================
- MASTER METERING SUITE (EDISI v19.2 - TARIFF-AWARE TRIPLET + n8n 3-AI BRIDGE)
- ==============================================================================
- Upgrade dari v19.1:
-  - Menghentikan sementara pengecekan & perbaikan (manual maupun auto-fix/n8n)
-    untuk 4 kolom KWH:
-    â€¢ Utility IVM KWH-1 (M)
-    â€¢ PANEL AIR CONDITIONING KWH (AP)
-    â€¢ PANEL AIR CONDITIONING WBP (AQ)
-    â€¢ PANEL AIR CONDITIONING LWBP (AR)
-  - Memperkuat guard di CONFIG.WHITELIST_STATIC_COLS, CONFIG.WHITELIST_COL_LETTERS,
-    pindaiSemuaAnomali(), perbaikiKwhDanWbpLwbp(), perbaikiNonKwh(), dan doPost().
- ==============================================================================
 */

var CONFIG = {
  SHEET_NAME: "MASTER METERING",
  SHEET_ALT_NAME: "MASTER-RESPONSE-MET",
  AUDIT_LOG_SHEET: "AUDIT_LOG",

  BACKUP_SPREADSHEET_ID: "YOUR_GOOGLE_ID",
  BACKUP_FOLDER_ID: "",

  // Integrasi n8n (bisa juga diatur lewat Menu Sheets -> Atur URL Webhook n8n)
  N8N_WEBHOOK_URL: "",
  WEBHOOK_SECRET: "YOUR_SECRET",

  // Kolom yang diabaikan total (mati/konstan atau dihentikan sementara pengecekan & perbaikannya)
  WHITELIST_STATIC_COLS: [
    "Utility SCTV KWH-1",
    "Utility SCTV  KWH-1",
    "Utility IVM KWH-1",
    "Utility IVM  KWH-1",
    "PANEL AIR CONDITIONING KWH",
    "PANEL AIR CONDITIONING  KWH",
    "PANEL AIR CONDITIONING WBP",
    "PANEL AIR CONDITIONING  WBP",
    "PANEL AIR CONDITIONING LWBP",
    "PANEL AIR CONDITIONING  LWBP"
  ],

  // Huruf kolom yang diblokir dari patch/eskalasi/verifikasi di doPost()
  WHITELIST_COL_LETTERS: ["M", "W", "AP", "AQ", "AR"],

  COLORS: {
    ANOMALY:   "#FF4D4D", // Merah terang: anomali nyata / butuh cek fisik
    PREDICTED: "#D9EAD3", // Hijau pastel: hasil perbaikan valid
    ANCHOR:    "#FFFF00"  // Kuning terang: ground truth / anchor
  },

  PATTERN_SETTINGS: {
    TOLERANCE_KWH_SUM: 0.02,     // v19: Ketat 0.02 (sebelumnya 1.0 di v18)
    TOLERANCE_KWH_ROUNDING: 1.0, // Penurunan <= 1.0 kWh karena pembulatan angka bulat
    SPIKE_RATIO_TYPO: 3.5,       // Rasio lonjakan typo 10x
    DROP_RATIO_TYPO: 0.25        // Rasio drop typo 0.1x / spike down ekstrem
  }
};

/**
- ------------------------------------------------------------------------------
- TOOLBAR MENU GOOGLE SHEETS
- ------------------------------------------------------------------------------
 */
function onOpen() {
  var ui = getSafeUi();
  if (!ui) return;

  ui.createMenu('âš¡ Master Metering Suite v19')
    .addItem('ðŸ” 1. Pindai SEMUA Data (v19: KWH/WBP/LWBP + Tarif Utility + Non-KWH)', 'pindaiSemuaAnomali')
    .addItem('ðŸ“… 2. Urutkan Waktu Riil Shift (Aman, Format Terjaga 100%)', 'sortRowsChronologicallyByDateTime')
    .addSeparator()
    .addItem('âš¡ 3. Perbaikan KWH & WBP/LWBP v19 (Tariff-Aware + KWH=WBP+LWBP)', 'perbaikiKwhDanWbpLwbp')
    .addItem('ðŸ› ï¸ 4. Perbaikan Non-KWH & HOURS v19 (MAD/IQR + Typo 1 Digit)', 'perbaikiNonKwh')
    .addItem('â±ï¸ 5. Perbaikan Hour Meter TX A & TX B (Bulat Murni)', 'perbaikiHourMeterBulat')
    .addItem('â° 6. Pulihkan Format Waktu Metering (HH:mm)', 'pulihkanFormatWaktuMetering')
    .addSeparator()
    .addSubMenu(ui.createMenu('ðŸ¤– Integrasi n8n 3-AI Agent (Free Tier)')
      .addItem('ðŸš€ Kirim ke n8n 3-AI Agent Sekarang', 'kirimKeN8nAiAgent')
      .addItem('âš¡ Aktifkan Auto-Proses saat Teknisi Submit Form', 'aktifkanAutoKirimFormSubmit')
      .addItem('â›” Matikan Auto-Proses saat Submit Form', 'matikanAutoKirimFormSubmit')
      .addItem('âœ… Tandai Sel Merah Aktif Sudah Dicek Teknisi', 'tandaiSudahDicekManual')
      .addItem('âš™ï¸ Atur URL Webhook n8n', 'aturUrlWebhookN8n')
      .addItem('ðŸ” Atur Secret Token Webhook', 'aturWebhookSecret'))
    .addSeparator()
    .addItem('ðŸ§¹ 7. Hapus Semua Tanda & Catatan Hasil Perbaikan', 'hapusSemuaTandaPerbaikan')
    .addSeparator()
    .addSubMenu(ui.createMenu('ðŸ“¦ Suite Backup & Arsip Data')
      .addItem('ðŸ“… Backup & Arsipkan Harian (Pindah & Hapus dari Master)', 'backupHarianManual')
      .addItem('ðŸ“† Backup & Arsipkan Bulanan (Pindah & Hapus dari Master)', 'backupBulananManual')
      .addItem('ðŸ’¾ Backup Lengkap File Spreadsheet', 'backupLengkapSemuaData')
      .addSeparator()
      .addItem('âš™ï¸ Atur ID Spreadsheet Tujuan Backup', 'aturIdSpreadsheetTujuan')
      .addItem('ðŸ“ Atur ID Folder Drive Tujuan Backup', 'aturIdFolderDriveTujuan'))
    .addToUi();
}

/**
- ------------------------------------------------------------------------------
- INTEGRASI 2 ARAH DENGAN n8n 3-AI AGENT
- ------------------------------------------------------------------------------
 */
function aturUrlWebhookN8n() {
  var ui = getSafeUi();
  if (!ui) return;
  var cur = PropertiesService.getScriptProperties().getProperty('N8N_WEBHOOK_URL') || CONFIG.N8N_WEBHOOK_URL || '(Belum diatur)';
  var resp = ui.prompt('âš™ï¸ Atur URL Webhook n8n',
    'URL saat ini: ' + cur + '\n\nMasukkan Production Webhook URL dari node "Webhook Trigger" di n8n:\nContoh: https://n8n.domainanda.com/webhook/master-metering-audit',
    ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var val = resp.getResponseText().trim();
  PropertiesService.getScriptProperties().setProperty('N8N_WEBHOOK_URL', val);
  showAlert('âœ… URL Webhook n8n disimpan:\n' + val);
}

function aturWebhookSecret() {
  var ui = getSafeUi();
  if (!ui) return;
  var resp = ui.prompt('ðŸ” Atur Secret Token Webhook',
    'Masukkan secret token rahasia (harus sama dengan yang diisi di node HTTP Request n8n):',
    ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var val = resp.getResponseText().trim();
  PropertiesService.getScriptProperties().setProperty('WEBHOOK_SECRET', val);
  showAlert('âœ… Secret Token berhasil disimpan.');
}

function kirimKeN8nAiAgent() {
  var url = PropertiesService.getScriptProperties().getProperty('N8N_WEBHOOK_URL') || CONFIG.N8N_WEBHOOK_URL;
  if (!url || url.trim() === '') {
    showAlert('âš ï¸ URL Webhook n8n belum diatur.\nSilakan atur dulu lewat menu: ðŸ¤– Integrasi n8n 3-AI Agent -> âš™ï¸ Atur URL Webhook n8n.');
    return;
  }
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = getActiveTargetSheet();
  var payload = {
    source: 'google_sheets_menu',
    spreadsheet_id: ss.getId(),
    sheet_name: sheet ? sheet.getName() : CONFIG.SHEET_NAME,
    triggered_at: new Date().toISOString()
  };

  try {
    var resp = UrlFetchApp.fetch(url.trim(), {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
    var code = resp.getResponseCode();
    if (code >= 200 && code < 300) {
      showAlert('ðŸš€ Berhasil mengirim pemicu ke n8n 3-AI Agent!\nâ€¢ HTTP Status: ' + code + '\nâ€¢ Hasil audit & perbaikan akan tercatat di tab AUDIT_LOG dan Telegram.');
    } else {
      showAlert('âš ï¸ n8n merespon HTTP ' + code + ':\n' + resp.getContentText().substring(0, 300));
    }
  } catch (e) {
    showAlert('âŒ Gagal menghubungi Webhook n8n:\n' + e.message);
  }
}

/**
- Dipanggil otomatis (installable trigger) setiap teknisi klik SUBMIT di Google Form.
- Langsung memicu n8n 3-AI Agent -> hasil (normal / ada kendala) dikirim ke Telegram.
 */
function onFormSubmitKirimN8n(e) {
  var url = PropertiesService.getScriptProperties().getProperty('N8N_WEBHOOK_URL') || CONFIG.N8N_WEBHOOK_URL;
  if (!url || url.trim() === '') { Logger.log('N8N_WEBHOOK_URL belum diatur.'); return; }
  var nv = (e && e.namedValues) ? e.namedValues : {};
  var payload = {
    source: 'google_form_submit',
    spreadsheet_id: SpreadsheetApp.getActiveSpreadsheet().getId(),
    sheet_name: (e && e.range) ? e.range.getSheet().getName() : CONFIG.SHEET_NAME,
    row: (e && e.range) ? e.range.getRow() : null,
    teknisi: (nv['TEKNISI'] && nv['TEKNISI'][0]) ? nv['TEKNISI'][0] : '',
    waktu_metering: (nv['WAKTU METERING'] && nv['WAKTU METERING'][0]) ? nv['WAKTU METERING'][0] : '',
    submitted_at: new Date().toISOString()
  };
  for (var attempt = 1; attempt <= 3; attempt++) {
    try {
      var resp = UrlFetchApp.fetch(url.trim(), {
        method: 'post', contentType: 'application/json',
        payload: JSON.stringify(payload), muteHttpExceptions: true
      });
      if (resp.getResponseCode() < 300) return;
      Logger.log('n8n HTTP ' + resp.getResponseCode() + ' (percobaan ' + attempt + ')');
    } catch (err) {
      Logger.log('Gagal kirim ke n8n (percobaan ' + attempt + '): ' + err.message);
    }
    Utilities.sleep(3000);
  }
}

function aktifkanAutoKirimFormSubmit() {
  var url = PropertiesService.getScriptProperties().getProperty('N8N_WEBHOOK_URL') || CONFIG.N8N_WEBHOOK_URL;
  if (!url || url.trim() === '') {
    showAlert('âš ï¸ Atur dulu URL Webhook n8n (Production URL) lewat menu "âš™ï¸ Atur URL Webhook n8n".');
    return;
  }
  matikanAutoKirimFormSubmit(true);
  ScriptApp.newTrigger('onFormSubmitKirimN8n').forSpreadsheet(SpreadsheetApp.getActiveSpreadsheet()).onFormSubmit().create();
  showAlert('âœ… Auto-Proses aktif!\nSetiap teknisi klik SUBMIT di Google Form, n8n 3-AI Agent langsung berjalan dan hasilnya dikirim ke Telegram.');
}

function matikanAutoKirimFormSubmit(silent) {
  var triggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < triggers.length; i++) {
    if (triggers[i].getHandlerFunction() === 'onFormSubmitKirimN8n') ScriptApp.deleteTrigger(triggers[i]);
  }
  if (silent !== true) showAlert('â›” Auto-Proses saat Submit Form dimatikan.');
}

function tandaiSudahDicekManual() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getActiveSheet();
  var range = sheet.getActiveRange();
  if (!range) { showAlert('âš ï¸ Pilih dulu sel merah yang sudah dicek fisik.'); return; }

  var ui = getSafeUi();
  var catatan = '';
  if (ui) {
    var resp = ui.prompt('âœ… Verifikasi Manual Teknisi',
      'Masukkan catatan singkat hasil cek fisik (opsional, misal: "Jam meter OK, angka sudah dibetulkan"):',
      ui.ButtonSet.OK_CANCEL);
    if (resp.getSelectedButton() !== ui.Button.OK) return;
    catatan = resp.getResponseText().trim();
  }

  var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
  var userEmail = '';
  try { userEmail = Session.getActiveUser().getEmail() || 'Teknisi'; } catch (e) { userEmail = 'Teknisi'; }

  var r0 = range.getRow(), c0 = range.getColumn();
  var numR = range.getNumRows(), numC = range.getNumColumns();
  var vals = range.getValues();
  var logSheet = getOrCreateSheet(ss, CONFIG.AUDIT_LOG_SHEET);
  var logRows = [];

  for (var i = 0; i < numR; i++) {
    for (var j = 0; j < numC; j++) {
      var rr = r0 + i, cc = c0 + j;
      if (rr < 2) continue;
      var cell = sheet.getRange(rr, cc);
      var colLet = colIndexToLetter(cc);
      cell.setBackground(CONFIG.COLORS.PREDICTED);
      cell.setNote('[VERIFIKASI MANUAL TEKNISI]\nâ€¢ Waktu: ' + nowStr + '\nâ€¢ Oleh: ' + userEmail + '\nâ€¢ Nilai Terverifikasi: ' + vals[i][j] + (catatan ? '\nâ€¢ Catatan: ' + catatan : ''));
      logRows.push([nowStr, sheet.getName(), rr, colLet, '', vals[i][j], 'MANUAL_VERIFIED', catatan || 'Diverifikasi manual oleh ' + userEmail, 'SELESAI']);
    }
  }

  if (logRows.length > 0) {
    if (logSheet.getLastRow() === 0) {
      logSheet.getRange(1, 1, 1, 9).setValues([[
        'Timestamp Eksekusi', 'Target Sheet', 'Baris', 'Kolom', 'Nilai Lama', 'Nilai Baru', 'Status AI', 'Alasan AI Agent', 'Status Cek Teknisi'
      ]]).setFontWeight('bold').setBackground('#D9E1F2');
      logSheet.setFrozenRows(1);
    }
    var stRow = logSheet.getLastRow() + 1;
    logSheet.getRange(stRow, 1, logRows.length, 9).setValues(logRows).setBackground('#D9EAD3');
  }

  showAlert('âœ… ' + logRows.length + ' sel berhasil ditandai SUDAH DICEK TEKNISI dan dicatat ke AUDIT_LOG.');
}

function colIndexToLetter(colIdx) {
  var n = colIdx, s = '';
  while (n > 0) {
    var rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

/**
- Web App READ-ONLY endpoint (GET) untuk memberi akses baca File Master & File Backup ke n8n 3-AI Agent.
- Mendukung 3 mode query parameter:
-  - ?secret=YOUR_SECRET&action=baseline                     -> Ambil baseline statistik gabungan Master + Backup & anchor terakhir Backup
-  - ?secret=YOUR_SECRET&action=read_master&start=2&limit=24 -> Baca rentang baris tertentu di MASTER METERING
-  - ?secret=YOUR_SECRET&action=read_backup&tab=LATEST&limit=24 -> Baca tab backup terbaru (atau nama tab tertentu) di Spreadsheet Backup
 */
function doGet(e) {
  try {
    var p = (e && e.parameter) ? e.parameter : {};
    var expectedSecret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET') || CONFIG.WEBHOOK_SECRET;
    if (expectedSecret && p.secret !== expectedSecret) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized secret' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var action = String(p.action || 'baseline').toLowerCase();
    var masterSs = SpreadsheetApp.getActiveSpreadsheet();
    var masterSheet = masterSs.getSheetByName(CONFIG.SHEET_NAME) || masterSs.getSheetByName(CONFIG.SHEET_ALT_NAME) || masterSs.getActiveSheet();
    var backupSs = getBackupDestinationSpreadsheet();

    if (action === 'read_master') {
      var startR = Math.max(2, parseInt(p.start || '2', 10));
      var limitM = Math.min(50, Math.max(1, parseInt(p.limit || '24', 10)));
      var resM = readCompactSheetSlice(masterSheet, startR, limitM);
      return ContentService.createTextOutput(JSON.stringify({ ok: true, source: 'MASTER', sheet: masterSheet.getName(), total_rows: masterSheet.getLastRow(), rows: resM }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    if (action === 'read_backup') {
      var tabReq = String(p.tab || 'LATEST').trim();
      var limitB = Math.min(50, Math.max(1, parseInt(p.limit || '24', 10)));
      var bSheets = getBackupTabsList(backupSs);
      if (!bSheets.length) {
        return ContentService.createTextOutput(JSON.stringify({ ok: true, source: 'BACKUP', backup_tabs: [], rows: [], note: 'Belum ada tab backup di spreadsheet tujuan.' }))
          .setMimeType(ContentService.MimeType.JSON);
      }
      var targetB = (tabReq.toUpperCase() === 'LATEST') ? bSheets[0] : (backupSs.getSheetByName(tabReq) || bSheets[0]);
      var lastBR = targetB.getLastRow();
      var startBR = Math.max(2, lastBR - limitB + 1);
      var resB = readCompactSheetSlice(targetB, startBR, limitB);
      return ContentService.createTextOutput(JSON.stringify({
        ok: true,
        source: 'BACKUP',
        backup_spreadsheet_id: backupSs.getId(),
        available_tabs: bSheets.map(function(s) { return s.getName(); }).slice(0, 15),
        selected_tab: targetB.getName(),
        total_rows: lastBR,
        rows: resB
      })).setMimeType(ContentService.MimeType.JSON);
    }

    // Default: action === 'baseline' -> Statistik acuan Master + Backup + anchor terakhir Backup
    var masterBaseline = buildHistoricalBaselineFromSheet(masterSheet, 'MASTER');
    var backupTabs = getBackupTabsList(backupSs);
    var backupBaseline = null;
    var backupLastAnchors = [];
    if (backupTabs.length > 0) {
      var newestBackup = backupTabs[0];
      backupBaseline = buildHistoricalBaselineFromSheet(newestBackup, 'BACKUP:' + newestBackup.getName());
      var bLast = newestBackup.getLastRow();
      if (bLast >= 2) {
        backupLastAnchors = readCompactSheetSlice(newestBackup, Math.max(2, bLast - 5), 6);
      }
    }

    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      master_spreadsheet_id: masterSs.getId(),
      backup_spreadsheet_id: backupSs.getId(),
      backup_tabs_available: backupTabs.map(function(s) { return s.getName(); }).slice(0, 15),
      master_baseline: masterBaseline,
      backup_baseline: backupBaseline,
      backup_last_anchors: backupLastAnchors
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function getBackupTabsList(backupSs) {
  var all = backupSs.getSheets();
  var matched = [];
  for (var i = 0; i < all.length; i++) {
    var name = all[i].getName();
    if (all[i].getLastRow() < 2) continue;
    // Hanya ambil tab BACKUP_BULAN_YYYYMM atau BACKUP_HARI_YYYYMMDD (abaikan template MASTER METERING / rekap)
    var m = name.match(/^BACKUP_(BULAN|HARI)_(\d{6,8})/i);
    if (m) {
      var kind = m[1].toUpperCase();
      var digits = m[2];
      // Normalisasi key numerik 8 digit: BULAN YYYYMM -> YYYYMM31 agar selalu terurut kronologis terhadap HARI YYYYMMDD
      var sortNum = parseInt(kind === 'BULAN' ? (digits + '31') : digits, 10);
      matched.push({ sheet: all[i], sortNum: sortNum, name: name });
    }
  }
  matched.sort(function(a, b) { return b.sortNum - a.sortNum; });
  return matched.map(function(x) { return x.sheet; });
}

function readCompactSheetSlice(sheet, startRow, limit) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || startRow > lastRow) return [];
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var count = Math.min(limit, lastRow - startRow + 1);
  var vals = sheet.getRange(startRow, 1, count, lastCol).getValues();
  var keyCols = [
    ['Timestamp', 0], ['WAKTU', 1], ['TEKNISI', 2],
    ['L_IVM_KW', 11], ['M', 12], ['AP', 41], ['AQ', 42], ['AR', 43],
    ['BK', 62], ['CP', 93], ['CW', 100], ['CX', 101], ['DB', 105],
    ['DL', 115], ['DQ', 120], ['DY', 128], ['DZ', 129], ['EH', 137], ['EI', 138]
  ];
  var out = [];
  for (var r = 0; r < vals.length; r++) {
    var obj = { row: startRow + r };
    for (var k = 0; k < keyCols.length; k++) {
      var label = keyCols[k][0], idx = keyCols[k][1];
      if (idx < lastCol) {
        var raw = vals[r][idx];
        if (label === 'WAKTU') raw = formatTimeHHmm(raw);
        else if (raw instanceof Date) raw = Utilities.formatDate(raw, Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
        obj[label] = raw;
      }
    }
    out.push(obj);
  }
  return out;
}

function buildHistoricalBaselineFromSheet(sheet, label) {
  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 3) return { source: label, row_count: Math.max(0, lastRow - 1), stats: {} };
  // Ambil hingga 360 baris terakhir (~30 hari) untuk menghitung baseline median/min/max/MAD cepat
  var startR = Math.max(2, lastRow - 360 + 1);
  var vals = sheet.getRange(startR, 1, lastRow - startR + 1, lastCol).getValues();
  var watchCols = [
    ['L_IVM_KW', 11], ['BK_V_DIG', 62], ['CP_DRV_TXA', 93], ['CX_TRIP_A', 101],
    ['DB_PRESS_A', 105], ['DL_GRID_B', 115], ['DQ_BEAM_B', 120], ['DY_BODY_B', 128]
  ];
  var stats = {};
  for (var w = 0; w < watchCols.length; w++) {
    var name = watchCols[w][0], idx = watchCols[w][1];
    if (idx >= lastCol) continue;
    var arr = [];
    for (var r = 0; r < vals.length; r++) { var n = parseNum(vals[r][idx]); if (n !== null) arr.push(n); }
    if (!arr.length) continue;
    var med = kwhMedian(arr);
    var sorted = arr.slice().sort(function(a, b) { return a - b; });
    var p5 = sorted[Math.floor(sorted.length * 0.05)];
    var p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
    var mad = kwhMedian(arr.map(function(x) { return Math.abs(x - med); }));
    stats[name] = { median: kwhRound(med), p5: kwhRound(p5), p95: kwhRound(p95), mad: kwhRound(mad) };
  }
  // Hitung rata-rata delta per 2 jam untuk AP (KWH) dan M (Utility IVM KWH-1) serta proporsi %WBP
  var dKwhArr = [], dIvmArr = [];
  for (var r2 = 1; r2 < vals.length; r2++) {
    var k0 = parseNum(vals[r2 - 1][41]), k1 = parseNum(vals[r2][41]);
    if (k0 !== null && k1 !== null && k1 > k0 && (k1 - k0) < 10) dKwhArr.push(k1 - k0);
    var m0 = parseNum(vals[r2 - 1][12]), m1 = parseNum(vals[r2][12]);
    if (m0 !== null && m1 !== null && m1 > m0 && (m1 - m0) < 800) dIvmArr.push(m1 - m0);
  }
  var firstK = parseNum(vals[0][41]), lastK = parseNum(vals[vals.length - 1][41]);
  var firstW = parseNum(vals[0][42]), lastW = parseNum(vals[vals.length - 1][42]);
  var wbpPct = (firstK !== null && lastK !== null && firstW !== null && lastW !== null && lastK > firstK)
    ? kwhRound(((lastW - firstW) / (lastK - firstK)) * 100) : null;

  return {
    source: label,
    row_count: vals.length,
    median_dKWH_per_2h: dKwhArr.length ? kwhRound(kwhMedian(dKwhArr)) : null,
    median_dIVM_KWH_per_2h: dIvmArr.length ? kwhRound(kwhMedian(dIvmArr)) : null,
    overall_wbp_pct: wbpPct,
    equipment_stats: stats
  };
}

/**
- Web App endpoint (Deploy -> New deployment -> Web app -> Anyone)
- Menerima patch tervalidasi dari n8n Supervisor Guardrail dan menulis ke target_sheet + AUDIT_LOG.
 */
function doPost(e) {
  try {
    var body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    var expectedSecret = PropertiesService.getScriptProperties().getProperty('WEBHOOK_SECRET') || CONFIG.WEBHOOK_SECRET;
    if (expectedSecret && body.secret !== expectedSecret) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Unauthorized secret' }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var targetName = body.target_sheet || CONFIG.SHEET_NAME;
    var sheet = ss.getSheetByName(targetName);
    if (!sheet && targetName === 'Copy of MASTER METERING') {
      // Auto-duplikasi tab master untuk mode dry-run jika Copy belum ada
      var master = ss.getSheetByName(CONFIG.SHEET_NAME) || ss.getActiveSheet();
      sheet = master.copyTo(ss).setName('Copy of MASTER METERING');
    }
    if (!sheet) {
      return ContentService.createTextOutput(JSON.stringify({ ok: false, error: 'Sheet tidak ditemukan: ' + targetName }))
        .setMimeType(ContentService.MimeType.JSON);
    }

    var patches = Array.isArray(body.patches) ? body.patches : [];
    var escalations = Array.isArray(body.escalations) ? body.escalations : [];
    var manualVerifs = Array.isArray(body.manual_verifications) ? body.manual_verifications : [];
    var logSheet = getOrCreateSheet(ss, CONFIG.AUDIT_LOG_SHEET);
    if (logSheet.getLastRow() === 0) {
      logSheet.getRange(1, 1, 1, 9).setValues([[
        'Timestamp Eksekusi', 'Target Sheet', 'Baris', 'Kolom', 'Nilai Lama', 'Nilai Baru', 'Status AI', 'Alasan AI Agent', 'Status Cek Teknisi'
      ]]).setFontWeight('bold').setBackground('#D9E1F2');
      logSheet.setFrozenRows(1);
    }

    var nowStr = Utilities.formatDate(new Date(), Session.getScriptTimeZone(), 'yyyy-MM-dd HH:mm:ss');
    var logRows = [];
    var applied = 0;
    var flaggedHuman = 0;

    // 1. Terapkan AUTO_FIX (Warna Hijau + Note + Log SELESAI)
    for (var i = 0; i < patches.length; i++) {
      var p = patches[i];
      var r = parseInt(p.row, 10);
      var colIdx = colLetterToIndex(p.col);
      if (!r || r < 2 || colIdx < 1) continue;

      // Whitelist guard: jangan pernah ubah kolom yang dihentikan/dikecualikan (M, W, AP, AQ, AR)
      if (isWhitelistedColLetter(p.col) || isWhitelistedColIndex(colIdx)) continue;

      var cell = sheet.getRange(r, colIdx);
      var curVal = cell.getValue();
      cell.setValue(p.new_val);
      cell.setBackground(CONFIG.COLORS.PREDICTED);
      cell.setNote('[n8n 3-AI AGENT v19 - AUTO_FIXED]\nâ€¢ Semula: ' + curVal + '\nâ€¢ Baru: ' + p.new_val + '\nâ€¢ Alasan: ' + (p.reason || '-'));
      applied++;

      logRows.push([nowStr, targetName, r, p.col, curVal, p.new_val, 'AUTO_FIXED', p.reason || '', 'SELESAI']);
    }

    // 2. Tandai NEED_HUMAN langsung di Sheet (Warna MERAH + Note Cek Fisik + Log BELUM)
    for (var j = 0; j < escalations.length; j++) {
      var esc = escalations[j];
      var er = parseInt(esc.row, 10);
      var eColIdx = colLetterToIndex(esc.col);

      // Whitelist guard: abaikan total eskalasi untuk kolom yang dihentikan/dikecualikan (M, W, AP, AQ, AR)
      if (isWhitelistedColLetter(esc.col) || isWhitelistedColIndex(eColIdx)) continue;

      var curEscVal = '';
      if (er >= 2 && eColIdx >= 1) {
        var eCell = sheet.getRange(er, eColIdx);
        curEscVal = eCell.getValue();
        eCell.setBackground(CONFIG.COLORS.ANOMALY);
        eCell.setNote(
          '[n8n 3-AI AGENT - NEED HUMAN / CEK FISIK]\n' +
          'â€¢ Nilai Saat Ini: ' + curEscVal + '\n' +
          'â€¢ Alasan: ' + (esc.reason || 'Perlu verifikasi fisik meter/peralatan') + '\n' +
          'â€¢ Tindakan: Cek fisik lapangan, perbaiki manual jika perlu, lalu klik menu "âœ… Tandai Sel Merah Aktif Sudah Dicek Teknisi".'
        );
        flaggedHuman++;
      }
      logRows.push([nowStr, targetName, esc.row || '-', esc.col || '-', curEscVal, '(Cek Manual)', 'NEED_HUMAN', esc.reason || '', 'BELUM']);
    }

    // 3. Verifikasi Fisik via Telegram (nilai tetap, merah dibersihkan jadi hijau + log SELESAI)
    var verifiedTg = 0;
    for (var m = 0; m < manualVerifs.length; m++) {
      var mv = manualVerifs[m];
      var mr = parseInt(mv.row, 10);
      var mColIdx = colLetterToIndex(mv.col);
      if (isWhitelistedColLetter(mv.col) || isWhitelistedColIndex(mColIdx)) continue;
      if (mr >= 2 && mColIdx >= 1) {
        var mCell = sheet.getRange(mr, mColIdx);
        var mVal = mCell.getValue();
        mCell.setBackground(CONFIG.COLORS.PREDICTED);
        mCell.setNote('[VERIFIKASI FISIK VIA TELEGRAM]\nâ€¢ Waktu: ' + nowStr + '\nâ€¢ Nilai Terverifikasi: ' + mVal + '\nâ€¢ Catatan: ' + (mv.note || 'Terkonfirmasi fisik oleh teknisi'));
        logRows.push([nowStr, targetName, mr, mv.col, mVal, mVal, 'MANUAL_VERIFIED_TG', mv.note || 'Terkonfirmasi fisik via Telegram', 'SELESAI']);
        verifiedTg++;
      }
    }

    if (logRows.length > 0) {
      var startLogRow = logSheet.getLastRow() + 1;
      var logRange = logSheet.getRange(startLogRow, 1, logRows.length, 9);
      logRange.setValues(logRows);

      // Tambah dropdown validasi BELUM / SELESAI di kolom 9 (Status Cek Teknisi) & sorot merah muda untuk BELUM
      var statusRule = SpreadsheetApp.newDataValidation().requireValueInList(['BELUM', 'SELESAI'], true).build();
      var statusRange = logSheet.getRange(startLogRow, 9, logRows.length, 1);
      statusRange.setDataValidation(statusRule);
      for (var k = 0; k < logRows.length; k++) {
        if (logRows[k][8] === 'BELUM') {
          logSheet.getRange(startLogRow + k, 1, 1, 9).setBackground('#F4CCCC');
        }
      }
    }

    return ContentService.createTextOutput(JSON.stringify({
      ok: true,
      target_sheet: targetName,
      applied_patches: applied,
      flagged_need_human: flaggedHuman,
      verified_via_telegram: verifiedTg,
      logged_escalations: flaggedHuman
    })).setMimeType(ContentService.MimeType.JSON);
  } catch (err) {
    return ContentService.createTextOutput(JSON.stringify({ ok: false, error: err.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}

function colLetterToIndex(letter) {
  var s = String(letter || '').toUpperCase().trim();
  if (!/^[A-Z]+$/.test(s)) return -1;
  var n = 0;
  for (var i = 0; i < s.length; i++) n = n * 26 + (s.charCodeAt(i) - 64);
  return n;
}

/**
- ------------------------------------------------------------------------------
- 1. PINDAI SEMUA DATA MENYELURUH (v19: TERMASUK KWH/WBP/LWBP & JAM TARIF Utility!)
- ------------------------------------------------------------------------------
 */
function pindaiSemuaAnomali() {
  var sheet = getActiveTargetSheet();
  if (!sheet) return;

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) {
    showAlert("Sheet kosong atau tidak ada data.");
    return;
  }

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
  var values = dataRange.getValues();
  var backgrounds = dataRange.getBackgrounds();
  var notes = dataRange.getNotes();

  var colStats = computeColumnStats(headers, values);
  var redCount = 0;
  var cleanedCount = 0;
  var totalProcessed = 0;

  var colHourA = findColIndex(headers, ['HOUR METER TX A']);
  var colHourB = findColIndex(headers, ['HOUR METER TX B']);
  var colJam = findColIndex(headers, ['WAKTU METERING', 'JAM', 'WAKTU']);
  var kwhGroups = findKwhGroups(headers);
  var kwhGroupByCol = {};
  for (var g = 0; g < kwhGroups.length; g++) {
    var grp = kwhGroups[g];
    if (grp.kwh !== -1) kwhGroupByCol[grp.kwh] = grp;
    if (grp.wbp !== -1) kwhGroupByCol[grp.wbp] = grp;
    if (grp.lwbp !== -1) kwhGroupByCol[grp.lwbp] = grp;
  }

  for (var c = 0; c < lastCol; c++) {
    var h = String(headers[c] || '').trim();
    var prof = getColumnCategory(h);
    if (prof === 'SKIP_TEXT' || isWhitelistedStaticCol(h) || isWhitelistedColIndex(c + 1)) continue;

    var stat = colStats[c];
    var med = stat ? stat.median : null;
    var mad = stat ? stat.mad : null;

    for (var r = 0; r < values.length; r++) {
      totalProcessed++;
      var raw = values[r][c];
      var curNote = notes[r][c];
      var isOldAuditMarker = (curNote && curNote.indexOf('[AUDIT') !== -1);

      // A. Formula Error
      if (typeof raw === 'string' && /#DIV\/0!|#VALUE!|#REF!|#N\/A/i.test(raw)) {
        backgrounds[r][c] = CONFIG.COLORS.ANOMALY;
        notes[r][c] = "[AUDIT v19 - FORMULA ERROR]\nâ€¢ Nilai: '" + raw + "'";
        redCount++;
        continue;
      }

      var v = parseNum(raw);
      if (v === null) {
        if (isOldAuditMarker) { backgrounds[r][c] = null; notes[r][c] = ''; cleanedCount++; }
        continue;
      }

      var anomalyReason = null;
      var recommendedVal = null;
      var prevV = (r > 0) ? parseNum(values[r - 1][c]) : null;
      var nextV = (r + 1 < values.length) ? parseNum(values[r + 1][c]) : null;

      // B. KWH / WBP / LWBP (v19: BARU - Cek AP=AQ+AR, Counter Mundur, & Jam Tarif Utility!)
      if (prof === 'KWH' || prof === 'WBP' || prof === 'LWBP') {
        var grpRef = kwhGroupByCol[c];
        var hSlot = (colJam !== -1) ? parseShiftHourInt(values[r][colJam]) : null;

        if (prevV !== null && v < prevV - 0.001) {
          anomalyReason = "Counter " + prof + " mundur (" + v + " < " + prevV + ").";
          recommendedVal = prevV;
        } else if (prof === 'KWH' && grpRef && grpRef.wbp !== -1 && grpRef.lwbp !== -1) {
          var wVal = parseNum(values[r][grpRef.wbp]);
          var lVal = parseNum(values[r][grpRef.lwbp]);
          if (wVal !== null && lVal !== null && Math.abs(v - (wVal + lVal)) > CONFIG.PATTERN_SETTINGS.TOLERANCE_KWH_SUM) {
            anomalyReason = "KWH â‰  WBP + LWBP (selisih " + kwhRound(v - (wVal + lVal)) + ").";
            recommendedVal = kwhRound(wVal + lVal);
          }
        } else if (prof === 'WBP' && hSlot !== null && prevV !== null) {
          if (hSlot >= 1 && hSlot <= 17 && (v - prevV) > 0.01) {
            anomalyReason = "WBP naik +" + kwhRound(v - prevV) + " di jam LWBP (slot " + pad2(hSlot) + ":00).";
            recommendedVal = prevV;
          } else if (hSlot === 21 && (v - prevV) <= 0.001) {
            anomalyReason = "WBP tidak naik pada jam murni WBP (slot 21:00).";
          }
        } else if (prof === 'LWBP' && hSlot === 21 && prevV !== null && (v - prevV) > 0.01) {
          anomalyReason = "LWBP naik +" + kwhRound(v - prevV) + " di jam murni WBP (slot 21:00).";
          recommendedVal = prevV;
        }
      }

      // C. NON-KWH (v19.1: MAD/IQR + Tetangga Ketat + Spike Down Fallback)
      else if (prof === 'PURE_PATTERN_NON_KWH') {
        var checkRes = detectNonKwhAnomaly(h, v, prevV, nextV, med, mad);
        if (checkRes) {
          anomalyReason = checkRes.reason;
          recommendedVal = checkRes.recommended;
        }
      }

      // D. Hour Meter TX A / TX B
      else if (prof === 'HOUR_METER_TX' || c === colHourA || c === colHourB) {
        if (Math.abs(v - Math.round(v)) > 0.001) {
          anomalyReason = "Hour Meter mengandung desimal.";
          recommendedVal = Math.round(v);
        } else if (prevV !== null && v < prevV) {
          anomalyReason = "Hour Meter turun (" + v + " < " + prevV + ").";
          recommendedVal = Math.round(prevV + 2);
        }
      }

      // E. Kolom HOURS Umum (v19: Deteksi typo drop/lonjakan seperti 13007.8 vs 13307.8!)
      else if (prof === 'HOURS_GENERAL') {
        if (prevV !== null && nextV !== null && Math.abs(prevV - nextV) <= 5) {
          var midH = Math.round(((prevV + nextV) / 2) * 10) / 10;
          if (Math.abs(v - midH) > 15) {
            anomalyReason = "Typo ekstrem pada HOURS (" + v + " vs tetangga ~" + midH + ").";
            recommendedVal = midH;
          }
        } else if (med !== null && (v > med * 2.5 || v < 0)) {
          anomalyReason = "Typo nilai ekstrem pada HOURS (" + v + ").";
          recommendedVal = med;
        }
      }

      if (anomalyReason) {
        backgrounds[r][c] = CONFIG.COLORS.ANOMALY;
        notes[r][c] = "[AUDIT v19]\nâ€¢ Nilai Saat Ini: " + raw +
          (recommendedVal !== null ? "\nâ€¢ Rekomendasi: " + recommendedVal : "") +
          "\nâ€¢ Alasan: " + anomalyReason;
        redCount++;
      } else if (isOldAuditMarker) {
        backgrounds[r][c] = null;
        notes[r][c] = '';
        cleanedCount++;
      }
    }
  }

  dataRange.setBackgrounds(backgrounds);
  dataRange.setNotes(notes);

  showAlert(
    "ðŸ” Hasil Pindai v19 Selesai!\n\n" +
    "â€¢ Sheet Target: " + sheet.getName() + "\n" +
    "â€¢ Total Sel Diproses: " + totalProcessed.toLocaleString('id-ID') + "\n" +
    "â€¢ Anomali Ditemukan: " + redCount + " sel (Merah)\n" +
    "â€¢ Penanda Lama Dibersihkan: " + cleanedCount + " sel"
  );
}

/**
- Detektor Non-KWH v19.1:
- - Menangkap typo 10x/100x/1000x, 0.1x, spike down ekstrem (termasuk drop ke 0),
-   dan isolated outlier berbasis MAD * 3.5 + tetangga.
 */
function detectNonKwhAnomaly(header, v, prevV, nextV, med, mad) {
  if (med === null) return null;
  var isNegCol = isNaturallyNegativeColumn(header, med);
  var roundTarget = function(x) { return (Math.abs(med) < 100) ? Math.round(x * 100) / 100 : Math.round(x); };
  var fallbackRef = (prevV !== null && nextV !== null)
    ? roundTarget((prevV + nextV) / 2)
    : (prevV !== null ? roundTarget(prevV) : med);

  if (isNegCol) {
    if (v > 0) {
      var rec = (Math.abs(v - Math.abs(med)) < Math.abs(med) * 0.35) ? -Math.abs(v) : med;
      return { reason: "Typo lupa tanda minus (" + v + "). Normalnya minus (~" + med + ").", recommended: rec };
    }
  } else {
    if (v < 0) return { reason: "Typo tanda minus (" + v + "). Nilai operasional harus positif.", recommended: Math.abs(v) };
  }

  var absV = Math.abs(v), absMed = Math.abs(med);

  // 1. Cek Spike Up (10x / 100x / 1000x / lonjakan ekstrem)
  if (absMed > 0 && absV > absMed * CONFIG.PATTERN_SETTINGS.SPIKE_RATIO_TYPO) {
    if (Math.abs((absV / 10) - absMed) < absMed * 0.35) return { reason: "Typo 10x (" + v + ").", recommended: roundTarget(v / 10) };
    if (Math.abs((absV / 100) - absMed) < absMed * 0.35) return { reason: "Typo 100x (" + v + ").", recommended: roundTarget(v / 100) };
    if (Math.abs((absV / 1000) - absMed) < absMed * 0.35) return { reason: "Typo 1000x (" + v + ").", recommended: roundTarget(v / 1000) };
    return { reason: "Lonjakan ekstrem / spike up (" + v + " vs ~" + med + ").", recommended: fallbackRef };
  }

  // 2. Cek Spike Down (0.1x / drop ekstrem / drop ke 0)
  if (absMed >= 5 && v === 0 && prevV !== null && Math.abs(prevV) > 5) {
    return { reason: "Drop ke nol ekstrem (" + v + " vs ~" + med + ").", recommended: fallbackRef };
  }
  if (absMed > 0 && absV > 0 && absV < absMed * CONFIG.PATTERN_SETTINGS.DROP_RATIO_TYPO) {
    if (Math.abs((absV * 10) - absMed) < absMed * 0.35) {
      return { reason: "Typo 0.1x (" + v + ").", recommended: roundTarget(v * 10) };
    }
    return {
      reason: "Penurunan ekstrem / spike down (" + v + " vs ~" + med + ").",
      recommended: fallbackRef
    };
  }

  // 3. Cek isolated spike berbasis MAD + tetangga (menangkap 300 vs 380V, 38.76 vs 30.7, 23.23 vs 32.2, 1.7 vs 2.7, 10 vs 70/80)
  if (prevV !== null && nextV !== null) {
    var neighAvg = (prevV + nextV) / 2;
    var neighSpread = Math.abs(prevV - nextV);
    var adaptiveThr = Math.max((mad || 0) * 3.5, absMed * 0.16, 0.8);
    if (absMed === 0 && prevV === 0 && nextV === 0 && v !== 0) {
      return { reason: "Nilai menyimpang terisolasi (" + v + " di antara 0 & 0).", recommended: 0 };
    }
    if (neighSpread <= adaptiveThr * 0.8 && Math.abs(v - neighAvg) > adaptiveThr) {
      return {
        reason: "Outlier terisolasi terhadap tetangga (" + v + " vs " + prevV + " & " + nextV + ").",
        recommended: roundTarget(neighAvg)
      };
    }
  }
  return null;
}

/**
- ------------------------------------------------------------------------------
- 3. PERBAIKAN KWH & WBP / LWBP (v19.2 - TARIFF-AWARE TRIPLET ENGINE)
- ------------------------------------------------------------------------------
 */
function perbaikiKwhDanWbpLwbp() {
  var sheet = getActiveTargetSheet();
  if (!sheet) return;

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 3 || lastCol < 1) return;

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colJam = findColIndex(headers, ['WAKTU METERING', 'JAM', 'WAKTU']);
  var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
  var ctx = {
    values: dataRange.getValues(),
    bgs: dataRange.getBackgrounds(),
    notes: dataRange.getNotes(),
    colJam: colJam,
    tolSum: CONFIG.PATTERN_SETTINGS.TOLERANCE_KWH_SUM,
    tolRound: CONFIG.PATTERN_SETTINGS.TOLERANCE_KWH_ROUNDING,
    fixed: 0,
    flagged: 0
  };

  var groups = findKwhGroups(headers);
  var processedGroups = 0;
  for (var g = 0; g < groups.length; g++) {
    var grp = groups[g];
    // Skip penuh jika salah satu kolom dalam grup masuk whitelist (misal Utility SCTV KWH-1, Utility IVM KWH-1, PANEL AIR CONDITIONING KWH/WBP/LWBP)
    if ((grp.kwh !== -1 && (isWhitelistedStaticCol(headers[grp.kwh]) || isWhitelistedColIndex(grp.kwh + 1))) ||
        (grp.wbp !== -1 && (isWhitelistedStaticCol(headers[grp.wbp]) || isWhitelistedColIndex(grp.wbp + 1))) ||
        (grp.lwbp !== -1 && (isWhitelistedStaticCol(headers[grp.lwbp]) || isWhitelistedColIndex(grp.lwbp + 1)))) {
      continue;
    }
    processedGroups++;

    if (grp.wbp !== -1 && grp.lwbp !== -1) kwhFixSwap(ctx, grp.wbp, grp.lwbp);

    var cols = [grp.kwh, grp.wbp, grp.lwbp];
    for (var i = 0; i < cols.length; i++) {
      if (cols[i] === -1) continue;
      kwhFixOutliersV19(ctx, cols[i]);
      kwhFixMonotonicV19(ctx, cols[i], i === 1 ? 'WBP' : (i === 2 ? 'LWBP' : 'KWH'));
    }

    if (grp.kwh !== -1 && grp.wbp !== -1 && grp.lwbp !== -1) {
      kwhEnforceTariffAndReconcileV19(ctx, grp);
    }

    kwhFlagStagnant(ctx, grp.kwh !== -1 ? grp.kwh : (grp.lwbp !== -1 ? grp.lwbp : grp.wbp));
  }

  dataRange.setValues(ctx.values);
  dataRange.setBackgrounds(ctx.bgs);
  dataRange.setNotes(ctx.notes);

  showAlert("âš¡ Perbaikan KWH & WBP/LWBP v19.2 (Tariff-Aware) Selesai!\n" +
            "â€¢ Grup meter diproses: " + processedGroups + " (dari " + groups.length + " grup; kolom whitelist dilewati)\n" +
            "â€¢ Sel diperbaiki (hijau): " + ctx.fixed + "\n" +
            "â€¢ Sel perlu cek manual (merah): " + ctx.flagged);
}

/* ---------- Outlier v19: threshold ketat max(5, step * 4.5) ---------- */
function kwhFixOutliersV19(ctx, c) {
  var V = ctx.values, n = V.length;
  var step = kwhMedianStep(ctx, c);
  if (step <= 0) return;
  var thr = Math.max(5, step * 4.5);
  var nums = [], isOut = [];
  for (var r = 0; r < n; r++) { nums.push(parseNum(V[r][c])); isOut.push(false); }

  for (var r = 0; r < n; r++) {
    if (nums[r] === null) continue;
    var neigh = [];
    for (var k = r - 1, cnt = 0; k >= 0 && cnt < 3; k--) if (nums[k] !== null) { neigh.push(nums[k]); cnt++; }
    for (var k = r + 1, cnt = 0; k < n && cnt < 3; k++) if (nums[k] !== null) { neigh.push(nums[k]); cnt++; }
    if (neigh.length < 2) continue;
    if (Math.abs(nums[r] - kwhMedian(neigh)) > thr) isOut[r] = true;
  }

  for (var r = 0; r < n; r++) {
    if (!isOut[r]) continue;
    var pi = -1, ni = -1;
    for (var k = r - 1; k >= 0; k--) if (nums[k] !== null && !isOut[k]) { pi = k; break; }
    for (var k = r + 1; k < n; k++) if (nums[k] !== null && !isOut[k]) { ni = k; break; }
    var newV = (pi !== -1 && ni !== -1) ? nums[pi] + (nums[ni] - nums[pi]) * (r - pi) / (ni - pi) : (pi !== -1 ? nums[pi] : nums[ni]);
    if (newV === undefined || newV === null) continue;
    newV = kwhRound(newV);
    kwhMark(ctx, r, c, nums[r], newV, "Outlier/typo ekstrem v19 (> " + kwhRound(thr) + " dari tetangga)");
    nums[r] = newV;
  }
}

/* ---------- Monoton v19: Tariff-Aware (tidak lagi membagi 50:50 ke jam terlarang!) ---------- */
function kwhFixMonotonicV19(ctx, c, kind) {
  var V = ctx.values, prev = null;
  for (var r = 0; r < V.length; r++) {
    var v = parseNum(V[r][c]);
    if (v === null) continue;
    if (prev !== null && v < prev) {
      var h = (ctx.colJam !== -1) ? parseShiftHourInt(V[r][ctx.colJam]) : null;
      var drop = prev - v, newV = prev, reason;
      if (drop <= ctx.tolRound || (kind === 'WBP' && h >= 1 && h <= 17) || (kind === 'LWBP' && h === 21)) {
        newV = prev;
        reason = "Counter mundur " + kwhRound(drop) + " (disamakan dgn shift sebelumnya sesuai jam tarif)";
      } else {
        var nextV = null;
        for (var k = r + 1; k < Math.min(V.length, r + 6); k++) {
          var f = parseNum(V[k][c]);
          if (f !== null && f >= prev) { nextV = f; break; }
        }
        newV = (nextV !== null) ? kwhRound((prev + nextV) / 2) : prev;
        reason = "Turun " + kwhRound(drop) + " dari " + prev + ", diinterpolasi";
      }
      kwhMark(ctx, r, c, v, newV, reason);
      v = newV;
    }
    prev = v;
  }
}

/* ---------- Rekonsiliasi Triplet + Kepatuhan Jam Tarif Utility (v19) ---------- */
function kwhEnforceTariffAndReconcileV19(ctx, g) {
  var V = ctx.values;
  for (var r = 0; r < V.length; r++) {
    var k = parseNum(V[r][g.kwh]), w = parseNum(V[r][g.wbp]), l = parseNum(V[r][g.lwbp]);
    if (k === null || w === null || l === null) continue;

    // 1. Pastikan KWH = WBP + LWBP dengan toleransi ketat 0.02
    if (Math.abs(k - (w + l)) > ctx.tolSum) {
      var expectedK = kwhRound(w + l);
      // Jika KWH menyimpang jauh (seperti typo -1000) sementara WBP & LWBP wajar -> perbaiki KWH!
      var prevK = (r > 0) ? parseNum(V[r - 1][g.kwh]) : null;
      if (prevK !== null && Math.abs(expectedK - prevK) < Math.abs(k - prevK)) {
        kwhMark(ctx, r, g.kwh, k, expectedK, "Typo/selisih KWH diselaraskan ke WBP + LWBP");
        k = expectedK;
      } else {
        var newL = kwhRound(k - w);
        var prevL = (r > 0) ? parseNum(V[r - 1][g.lwbp]) : null;
        if (prevL !== null && newL < prevL) {
          kwhMark(ctx, r, g.kwh, k, expectedK, "Penyelarasan KWH = WBP + LWBP (menjaga LWBP tidak mundur)");
          k = expectedK;
        } else {
          kwhMark(ctx, r, g.lwbp, l, newL, "Penyelarasan KWH = WBP + LWBP");
          l = newL;
        }
      }
    }

    // 2. Cek jam tarif Utility: tandai MERAH jika WBP naik beruntun di jam LWBP (butuh cek fisik / AI Supervisor)
    if (r > 0 && ctx.colJam !== -1) {
      var h = parseShiftHourInt(V[r][ctx.colJam]);
      var pW = parseNum(V[r - 1][g.wbp]), pL = parseNum(V[r - 1][g.lwbp]);
      if (h !== null && pW !== null && pL !== null) {
        if (h === 21 && (l - pL) > 0.01 && (w - pW) > 0) {
          // Kasus klasik split LWBP di jam 21:00 -> pindahkan dLWBP ke WBP jika KWH cocok, atau flag jika butuh cek
          var dL = kwhRound(l - pL);
          var nextW = (r + 1 < V.length) ? parseNum(V[r + 1][g.wbp]) : null;
          if (nextW !== null && kwhRound(w + dL) <= nextW) {
            kwhMark(ctx, r, g.lwbp, l, pL, "v19 Tarif Utility: LWBP tidak boleh naik di slot 21:00 (WBP murni)");
            kwhMark(ctx, r, g.wbp, w, kwhRound(w + dL), "v19 Tarif Utility: Kenaikan slot 21:00 dialihkan ke WBP");
          } else {
            ctx.bgs[r][g.lwbp] = CONFIG.COLORS.ANOMALY;
            ctx.notes[r][g.lwbp] = "[KWH v19 - CEK MANUAL / AI]\nâ€¢ LWBP naik +" + dL + " di jam murni WBP (21:00).";
            ctx.flagged++;
          }
        } else if (h >= 1 && h <= 17 && (w - pW) > 0.01) {
          ctx.bgs[r][g.wbp] = CONFIG.COLORS.ANOMALY;
          ctx.notes[r][g.wbp] = "[KWH v19 - CEK MANUAL / AI]\nâ€¢ WBP naik +" + kwhRound(w - pW) + " di jam LWBP (" + pad2(h) + ":00). Cek jam internal meter atau jalankan n8n AI Agent.";
          ctx.flagged++;
        }
      }
    }
  }
}

/**
- ------------------------------------------------------------------------------
- 4. PERBAIKAN NON-KWH & HOURS (v19.1 - MAD/IQR + TYPO 1 DIGIT + SPIKE DOWN)
- ------------------------------------------------------------------------------
 */
function perbaikiNonKwh() {
  var sheet = getActiveTargetSheet();
  if (!sheet) return;

  var lastRow = sheet.getLastRow();
  var lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return;

  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
  var values = dataRange.getValues();
  var bgs = dataRange.getBackgrounds();
  var notes = dataRange.getNotes();
  var colStats = computeColumnStats(headers, values);
  var fixedCount = 0;

  for (var c = 0; c < lastCol; c++) {
    var h = String(headers[c] || '').trim();
    var prof = getColumnCategory(h);
    if (prof === 'SKIP_TEXT' || prof === 'KWH' || prof === 'WBP' || prof === 'LWBP' || prof === 'HOUR_METER_TX' || isWhitelistedStaticCol(h) || isWhitelistedColIndex(c + 1)) continue;

    var stat = colStats[c];
    var med = stat ? stat.median : null;
    var mad = stat ? stat.mad : null;
    if (med === null) continue;

    for (var r = 0; r < values.length; r++) {
      var v = parseNum(values[r][c]);
      if (v === null) continue;
      var prevV = (r > 0) ? parseNum(values[r - 1][c]) : null;
      var nextV = (r + 1 < values.length) ? parseNum(values[r + 1][c]) : null;

      var fix = null;
      if (prof === 'HOURS_GENERAL') {
        if (prevV !== null && nextV !== null && Math.abs(prevV - nextV) <= 5) {
          var midH = Math.round(((prevV + nextV) / 2) * 10) / 10;
          if (Math.abs(v - midH) > 15) fix = { recommended: midH, reason: "Typo ekstrem pada HOURS dinormalkan ke tetangga." };
        }
      } else {
        fix = detectNonKwhAnomaly(h, v, prevV, nextV, med, mad);
      }

      if (fix && fix.recommended !== null && fix.recommended !== v) {
        values[r][c] = fix.recommended;
        bgs[r][c] = CONFIG.COLORS.PREDICTED;
        notes[r][c] = "[PERBAIKAN NON-KWH v19]\nâ€¢ Semula: " + v + "\nâ€¢ Baru: " + fix.recommended + "\nâ€¢ Alasan: " + fix.reason;
        fixedCount++;
      }
    }
  }

  dataRange.setValues(values);
  dataRange.setBackgrounds(bgs);
  dataRange.setNotes(notes);
  showAlert("ðŸ› ï¸ Perbaikan Non-KWH & HOURS v19 Selesai:\n" + fixedCount + " sel diperbaiki.");
}

/* ---------- Helper KWH & Statistik (termasuk MAD untuk v19) ---------- */
function isWhitelistedStaticCol(header) {
  var h = String(header || '').toUpperCase().replace(/\s+/g, ' ').trim();
  for (var i = 0; i < CONFIG.WHITELIST_STATIC_COLS.length; i++) {
    if (h === CONFIG.WHITELIST_STATIC_COLS[i].toUpperCase().replace(/\s+/g, ' ').trim()) return true;
  }
  return false;
}

function isWhitelistedColLetter(letter) {
  var s = String(letter || '').toUpperCase().trim();
  if (!s) return false;
  return CONFIG.WHITELIST_COL_LETTERS.indexOf(s) !== -1;
}

function isWhitelistedColIndex(colIdx) {
  if (!colIdx || colIdx < 1) return false;
  return isWhitelistedColLetter(colIndexToLetter(colIdx));
}

function findKwhGroups(headers) {
  var map = {}, order = [];
  for (var c = 0; c < headers.length; c++) {
    var h = String(headers[c] || '').toUpperCase();
    var type = null;
    if (/\bLWBP\b/.test(h)) type = 'lwbp';
    else if (/\bWBP\b/.test(h)) type = 'wbp';
    else if (h.indexOf('KWH') !== -1) type = 'kwh';
    if (!type) continue;
    var key = h.replace(/\bL?WBP\b/g, '').replace(/KWH/g, '').replace(/\s+/g, ' ').trim();
    if (!map[key]) { map[key] = { name: key, kwh: -1, wbp: -1, lwbp: -1 }; order.push(key); }
    if (map[key][type] !== -1) {
      key = key + '#' + c;
      map[key] = { name: key, kwh: -1, wbp: -1, lwbp: -1 }; order.push(key);
    }
    map[key][type] = c;
  }
  return order.map(function(k) { return map[k]; });
}

function kwhRound(v) { return Math.round(v * 100) / 100; }
function kwhMedian(arr) {
  if (!arr.length) return null;
  var s = arr.slice().sort(function(a, b) { return a - b; });
  var m = Math.floor(s.length / 2);
  return (s.length % 2) ? s[m] : (s[m - 1] + s[m]) / 2;
}
function kwhMedianStep(ctx, c) {
  var steps = [], prev = null;
  for (var r = 0; r < ctx.values.length; r++) {
    var v = parseNum(ctx.values[r][c]);
    if (v === null) continue;
    if (prev !== null && v > prev) steps.push(v - prev);
    prev = v;
  }
  return kwhMedian(steps) || 0;
}
function kwhMark(ctx, r, c, oldV, newV, reason) {
  ctx.values[r][c] = newV;
  ctx.bgs[r][c] = CONFIG.COLORS.PREDICTED;
  var prevNote = String(ctx.notes[r][c] || '');
  if (prevNote.indexOf('[KWH v19]') === 0) {
    ctx.notes[r][c] = prevNote + "\nâ€¢ Lanjutan: " + oldV + " â†’ " + newV + " (" + reason + ")";
  } else {
    ctx.notes[r][c] = "[KWH v19]\nâ€¢ Semula: " + oldV + "\nâ€¢ Baru: " + newV + "\nâ€¢ Alasan: " + reason;
    ctx.fixed++;
  }
}
function kwhFixSwap(ctx, cW, cL) {
  var V = ctx.values;
  for (var r = 1; r < V.length; r++) {
    var pW = parseNum(V[r - 1][cW]), pL = parseNum(V[r - 1][cL]);
    var w = parseNum(V[r][cW]), l = parseNum(V[r][cL]);
    if (pW === null || pL === null || w === null || l === null) continue;
    var dNormal = Math.abs(w - pW) + Math.abs(l - pL);
    var dSwap = Math.abs(w - pL) + Math.abs(l - pW);
    if (dSwap < dNormal * 0.4) {
      kwhMark(ctx, r, cW, w, l, "WBP/LWBP tertukar kolom");
      kwhMark(ctx, r, cL, l, w, "WBP/LWBP tertukar kolom");
    }
  }
}
function kwhFlagStagnant(ctx, c) {
  if (c === -1 || kwhMedianStep(ctx, c) <= 0) return;
  var V = ctx.values, runStart = -1, runVal = null, last = -1;
  function closeRun(endIdx) {
    if (runStart !== -1 && endIdx - runStart + 1 >= 3) {
      for (var r = runStart + 1; r <= endIdx; r++) {
        ctx.bgs[r][c] = CONFIG.COLORS.ANOMALY;
        ctx.notes[r][c] = "[KWH v19 - CEK MANUAL]\nâ€¢ Nilai " + runVal + " macet " + (endIdx - runStart + 1) + " baris.";
        ctx.flagged++;
      }
    }
  }
  for (var r = 0; r < V.length; r++) {
    var v = parseNum(V[r][c]);
    if (v === null) continue;
    if (runVal !== null && v === runVal) { last = r; continue; }
    closeRun(last);
    runStart = r; runVal = v; last = r;
  }
  closeRun(last);
}

/* ---------- Utilitas Umum (dipertahankan dari v18 + tambahan MAD) ---------- */
function sortRowsChronologicallyByDateTime() {
  var sheet = getActiveTargetSheet();
  if (!sheet) return;
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < 3) return;
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colTs = findColIndex(headers, ['TIMESTAMP', 'STEMPEL WAKTU']); if (colTs === -1) colTs = 0;
  var colJam = findColIndex(headers, ['WAKTU METERING', 'JAM']); if (colJam === -1) colJam = 1;
  var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
  var values = dataRange.getValues(), bgs = dataRange.getBackgrounds(), notes = dataRange.getNotes();
  var rows = [];
  for (var r = 0; r < values.length; r++) {
    rows.push({ sortKey: getExactShiftEpoch(values[r][colTs], values[r][colJam]), origIndex: r, rowValues: values[r], rowBgs: bgs[r], rowNotes: notes[r] });
  }
  rows.sort(function(a, b) { return a.sortKey !== b.sortKey ? a.sortKey - b.sortKey : a.origIndex - b.origIndex; });
  dataRange.setValues(rows.map(function(x) { return x.rowValues; }));
  dataRange.setBackgrounds(rows.map(function(x) { return x.rowBgs; }));
  dataRange.setNotes(rows.map(function(x) { return x.rowNotes; }));
  showAlert("ðŸ“… Pengurutan Selesai!");
}

function getExactShiftEpoch(tsVal, jamVal) {
  if (!tsVal) return 0;
  var dObj = extractRowDate(tsVal);
  if (!dObj) return 0;
  var h = parseShiftHourInt(jamVal) || 0;
  return new Date(dObj.year, dObj.month - 1, dObj.day, h, 0, 0).getTime();
}

function perbaikiHourMeterBulat() {
  var sheet = getActiveTargetSheet(); if (!sheet) return;
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn(); if (lastRow < 2) return;
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colTs = findColIndex(headers, ['TIMESTAMP']), colJam = findColIndex(headers, ['WAKTU METERING', 'JAM']);
  var colA = findColIndex(headers, ['HOUR METER TX A']), colB = findColIndex(headers, ['HOUR METER TX B']);
  if (colA === -1 && colB === -1) { showAlert("Kolom HOUR METER tidak ditemukan."); return; }
  var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
  var values = dataRange.getValues(), bgs = dataRange.getBackgrounds(), notes = dataRange.getNotes();
  var fixedCount = 0;
  function syncCol(colIdx, defA) {
    if (colIdx === -1) return;
    var curVal = Math.round(parseNum(values[0][colIdx]) || defA);
    for (var f = 1; f < values.length; f++) {
      var elapsedH = Math.round(getElapsedHours(values[f - 1][colJam], values[f][colJam], values[f - 1][colTs], values[f][colTs]));
      var expected = Math.round(curVal + elapsedH);
      var existVal = parseNum(values[f][colIdx]);
      if (existVal === null || existVal < curVal || Math.abs(existVal - expected) > 6 || Math.abs(existVal - Math.round(existVal)) > 0.001) {
        values[f][colIdx] = expected; bgs[f][colIdx] = CONFIG.COLORS.PREDICTED;
        notes[f][colIdx] = "[HOUR METER BULAT]\nâ€¢ Semula: " + existVal + "\nâ€¢ Baru: " + expected;
        curVal = expected; fixedCount++;
      } else { curVal = Math.round(existVal); }
    }
  }
  syncCol(colA, 94685); if (colB !== -1) syncCol(colB, 98596);
  dataRange.setValues(values); dataRange.setBackgrounds(bgs); dataRange.setNotes(notes);
  showAlert("â±ï¸ Perbaikan Hour Meter Selesai: " + fixedCount + " sel.");
}

function formatTimeHHmm(val) {
  if (val === null || val === undefined || val === '') return '';
  if (typeof val === 'string') {
    var m = val.match(/^(\d{1,2}):(\d{2})/);
    return m ? pad2(parseInt(m[1], 10)) + ':' + pad2(parseInt(m[2], 10)) : val.trim();
  }
  if (val instanceof Date) return pad2(val.getHours()) + ':' + pad2(val.getMinutes());
  if (typeof val === 'number') {
    var tm = Math.round(val * 1440);
    return pad2(Math.floor(tm / 60) % 24) + ':' + pad2(tm % 60);
  }
  return String(val).trim();
}

function pulihkanFormatWaktuMetering() {
  var sheet = getActiveTargetSheet(); if (!sheet) return;
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn(); if (lastRow < 2) return;
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colJam = findColIndex(headers, ['WAKTU METERING', 'JAM', 'WAKTU']);
  if (colJam === -1) return;
  var rJam = sheet.getRange(2, colJam + 1, lastRow - 1, 1);
  var fixedVals = rJam.getValues().map(function(row) { return [formatTimeHHmm(row[0])]; });
  rJam.setNumberFormat("@").setValues(fixedVals);
  showAlert("â° Format WAKTU METERING dipulihkan (" + fixedVals.length + " baris).");
}

function aturIdSpreadsheetTujuan() {
  var ui = getSafeUi(); if (!ui) return;
  var cur = PropertiesService.getScriptProperties().getProperty('BACKUP_SPREADSHEET_ID') || CONFIG.BACKUP_SPREADSHEET_ID;
  var r = ui.prompt('âš™ï¸ Atur ID Spreadsheet Tujuan Backup', 'ID saat ini: ' + cur, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() === ui.Button.OK) PropertiesService.getScriptProperties().setProperty('BACKUP_SPREADSHEET_ID', r.getResponseText().trim());
}

function aturIdFolderDriveTujuan() {
  var ui = getSafeUi(); if (!ui) return;
  var cur = PropertiesService.getScriptProperties().getProperty('BACKUP_FOLDER_ID') || CONFIG.BACKUP_FOLDER_ID;
  var r = ui.prompt('ðŸ“ Atur ID Folder Drive Tujuan', 'ID saat ini: ' + cur, ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() === ui.Button.OK) PropertiesService.getScriptProperties().setProperty('BACKUP_FOLDER_ID', r.getResponseText().trim());
}

function getBackupDestinationSpreadsheet() {
  var customId = PropertiesService.getScriptProperties().getProperty('BACKUP_SPREADSHEET_ID') || CONFIG.BACKUP_SPREADSHEET_ID;
  if (customId && customId.trim() !== '') { try { return SpreadsheetApp.openById(customId.trim()); } catch (e) {} }
  return SpreadsheetApp.getActiveSpreadsheet();
}

function backupHarianManual() {
  var sheet = getActiveTargetSheet(); if (!sheet || sheet.getLastRow() < 2) return;
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt("ðŸ“… Backup & Arsipkan Harian", "Masukkan tanggal (YYYY-MM-DD / DD/MM/YYYY):", ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var t = parseUserDailyInput(resp.getResponseText().trim());
  if (!t) { showAlert("âš ï¸ Format tanggal tidak dikenali."); return; }
  runArchiveBackup(sheet, function(d) { return d && d.year === t.year && d.month === t.month && d.day === t.day; }, "BACKUP_HARI_" + t.year + pad2(t.month) + pad2(t.day));
}

function backupBulananManual() {
  var sheet = getActiveTargetSheet(); if (!sheet || sheet.getLastRow() < 2) return;
  var ui = SpreadsheetApp.getUi();
  var resp = ui.prompt("ðŸ“† Backup & Arsipkan Bulanan", "Masukkan bulan (YYYY-MM / nama bulan):", ui.ButtonSet.OK_CANCEL);
  if (resp.getSelectedButton() !== ui.Button.OK) return;
  var t = parseUserMonthlyInput(resp.getResponseText().trim(), 2026);
  if (!t) { showAlert("âš ï¸ Format bulan tidak dikenali."); return; }
  runArchiveBackup(sheet, function(d) { return d && d.year === t.year && d.month === t.month; }, "BACKUP_BULAN_" + t.year + pad2(t.month));
}

function runArchiveBackup(sheet, matcherFn, tabName) {
  var lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  var colTs = findColIndex(headers, ['TIMESTAMP', 'TANGGAL']); if (colTs === -1) colTs = 0;
  var colJam = findColIndex(headers, ['WAKTU METERING', 'JAM', 'WAKTU']);
  var dataRange = sheet.getRange(2, 1, lastRow - 1, lastCol);
  var vals = dataRange.getValues(), bgs = dataRange.getBackgrounds(), notes = dataRange.getNotes();
  var matched = [], remV = [], remB = [], remN = [];
  for (var r = 0; r < vals.length; r++) {
    if (colJam !== -1) vals[r][colJam] = formatTimeHHmm(vals[r][colJam]);
    if (matcherFn(extractRowDate(vals[r][colTs]))) matched.push(vals[r]);
    else { remV.push(vals[r]); remB.push(bgs[r]); remN.push(notes[r]); }
  }
  if (!matched.length) { showAlert("âš ï¸ Tidak ada data yang cocok."); return; }
  var ui = SpreadsheetApp.getUi();
  if (ui.alert("Konfirmasi Cut-Off", "Pindahkan " + matched.length + " baris ke " + tabName + " dan hapus dari master?", ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
  var destSs = getBackupDestinationSpreadsheet();
  var bk = getOrCreateSheet(destSs, tabName);
  bk.clear();
  bk.getRange(1, 1, 1, lastCol).setValues([headers]).setFontWeight("bold");
  if (colJam !== -1) bk.getRange(2, colJam + 1, matched.length, 1).setNumberFormat("@");
  bk.getRange(2, 1, matched.length, lastCol).setValues(matched);
  dataRange.clearContent(); dataRange.clearNote();
  if (remV.length) {
    var nr = sheet.getRange(2, 1, remV.length, lastCol);
    nr.setValues(remV); nr.setBackgrounds(remB); nr.setNotes(remN);
    if (colJam !== -1) sheet.getRange(2, colJam + 1, remV.length, 1).setNumberFormat("@");
  }
  showAlert("âœ… Backup selesai: " + matched.length + " baris dipindahkan ke " + tabName + ".");
}

function backupLengkapSemuaData() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var copyName = ss.getName() + " [BACKUP_FULL_" + Utilities.formatDate(new Date(), Session.getScriptTimeZone(), "yyyyMMdd_HHmmss") + "]";
  var folderId = PropertiesService.getScriptProperties().getProperty('BACKUP_FOLDER_ID') || CONFIG.BACKUP_FOLDER_ID;
  if (folderId && folderId.trim() !== "") {
    var f = DriveApp.getFileById(ss.getId()).makeCopy(copyName, DriveApp.getFolderById(folderId.trim()));
    showAlert("ðŸ’¾ Backup disimpan: " + f.getUrl()); return;
  }
  showAlert("ðŸ’¾ Backup disimpan: " + ss.copy(copyName).getUrl());
}

function hapusSemuaTandaPerbaikan() {
  var sheet = getActiveTargetSheet(); if (!sheet || sheet.getLastRow() < 2) return;
  var dr = sheet.getRange(2, 1, sheet.getLastRow() - 1, sheet.getLastColumn());
  var bgs = dr.getBackgrounds(), notes = dr.getNotes(), cnt = 0;
  for (var r = 0; r < bgs.length; r++) for (var c = 0; c < bgs[r].length; c++) {
    var col = String(bgs[r][c] || '').toUpperCase();
    if (col === '#FFFF00') continue;
    if (col === CONFIG.COLORS.ANOMALY || col === CONFIG.COLORS.PREDICTED || notes[r][c]) { bgs[r][c] = null; notes[r][c] = ''; cnt++; }
  }
  dr.setBackgrounds(bgs); dr.setNotes(notes);
  showAlert("ðŸ§¹ " + cnt + " penanda dibersihkan.");
}

function parseNum(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return isNaN(val) ? null : val;
  var s = String(val).trim().replace(',', '.');
  return /^-?\d+(\.\d+)?$/.test(s) ? parseFloat(s) : null;
}
function parseShiftHourInt(jamVal) {
  if (jamVal === null || jamVal === undefined || jamVal === '') return null;
  if (jamVal instanceof Date) return jamVal.getHours();
  if (typeof jamVal === 'number') return Math.floor(Math.round(jamVal * 1440) / 60) % 24;
  var m = String(jamVal).trim().match(/^(\d{1,2}):(\d{2})/);
  return m ? parseInt(m[1], 10) : null;
}
function getElapsedHours(pJ, cJ, pT, cT) {
  var hp = parseShiftHourInt(pJ), hc = parseShiftHourInt(cJ);
  if (hp !== null && hc !== null) { var d = (hc - hp + 24) % 24; if (d > 0) return d; }
  return 2;
}
function pad2(n) { var s = String(n); return s.length < 2 ? '0' + s : s; }
function extractRowDate(val) {
  if (!val) return null;
  if (val instanceof Date && !isNaN(val.getTime())) return { year: val.getFullYear(), month: val.getMonth() + 1, day: val.getDate() };
  var s = String(val).trim();
  var mIso = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (mIso) return { year: parseInt(mIso[1], 10), month: parseInt(mIso[2], 10), day: parseInt(mIso[3], 10) };
  var mSl = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (mSl) {
    var p1 = parseInt(mSl[1], 10), p2 = parseInt(mSl[2], 10), y = parseInt(mSl[3], 10);
    return p1 > 12 ? { year: y, month: p2, day: p1 } : { year: y, month: p1, day: p2 };
  }
  return null;
}
function parseUserDailyInput(s) {
  var m = String(s || '').trim().match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
  if (m) return { year: parseInt(m[1], 10), month: parseInt(m[2], 10), day: parseInt(m[3], 10) };
  var m2 = String(s || '').trim().match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (m2) return { year: parseInt(m2[3], 10), month: parseInt(m2[2], 10), day: parseInt(m2[1], 10) };
  return null;
}
function parseUserMonthlyInput(s, defY) {
  var m = String(s || '').trim().match(/^(\d{4})[\/\-](\d{1,2})$/);
  if (m) return { year: parseInt(m[1], 10), month: parseInt(m[2], 10) };
  var m2 = String(s || '').trim().match(/^(\d{1,2})$/);
  if (m2) return { year: defY || 2026, month: parseInt(m2[1], 10) };
  return null;
}
function getOrCreateSheet(ss, name) { return ss.getSheetByName(name) || ss.insertSheet(name); }
function findColIndex(headers, keywords) {
  for (var c = 0; c < headers.length; c++) {
    var h = String(headers[c] || '').toUpperCase();
    for (var k = 0; k < keywords.length; k++) if (h.indexOf(keywords[k].toUpperCase()) !== -1) return c;
  }
  return -1;
}
function getColumnCategory(header) {
  var h = String(header || '').toLowerCase().trim();
  if (!h || /timestamp|stempel|waktu metering|jam|teknisi|ruangan|selesai|fo\s|ip radio|lamp/i.test(h)) return 'SKIP_TEXT';
  if (/\blwbp\b/i.test(h)) return 'LWBP';
  if (/\bwbp\b/i.test(h)) return 'WBP';
  if (h.indexOf('kwh') !== -1) return 'KWH';
  if (h.indexOf('hour meter tx a') !== -1 || h.indexOf('hour meter tx b') !== -1) return 'HOUR_METER_TX';
  if (h === 'hours' || h.indexOf('hours') !== -1) return 'HOURS_GENERAL';
  return 'PURE_PATTERN_NON_KWH';
}
function isNaturallyNegativeColumn(header, median) {
  var h = String(header || '').toUpperCase();
  return (/\bPER\b/i.test(h) || h.indexOf('GRID VOLTAGE') !== -1 || (median !== null && median < -0.5));
}
function computeColumnStats(headers, values) {
  var stats = {};
  for (var c = 0; c < headers.length; c++) {
    var nums = [];
    for (var r = 0; r < values.length; r++) { var v = parseNum(values[r][c]); if (v !== null) nums.push(v); }
    if (!nums.length) continue;
    var med = kwhMedian(nums);
    var devs = nums.map(function(x) { return Math.abs(x - med); });
    stats[c] = { median: med, mad: kwhMedian(devs) };
  }
  return stats;
}
function getActiveTargetSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  return ss.getSheetByName(CONFIG.SHEET_NAME) || ss.getSheetByName(CONFIG.SHEET_ALT_NAME) || ss.getActiveSheet();
}
function getSafeUi() { try { return SpreadsheetApp.getUi(); } catch (e) { return null; } }
function showAlert(msg) { var ui = getSafeUi(); if (ui) ui.alert(msg); else Logger.log(msg); }
