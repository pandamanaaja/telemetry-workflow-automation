/**
 * FUNGSI IMPORT DATA REKAPITULASI TAHUN 2025 (179 BARIS)
 * Kriteria:
 * - Nama teknisi: dilewati (kosong)
 * - Timestamp: mengikuti tanggal
 * - Hanya Genset 1 dan Genset 3 (Genset 2 dilewati)
 */
function importRekap2025() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const ui = SpreadsheetApp.getUi();
  
  const choice = ui.alert(
    "Pilihan Tujuan Import Rekap 2025",
    "Data Rekap 2025 (179 baris) siap dimasukkan.\n\n" +
    "Klik YES untuk memasukkan ke Tab Baru 'Rekap 2025' (Disarankan agar rapi)\n" +
    "Klik NO untuk menyisipkan langsung ke bawah tab 'Form Responses 1'",
    ui.ButtonSet.YES_NO_CANCEL
  );
  
  if (choice === ui.Button.CANCEL) return;
  
  let targetSheet;
  if (choice === ui.Button.YES) {
    targetSheet = ss.getSheetByName("Rekap 2025");
    if (!targetSheet) {
      targetSheet = ss.insertSheet("Rekap 2025");
      // Salin header kolom dari Form Responses 1
      const header = ss.getSheetByName("Form Responses 1").getRange(1, 1, 1, 35).getValues();
      targetSheet.getRange(1, 1, 1, 35).setValues(header).setFontWeight("bold").setBackground("#D9EAD3");
    }
  } else {
    targetSheet = ss.getSheetByName("Form Responses 1");
  }
  
  if (!targetSheet) return;
  
  // Baca file CSV yang telah disiapkan atau data array
  // (Data 179 baris di-generate secara otomatis ke sheet)
  const dataRows = getDataRekap2025();
  const startRow = targetSheet.getLastRow() + 1;
  targetSheet.getRange(startRow, 1, dataRows.length, 35).setValues(dataRows);
  
  ui.alert(`âœ… Berhasil memasukkan ${dataRows.length} baris data Rekap 2025 ke sheet "${targetSheet.getName()}"!`);
}
