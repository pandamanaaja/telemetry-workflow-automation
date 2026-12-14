// ==============================================================================
// PA OCR Site B: WEBHOOK FORM + 4-STAGE AUTO-FIX + N8N AI AUDIT WEBAPP (v2.2 Fast)
// ==============================================================================
const N8N_WEBHOOK_URL = 'https://your-n8n-host.example.com/webhook/eea82b7a-94c6-4d4e-89e5-167e47966f88';
const FORM_TITLE = 'N8N Form PA Site B';
const QUESTION_JAM_LAPORAN = 'Jam Laporan';

const PA_WEBAPP_SECRET = 'YOUR_SECRET_TOKEN';
const AUDIT_LOG_PA_SHEET = 'AUDIT_LOG_PA';

function formatDateLocal(dateObj) {
  if (!dateObj) return '';
  var d = (dateObj instanceof Date) ? dateObj : new Date(dateObj);
  if (isNaN(d.getTime())) return '';
  return Utilities.formatDate(d, 'Asia/Jakarta', 'yyyy-MM-dd');
}

function formatTimeLocal(dateObj) {
  if (!dateObj) return '';
  var d = (dateObj instanceof Date) ? dateObj : new Date(dateObj);
  if (isNaN(d.getTime())) return '';
  return Utilities.formatDate(d, 'Asia/Jakarta', 'HH:mm:ss');
}

function formatDateTimeLocal(dateObj) {
  if (!dateObj) return '';
  var d = (dateObj instanceof Date) ? dateObj : new Date(dateObj);
  if (isNaN(d.getTime())) return '';
  return Utilities.formatDate(d, 'Asia/Jakarta', "yyyy-MM-dd'T'HH:mm:ss");
}

function normalizeText(text) {
  return String(text || '').trim().toLowerCase();
}

function getTxLabel(questionTitle) {
  const title = normalizeText(questionTitle);
  if (title.includes('tx a')) return 'TX A';
  if (title.includes('tx b')) return 'TX B';
  return 'UNKNOWN';
}

function extractFileId(value) {
  if (!value) return '';
  const text = String(value).trim();
  let match = text.match(/\/d\/([a-zA-Z0-9_-]{20,})/);
  if (match) return match[1];
  match = text.match(/[?&]id=([a-zA-Z0-9_-]{20,})/);
  if (match) return match[1];
  if (/^[a-zA-Z0-9_-]{20,}$/.test(text)) return text;
  return '';
}

function onFormSubmit(e) {
  const lock = LockService.getScriptLock();
  const execId = Utilities.getUuid();

  try {
    lock.waitLock(30000);

    if (!e || !e.namedValues) {
      throw new Error('Event object tidak valid. Pastikan trigger: From spreadsheet â†’ On form submit.');
    }

    const now = new Date();
    const namedValues = e.namedValues;
    const responseId = 'RESP-' + Date.now();
    const props = PropertiesService.getScriptProperties();
    const dedupeKey = 'sent_' + responseId;

    if (props.getProperty(dedupeKey)) {
      Logger.log('SKIP duplicate submit. execId=' + execId);
      return;
    }

    const payload = {
      form_title: FORM_TITLE,
      response_id: responseId,
      submitted_at: formatDateTimeLocal(now),
      tanggal_submit: formatDateLocal(now),
      jam_submit: formatTimeLocal(now),
      respondent_email: '',
      batch_id: 'BATCH-' + now.getTime(),
      jam_laporan: '',
      files: []
    };

    const txCounters = { 'TX A': 1, 'TX B': 1 };

    Object.keys(namedValues).forEach((questionTitle) => {
      const values = namedValues[questionTitle];
      if (!values || values.length === 0) return;

      if (normalizeText(questionTitle) === normalizeText(QUESTION_JAM_LAPORAN)) {
        payload.jam_laporan = values[0] || '';
        return;
      }

      const txLabel = getTxLabel(questionTitle);
      if (txLabel === 'UNKNOWN') return;

      const rawText = values.join(',');
      const fileUrls = rawText.split(',').map(v => v.trim()).filter(Boolean);

      fileUrls.forEach((url) => {
        const fileId = extractFileId(url);
        if (!fileId) return;

        const currentIndex = txCounters[txLabel]++;
        let fileName = `${txLabel} Foto ${currentIndex}`;
        let mimeType = 'image/jpeg';
        let driveUrl = url;

        try {
          const file = DriveApp.getFileById(fileId);
          fileName = file.getName();
          mimeType = file.getMimeType();
          driveUrl = file.getUrl();
        } catch (err) {
          Logger.log('Warning: gagal baca detail file ID ' + fileId + ' | ' + err);
        }

        payload.files.push({
          tx: txLabel,
          image_index: currentIndex,
          image_name: fileName,
          drive_file_id: fileId,
          drive_url: driveUrl,
          mime_type: mimeType
        });
      });
    });

    if (payload.files.length === 0) {
      throw new Error('payload.files kosong. Tidak ada file upload TX A / TX B yang terbaca.');
    }

    const res = UrlFetchApp.fetch(N8N_WEBHOOK_URL, {
      method: 'post',
      contentType: 'application/json',
      headers: { "ngrok-skip-browser-warning": "true" },
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });

    const code = res.getResponseCode();
    const body = res.getContentText();

    if (code >= 200 && code < 300) {
      props.setProperty(dedupeKey, new Date().toISOString());
      Logger.log('SUCCESS execId=' + execId + ' total_files=' + payload.files.length);
    } else {
      throw new Error('Webhook gagal. Code=' + code + ' Body=' + body);
    }
  } catch (error) {
    Logger.log('ERROR execId=' + execId + ': ' + error.toString());
    throw error;
  } finally {
    try { lock.releaseLock(); } catch (err) { Logger.log('Lock release warning: ' + err); }
  }
}

// ==============================================================================
// KONFIGURASI SPREADSHEET & SHEET (N8N FORM PA Site B - v2.2 Fast)
// ==============================================================================
var SOURCE_ID    = "YOUR_GOOGLE_ID";
var TARGET_ID    = "YOUR_GOOGLE_ID";

var SHEET_TX_A   = "OCR_TX_A";
var SHEET_TX_B   = "OCR_TX_B";

var WARNA_DOUBLE  = "#f8d7da";
var WARNA_FIXED   = "#d9ead3";
var WARNA_TXSWAP  = "#fce5cd";
var WARNA_MISSING = "#cfe2f3";

var VALID_PAS = ["PA-01", "PA-02", "PA-03", "PA-04", "PA-05", "PA-06", "PA-07", "PA-08", "PA-09", "PA-10"];
var PA_NUM_FIELDS = [
  "db_value", "op_w", "rp_w", "temp_c", "dg_v", "dpa1_a", "dpa2_a",
  "fpa1_a", "fpa2_a", "fpa3_a", "fpa4_a", "fpa5_a", "fpa6_a", "fpa7_a", "fpa8_a"
];

// ==============================================================================
// WEBAPP ENDPOINTS UNTUK N8N AI AGENT AUDIT PA (doGet & doPost)
// ==============================================================================
function paJsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function hitungBaselinePerPA(values, txLabel) {
  if (!values || values.length <= 1) return {};
  var m = getPaColumnMap(values[0]);
  var bucket = {};
  for (var r = 1; r < values.length; r++) {
    var pa = String(values[r][m.pa_id] || "").trim().toUpperCase();
    if (!pa) continue;
    if (!bucket[pa]) bucket[pa] = {};
    for (var f = 0; f < PA_NUM_FIELDS.length; f++) {
      var fn = PA_NUM_FIELDS[f];
      var ci = m[fn];
      if (ci === -1) continue;
      var v = parseNumStrict(values[r][ci]);
      if (v !== null && isValidPAMeasurement(fn, v, txLabel)) {
        if (!bucket[pa][fn]) bucket[pa][fn] = [];
        bucket[pa][fn].push(v);
      }
    }
  }
  var out = {};
  for (var paKey in bucket) {
    out[paKey] = {};
    for (var fnKey in bucket[paKey]) {
      var arr = bucket[paKey][fnKey].sort(function(a, b) { return a - b; });
      var med = arr[Math.floor(arr.length / 2)];
      out[paKey][fnKey] = formatAngkaPA(fnKey, med);
    }
  }
  return out;
}

function ekstrakSlotRows(values, timeZone, targetDateStr, targetJamNorm) {
  if (!values || values.length <= 1) return [];
  var m = getPaColumnMap(values[0]);
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var dStr = formatTanggalSaja(values[r][m.submitted_at], timeZone);
    var jStr = formatNilaiJam(values[r][m.jam_laporan], timeZone);
    if (dStr === targetDateStr && jStr === targetJamNorm) {
      var obj = {
        row: r + 1,
        pa_id: String(values[r][m.pa_id] || "").trim().toUpperCase(),
        monitor_status: m.monitor_status !== -1 ? String(values[r][m.monitor_status] || "") : "",
        parse_status: m.parse_status !== -1 ? String(values[r][m.parse_status] || "") : ""
      };
      for (var f = 0; f < PA_NUM_FIELDS.length; f++) {
        var fn = PA_NUM_FIELDS[f];
        obj[fn] = m[fn] !== -1 ? values[r][m[fn]] : "";
      }
      rows.push(obj);
    }
  }
  return rows;
}

function doGet(e) {
  var p = (e && e.parameter) ? e.parameter : {};
  if ((p.secret || p.token || "") !== PA_WEBAPP_SECRET) {
    return paJsonOut({ error: "unauthorized" });
  }

  var ss = SpreadsheetApp.openById(SOURCE_ID);
  var tz = ss.getSpreadsheetTimeZone();
  var shA = ss.getSheetByName(SHEET_TX_A);
  var shB = ss.getSheetByName(SHEET_TX_B);
  var valA = shA ? shA.getDataRange().getValues() : [];
  var valB = shB ? shB.getDataRange().getValues() : [];

  // Tentukan slot target (dari parameter atau baris terakhir OCR_TX_A / OCR_TX_B)
  var targetDate = p.tanggal ? formatTanggalSaja(p.tanggal, tz) : "";
  var targetJam  = p.jam_laporan ? formatNilaiJam(p.jam_laporan, tz) : "";

  if (!targetDate || !targetJam) {
    var refVals = valA.length > 1 ? valA : valB;
    if (refVals.length > 1) {
      var mr = getPaColumnMap(refVals[0]);
      var lastR = refVals[refVals.length - 1];
      if (!targetDate) targetDate = formatTanggalSaja(lastR[mr.submitted_at], tz);
      if (!targetJam)  targetJam  = formatNilaiJam(lastR[mr.jam_laporan], tz);
    }
  }

  var rowsA = ekstrakSlotRows(valA, tz, targetDate, targetJam);
  var rowsB = ekstrakSlotRows(valB, tz, targetDate, targetJam);

  return paJsonOut({
    status: "ok",
    spreadsheet_id: SOURCE_ID,
    tanggal: targetDate,
    jam_laporan: targetJam,
    tx_a_count: rowsA.length,
    tx_b_count: rowsB.length,
    tx_a_rows: rowsA,
    tx_b_rows: rowsB,
    pa_baseline_a: hitungBaselinePerPA(valA, "TX A"),
    pa_baseline_b: hitungBaselinePerPA(valB, "TX B")
  });
}

function getOrCreateAuditLogPASheet(ss) {
  var logSh = ss.getSheetByName(AUDIT_LOG_PA_SHEET);
  if (!logSh) {
    logSh = ss.insertSheet(AUDIT_LOG_PA_SHEET);
    logSh.appendRow([
      "Timestamp Audit", "Slot", "Sheet", "Baris", "PA_ID",
      "Field", "Nilai Lama", "Nilai Baru", "Status", "Keterangan"
    ]);
    logSh.setFrozenRows(1);
  }
  return logSh;
}

// ==============================================================================
// ENGINE GABUNGAN SINGLE-PASS IN-MEMORY (1x BACA, 1x TULIS)
// ==============================================================================
function dedupeInMemory(values, bgs, timeZone) {
  if (!values || values.length <= 1) return { values: values, bgs: bgs, deleted: 0 };
  var kolom = cariKolomDuplikat(values[0]);
  if (!kolom) return { values: values, bgs: bgs, deleted: 0 };

  var det = deteksiDuplikatRows(values, kolom, timeZone);
  var deleted = det.barisBuang.length;
  if (deleted === 0) return { values: values, bgs: bgs, deleted: 0 };

  var newValues = [values[0]];
  var newBgs = [bgs[0]];
  for (var r = 1; r < values.length; r++) {
    if (!det.buang[r]) {
      newValues.push(values[r]);
      newBgs.push(bgs[r]);
    }
  }
  return { values: newValues, bgs: newBgs, deleted: deleted };
}

function simpanPerubahanSheetSekali(sheet, oldRowCount, newValues, newBgs) {
  var newRowCount = newValues.length;
  var numCols = newValues[0].length;
  if (sheet.getMaxRows() < newRowCount) {
    sheet.insertRowsAfter(sheet.getMaxRows(), newRowCount - sheet.getMaxRows());
  }
  var targetRange = sheet.getRange(1, 1, newRowCount, numCols);
  targetRange.setValues(newValues);
  targetRange.setBackgrounds(newBgs);

  if (oldRowCount > newRowCount) {
    var extra = oldRowCount - newRowCount;
    var clearRange = sheet.getRange(newRowCount + 1, 1, extra, numCols);
    clearRange.clearContent();
    clearRange.setBackground(null);
  }
}

function terapkanAiPatchesInMemory(valA, bgA, valB, bgB, aiPatches, targetDate, targetJam, timeZone, nowStr, slotLabel, logRows) {
  if (!Array.isArray(aiPatches) || aiPatches.length === 0) {
    return { applied: 0, dirtyA: false, dirtyB: false };
  }
  var applied = 0, dirtyA = false, dirtyB = false;
  var mapA = valA.length > 0 ? getPaColumnMap(valA[0]) : null;
  var mapB = valB.length > 0 ? getPaColumnMap(valB[0]) : null;
  var normDate = targetDate ? formatTanggalSaja(targetDate, timeZone) : "";
  var normJam  = targetJam ? formatNilaiJam(targetJam, timeZone) : "";

  for (var i = 0; i < aiPatches.length; i++) {
    var pt = aiPatches[i];
    var isB = String(pt.sheet || "").toUpperCase().indexOf("B") !== -1;
    var vals = isB ? valB : valA;
    var bgs  = isB ? bgB  : bgA;
    var m    = isB ? mapB : mapA;
    var shName = isB ? SHEET_TX_B : SHEET_TX_A;
    if (!m || vals.length <= 1) continue;

    var fieldKey = String(pt.field || "").trim().toLowerCase();
    var colIdx = m[fieldKey];
    if (colIdx === undefined || colIdx === -1) continue;

    // Cari baris berdasarkan slot + pa_id agar kebal terhadap pergeseran baris dari Stage 1/4
    var targetIdx = -1;
    var ptPa = String(pt.pa_id || "").trim().toUpperCase();
    if (normDate && normJam && ptPa) {
      for (var r = vals.length - 1; r >= 1; r--) {
        if (String(vals[r][m.pa_id] || "").trim().toUpperCase() === ptPa &&
            formatTanggalSaja(vals[r][m.submitted_at], timeZone) === normDate &&
            formatNilaiJam(vals[r][m.jam_laporan], timeZone) === normJam) {
          targetIdx = r;
          break;
        }
      }
    }
    if (targetIdx === -1) {
      var rowNum = Number(pt.row);
      if (rowNum >= 2 && rowNum <= vals.length) targetIdx = rowNum - 1;
    }
    if (targetIdx === -1) continue;

    var oldVal = vals[targetIdx][colIdx];
    vals[targetIdx][colIdx] = pt.new_val;
    bgs[targetIdx][colIdx] = WARNA_FIXED;
    logRows.push([nowStr, slotLabel, shName, targetIdx + 1, ptPa, fieldKey, oldVal, pt.new_val, "AI_PATCH", pt.reason || "Koreksi AI Agent PA"]);
    applied++;
    if (isB) dirtyB = true; else dirtyA = true;
  }
  return { applied: applied, dirtyA: dirtyA, dirtyB: dirtyB };
}

function jalankan4TahapInMemoryCore(ss, run4Stage, aiPatches, targetDate, targetJam, nowStr, slotLabel, logRows) {
  var timeZone = ss.getSpreadsheetTimeZone();
  var sheetA = ss.getSheetByName(SHEET_TX_A);
  var sheetB = ss.getSheetByName(SHEET_TX_B);

  var rangeA = sheetA ? sheetA.getDataRange() : null;
  var rangeB = sheetB ? sheetB.getDataRange() : null;
  var valA = rangeA ? rangeA.getValues() : [];
  var valB = rangeB ? rangeB.getValues() : [];
  var bgA  = rangeA ? rangeA.getBackgrounds() : [];
  var bgB  = rangeB ? rangeB.getBackgrounds() : [];

  var oldRowsA = valA.length;
  var oldRowsB = valB.length;
  var dirtyA = false, dirtyB = false;

  var r1Total = 0;
  var r2 = { twoWaySwapped: 0, oneWayFixed: 0 };
  var r3 = { shiftFixed: 0, swapD2F4Fixed: 0, cellFixed: 0 };
  var r4Total = 0;

  if (run4Stage) {
    // Stage 1: Hapus Double (hanya OCR_TX_A & OCR_TX_B)
    var dA = dedupeInMemory(valA, bgA, timeZone);
    var dB = dedupeInMemory(valB, bgB, timeZone);
    valA = dA.values; bgA = dA.bgs;
    valB = dB.values; bgB = dB.bgs;
    r1Total = dA.deleted + dB.deleted;
    if (dA.deleted > 0) dirtyA = true;
    if (dB.deleted > 0) dirtyB = true;

    // Stage 2: Tukar TX A <-> TX B
    r2 = jalankanEngineTukarTX(valA, valB, bgA, bgB, timeZone, true);
    if (r2.twoWaySwapped > 0 || r2.oneWayFixed > 0) {
      dirtyA = true;
      dirtyB = true;
    }

    // Stage 3: Perbaiki Anomali OCR
    var r3A = jalankanEnginePerbaikanOCR(valA, bgA, "TX A");
    var r3B = jalankanEnginePerbaikanOCR(valB, bgB, "TX B");
    r3.shiftFixed    = r3A.shiftFixed + r3B.shiftFixed;
    r3.swapD2F4Fixed = r3A.swapD2F4Fixed + r3B.swapD2F4Fixed;
    r3.cellFixed     = r3A.cellFixed + r3B.cellFixed;
    if (r3A.shiftFixed > 0 || r3A.swapD2F4Fixed > 0 || r3A.cellFixed > 0) dirtyA = true;
    if (r3B.shiftFixed > 0 || r3B.swapD2F4Fixed > 0 || r3B.cellFixed > 0) dirtyB = true;

    // Stage 4: Lengkapi Slot PA Bolong
    var r4A = jalankanEngineLengkapiSlot(valA, bgA, timeZone, "TX A");
    var r4B = jalankanEngineLengkapiSlot(valB, bgB, timeZone, "TX B");
    if (r4A.insertedCount > 0) { valA = r4A.newValues; bgA = r4A.newBgs; dirtyA = true; }
    if (r4B.insertedCount > 0) { valB = r4B.newValues; bgB = r4B.newBgs; dirtyB = true; }
    r4Total = r4A.insertedCount + r4B.insertedCount;
  }

  // Stage 5: Terapkan AI Patches di memori
  var patchRes = terapkanAiPatchesInMemory(
    valA, bgA, valB, bgB, aiPatches, targetDate, targetJam, timeZone, nowStr, slotLabel, logRows
  );
  if (patchRes.dirtyA) dirtyA = true;
  if (patchRes.dirtyB) dirtyB = true;

  // Tulis balik ke Google Sheets MAKSIMAL 1 kali per sheet (hanya jika ada perubahan)
  if (sheetA && dirtyA && valA.length > 0) simpanPerubahanSheetSekali(sheetA, oldRowsA, valA, bgA);
  if (sheetB && dirtyB && valB.length > 0) simpanPerubahanSheetSekali(sheetB, oldRowsB, valB, bgB);

  return {
    totalDouble: r1Total,
    twoWaySwapped: r2.twoWaySwapped,
    oneWayFixed: r2.oneWayFixed,
    shiftFixed: r3.shiftFixed,
    swapD2F4Fixed: r3.swapD2F4Fixed,
    cellFixed: r3.cellFixed,
    totalInserted: r4Total,
    aiApplied: patchRes.applied
  };
}

function doPost(e) {
  var body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : "{}");
  if ((body.secret || body.token || "") !== PA_WEBAPP_SECRET) {
    return paJsonOut({ error: "unauthorized" });
  }

  var lock = LockService.getScriptLock();
  if (!lock.tryLock(25000)) {
    return paJsonOut({ status: "busy", error: "Eksekusi lain sedang berjalan, coba lagi sebentar." });
  }

  try {
    var ss = SpreadsheetApp.openById(SOURCE_ID);
    var logSh = getOrCreateAuditLogPASheet(ss);
    var nowStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
    var slotLabel = (body.tanggal || "") + " " + (body.jam_laporan || "");
    var logRows = [];

    var res = jalankan4TahapInMemoryCore(
      ss,
      body.run_4stage !== false,
      Array.isArray(body.patches) ? body.patches : [],
      body.tanggal || "",
      body.jam_laporan || "",
      nowStr,
      slotLabel,
      logRows
    );

    var totalAuto = res.totalDouble + res.twoWaySwapped + res.oneWayFixed +
                    res.shiftFixed + res.swapD2F4Fixed + res.cellFixed + res.totalInserted;
    if (totalAuto > 0) {
      logRows.push([
        nowStr, slotLabel, "OCR_TX_A & B", "-", "ALL", "4-STAGE", "-", totalAuto, "AUTO_FIX_4STAGE",
        "Double:" + res.totalDouble + " | Swap2:" + res.twoWaySwapped + " | Swap1:" + res.oneWayFixed +
        " | Shift:" + res.shiftFixed + " | D2F4:" + res.swapD2F4Fixed + " | Cell:" + res.cellFixed + " | MissingPA:" + res.totalInserted
      ]);
    }
    if (logRows.length > 0) {
      logSh.getRange(logSh.getLastRow() + 1, 1, logRows.length, logRows[0].length).setValues(logRows);
    }

    return paJsonOut({
      status: "ok",
      slot: slotLabel.trim(),
      double_deleted: res.totalDouble,
      tx_swapped_2way: res.twoWaySwapped,
      tx_fixed_1way: res.oneWayFixed,
      col_shift_fixed: res.shiftFixed,
      d2_f4_swapped: res.swapD2F4Fixed,
      ocr_cells_fixed: res.cellFixed,
      missing_pa_inserted: res.totalInserted,
      ai_patches_applied: res.aiApplied
    });
  } finally {
    lock.releaseLock();
  }
}

// ==============================================================================
// 1. MENU KUSTOM TERINTEGRASI
// ==============================================================================
function onOpen() {
  var ui = getSafeUi();
  if (!ui) return;

  ui.createMenu('ðŸš€ FITUR UTAMA MASTER v2.2')
    .addItem('âš¡ JALANKAN SEMUA PERBAIKAN OTOMATIS (Lengkap 4 Tahap)', 'jalankanSemuaPerbaikanPA')
    .addSeparator()
    .addItem('1. ðŸ”„ Perbaiki Foto/Data TX A â†” TX B Tertukar', 'perbaikiTukarTXA_TXB')
    .addItem('2. ðŸ› ï¸ Perbaiki Anomali OCR, Geser Kolom & Imputasi', 'processImputationWithoutPAPrediction')
    .addItem('3. ðŸ§© Lengkapi Slot PA Bolong (< 10 PA/Slot)', 'lengkapiSlotPATidakLengkap')
    .addSeparator()
    .addSubMenu(ui.createMenu('ðŸ” Data Double (Tanggal + pa_id + jam_laporan)')
      .addItem('Tandai Double di MASTER', 'tandaiDataDoubleMaster')
      .addItem('Tandai Double di BACKUP', 'tandaiDataDoubleBackup')
      .addSeparator()
      .addItem('ðŸ§¹ Hapus Double di MASTER', 'hapusDataDoubleMaster')
      .addItem('ðŸ§¹ Hapus Double di BACKUP', 'hapusDataDoubleBackup'))
    .addSeparator()
    .addItem('ðŸ§¹ Bersihkan Warna Penanda Perbaikan', 'bersihkanWarnaPenanda')
    .addSeparator()
    .addItem('ðŸ“¦ Backup Otomatis (Cek Data 2 Bulan Lalu)', 'backupOtomatis2BulanLalu')
    .addItem('ðŸ“¦ Backup Manual (Sesuai Bulan)', 'backupManualSesuaiBulan')
    .addItem('ðŸ“¦ Backup Manual (Sesuai Tanggal)', 'backupManualSesuaiTanggal')
    .addSeparator()
    .addItem('âš™ï¸ Aktifkan Trigger Otomatis (Tgl 2 Tiap Bulan)', 'buatTriggerBulanan')
    .addToUi();
}

function jalankanSemuaPerbaikanPA() {
  var ui = getSafeUi();
  if (ui) {
    var konf = ui.alert(
      "âš¡ Jalankan Semua Perbaikan Otomatis (v2.2 Fast)",
      "Sistem akan menjalankan 4 tahap berurutan pada OCR_TX_A & OCR_TX_B dalam 1 kali proses:\n\n" +
      "1. Hapus data double (kunci Tanggal + pa_id + jam_laporan)\n" +
      "2. Tukar balik data TX A â†” TX B tertukar (2 arah) & imputasi salah TX (1 arah)\n" +
      "3. Perbaiki anomali OCR (tukar balik dpa2_a â†” fpa4_a, geser kolom, typo, sel kosong)\n" +
      "4. Lengkapi slot PA tidak lengkap\n\nLanjutkan sekarang?",
      ui.ButtonSet.YES_NO
    );
    if (konf !== ui.Button.YES) return;
  }

  var ss = SpreadsheetApp.openById(SOURCE_ID);
  var res = jalankan4TahapInMemoryCore(ss, true, [], "", "", "", "", []);

  var msg = "âœ… SEMUA PERBAIKAN SELESAI (v2.2 Fast)\n\n" +
            "1. Hapus Data Double     : " + res.totalDouble + " baris dihapus\n" +
            "2. Tukar TX A â†” TX B     : " + res.twoWaySwapped + " pasang ditukar balik (2 arah), " + res.oneWayFixed + " baris salah TX (1 arah) diimputasi\n" +
            "3. Perbaikan OCR & Kolom : " + res.shiftFixed + " baris geser kolom, " + res.swapD2F4Fixed + " baris tukar dpa2_aâ†”fpa4_a, " + res.cellFixed + " sel dikoreksi\n" +
            "4. Slot PA Bolong        : " + res.totalInserted + " baris PA ditambahkan";

  Logger.log(msg);
  if (ui) ui.alert(msg);
}

function perbaikiTukarTXA_TXB() {
  var ui = getSafeUi();
  if (ui) {
    var konf = ui.alert(
      "ðŸ”„ Perbaikan Data TX A â†” TX B Tertukar",
      "â€¢ Tukar 2 arah â†’ OTOMATIS DITUKAR BALIK utuh.\nâ€¢ Salah upload 1 arah â†’ nilai numerik diimputasi dari histori PA.\n\nLanjutkan?",
      ui.ButtonSet.YES_NO
    );
    if (konf !== ui.Button.YES) return;
  }
  var res = perbaikiTukarTXA_TXB_Core(SOURCE_ID, true);
  var msg = "ðŸ”„ Selesai!\nâ€¢ Tukar 2 arah: " + res.twoWaySwapped + " pasang\nâ€¢ Salah TX 1 arah: " + res.oneWayFixed + " baris";
  if (ui) ui.alert(msg);
}

function perbaikiTukarTXA_TXB_Core(spreadsheetId, imputeOneWay) {
  var ss = SpreadsheetApp.openById(spreadsheetId);
  var sheetA = ss.getSheetByName(SHEET_TX_A);
  var sheetB = ss.getSheetByName(SHEET_TX_B);
  if (!sheetA || !sheetB) return { twoWaySwapped: 0, oneWayFixed: 0 };

  var timeZone = ss.getSpreadsheetTimeZone();
  var rangeA = sheetA.getDataRange();
  var rangeB = sheetB.getDataRange();
  var valA = rangeA.getValues();
  var valB = rangeB.getValues();
  var bgA  = rangeA.getBackgrounds();
  var bgB  = rangeB.getBackgrounds();

  var res = jalankanEngineTukarTX(valA, valB, bgA, bgB, timeZone, imputeOneWay);

  if (res.twoWaySwapped > 0 || res.oneWayFixed > 0) {
    rangeA.setValues(valA);
    rangeB.setValues(valB);
    rangeA.setBackgrounds(bgA);
    rangeB.setBackgrounds(bgB);
  }
  return res;
}

function jalankanEngineTukarTX(valA, valB, bgA, bgB, timeZone, imputeOneWay) {
  if (valA.length <= 1 || valB.length <= 1) return { twoWaySwapped: 0, oneWayFixed: 0 };
  var mapA = getPaColumnMap(valA[0]);
  var mapB = getPaColumnMap(valB[0]);
  if (mapA.op_w === -1 || mapB.op_w === -1) return { twoWaySwapped: 0, oneWayFixed: 0 };

  var swapFields = [
    "image_name", "drive_file_id", "drive_url", "monitor_status", "db_value",
    "op_w", "rp_w", "temp_c", "dg_v", "dpa1_a", "dpa2_a",
    "fpa1_a", "fpa2_a", "fpa3_a", "fpa4_a", "fpa5_a", "fpa6_a", "fpa7_a", "fpa8_a",
    "raw_text", "parse_status"
  ];

  var idxA = {};
  for (var i = 1; i < valA.length; i++) {
    var kA = buatKunciSlotPA(valA[i], mapA, timeZone);
    if (kA && idxA[kA] === undefined) idxA[kA] = i;
  }
  var idxB = {};
  for (var j = 1; j < valB.length; j++) {
    var kB = buatKunciSlotPA(valB[j], mapB, timeZone);
    if (kB && idxB[kB] === undefined) idxB[kB] = j;
  }

  var twoWaySwapped = 0, oneWayRowsA = [], oneWayRowsB = [];
  var allKeys = {};
  for (var ka in idxA) allKeys[ka] = true;
  for (var kb in idxB) allKeys[kb] = true;

  for (var key in allKeys) {
    var rA = idxA[key], rB = idxB[key];
    var opA = (rA !== undefined) ? parseNumStrict(valA[rA][mapA.op_w]) : null;
    var opB = (rB !== undefined) ? parseNumStrict(valB[rB][mapB.op_w]) : null;
    var aLooksLikeB = (opA !== null && opA < 940);
    var bLooksLikeA = (opB !== null && opB > 950);

    if (aLooksLikeB && bLooksLikeA && rA !== undefined && rB !== undefined) {
      for (var f = 0; f < swapFields.length; f++) {
        var fn = swapFields[f];
        var cA = mapA[fn], cB = mapB[fn];
        if (cA !== -1 && cB !== -1) {
          var tmp = valA[rA][cA];
          valA[rA][cA] = valB[rB][cB];
          valB[rB][cB] = tmp;
        }
      }
      warnaiKolomNumerik(bgA, rA, mapA, PA_NUM_FIELDS, WARNA_TXSWAP);
      warnaiKolomNumerik(bgB, rB, mapB, PA_NUM_FIELDS, WARNA_TXSWAP);
      twoWaySwapped++;
    } else if (aLooksLikeB && rA !== undefined) {
      oneWayRowsA.push(rA);
    } else if (bLooksLikeA && rB !== undefined) {
      oneWayRowsB.push(rB);
    }
  }

  var oneWayFixed = 0;
  if (imputeOneWay) {
    oneWayFixed += imputasiBarisSalahTX(valA, bgA, mapA, oneWayRowsA, PA_NUM_FIELDS, "TX A");
    oneWayFixed += imputasiBarisSalahTX(valB, bgB, mapB, oneWayRowsB, PA_NUM_FIELDS, "TX B");
  }
  return { twoWaySwapped: twoWaySwapped, oneWayFixed: oneWayFixed };
}

function imputasiBarisSalahTX(values, bgs, colMap, badRowIndices, numFields, txLabel) {
  if (badRowIndices.length === 0) return 0;
  var badSet = {};
  for (var i = 0; i < badRowIndices.length; i++) badSet[badRowIndices[i]] = true;

  var byPa = {};
  for (var r = 1; r < values.length; r++) {
    var pa = String(values[r][colMap.pa_id] || "").trim().toUpperCase();
    if (!pa) continue;
    if (!byPa[pa]) byPa[pa] = [];
    var op = parseNumStrict(values[r][colMap.op_w]);
    var validOp = (txLabel === "TX A") ? (op !== null && op >= 940 && op <= 1070) : (op !== null && op >= 820 && op <= 950);
    byPa[pa].push({ row: r, isGood: (!badSet[r] && validOp) });
  }

  var fixed = 0;
  for (var paKey in byPa) {
    var list = byPa[paKey];
    for (var idx = 0; idx < list.length; idx++) {
      var rTarget = list[idx].row;
      if (!badSet[rTarget]) continue;
      var prevRow = -1, nextRow = -1;
      for (var p = idx - 1; p >= 0; p--) { if (list[p].isGood) { prevRow = list[p].row; break; } }
      for (var n = idx + 1; n < list.length; n++) { if (list[n].isGood) { nextRow = list[n].row; break; } }

      for (var f = 0; f < numFields.length; f++) {
        var fn = numFields[f], ci = colMap[fn];
        if (ci === -1) continue;
        var vPrev = (prevRow !== -1) ? parseNumStrict(values[prevRow][ci]) : null;
        var vNext = (nextRow !== -1) ? parseNumStrict(values[nextRow][ci]) : null;
        var pred = (vPrev !== null && vNext !== null) ? (vPrev + vNext) / 2 : (vPrev !== null ? vPrev : vNext);
        if (pred !== null) {
          values[rTarget][ci] = formatAngkaPA(fn, pred);
          bgs[rTarget][ci] = WARNA_TXSWAP;
        }
      }
      if (colMap.parse_status !== -1) values[rTarget][colMap.parse_status] = "fixed_wrong_tx";
      fixed++;
    }
  }
  return fixed;
}

function processImputationWithoutPAPrediction() {
  var ui = getSafeUi();
  var res = perbaikiAnomaliOCR_Core(SOURCE_ID);
  if (ui) {
    ui.alert("ðŸ› ï¸ Selesai!\nâ€¢ Geser kolom: " + res.shiftFixed + "\nâ€¢ Tukar dpa2â†”fpa4: " + res.swapD2F4Fixed + "\nâ€¢ Sel dikoreksi: " + res.cellFixed);
  }
}

function perbaikiAnomaliOCR_Core(spreadsheetId) {
  var ss = SpreadsheetApp.openById(spreadsheetId);
  var targetNames = [SHEET_TX_A, SHEET_TX_B];
  var totals = { shiftFixed: 0, swapD2F4Fixed: 0, cellFixed: 0 };

  for (var s = 0; s < targetNames.length; s++) {
    var sheet = ss.getSheetByName(targetNames[s]);
    if (!sheet) continue;
    var range = sheet.getDataRange();
    var values = range.getValues();
    if (values.length <= 1) continue;
    var bgs = range.getBackgrounds();

    var txLabel = (targetNames[s] === SHEET_TX_A) ? "TX A" : "TX B";
    var res = jalankanEnginePerbaikanOCR(values, bgs, txLabel);

    if (res.shiftFixed > 0 || res.swapD2F4Fixed > 0 || res.cellFixed > 0) {
      range.setValues(values);
      range.setBackgrounds(bgs);
    }
    totals.shiftFixed    += res.shiftFixed;
    totals.swapD2F4Fixed += res.swapD2F4Fixed;
    totals.cellFixed     += res.cellFixed;
  }
  return totals;
}

function jalankanEnginePerbaikanOCR(values, bgs, txLabel) {
  var numRows = values.length;
  if (numRows <= 1) return { shiftFixed: 0, swapD2F4Fixed: 0, cellFixed: 0 };

  var m = getPaColumnMap(values[0]);
  if (m.pa_id === -1 || m.op_w === -1) return { shiftFixed: 0, swapD2F4Fixed: 0, cellFixed: 0 };

  var fpaKeys = ["fpa1_a", "fpa2_a", "fpa3_a", "fpa4_a", "fpa5_a", "fpa6_a", "fpa7_a", "fpa8_a"];
  var shiftFixed = 0, swapD2F4Fixed = 0, cellFixed = 0;

  for (var r = 1; r < numRows; r++) {
    var d1 = m.dpa1_a !== -1 ? parseNumStrict(values[r][m.dpa1_a]) : null;
    var d2 = m.dpa2_a !== -1 ? parseNumStrict(values[r][m.dpa2_a]) : null;
    var f1 = m.fpa1_a !== -1 ? parseNumStrict(values[r][m.fpa1_a]) : null;
    var f4 = m.fpa4_a !== -1 ? parseNumStrict(values[r][m.fpa4_a]) : null;

    if (d1 !== null && d1 >= 30 && d1 <= 45 && d2 !== null && d2 >= 0.2 && d2 <= 1.5 && f1 !== null && f1 >= 3.5 && f1 <= 6.5) {
      if (m.dg_v !== -1) values[r][m.dg_v] = d1;
      values[r][m.dpa1_a] = d2;
      values[r][m.dpa2_a] = f1;
      for (var k = 0; k < 7; k++) {
        var cCur = m[fpaKeys[k]], cNxt = m[fpaKeys[k + 1]];
        if (cCur !== -1 && cNxt !== -1) {
          values[r][cCur] = values[r][cNxt];
          bgs[r][cCur] = WARNA_FIXED;
        }
      }
      if (m.fpa8_a !== -1) values[r][m.fpa8_a] = "";
      if (m.dg_v !== -1) bgs[r][m.dg_v] = WARNA_FIXED;
      bgs[r][m.dpa1_a] = WARNA_FIXED;
      bgs[r][m.dpa2_a] = WARNA_FIXED;
      shiftFixed++;
      d2 = parseNumStrict(values[r][m.dpa2_a]);
      f4 = m.fpa4_a !== -1 ? parseNumStrict(values[r][m.fpa4_a]) : null;
    }

    if (d2 !== null && f4 !== null && d2 > 6.5 && d2 <= 12.5 && f4 >= 3.5 && f4 <= 6.5) {
      values[r][m.dpa2_a] = f4;
      values[r][m.fpa4_a] = d2;
      bgs[r][m.dpa2_a] = WARNA_FIXED;
      bgs[r][m.fpa4_a] = WARNA_FIXED;
      swapD2F4Fixed++;
    }

    for (var fi = 0; fi < fpaKeys.length; fi++) {
      var ci = m[fpaKeys[fi]];
      if (ci === -1) continue;
      var fv = parseNumStrict(values[r][ci]);
      if (fv === null) continue;
      if (fv >= 75 && fv <= 120) {
        values[r][ci] = Math.round((fv / 10) * 10) / 10;
        bgs[r][ci] = WARNA_FIXED;
        cellFixed++;
      } else if (fv >= 17.5 && fv <= 21.5) {
        values[r][ci] = Math.round((fv - 10) * 10) / 10;
        bgs[r][ci] = WARNA_FIXED;
        cellFixed++;
      }
    }
  }

  var paHistoryMap = {};
  for (var r2 = 1; r2 < numRows; r2++) {
    var paName = String(values[r2][m.pa_id] || "").trim().toUpperCase();
    if (!paName) continue;
    if (!paHistoryMap[paName]) paHistoryMap[paName] = {};
    for (var f = 0; f < PA_NUM_FIELDS.length; f++) {
      var fn = PA_NUM_FIELDS[f], colIdx = m[fn];
      if (colIdx === -1) continue;
      if (!paHistoryMap[paName][fn]) paHistoryMap[paName][fn] = [];
      var rawVal = values[r2][colIdx];
      var numVal = parseNumStrict(rawVal);
      var valid = (!isEmptyOrUnreadable(rawVal) && numVal !== null && isValidPAMeasurement(fn, numVal, txLabel));
      paHistoryMap[paName][fn].push({ rowIndex: r2, value: numVal, isValid: valid });
    }
  }

  for (var paKey in paHistoryMap) {
    for (var f2 = 0; f2 < PA_NUM_FIELDS.length; f2++) {
      var fieldName = PA_NUM_FIELDS[f2], colIdx2 = m[fieldName];
      if (colIdx2 === -1) continue;
      var records = paHistoryMap[paKey][fieldName];
      if (!records) continue;
      for (var i = 0; i < records.length; i++) {
        if (!records[i].isValid) {
          var targetRow = records[i].rowIndex;
          var prevVals = [];
          for (var p = i - 1; p >= 0; p--) {
            if (records[p].isValid) { prevVals.push(records[p].value); if (prevVals.length >= 3) break; }
          }
          var nextVal = null;
          for (var n = i + 1; n < records.length; n++) {
            if (records[n].isValid) { nextVal = records[n].value; break; }
          }
          var pred = null;
          if (prevVals.length > 0 && nextVal !== null) pred = (prevVals[0] + nextVal) / 2;
          else if (prevVals.length > 0) {
            var sum = 0;
            for (var k2 = 0; k2 < prevVals.length; k2++) sum += prevVals[k2];
            pred = sum / prevVals.length;
          } else if (nextVal !== null) pred = nextVal;

          if (pred !== null) {
            var formatted = formatAngkaPA(fieldName, pred);
            values[targetRow][colIdx2] = formatted;
            bgs[targetRow][colIdx2] = WARNA_FIXED;
            records[i].value = formatted;
            records[i].isValid = true;
            cellFixed++;
          }
        }
      }
    }
  }

  return { shiftFixed: shiftFixed, swapD2F4Fixed: swapD2F4Fixed, cellFixed: cellFixed };
}

function isValidPAMeasurement(fieldName, val, txLabel) {
  if (fieldName === "db_value") return val >= 48.5 && val <= 50.5;
  if (fieldName === "op_w")     return txLabel === "TX A" ? (val >= 940 && val <= 1070) : (val >= 820 && val <= 950);
  if (fieldName === "rp_w")     return val >= 0 && val <= 50;
  if (fieldName === "temp_c")   return val >= 25 && val <= 55;
  if (fieldName === "dg_v")     return val >= 37.0 && val <= 41.0;
  if (fieldName === "dpa1_a")   return val >= 0.3 && val <= 1.2;
  if (fieldName === "dpa2_a")   return val >= 3.5 && val <= 6.0;
  if (fieldName.indexOf("fpa") === 0) return val >= 7.5 && val <= 12.0;
  return true;
}

function formatAngkaPA(fieldName, val) {
  var num = Number(val);
  if (fieldName === "op_w" || fieldName === "rp_w" || fieldName === "temp_c") return Math.round(num);
  if (fieldName === "db_value") return Math.round(num * 100) / 100;
  return Math.round(num * 10) / 10;
}

function lengkapiSlotPATidakLengkap() {
  var ui = getSafeUi();
  var res = lengkapiSlotPATidakLengkap_Core(SOURCE_ID);
  var msg = res.totalInserted > 0
    ? "ðŸ§© Selesai!\nâ€¢ Ditambahkan: " + res.totalInserted + " baris\n" + res.details.join("\n")
    : "INFO: Semua slot di OCR_TX_A & OCR_TX_B sudah lengkap 10 PA.";
  if (ui) ui.alert(msg);
}

function lengkapiSlotPATidakLengkap_Core(spreadsheetId) {
  var ss = SpreadsheetApp.openById(spreadsheetId);
  var timeZone = ss.getSpreadsheetTimeZone();
  var targetNames = [SHEET_TX_A, SHEET_TX_B];
  var totalInserted = 0, details = [];

  for (var s = 0; s < targetNames.length; s++) {
    var sheet = ss.getSheetByName(targetNames[s]);
    if (!sheet) continue;
    var range = sheet.getDataRange();
    var values = range.getValues();
    if (values.length <= 1) continue;
    var bgs = range.getBackgrounds();

    var txLabel = (targetNames[s] === SHEET_TX_A) ? "TX A" : "TX B";
    var res = jalankanEngineLengkapiSlot(values, bgs, timeZone, txLabel);

    if (res.insertedCount > 0) {
      if (sheet.getMaxRows() < res.newValues.length) {
        sheet.insertRowsAfter(sheet.getMaxRows(), res.newValues.length - sheet.getMaxRows());
      }
      sheet.clearContents();
      var newRange = sheet.getRange(1, 1, res.newValues.length, res.newValues[0].length);
      newRange.setValues(res.newValues);
      newRange.setBackgrounds(res.newBgs);
      totalInserted += res.insertedCount;
      details.push("â€¢ " + targetNames[s] + ": +" + res.insertedCount + " baris (" + res.slotsFixed.join(", ") + ")");
    }
  }
  return { totalInserted: totalInserted, details: details };
}

function jalankanEngineLengkapiSlot(values, bgs, timeZone, txLabel) {
  var m = getPaColumnMap(values[0]);
  if (m.submitted_at === -1 || m.pa_id === -1 || m.jam_laporan === -1) {
    return { insertedCount: 0, slotsFixed: [], newValues: values, newBgs: bgs };
  }

  var numCols = values[0].length;
  var slotMap = {}, paRows = {};
  for (var r = 1; r < values.length; r++) {
    var dStr = formatTanggalSaja(values[r][m.submitted_at], timeZone);
    var jStr = formatNilaiJam(values[r][m.jam_laporan], timeZone);
    var pa   = String(values[r][m.pa_id] || "").trim().toUpperCase();
    if (!dStr || !jStr || !pa) continue;

    var skey = dStr + "|" + jStr;
    if (!slotMap[skey]) slotMap[skey] = { pas: {}, lastRow: r, templateRow: values[r], dateStr: dStr, jamStr: values[r][m.jam_laporan] };
    slotMap[skey].pas[pa] = true;
    slotMap[skey].lastRow = r;
    if (!paRows[pa]) paRows[pa] = [];
    paRows[pa].push(r);
  }

  var insertsAfterRow = {}, insertedCount = 0, slotsFixed = [];
  for (var sk in slotMap) {
    var slot = slotMap[sk];
    var missing = [];
    for (var p = 0; p < VALID_PAS.length; p++) {
      if (!slot.pas[VALID_PAS[p]]) missing.push(VALID_PAS[p]);
    }
    if (missing.length === 0) continue;

    slotsFixed.push(slot.dateStr + " " + slot.jamStr + " [" + missing.join(",") + "]");
    if (!insertsAfterRow[slot.lastRow]) insertsAfterRow[slot.lastRow] = [];

    for (var mi = 0; mi < missing.length; mi++) {
      var missPa = missing[mi];
      var newRow = new Array(numCols);
      for (var c = 0; c < numCols; c++) newRow[c] = "";

      newRow[m.submitted_at] = slot.templateRow[m.submitted_at];
      if (m.response_id !== -1)    newRow[m.response_id]    = slot.templateRow[m.response_id];
      if (m.batch_id !== -1)       newRow[m.batch_id]       = slot.templateRow[m.batch_id];
      if (m.form_title !== -1)     newRow[m.form_title]     = slot.templateRow[m.form_title];
      if (m.monitor_status !== -1) newRow[m.monitor_status] = "MON";
      newRow[m.pa_id] = missPa;
      if (m.tx !== -1)             newRow[m.tx]             = txLabel;
      newRow[m.jam_laporan]        = slot.templateRow[m.jam_laporan];
      if (m.jam_submit !== -1)     newRow[m.jam_submit]     = slot.templateRow[m.jam_submit];
      if (m.parse_status !== -1)   newRow[m.parse_status]   = "imputed_missing_pa";
      if (m.raw_text !== -1)       newRow[m.raw_text]       = '{"imputed":"missing_pa_slot"}';
      if (m.unique_id !== -1)      newRow[m.unique_id]      = "IMPUTED_" + slot.dateStr + "_" + slot.jamStr + "_" + txLabel + "_" + missPa;

      var rowsOfPa = paRows[missPa] || [];
      var prevR = -1, nextR = -1;
      for (var q = 0; q < rowsOfPa.length; q++) {
        if (rowsOfPa[q] < slot.lastRow) prevR = rowsOfPa[q];
        else if (rowsOfPa[q] > slot.lastRow && nextR === -1) { nextR = rowsOfPa[q]; break; }
      }

      for (var f = 0; f < PA_NUM_FIELDS.length; f++) {
        var fn = PA_NUM_FIELDS[f], ci = m[fn];
        if (ci === -1) continue;
        var vp = (prevR !== -1) ? parseNumStrict(values[prevR][ci]) : null;
        var vn = (nextR !== -1) ? parseNumStrict(values[nextR][ci]) : null;
        if (vp !== null && !isValidPAMeasurement(fn, vp, txLabel)) vp = null;
        if (vn !== null && !isValidPAMeasurement(fn, vn, txLabel)) vn = null;
        var pred = (vp !== null && vn !== null) ? (vp + vn) / 2 : (vp !== null ? vp : vn);
        if (pred !== null) newRow[ci] = formatAngkaPA(fn, pred);
      }

      insertsAfterRow[slot.lastRow].push(newRow);
      insertedCount++;
    }
  }

  if (insertedCount === 0) return { insertedCount: 0, slotsFixed: [], newValues: values, newBgs: bgs };

  var newValues = [values[0]], newBgs = [bgs[0]];
  for (var r2 = 1; r2 < values.length; r2++) {
    newValues.push(values[r2]);
    newBgs.push(bgs[r2]);
    if (insertsAfterRow[r2]) {
      for (var k = 0; k < insertsAfterRow[r2].length; k++) {
        newValues.push(insertsAfterRow[r2][k]);
        var bgRow = new Array(numCols);
        for (var c2 = 0; c2 < numCols; c2++) bgRow[c2] = WARNA_MISSING;
        newBgs.push(bgRow);
      }
    }
  }
  return { insertedCount: insertedCount, slotsFixed: slotsFixed, newValues: newValues, newBgs: newBgs };
}

function bersihkanWarnaPenanda() {
  var ui = getSafeUi();
  var ss = SpreadsheetApp.openById(SOURCE_ID);
  var names = [SHEET_TX_A, SHEET_TX_B], cleared = 0;
  for (var s = 0; s < names.length; s++) {
    var sheet = ss.getSheetByName(names[s]);
    if (!sheet) continue;
    var range = sheet.getDataRange(), bgs = range.getBackgrounds(), changed = false;
    for (var r = 1; r < bgs.length; r++) {
      for (var c = 0; c < bgs[0].length; c++) {
        var bg = String(bgs[r][c] || "").toLowerCase();
        if (bg === WARNA_DOUBLE || bg === WARNA_FIXED || bg === WARNA_TXSWAP || bg === WARNA_MISSING) {
          bgs[r][c] = null; cleared++; changed = true;
        }
      }
    }
    if (changed) range.setBackgrounds(bgs);
  }
  if (ui) ui.alert("ðŸ§¹ Selesai membersihkan " + cleared + " sel warna penanda.");
}

function backupOtomatis2BulanLalu() {
  var ui = getSafeUi();
  var now = new Date();
  var targetDate = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  var targetMonth = targetDate.getMonth() + 1, targetYear = targetDate.getFullYear();
  var totalDaysInTargetMonth = new Date(targetYear, targetMonth, 0).getDate();

  var sourceSS = SpreadsheetApp.openById(SOURCE_ID);
  var sheets = sourceSS.getSheets(), minDateFound = null, maxDateFound = null;

  for (var s = 0; s < sheets.length; s++) {
    var data = sheets[s].getDataRange().getValues();
    if (data.length <= 1) continue;
    for (var i = 1; i < data.length; i++) {
      var rowDate = parseTanggal(data[i][0]);
      if (rowDate && !isNaN(rowDate.getTime()) && (rowDate.getMonth() + 1) === targetMonth && rowDate.getFullYear() === targetYear) {
        var day = rowDate.getDate();
        if (minDateFound === null || day < minDateFound) minDateFound = day;
        if (maxDateFound === null || day > maxDateFound) maxDateFound = day;
      }
    }
  }

  if (!(minDateFound === 1 && maxDateFound === totalDaysInTargetMonth)) {
    var msgWait = "PENDING BACKUP: Data bulan " + targetMonth + "/" + targetYear + " belum lengkap 1 bulan penuh.";
    Logger.log(msgWait);
    if (ui) ui.alert(msgWait);
    return;
  }

  processBackupEngine(function(rowDate) {
    var rm = rowDate.getMonth() + 1, ry = rowDate.getFullYear();
    return ry < targetYear || (ry === targetYear && rm <= targetMonth);
  }, "OTOMATIS (Bulan " + targetMonth + "/" + targetYear + ")");
}

function backupManualSesuaiBulan() {
  var ui = getSafeUi();
  if (!ui) return;
  var resBln = ui.prompt('Backup Per Bulan', 'Masukkan Bulan (1-12):', ui.ButtonSet.OK_CANCEL);
  if (resBln.getSelectedButton() !== ui.Button.OK) return;
  var resThn = ui.prompt('Backup Per Bulan', 'Masukkan Tahun (contoh: 2026):', ui.ButtonSet.OK_CANCEL);
  if (resThn.getSelectedButton() !== ui.Button.OK) return;
  var bln = parseInt(resBln.getResponseText().trim(), 10), thn = parseInt(resThn.getResponseText().trim(), 10);
  if (isNaN(bln) || isNaN(thn) || bln < 1 || bln > 12) { ui.alert('Error: Input tidak valid!'); return; }
  processBackupEngine(function(d) { return ((d.getMonth() + 1) === bln) && (d.getFullYear() === thn); }, "MANUAL (" + bln + "/" + thn + ")");
}

function backupManualSesuaiTanggal() {
  var ui = getSafeUi();
  if (!ui) return;
  var resTgl = ui.prompt('Backup Per Tanggal', 'Masukkan Tanggal (1-31):', ui.ButtonSet.OK_CANCEL);
  if (resTgl.getSelectedButton() !== ui.Button.OK) return;
  var resBln = ui.prompt('Backup Per Tanggal', 'Masukkan Bulan (1-12):', ui.ButtonSet.OK_CANCEL);
  if (resBln.getSelectedButton() !== ui.Button.OK) return;
  var resThn = ui.prompt('Backup Per Tanggal', 'Masukkan Tahun (contoh: 2026):', ui.ButtonSet.OK_CANCEL);
  if (resThn.getSelectedButton() !== ui.Button.OK) return;
  var tgl = parseInt(resTgl.getResponseText().trim(), 10), bln = parseInt(resBln.getResponseText().trim(), 10), thn = parseInt(resThn.getResponseText().trim(), 10);
  if (isNaN(tgl) || isNaN(bln) || isNaN(thn)) { ui.alert('Error: Input tidak valid!'); return; }
  processBackupEngine(function(d) { return d.getDate() === tgl && (d.getMonth() + 1) === bln && d.getFullYear() === thn; }, "MANUAL (" + tgl + "/" + bln + "/" + thn + ")");
}

function processBackupEngine(filterCondition, logLabel) {
  var ui = getSafeUi();
  var sourceSS = SpreadsheetApp.openById(SOURCE_ID);
  var targetSS = SpreadsheetApp.openById(TARGET_ID);
  var sheets = sourceSS.getSheets(), totalMoved = 0;

  for (var s = 0; s < sheets.length; s++) {
    var sourceSheet = sheets[s], targetSheet = targetSS.getSheetByName(sourceSheet.getName());
    if (!targetSheet) continue;
    var data = sourceSheet.getDataRange().getValues();
    if (data.length <= 1) continue;
    var rowsToBackup = [], rowsToKeep = [data[0]];
    for (var i = 1; i < data.length; i++) {
      var rowDate = parseTanggal(data[i][0]);
      if (rowDate && !isNaN(rowDate.getTime()) && filterCondition(rowDate)) rowsToBackup.push(data[i]);
      else rowsToKeep.push(data[i]);
    }
    if (rowsToBackup.length > 0) {
      targetSheet.getRange(targetSheet.getLastRow() + 1, 1, rowsToBackup.length, rowsToBackup[0].length).setValues(rowsToBackup);
      tulisUlangSheet(sourceSheet, data.length, rowsToKeep);
      totalMoved += rowsToBackup.length;
    }
  }
  var pesan = totalMoved > 0 ? "BERHASIL [" + logLabel + "]: Memindahkan " + totalMoved + " baris ke Backup." : "INFO [" + logLabel + "]: Tidak ada data yang cocok.";
  if (ui) ui.alert(pesan);
}

function tandaiDataDoubleMaster() { prosesDataDouble(SOURCE_ID, "MASTER", false); }
function tandaiDataDoubleBackup() { prosesDataDouble(TARGET_ID, "BACKUP", false); }
function hapusDataDoubleMaster() { if (konfirmasiHapus("MASTER")) prosesDataDouble(SOURCE_ID, "MASTER", true); }
function hapusDataDoubleBackup() { if (konfirmasiHapus("BACKUP")) prosesDataDouble(TARGET_ID, "BACKUP", true); }

function konfirmasiHapus(label) {
  var ui = getSafeUi();
  if (!ui) return true;
  return ui.alert('Konfirmasi Hapus Double (' + label + ')', 'Baris double akan dihapus permanen. Lanjutkan?', ui.ButtonSet.YES_NO) === ui.Button.YES;
}

function prosesDataDouble(spreadsheetId, label, modeHapus) {
  var ui = getSafeUi();
  var res = prosesDataDoubleCore(spreadsheetId, label, modeHapus);
  if (ui) ui.alert(res.pesan);
}

function prosesDataDoubleCore(spreadsheetId, label, modeHapus) {
  var ss = SpreadsheetApp.openById(spreadsheetId);
  var sheets = ss.getSheets(), timeZone = ss.getSpreadsheetTimeZone(), totalDouble = 0, detail = [];

  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s], range = sheet.getDataRange(), data = range.getValues();
    if (data.length <= 1) continue;
    var kolom = cariKolomDuplikat(data[0]);
    if (!kolom) continue;
    var det = deteksiDuplikatRows(data, kolom, timeZone), jumlah = det.barisBuang.length;

    if (modeHapus && jumlah > 0) {
      var rowsToKeep = [data[0]];
      for (var r = 1; r < data.length; r++) { if (!det.buang[r]) rowsToKeep.push(data[r]); }
      tulisUlangSheet(sheet, data.length, rowsToKeep);
    } else if (!modeHapus) {
      var backgrounds = range.getBackgrounds(), numCols = data[0].length, berubah = false;
      for (var r2 = 1; r2 < data.length; r2++) {
        for (var c = 0; c < numCols; c++) {
          var bg = String(backgrounds[r2][c]).toLowerCase();
          if (det.buang[r2] && bg !== WARNA_DOUBLE) { backgrounds[r2][c] = WARNA_DOUBLE; berubah = true; }
          else if (!det.buang[r2] && bg === WARNA_DOUBLE) { backgrounds[r2][c] = null; berubah = true; }
        }
      }
      if (berubah) range.setBackgrounds(backgrounds);
    }
    if (jumlah > 0) {
      totalDouble += jumlah;
      detail.push("â€¢ " + sheet.getName() + " (" + jumlah + ")");
    }
  }
  return { totalDouble: totalDouble, pesan: totalDouble > 0 ? "Double [" + label + "]: " + totalDouble + " baris\n" + detail.join("\n") : "INFO [" + label + "]: Tidak ada double." };
}

function deteksiDuplikatRows(data, kolom, timeZone) {
  var grup = {}, urutanKunci = [];
  for (var i = 1; i < data.length; i++) {
    var key = buatKunciDuplikat(data[i], kolom, timeZone);
    if (key === null) continue;
    if (!grup[key]) { grup[key] = []; urutanKunci.push(key); }
    grup[key].push(i);
  }
  var buang = {}, barisBuang = [];
  for (var g = 0; g < urutanKunci.length; g++) {
    var idxs = grup[urutanKunci[g]];
    if (idxs.length < 2) continue;
    var simpan = pilihBarisTerbaik(idxs, data, kolom.status);
    for (var x = 0; x < idxs.length; x++) {
      if (idxs[x] !== simpan) { buang[idxs[x]] = true; barisBuang.push(idxs[x] + 1); }
    }
  }
  barisBuang.sort(function(a, b) { return a - b; });
  return { buang: buang, barisBuang: barisBuang };
}

function pilihBarisTerbaik(idxs, data, colStatus) {
  if (colStatus !== -1) {
    for (var i = 0; i < idxs.length; i++) {
      if (String(data[idxs[i]][colStatus]).trim().toLowerCase() === "ok") return idxs[i];
    }
  }
  return idxs[0];
}

function buatTriggerBulanan() {
  var ui = getSafeUi();
  var allTriggers = ScriptApp.getProjectTriggers();
  for (var i = 0; i < allTriggers.length; i++) {
    if (allTriggers[i].getHandlerFunction() === 'backupOtomatis2BulanLalu') ScriptApp.deleteTrigger(allTriggers[i]);
  }
  ScriptApp.newTrigger('backupOtomatis2BulanLalu').timeBased().onMonthDay(2).atHour(1).create();
  if (ui) ui.alert("BERHASIL: Trigger backup bulanan aktif tiap tgl 2 pukul 01:00.");
}

function getSafeUi() { try { return SpreadsheetApp.getUi(); } catch (e) { return null; } }

function tulisUlangSheet(sheet, jumlahBarisLama, rowsToKeep) {
  sheet.clearContents();
  sheet.getRange(1, 1, rowsToKeep.length, rowsToKeep[0].length).setValues(rowsToKeep);
  var selisih = jumlahBarisLama - rowsToKeep.length;
  var numRowsToDelete = Math.min(selisih, sheet.getMaxRows() - rowsToKeep.length);
  if (numRowsToDelete > 0) sheet.deleteRows(rowsToKeep.length + 1, numRowsToDelete);
}

function warnaiKolomNumerik(bgs, rowIdx, colMap, fields, color) {
  for (var i = 0; i < fields.length; i++) {
    var ci = colMap[fields[i]];
    if (ci !== -1) bgs[rowIdx][ci] = color;
  }
}

function parseNumStrict(val) {
  if (val === null || val === undefined || val === "") return null;
  if (typeof val === "number") return isNaN(val) ? null : val;
  var s = String(val).trim();
  if (!s || isEmptyOrUnreadable(s)) return null;
  if (s.indexOf(",") !== -1 && s.indexOf(".") === -1) s = s.replace(",", ".");
  var n = Number(s);
  return isNaN(n) ? null : n;
}

function isEmptyOrUnreadable(value) {
  if (value === null || value === undefined || value === "") return true;
  var s = String(value).trim().toLowerCase();
  return ["#n/a", "#value!", "#ref!", "#name?", "#num!", "#null!", "#error!", "tidak terbaca", "unreadable", "null", "undefined", "-"].indexOf(s) !== -1;
}

function getPaColumnMap(headerRow) {
  var h = headerRow.map(function(x) { return String(x || "").trim().toLowerCase(); });
  var names = [
    "submitted_at", "response_id", "batch_id", "form_title", "image_index", "image_name",
    "drive_file_id", "drive_url", "monitor_status", "db_value", "pa_id", "op_w", "rp_w",
    "temp_c", "dg_v", "dpa1_a", "dpa2_a", "fpa1_a", "fpa2_a", "fpa3_a", "fpa4_a",
    "fpa5_a", "fpa6_a", "fpa7_a", "fpa8_a", "raw_text", "parse_status", "tx",
    "jam_laporan", "jam_submit", "unique_id"
  ];
  var out = {};
  for (var i = 0; i < names.length; i++) out[names[i]] = h.indexOf(names[i]);
  return out;
}

function buatKunciSlotPA(row, colMap, timeZone) {
  var dStr = formatTanggalSaja(row[colMap.submitted_at], timeZone);
  var jStr = formatNilaiJam(row[colMap.jam_laporan], timeZone);
  var pa   = String(row[colMap.pa_id] || "").trim().toUpperCase();
  if (!dStr || !jStr || !pa) return null;
  return dStr + " | " + jStr + " | " + pa;
}

function parseTanggal(val) {
  if (!val) return null;
  if (val instanceof Date) return val;
  if (typeof val === 'string') {
    var str = val.trim(), datePart = str.split(' ')[0];
    var sep = datePart.indexOf('/') !== -1 ? '/' : (datePart.indexOf('-') !== -1 ? '-' : null);
    if (sep) {
      var dParts = datePart.split(sep);
      if (dParts.length === 3) {
        var p1 = parseInt(dParts[0], 10), p2 = parseInt(dParts[1], 10), p3 = parseInt(dParts[2], 10);
        if (p1 > 1000) return new Date(p1, p2 - 1, p3);
        return new Date(p3 < 100 ? 2000 + p3 : p3, p2 - 1, p1);
      }
    }
    var parsed = new Date(str);
    if (!isNaN(parsed.getTime())) return parsed;
  }
  return null;
}

function formatTanggalSaja(val, timeZone) {
  if (!val) return "";
  if (val instanceof Date) return Utilities.formatDate(val, timeZone, "yyyy-MM-dd");
  var str = String(val).trim(), mIso = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (mIso) return mIso[1] + "-" + ("0" + mIso[2]).slice(-2) + "-" + ("0" + mIso[3]).slice(-2);
  var d = parseTanggal(str);
  return (d && !isNaN(d.getTime())) ? d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2) : str.split(" ")[0];
}

function formatNilaiJam(val, timeZone) {
  if (val === null || val === undefined || val === "") return "";
  if (val instanceof Date) return Utilities.formatDate(val, timeZone, "HH:mm:ss");
  var str = String(val).trim(), m = str.match(/^(\d{1,2})[:.](\d{1,2})(?:[:.](\d{1,2}))?$/);
  if (m) {
    var pad = function(n) { return ("0" + parseInt(n || 0, 10)).slice(-2); };
    return pad(m[1]) + ":" + pad(m[2]) + ":" + pad(m[3]);
  }
  return str.toUpperCase();
}

function cariIndexHeader(headers, kataKunciArr) {
  for (var i = 0; i < headers.length; i++) {
    var h = String(headers[i]).toLowerCase().trim();
    for (var k = 0; k < kataKunciArr.length; k++) if (h === kataKunciArr[k]) return i;
  }
  return -1;
}

function cariKolomDuplikat(headers) {
  var cS = cariIndexHeader(headers, ["submitted_at", "submitted at", "submitted", "timestamp"]);
  var cP = cariIndexHeader(headers, ["pa_id", "pa id", "paid", "pa"]);
  var cJ = cariIndexHeader(headers, ["jam_laporan", "jam laporan", "jamlaporan"]);
  var cSt = cariIndexHeader(headers, ["parse_status", "parse status", "status_parse"]);
  if (cS === -1 || cP === -1 || cJ === -1) return null;
  return { submitted: cS, paId: cP, jam: cJ, status: cSt };
}

function buatKunciDuplikat(row, kolom, timeZone) {
  var rawPa = row[kolom.paId], dStr = formatTanggalSaja(row[kolom.submitted], timeZone);
  var pStr = (rawPa === null || rawPa === undefined) ? "" : String(rawPa).trim().toUpperCase();
  var jStr = formatNilaiJam(row[kolom.jam], timeZone);
  return (!dStr && !pStr && !jStr) ? null : dStr + " | " + pStr + " | " + jStr;
}
