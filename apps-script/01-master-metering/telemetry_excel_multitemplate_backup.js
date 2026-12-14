/**
 * ============================================================================
 * TELEMETRY EXCEL MULTI-TEMPLATE BACKUP (SITE B)
 * Exports daily, weekly, and monthly telemetry snapshots via n8n webhook to multi-template Excel workbooks.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

// ============================================================================
// KONFIGURASI UTAMA BACKUP EXCEL TELEMETRY (DINAMIS 4/5 MINGGU & MULTI-BULAN)
// ============================================================================
const TARGET_FOLDER_ID = "YOUR_GOOGLE_ID"; // Folder laporan bulanan
const FALLBACK_SPREADSHEET_ID = "YOUR_GOOGLE_ID";
const N8N_WEBHOOK_URL = "https://your-n8n-host.example.com/webhook/backup-excel-sheet";
const TIMEZONE = "Asia/Jakarta";

const MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("ðŸš€ Backup Excel (n8n)")
    .addItem("âš¡ Backup Sheet yang Sedang Dibuka (Auto Deteksi)", "menuBackupActiveAuto")
    .addSeparator()
    .addItem("ðŸ“… Backup Data Kemarin (Daily T-1)", "menuBackupYesterday")
    .addItem("ðŸ“Š Backup Data Minggu Lalu (Last Week)", "menuBackupWeekly")
    .addItem("ðŸ—“ï¸ Backup Data Bulan Lalu (Last Month)", "menuBackupMonthly")
    .addSeparator()
    .addItem("â±ï¸ Pasang Jadwal Otomatis (Triggers)", "setupAutomaticTriggers")
    .addToUi();
}

function sendSheetToN8n(sheet, reportType) {
  if (!sheet) throw new Error("Sheet tidak ditemukan!");

  const sheetName = sheet.getName();
  const values = sheet.getDataRange().getDisplayValues();
  const ssId = SpreadsheetApp.getActiveSpreadsheet().getId() || FALLBACK_SPREADSHEET_ID;

  const safeSheetName = sheetName.replace(/[\/\\:*?"<>|]/g, "-").trim();
  const timestamp = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd_HH-mm");
  const fileName = "Laporan_" + safeSheetName + "_" + timestamp + ".xlsx";

  const payload = {
    spreadsheetId: ssId,
    sheetName: sheetName,
    reportType: reportType,
    fileName: fileName,
    tableData: values
  };

  UrlFetchApp.fetch(N8N_WEBHOOK_URL, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  return { fileName, sheetName, reportType };
}

// ----------------------------------------------------------------------------
// HANDLER MENU MANUAL (INSTAN TANPA POP-UP YES/NO)
// ----------------------------------------------------------------------------

function menuBackupActiveAuto() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  const name = sheet.getName();
  const reportType = detectSheetType(name, sheet.getLastColumn(), ss);

  ss.toast("Mengekspor: " + name + " (" + reportType + ")...", "Proses Backup", 5);
  try {
    const res = sendSheetToN8n(sheet, reportType);
    ss.toast("âœ… Berhasil dikirim ke n8n! File: " + res.fileName, "Sukses", 8);
  } catch (err) {
    ss.toast("âŒ Gagal: " + err.message, "Error", 8);
  }
}

function menuBackupYesterday() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const sheet = findDailySheetByDate(yesterday, ss);

  if (!sheet) {
    ss.toast("Tidak menemukan sheet tanggal kemarin.", "Sheet Tidak Ada", 6);
    return;
  }

  ss.toast("Mengekspor data kemarin: " + sheet.getName() + "...", "Proses Backup", 5);
  try {
    const res = sendSheetToN8n(sheet, "DAILY");
    ss.toast("âœ… Berhasil dikirim ke n8n! File: " + res.fileName, "Sukses", 8);
  } catch (err) {
    ss.toast("âŒ Gagal: " + err.message, "Error", 8);
  }
}

function menuBackupWeekly() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const lastWeekSheet = findLastCompletedWeeklySheet(new Date(), ss);

  if (!lastWeekSheet) {
    ss.toast("Tidak menemukan sheet mingguan yang selesai.", "Gagal", 6);
    return;
  }

  ss.toast("Mengekspor data minggu lalu: " + lastWeekSheet.getName() + "...", "Proses Backup", 5);
  try {
    const res = sendSheetToN8n(lastWeekSheet, "WEEKLY");
    ss.toast("âœ… Berhasil dikirim ke n8n! File: " + res.fileName, "Sukses", 8);
  } catch (err) {
    ss.toast("âŒ Gagal: " + err.message, "Error", 8);
  }
}

function menuBackupMonthly() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const targetSheet = findTargetMonthlySheet(new Date(), ss);

  if (!targetSheet) {
    ss.toast("Tidak menemukan sheet bulanan.", "Gagal", 6);
    return;
  }

  const reportType = resolveMonthlyReportType(ss, targetSheet.getLastColumn());
  ss.toast("Mengekspor data bulanan: " + targetSheet.getName() + " (" + reportType + ")...", "Proses Backup", 5);
  try {
    const res = sendSheetToN8n(targetSheet, reportType);
    ss.toast("âœ… Berhasil dikirim ke n8n! File: " + res.fileName, "Sukses", 8);
  } catch (err) {
    ss.toast("âŒ Gagal: " + err.message, "Error", 8);
  }
}

// ============================================================================
// JADWAL OTOMATIS RINGAN (DINAMIS 4/5 MINGGU & CARI FILE BULAN AKTIF DI DRIVE)
// ============================================================================

function scheduledDaily() {
  const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const d = getWibDateParts(yesterday);
  const sheetName = `${d.day}/${d.month}/${d.year}`;
  const ssId = resolveSpreadsheetIdForMonth(d.month, d.year);
  fetchAndSendViaRestApi(ssId, sheetName, "DAILY", "YOUR_GOOGLE_ID");
}

function scheduledWeekly() {
  // Hitung pekan terakhir yang baru selesai (Minggu s.d. Sabtu) secara dinamis (4 atau 5 minggu)
  const info = getLastCompletedWeekInfo(new Date());
  const ssId = resolveSpreadsheetIdForMonth(info.month, info.year);
  fetchAndSendViaRestApi(ssId, info.sheetName, "WEEKLY", "YOUR_GOOGLE_ID");
}

function scheduledMonthly() {
  const now = getWibDateParts(new Date());
  let prevMonth = now.month - 1;
  let prevYear = now.year;
  if (prevMonth === 0) {
    prevMonth = 12;
    prevYear -= 1;
  }
  const sheetName = `${MONTH_NAMES_ID[prevMonth - 1]} ${prevYear}`;
  const ssId = resolveSpreadsheetIdForMonth(prevMonth, prevYear);
  const is5w = countSundaysInMonth(prevMonth, prevYear) >= 5;
  const reportType = is5w ? "MONTHLY_5W" : "MONTHLY_4W";
  const templateId = is5w
    ? "YOUR_GOOGLE_ID"
    : "YOUR_GOOGLE_ID";
  fetchAndSendViaRestApi(ssId, sheetName, reportType, templateId);
}

function setupAutomaticTriggers() {
  const triggers = ScriptApp.getProjectTriggers();
  const managed = new Set(["scheduledDaily", "scheduledWeekly", "scheduledMonthly"]);
  triggers.forEach(t => {
    if (managed.has(t.getHandlerFunction())) ScriptApp.deleteTrigger(t);
  });

  // Harian: setiap hari pukul 01:00 WIB
  ScriptApp.newTrigger("scheduledDaily").timeBased().everyDays(1).atHour(1).create();
  // Mingguan: setiap hari Minggu pukul 02:00 WIB (setelah pekan Minggu-Sabtu selesai)
  ScriptApp.newTrigger("scheduledWeekly").timeBased().onWeekDay(ScriptApp.WeekDay.SUNDAY).atHour(2).create();
  // Bulanan: setiap tanggal 1 pukul 03:00 WIB
  ScriptApp.newTrigger("scheduledMonthly").timeBased().onMonthDay(1).atHour(3).create();

  SpreadsheetApp.getActiveSpreadsheet().toast(
    "âœ… Jadwal otomatis terpasang (Daily 01:00, Weekly Minggu 02:00, Monthly tgl 1 03:00).",
    "Triggers Aktif",
    8
  );
}

/**
 * Cari file '<Bulan> Metering Harian Per 2 Jam <Tahun>' di folder Drive,
 * fallback ke spreadsheet aktif atau FALLBACK_SPREADSHEET_ID.
 */
function resolveSpreadsheetIdForMonth(month, year) {
  const targetName = `${MONTH_NAMES_ID[month - 1]} Metering Harian Per 2 Jam ${year}`;
  try {
    const active = SpreadsheetApp.getActiveSpreadsheet();
    if (active && active.getName() === targetName) return active.getId();

    const files = DriveApp.getFolderById(TARGET_FOLDER_ID).getFilesByName(targetName);
    if (files.hasNext()) return files.next().getId();
  } catch (e) {
    console.log("Info resolveSpreadsheetIdForMonth: " + e.message);
  }
  return (SpreadsheetApp.getActiveSpreadsheet() && SpreadsheetApp.getActiveSpreadsheet().getId()) || FALLBACK_SPREADSHEET_ID;
}

function fetchAndSendViaRestApi(ssId, sheetName, reportType, templateId) {
  console.log(`Memulai backup otomatis [${reportType}] file=${ssId} sheet=${sheetName}`);

  const url = `https://sheets.googleapis.com/v4/spreadsheets/${ssId}/values/${encodeURIComponent(sheetName)}!A1:AB550?valueRenderOption=FORMATTED_VALUE`;

  try {
    const response = UrlFetchApp.fetch(url, {
      method: "get",
      headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    });

    if (response.getResponseCode() !== 200) {
      console.log(`Sheet '${sheetName}' belum tersedia (${response.getResponseCode()}).`);
      return;
    }

    const values = JSON.parse(response.getContentText()).values;
    if (!values || values.length === 0) {
      console.log(`Sheet '${sheetName}' tidak memiliki data.`);
      return;
    }

    const safeSheetName = sheetName.replace(/[\/\\:*?"<>|]/g, "-").trim();
    const timestamp = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd_HH-mm");
    const fileName = `Laporan_${safeSheetName}_${timestamp}.xlsx`;

    UrlFetchApp.fetch(N8N_WEBHOOK_URL, {
      method: "post",
      contentType: "application/json",
      payload: JSON.stringify({
        spreadsheetId: ssId,
        sheetName,
        reportType,
        templateId,
        fileName,
        tableData: values
      }),
      muteHttpExceptions: true
    });

    console.log("âœ… SUKSES! Backup otomatis terkirim: " + fileName);
  } catch (err) {
    console.log("âŒ Gagal backup otomatis: " + err.message);
  }
}

// ----------------------------------------------------------------------------
// HELPER KALENDER DINAMIS (MINGGU - SABTU, 4 ATAU 5 MINGGU)
// ----------------------------------------------------------------------------

function getWibDateParts(dateObj) {
  return {
    day: parseInt(Utilities.formatDate(dateObj, TIMEZONE, "d"), 10),
    month: parseInt(Utilities.formatDate(dateObj, TIMEZONE, "M"), 10),
    year: parseInt(Utilities.formatDate(dateObj, TIMEZONE, "yyyy"), 10),
    // 'u' -> 1=Senin .. 7=Minggu
    isoDow: parseInt(Utilities.formatDate(dateObj, TIMEZONE, "u"), 10)
  };
}

function countSundaysInMonth(month, year) {
  const days = new Date(year, month, 0).getDate();
  let count = 0;
  for (let d = 1; d <= days; d++) {
    if (new Date(year, month - 1, d).getDay() === 0) count++;
  }
  return count;
}

function getLastCompletedWeekInfo(refDate) {
  const now = getWibDateParts(refDate);
  // Hari Minggu terakhir yang sudah lewat pekan penuhnya (Sabtu kemarin atau lebih awal):
  // Jika hari ini Minggu (isoDow=7), pekan baru selesai kemarin (Sabtu) -> awal pekannya 7 hari lalu.
  // Jika Senin (1)..Sabtu (6), awal pekan terakhir yang selesai adalah Minggu minggu lalu (isoDow + 7 hari lalu).
  const daysBackToStartOfCompletedWeek = (now.isoDow === 7) ? 7 : (now.isoDow + 7);
  const startSunday = new Date(Date.UTC(now.year, now.month - 1, now.day - daysBackToStartOfCompletedWeek, 12, 0, 0));

  const s = getWibDateParts(startSunday);
  // Hitung urutan hari Minggu ke-berapa tanggal s.day di bulan s.month (otomatis 1..5)
  const weekNum = Math.floor((s.day - 1) / 7) + 1;

  return {
    weekNum,
    month: s.month,
    year: s.year,
    sheetName: `MINGGU ${weekNum} /${s.month}/${s.year}`
  };
}

function resolveMonthlyReportType(ss, colCount) {
  if (ss) {
    const hasMinggu5 = ss.getSheets().some(s => {
      const u = s.getName().toUpperCase().trim();
      return u.includes("MINGGU 5") || u.includes("MINGGU-5") || u.includes("MINGGU_5") || u.includes("WEEK 5");
    });
    return hasMinggu5 ? "MONTHLY_5W" : "MONTHLY_4W";
  }
  return colCount >= 13 ? "MONTHLY_5W" : "MONTHLY_4W";
}

function detectSheetType(sheetName, colCount, ss) {
  const upper = sheetName.toUpperCase();
  if (upper.includes("MINGGU")) return "WEEKLY";

  for (let i = 0; i < MONTH_NAMES_ID.length; i++) {
    if (sheetName.toLowerCase().includes(MONTH_NAMES_ID[i].toLowerCase()) && !sheetName.includes("/")) {
      return resolveMonthlyReportType(ss, colCount);
    }
  }

  if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(sheetName.trim())) {
    return "DAILY";
  }

  if (colCount <= 15) return resolveMonthlyReportType(ss, colCount);
  if (colCount <= 20) return "WEEKLY";
  return "DAILY";
}

function findDailySheetByDate(dateObj, ss) {
  const d = getWibDateParts(dateObj);
  return ss.getSheetByName(`${d.day}/${d.month}/${d.year}`) ||
    ss.getSheetByName(Utilities.formatDate(dateObj, TIMEZONE, "dd/MM/yyyy"));
}

function findLastCompletedWeeklySheet(dateObj, ss) {
  const info = getLastCompletedWeekInfo(dateObj);
  const exact = ss.getSheetByName(info.sheetName);
  if (exact) return exact;

  const search = `MINGGU ${info.weekNum}`;
  return ss.getSheets().find(s => s.getName().toUpperCase().includes(search)) || null;
}

function findTargetMonthlySheet(dateObj, ss) {
  const now = getWibDateParts(dateObj);
  let prevMonth = now.month - 1;
  if (prevMonth === 0) prevMonth = 12;
  const prevMonthName = MONTH_NAMES_ID[prevMonth - 1].toLowerCase();

  const sheets = ss.getSheets();
  return sheets.find(s => {
    const n = s.getName();
    return n.toLowerCase().includes(prevMonthName) && !n.includes("/");
  }) || sheets.find(s => {
    const n = s.getName().toLowerCase();
    return MONTH_NAMES_ID.some(m => n.includes(m.toLowerCase())) && !n.includes("/");
  }) || null;
}
