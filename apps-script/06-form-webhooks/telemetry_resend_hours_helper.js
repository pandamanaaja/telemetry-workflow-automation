/**
 * ============================================================================
 * TELEMETRY EVENING HOURS (19/21/23) RESEND HELPER
 * Resends recent evening telemetry form rows (19:00, 21:00, 23:00) to the n8n webhook.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

function kirimUlangJam19_21_23KeN8N() {
  var ss = SpreadsheetApp.openById(SOURCE_ID);
  var sh = ss.getSheetByName('Form Responses 1') || ss.getSheets()[0];
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 2) {
    Logger.log('Sheet kosong.');
    return;
  }

  // Cek 10 baris terakhir saja agar cepat dan akurat
  var startRow = Math.max(2, lastRow - 9);
  var numRows = lastRow - startRow + 1;
  var headers = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
  var rawValues = sh.getRange(startRow, 1, numRows, lastCol).getValues();
  var dispValues = sh.getRange(startRow, 1, numRows, lastCol).getDisplayValues();

  // Cari kolom Jam Laporan
  var jamColIdx = -1;
  for (var h = 0; h < headers.length; h++) {
    if (normalizeText(headers[h]) === normalizeText(QUESTION_JAM_LAPORAN)) {
      jamColIdx = h;
      break;
    }
  }
  if (jamColIdx === -1) throw new Error('Kolom "Jam Laporan" tidak ditemukan.');

  var targetRows = [];
  for (var i = 0; i < numRows; i++) {
    var jamText = String(dispValues[i][jamColIdx] || '').trim();
    if (/^(19|21|23)(?:[:.\s]|$)/.test(jamText)) {
      targetRows.push({
        sheetRow: startRow + i,
        jamText: jamText,
        raw: rawValues[i],
        disp: dispValues[i]
      });
    }
  }

  if (targetRows.length === 0) {
    Logger.log('Tidak ditemukan baris dengan Jam Laporan 19, 21, atau 23 pada 10 baris terakhir.');
    return;
  }

  Logger.log('Ditemukan ' + targetRows.length + ' slot untuk dikirim ulang.');

  for (var t = 0; t < targetRows.length; t++) {
    var item = targetRows[t];
    // Pakai Timestamp asli dari kolom A agar tanggal tetap 2026-12-10
    var origTime = (item.raw[0] instanceof Date) ? item.raw[0] : new Date(item.disp[0]);
    if (isNaN(origTime.getTime())) origTime = new Date();

    var payload = {
      form_title: FORM_TITLE,
      response_id: 'RETRY-' + item.sheetRow + '-' + Date.now(),
      submitted_at: formatDateTimeLocal(origTime),
      tanggal_submit: formatDateLocal(origTime),
      jam_submit: formatTimeLocal(origTime),
      respondent_email: '',
      batch_id: 'BATCH-RETRY-' + Date.now(),
      jam_laporan: item.jamText,
      files: []
    };

    var txCounters = { 'TX A': 1, 'TX B': 1 };

    for (var c = 0; c < headers.length; c++) {
      var txLabel = getTxLabel(headers[c]);
      if (txLabel === 'UNKNOWN') continue;

      var cellText = String(item.disp[c] || '').trim();
      if (!cellText) continue;

      var fileUrls = cellText.split(',').map(function(v) { return v.trim(); }).filter(Boolean);
      for (var u = 0; u < fileUrls.length; u++) {
        var fileId = extractFileId(fileUrls[u]);
        if (!fileId) continue;

        var idx = txCounters[txLabel]++;
        var fileName = txLabel + ' Foto ' + idx;
        var mimeType = 'image/jpeg';
        var driveUrl = fileUrls[u];

        try {
          var file = DriveApp.getFileById(fileId);
          fileName = file.getName();
          mimeType = file.getMimeType();
          driveUrl = file.getUrl();
        } catch (err) {
          Logger.log('Warning file ' + fileId + ': ' + err);
        }

        payload.files.push({
          tx: txLabel,
          image_index: idx,
          image_name: fileName,
          drive_file_id: fileId,
          drive_url: driveUrl,
          mime_type: mimeType
        });
      }
    }

    if (payload.files.length === 0) {
      Logger.log('SKIP baris ' + item.sheetRow + ' (Jam ' + item.jamText + '): tidak ada file.');
      continue;
    }

    var res = UrlFetchApp.fetch(N8N_WEBHOOK_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { "ngrok-skip-browser-warning": "true" },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    Logger.log('Baris ' + item.sheetRow + ' | Jam ' + item.jamText + ' | Tgl ' + payload.tanggal_submit +
               ' | Files: ' + payload.files.length + ' | HTTP ' + res.getResponseCode());

    // Jeda 100 detik antar-slot agar 20 foto selesai di-OCR dulu sebelum slot berikutnya masuk
    if (t < targetRows.length - 1) {
      Logger.log('Menunggu 100 detik sebelum mengirim slot berikutnya...');
      Utilities.sleep(100000);
    }
  }

  Logger.log('Semua slot 19, 21, dan 23 selesai dikirim ke n8n.');
}
