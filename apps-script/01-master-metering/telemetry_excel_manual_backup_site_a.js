/**
 * ============================================================================
 * TELEMETRY EXCEL MANUAL BACKUP TRIGGER (SITE A)
 * Custom Sheets menu to manually trigger daily, weekly, or monthly Excel backup exports for Site A.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

// =====================================================
// KONFIGURASI UTAMA (MENU MANUAL -> WEBHOOK N8N PANJANG)
// =====================================================
const N8N_WEBHOOK_URL = "https://your-n8n-host.example.com/webhook/backup-excel-sheet-site-a";
const TIMEZONE = "Asia/Jakarta";

const TEMPLATE_ID = "YOUR_GOOGLE_ID";

// Batas baris & kolom sesuai struktur Template Metering Site A
const MAX_EXPORT_ROWS = 252;
const COLS_BY_TYPE = {
  DAILY: 15,       // A..O (Harian)
  WEEKLY: 10,      // A..J (Mingguan)
  MONTHLY_5W: 8,   // A..H (Bulanan 5 Minggu)
  MONTHLY_4W: 7    // A..G (Bulanan 4 minggu)
};

const TEMPLATE_TAB_BY_TYPE = {
  DAILY: "Harian",
  WEEKLY: "Mingguan",
  MONTHLY_5W: "Bulanan 5 Minggu",
  MONTHLY_4W: "Bulanan 4 minggu"
};

// SEL STATUS (opsional untuk penandaan manual)
const DAILY_STATUS_CELL = "O251";
const WEEKLY_STATUS_CELL = "J251";
const MONTHLY_STATUS_CELL = "H251";

// NAMA SHEET UNTUK EXPORT MANUAL BY NAME
const MANUAL_DAILY_SHEET_NAME = "3/6/2026";
const MANUAL_WEEKLY_SHEET_NAME = "MINGGU 1 /6/2026";
const MANUAL_MONTHLY_SHEET_NAME = "Mei 2026";

const MONTH_NAMES_ID = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

// =====================================================
// MENU SPREADSHEET
// =====================================================
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu("Export Laporan")
    .addItem("Export Sheet Aktif (via n8n)", "manualExportActiveSheet")
    .addSeparator()
    .addItem("Export Harian Manual (via n8n)", "manualExportDailyByName")
    .addItem("Export Mingguan Manual (via n8n)", "manualExportWeeklyByName")
    .addItem("Export Bulanan Manual (via n8n)", "manualExportMonthlyByName")
    .addToUi();
}

// =====================================================
// EXPORT MANUAL KE N8N
// =====================================================
function manualExportActiveSheet() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = ss.getActiveSheet();
  const reportType = detectReportType(ss, sheet.getName());
  sendSheetToN8n(ss, sheet, reportType);
}

function manualExportDailyByName() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getSheetOrThrow(ss, MANUAL_DAILY_SHEET_NAME);
  sendSheetToN8n(ss, sheet, "DAILY");
  sheet.getRange(DAILY_STATUS_CELL).setValue("EXPORTED_MANUAL");
}

function manualExportWeeklyByName() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getSheetOrThrow(ss, MANUAL_WEEKLY_SHEET_NAME);
  sendSheetToN8n(ss, sheet, "WEEKLY");
  sheet.getRange(WEEKLY_STATUS_CELL).setValue("EXPORTED_MANUAL");
}

function manualExportMonthlyByName() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = getSheetOrThrow(ss, MANUAL_MONTHLY_SHEET_NAME);
  const reportType = hasMinggu5Sheet(ss) ? "MONTHLY_5W" : "MONTHLY_4W";
  sendSheetToN8n(ss, sheet, reportType);
  sheet.getRange(MONTHLY_STATUS_CELL).setValue("EXPORTED_MANUAL");
}

// =====================================================
// DETEKSI TIPE LAPORAN OTOMATIS DARI NAMA SHEET
// =====================================================
function hasMinggu5Sheet(ss) {
  return ss.getSheets().some(s => {
    const u = s.getName().toUpperCase().trim();
    return u.includes("MINGGU 5") || u.includes("MINGGU-5") || u.includes("MINGGU_5") || u.includes("WEEK 5");
  });
}

function detectReportType(ss, sheetName) {
  const u = String(sheetName || "").trim().toUpperCase();
  if (u.includes("MINGGU") || u.includes("WEEK")) {
    return "WEEKLY";
  }
  const isMonthly = MONTH_NAMES_ID.some(m => u.includes(m.toUpperCase()));
  if (isMonthly) {
    return hasMinggu5Sheet(ss) ? "MONTHLY_5W" : "MONTHLY_4W";
  }
  return "DAILY";
}

function getSheetOrThrow(ss, sheetName) {
  const sheet = ss.getSheetByName(sheetName);
  if (!sheet) {
    throw new Error("Sheet tidak ditemukan: " + sheetName);
  }
  return sheet;
}

// =====================================================
// KIRIM DATA SHEET KE WEBHOOK N8N (ANTI TIMEOUT)
// =====================================================
function sendSheetToN8n(ss, sourceSheet, reportType) {
  const ui = SpreadsheetApp.getUi();
  const sheetName = sourceSheet.getName();
  const safeSheetName = sheetName.replace(/[\/\\:*?"<>|]/g, "-").trim();
  const timestamp = Utilities.formatDate(new Date(), TIMEZONE, "yyyy-MM-dd_HH-mm");
  const fileName = `Laporan_${safeSheetName}_${timestamp}.xlsx`;

  const maxRows = Math.min(sourceSheet.getMaxRows(), MAX_EXPORT_ROWS);
  const maxCols = Math.min(sourceSheet.getMaxColumns(), COLS_BY_TYPE[reportType] || 15);

  // Gunakan getDisplayValues() agar setara dengan FORMATTED_VALUE di Google Sheets API
  const tableData = sourceSheet.getRange(1, 1, maxRows, maxCols).getDisplayValues();

  const payload = {
    spreadsheetId: ss.getId(),
    sheetName: sheetName,
    safeSheetName: safeSheetName,
    reportType: reportType,
    templateId: TEMPLATE_ID,
    templateTab: TEMPLATE_TAB_BY_TYPE[reportType] || "Harian",
    fileName: fileName,
    tableData: tableData
  };

  const options = {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  };

  const response = UrlFetchApp.fetch(N8N_WEBHOOK_URL, options);
  const code = response.getResponseCode();

  if (code >= 200 && code < 300) {
    ui.alert(`Berhasil dikirim ke n8n!\n\nSheet: ${sheetName}\nTipe: ${reportType}\nFile: ${fileName}`);
  } else {
    throw new Error(`Gagal kirim ke n8n (HTTP ${code}): ${response.getContentText().slice(0, 300)}`);
  }
}

