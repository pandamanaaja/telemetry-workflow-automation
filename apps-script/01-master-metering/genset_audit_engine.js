/**
 * ============================================================================
 * SISTEM AUDIT & AUTO-CORRECTION GENSET Site A (APPS SCRIPT + N8N BRIDGE)
 * Target: Form Responses 1 | Baseline: Rekap 2023, Rekap 2024, Rekap 2025
 * ============================================================================
 */

const CONFIG = {
  SECRET: 'YOUR_SECRET_TOKEN',
  TARGET_SHEET: 'Form Responses 1',
  AUDIT_LOG_SHEET: 'AUDIT_LOG',
  REKAP_TABS: ['Rekap 2023', 'Rekap 2024', 'Rekap 2025'],
  // Pastikan sesuai Production Webhook URL di node Webhook n8n Anda
  N8N_WEBHOOK_URL: 'https://your-n8n-host.example.com/webhook/genset-audit',
  // Set false agar audit real-time dikendalikan penuh oleh n8n AI + Telegram
  ENABLE_ON_EDIT_AUTOFIX: false
};

// 1. MENU TOOLBAR GOOGLE SHEETS
function onOpen() {
  try {
    SpreadsheetApp.getUi().createMenu('âš™ï¸ Maintenance Genset')
      .addItem('â–¶ï¸ 1. Perbaiki Sheet Aktif (Manual)', 'perbaikiSheetAktif')
      .addItem('ðŸŒ 2. Perbaiki SEMUA TAB Sekaligus', 'perbaikiSemuaTab')
      .addSeparator()
      .addItem('ðŸš€ 3. Kirim Audit Baris Terbaru ke n8n', 'kirimTriggerAuditManual')
      .addToUi();
  } catch (e) {
    Logger.log('onOpen Error: ' + e);
  }
}

// 2. TRIGGER OTOMATIS SAAT GOOGLE FORM DISUBMIT -> KIRIM WEBHOOK KE N8N
// Pasang di menu Triggers Apps Script: onFormSubmit | From spreadsheet | On form submit
function onFormSubmit(e) {
  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const sheet = (e && e.range) ? e.range.getSheet() : ss.getSheetByName(CONFIG.TARGET_SHEET);
    const rowNum = (e && e.range) ? e.range.getRow() : (sheet ? sheet.getLastRow() : 0);

    const payload = {
      source: 'apps_script_form_submit',
      sheet_name: sheet ? sheet.getName() : CONFIG.TARGET_SHEET,
      row_number: rowNum,
      triggered_at: new Date().toISOString()
    };

    UrlFetchApp.fetch(CONFIG.N8N_WEBHOOK_URL, {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify(payload),
      muteHttpExceptions: true
    });
  } catch (err) {
    Logger.log('onFormSubmit Webhook Error: ' + err);
  }
}

function kirimTriggerAuditManual() {
  onFormSubmit(null);
  try {
    SpreadsheetApp.getUi().alert('ðŸš€ Trigger audit baris terbaru sudah dikirim ke n8n!');
  } catch (e) {}
}

// 3. WEB APP API: doGet (Baseline Rekap 2023-2025 & Read-Only Tool AI Agent)
function doGet(e) {
  try {
    const params = (e && e.parameter) ? e.parameter : {};
    if (params.secret !== CONFIG.SECRET) {
      return jsonOut({ ok: false, error: 'Unauthorized secret' });
    }

    const action = String(params.action || '').toLowerCase();
    const ss = SpreadsheetApp.getActiveSpreadsheet();

    if (action === 'baseline') {
      return jsonOut(buildBaselineResponse_(ss));
    }

    if (action === 'read_master') {
      const sheetName = params.sheet || CONFIG.TARGET_SHEET;
      const sh = ss.getSheetByName(sheetName);
      if (!sh) return jsonOut({ ok: false, error: 'Sheet tidak ditemukan: ' + sheetName });

      const lastRow = sh.getLastRow();
      const lastCol = sh.getLastColumn();
      const start = Math.max(2, parseInt(params.start || '2', 10));
      const limit = Math.min(50, Math.max(1, parseInt(params.limit || '20', 10)));
      if (start > lastRow) return jsonOut({ ok: true, sheet: sheetName, rows: [] });

      const headers = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
      const numRows = Math.min(limit, lastRow - start + 1);
      const data = sh.getRange(start, 1, numRows, lastCol).getDisplayValues();

      const rows = data.map((r, idx) => {
        const obj = { row_number: start + idx };
        for (let c = 0; c < lastCol; c++) {
          const val = String(r[c] || '').trim();
          if (val !== '') {
            const colLetter = colNumToLetter_(c + 1);
            obj[colLetter + ':' + String(headers[c] || '').trim()] = val;
          }
        }
        return obj;
      });

      return jsonOut({ ok: true, sheet: sheetName, start: start, count: rows.length, rows: rows });
    }

    return jsonOut({ ok: false, error: 'Action tidak dikenali. Gunakan baseline atau read_master.' });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

// 4. WEB APP API: doPost (Apply Patch, Eskalasi & Verifikasi Manual + AUDIT_LOG)
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : '{}');
    if (body.secret !== CONFIG.SECRET) {
      return jsonOut({ ok: false, error: 'Unauthorized secret' });
    }

    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const targetName = body.target_sheet || CONFIG.TARGET_SHEET;
    const sh = ss.getSheetByName(targetName);
    if (!sh) return jsonOut({ ok: false, error: 'Target sheet tidak ditemukan: ' + targetName });

    const logSheet = getOrCreateAuditLog_(ss);
    const nowStr = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM-dd HH:mm:ss');

    const patches = Array.isArray(body.patches) ? body.patches : [];
    const escalations = Array.isArray(body.escalations) ? body.escalations : [];
    const verifications = Array.isArray(body.manual_verifications) ? body.manual_verifications : [];

    let appliedCount = 0;
    const logRows = [];

    patches.forEach(p => {
      const rowNum = Number(p.row);
      const colLetter = String(p.col || '').toUpperCase().trim();
      const colNum = letterToColNum_(colLetter);
      if (!rowNum || rowNum < 2 || !colNum) return;

      const cell = sh.getRange(rowNum, colNum);
      const oldVal = cell.getDisplayValue();
      cell.setValue(p.new_val);
      cell.setBackground('#FFF9C4');
      cell.setNote('Audit AI/Telegram (' + nowStr + '): ' + oldVal + ' -> ' + p.new_val + ' | ' + (p.reason || ''));
      appliedCount++;

      logRows.push([nowStr, targetName, 'R' + rowNum, colLetter, p.col_name || '', 'PATCH_APPLIED', oldVal, String(p.new_val), p.reason || '']);
    });

    escalations.forEach(es => {
      const rowNum = Number(es.row);
      const colLetter = String(es.col || '').toUpperCase().trim();
      const colNum = letterToColNum_(colLetter);
      if (rowNum >= 2 && colNum) sh.getRange(rowNum, colNum).setBackground('#FFCDD2');

      logRows.push([nowStr, targetName, 'R' + rowNum, colLetter, es.col_name || '', 'ESCALATED_NEED_HUMAN', String(es.current_value !== undefined ? es.current_value : ''), '-', es.reason || '']);
    });

    verifications.forEach(v => {
      const rowNum = Number(v.row);
      const colLetter = String(v.col || '').toUpperCase().trim();
      const colNum = letterToColNum_(colLetter);
      let curVal = '';
      if (rowNum >= 2 && colNum) {
        const cell = sh.getRange(rowNum, colNum);
        curVal = cell.getDisplayValue();
        cell.setBackground('#C8E6C9');
        cell.setNote('Terverifikasi Fisik (' + nowStr + '): ' + (v.note || 'SESUAI'));
      }
      logRows.push([nowStr, targetName, 'R' + rowNum, colLetter, v.col_name || '', 'VERIFIED_MANUAL', curVal, curVal, v.note || 'Sesuai lapangan']);
    });

    if (logRows.length > 0) {
      logSheet.getRange(logSheet.getLastRow() + 1, 1, logRows.length, logRows[0].length).setValues(logRows);
    }

    return jsonOut({
      ok: true,
      applied_patches: appliedCount,
      logged_escalations: escalations.length,
      logged_verifications: verifications.length
    });
  } catch (err) {
    return jsonOut({ ok: false, error: String(err) });
  }
}

// 5. HELPER BASELINE HISTORIS (Rekap 2023, 2024, 2025)
function buildBaselineResponse_(ss) {
  const statsByCat = { TEMP: [], OLI_PRESS: [], BATT_ACCU: [], RPM: [], VOLT_PHASE: [] };
  const availableTabs = [];
  const lastAnchors = [];

  CONFIG.REKAP_TABS.forEach(tabName => {
    const sh = ss.getSheetByName(tabName);
    if (!sh || sh.getLastRow() < 2) return;
    availableTabs.push(tabName);

    const lastRow = sh.getLastRow();
    const lastCol = sh.getLastColumn();
    const headers = sh.getRange(1, 1, 1, lastCol).getDisplayValues()[0];
    const values = sh.getRange(2, 1, lastRow - 1, lastCol).getValues();

    for (let r = 0; r < values.length; r++) {
      for (let c = 0; c < lastCol; c++) {
        const cat = klasifikasiHeader(headers[c]);
        if (!statsByCat[cat]) continue;
        const n = toNum_(values[r][c]);
        if (n !== null && n > 0) statsByCat[cat].push(n);
      }
    }

    const anchorStart = Math.max(0, values.length - 3);
    for (let r = anchorStart; r < values.length; r++) {
      const rowAnchor = { tab: tabName, row: r + 2, tanggal: String(values[r][2] || '') };
      for (let c = 0; c < lastCol; c++) {
        const hl = String(headers[c] || '').toLowerCase();
        if (hl.indexOf('operation hour') !== -1) {
          rowAnchor[String(headers[c]).trim()] = toNum_(values[r][c]);
        }
      }
      lastAnchors.push(rowAnchor);
    }
  });

  const backupSummary = {};
  Object.keys(statsByCat).forEach(cat => {
    const arr = statsByCat[cat];
    if (arr.length < 5) return;
    const med = calcMedian_(arr);
    const mad = calcMedian_(arr.map(x => Math.abs(x - med)));
    const sorted = arr.slice().sort((a, b) => a - b);
    backupSummary[cat] = {
      count: arr.length,
      median: round2_(med),
      mad: round2_(mad),
      p5: round2_(sorted[Math.floor(sorted.length * 0.05)]),
      p95: round2_(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))])
    };
  });

  return {
    ok: true,
    backup_tabs_available: availableTabs,
    backup_baseline: { source: availableTabs.join(', '), by_category: backupSummary },
    backup_last_anchors: lastAnchors.slice(-3)
  };
}

function getOrCreateAuditLog_(ss) {
  let sh = ss.getSheetByName(CONFIG.AUDIT_LOG_SHEET);
  if (!sh) {
    sh = ss.insertSheet(CONFIG.AUDIT_LOG_SHEET);
    sh.appendRow(['Timestamp', 'Sheet', 'Row', 'Col', 'Header', 'Action', 'Old Value', 'New Value', 'Reason']);
    sh.getRange(1, 1, 1, 9).setFontWeight('bold').setBackground('#E8EAF6');
    sh.setFrozenRows(1);
  }
  return sh;
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function colNumToLetter_(colNum) {
  let n = colNum, s = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    s = String.fromCharCode(65 + rem) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}

function letterToColNum_(colStr) {
  let n = 0;
  for (let i = 0; i < colStr.length; i++) n = n * 26 + (colStr.charCodeAt(i) - 64);
  return n;
}

function toNum_(v) {
  if (v === '' || v === null || v === undefined) return null;
  if (typeof v === 'number') return isNaN(v) ? null : v;
  const s = String(v).trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  const n = parseFloat(s);
  return isNaN(n) ? null : n;
}

function calcMedian_(arr) {
  const s = arr.slice().sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

function round2_(n) { return Math.round(n * 100) / 100; }

// 6. TRIGGER onEdit (NONAKTIF DEFAULT â€” UBAH ENABLE_ON_EDIT_AUTOFIX JIKA PERLU)
function onEdit(e) {
  if (!CONFIG.ENABLE_ON_EDIT_AUTOFIX) return;
  try {
    if (!e || !e.range) return;
    const range = e.range;
    const numRows = range.getNumRows(), numCols = range.getNumColumns();
    const startRow = range.getRow(), startCol = range.getColumn();
    if (startRow + numRows - 1 < 2) return;

    const sheet = range.getSheet();
    const values = range.getValues();
    const headerRow = sheet.getRange(1, startCol, 1, numCols).getValues()[0];

    for (let r = 0; r < numRows; r++) {
      const currentRow = startRow + r;
      if (currentRow < 2) continue;
      for (let c = 0; c < numCols; c++) {
        const currentCol = startCol + c;
        const val = values[r][c];
        if (val === '' || val === null || val === undefined) continue;

        const header = String(headerRow[c] || '').trim();
        const hl = header.toLowerCase();
        let refHour = null;

        if (hl.indexOf('hour') !== -1 || hl.indexOf('operasi') !== -1) {
          if (hl.indexOf('start') !== -1 && currentCol < sheet.getLastColumn()) {
            const nextVal = parseFloat(sheet.getRange(currentRow, currentCol + 1).getValue());
            if (!isNaN(nextVal) && nextVal >= 2000 && nextVal <= 4500) refHour = nextVal;
          } else if ((hl.indexOf('off') !== -1 || hl.indexOf('stop') !== -1) && currentCol > 1) {
            const prevVal = parseFloat(sheet.getRange(currentRow, currentCol - 1).getValue());
            if (!isNaN(prevVal) && prevVal >= 2000 && prevVal <= 4500) refHour = prevVal;
          }
          if (!refHour && currentRow > 2) {
            const aboveVal = parseFloat(sheet.getRange(currentRow - 1, currentCol).getValue());
            if (!isNaN(aboveVal) && aboveVal >= 2000 && aboveVal <= 4500) refHour = aboveVal;
          }
        }

        const fixed = koreksiNilai(header, val, refHour);
        if (fixed !== null && String(fixed) !== String(val).trim()) {
          const targetCell = sheet.getRange(currentRow, currentCol);
          targetCell.setValue(fixed);
          targetCell.setBackground('#FFF9C4');
          targetCell.setNote('Auto-Corrected: ' + val + ' -> ' + fixed);
        }
      }
    }
  } catch (err) {
    Logger.log('Error onEdit: ' + err);
  }
}

// 7. BATCH SCAN MANUAL (MENU TOOLBAR)
function perbaikiSheetAktif() {
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const total = prosesSheet(sheet);
  try {
    SpreadsheetApp.getUi().alert('âœ… Selesai Scan Sheet Aktif!\n\nSheet: ' + sheet.getName() + '\nDikoreksi: ' + total + ' sel.');
  } catch (e) {}
}

function perbaikiSemuaTab() {
  const sheets = SpreadsheetApp.getActiveSpreadsheet().getSheets();
  let totalSemua = 0, rincian = [];
  sheets.forEach(function(sh) {
    const nama = sh.getName();
    if (nama.indexOf('Form') !== -1 || nama.indexOf('Rekap') !== -1 || nama.indexOf('202') !== -1) {
      const jml = prosesSheet(sh);
      totalSemua += jml;
      rincian.push('â€¢ ' + nama + ': ' + jml + ' sel');
    }
  });
  try {
    SpreadsheetApp.getUi().alert('ðŸŒ Selesai Scan SEMUA TAB!\n\n' + rincian.join('\n') + '\n\nTotal: ' + totalSemua + ' sel dikoreksi.');
  } catch (e) {}
}

function prosesSheet(sheet) {
  const lastRow = sheet.getLastRow(), lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return 0;

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const values = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  let count = 0;

  for (let r = 0; r < values.length; r++) {
    const currentRow = r + 2;
    for (let c = 0; c < lastCol; c++) {
      const currentCol = c + 1;
      const val = values[r][c];
      if (val === '' || val === null || val === undefined) continue;

      const header = String(headers[c] || '').trim();
      const hl = header.toLowerCase();
      let refHour = null;

      if (hl.indexOf('hour') !== -1 || hl.indexOf('operasi') !== -1) {
        if (hl.indexOf('start') !== -1 && c + 1 < lastCol) {
          const nextVal = parseFloat(values[r][c + 1]);
          if (!isNaN(nextVal) && nextVal >= 2000 && nextVal <= 4500) refHour = nextVal;
        } else if ((hl.indexOf('off') !== -1 || hl.indexOf('stop') !== -1) && c > 0) {
          const prevVal = parseFloat(values[r][c - 1]);
          if (!isNaN(prevVal) && prevVal >= 2000 && prevVal <= 4500) refHour = prevVal;
        }
        if (!refHour && r > 0) {
          const aboveVal = parseFloat(values[r - 1][c]);
          if (!isNaN(aboveVal) && aboveVal >= 2000 && aboveVal <= 4500) refHour = aboveVal;
        }
      }

      const fixed = koreksiNilai(header, val, refHour);
      if (fixed !== null && String(fixed) !== String(val).trim()) {
        const cell = sheet.getRange(currentRow, currentCol);
        cell.setValue(fixed);
        cell.setBackground('#FFF9C4');
        cell.setNote('Auto-Corrected: ' + val + ' -> ' + fixed);
        values[r][c] = fixed;
        count++;
      }
    }
  }
  return count;
}

// 8. KLASIFIKASI HEADER & ENGINE PAKEM GENSET
function klasifikasiHeader(header) {
  const hl = String(header || '').toLowerCase();
  const metaKeys = ['timestamp', 'nama', 'teknisi', 'tanggal', 'jenis', 'selesai'];
  for (let i = 0; i < metaKeys.length; i++) if (hl.indexOf(metaKeys[i]) !== -1) return 'SKIP';
  if (hl.indexOf('jam') !== -1 || hl.indexOf('pencatatan') !== -1 || hl.indexOf('waktu') !== -1) return 'SKIP';
  if (hl.indexOf('level') !== -1) return 'SKIP';
  if (hl.indexOf('temp') !== -1 || hl.indexOf('suhu') !== -1) return 'TEMP';
  if (hl.indexOf('press') !== -1 || hl.indexOf('tekanan') !== -1 || (hl.indexOf('oli') !== -1 && hl.indexOf('temp') === -1 && hl.indexOf('level') === -1)) return 'OLI_PRESS';
  if (hl.indexOf('hour') !== -1 || hl.indexOf('jam operasi') !== -1 || hl.indexOf('operasi') !== -1) return 'HOUR';
  if ((hl.indexOf('batt') !== -1 || hl.indexOf('charger') !== -1 || hl.indexOf('accu') !== -1 || hl.indexOf('aki') !== -1) && hl.indexOf('level') === -1) return 'BATT_ACCU';
  if (hl.indexOf('rpm') !== -1 || hl.indexOf('putaran') !== -1) return 'RPM';
  if (hl.indexOf('tegangan') !== -1 || hl.indexOf('volt r') !== -1 || hl.indexOf('volt s') !== -1 || hl.indexOf('volt t') !== -1) return 'VOLT_PHASE';
  return 'UNKNOWN';
}

function fixHourSmart(valStr, refHour) {
  let s = String(valStr).trim().replace(',', '.');
  const num = parseFloat(s);
  if (isNaN(num) || (num >= 2000 && num <= 4500)) return null;

  const parts = s.split('.');
  const intPart = parts[0], dec = parts.length > 1 ? parts[1] : '0';

  if (intPart.length > 4) {
    function generate4Digit(str) {
      if (str.length === 4) return [str];
      let res = [];
      for (let i = 0; i < str.length; i++) res = res.concat(generate4Digit(str.slice(0, i) + str.slice(i + 1)));
      return Array.from(new Set(res));
    }
    const cands = generate4Digit(intPart);
    let bestCand = null, minDiff = Infinity;
    for (let i = 0; i < cands.length; i++) {
      const val = parseFloat(cands[i] + '.' + dec);
      if (val >= 2000 && val <= 4500) {
        if (refHour && refHour >= 2000 && refHour <= 4500) {
          const diff = Math.abs(val - refHour);
          if (diff < minDiff) { minDiff = diff; bestCand = val; }
        } else bestCand = val;
      }
    }
    if (bestCand !== null && (minDiff < 50 || !refHour)) return bestCand;
  }
  return null;
}

function koreksiNilai(header, val, refHour) {
  if (val === '' || val === null || val === undefined) return null;
  const kategori = klasifikasiHeader(header);
  if (kategori === 'SKIP' || kategori === 'UNKNOWN') return null;

  let s = String(val).trim();
  if (s.indexOf('.') !== -1 && s.indexOf(',') !== -1) {
    s = s.lastIndexOf(',') > s.lastIndexOf('.') ? s.replace(/\./g, '').replace(',', '.') : s.replace(/,/g, '');
  } else if (s.indexOf(',') !== -1) s = s.replace(',', '.');

  const num = parseFloat(s);
  if (isNaN(num)) return null;

  if (kategori === 'TEMP') {
    if (num >= 35 && num <= 90) return null;
    if (num > 0 && num < 20) return Math.round(num * 10);
    if (num >= 100 && num <= 999) return Math.round(num / 10);
    if (num >= 1000) {
      const sNum = String(Math.round(num));
      const last2 = parseInt(sNum.slice(-2), 10);
      if (last2 >= 35 && last2 <= 90) return last2;
      const first2 = parseInt(sNum.slice(0, 2), 10);
      if (first2 >= 35 && first2 <= 90) return first2;
    }
  }
  if (kategori === 'OLI_PRESS') {
    if (num >= 3.0 && num <= 8.0) return null;
    let n = num;
    if (n >= 10) { while (n >= 10) n /= 10; return Number(n.toFixed(1)); }
    if (n > 0 && n < 1.5) { while (n < 1.5) n *= 10; return Number(n.toFixed(1)); }
  }
  if (kategori === 'HOUR') return fixHourSmart(s, refHour);
  if (kategori === 'BATT_ACCU') {
    if (num >= 24.0 && num <= 28.5) return null;
    if (num >= 240 && num <= 290) return Number((num / 10).toFixed(1));
    if (num >= 220 && num < 235) return Number((num - 200).toFixed(1));
    if (num >= 300 && num <= 500) return 27.2;
    if (num > 0 && num < 10) return Number((num + 20).toFixed(1));
    if (num >= 10 && num < 20) return Number((num + 10).toFixed(1));
  }
  if (kategori === 'RPM') {
    if (num >= 1450 && num <= 1550) return null;
    if (num >= 100 && num <= 200) return Math.round(num * 10);
    if (num >= 10 && num <= 20) return Math.round(num * 100);
    if (num >= 10000 && num <= 20000) return Math.round(num / 10);
  }
  if (kategori === 'VOLT_PHASE') {
    if (num === 0 || (num >= 370 && num <= 420)) return null;
    if (num >= 35 && num <= 45) return Math.round(num * 10);
    if (num >= 3500 && num <= 4500) return Math.round(num / 10);
  }
  return null;
}
