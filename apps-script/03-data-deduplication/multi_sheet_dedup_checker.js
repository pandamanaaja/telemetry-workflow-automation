/**
 * ============================================================================
 * MULTI-SHEET PA/TELEMETRY DUPLICATE CHECKER
 * Scans all monthly sheets in a backup workbook to highlight or remove duplicate PA/telemetry rows.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

// ID Spreadsheet Backup / Target
var BACKUP_SPREADSHEET_ID = "YOUR_GOOGLE_ID";

// Alias nama header yang dikenali (huruf kecil)
var HEADER_SUBMITTED = ["submitted_at", "submitted", "timestamp"];
var HEADER_PA_ID     = ["pa_id", "pa id", "paid"];
var HEADER_JAM       = ["jam_laporan", "jam laporan", "jamlaporan", "jam"];


/**
 * 1. MENU KUSTOM
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('ðŸ” FITUR DETEKSI DUPLIKAT')
    .addItem('1. Tandai Data Double (Warna Merah)', 'tandaiDataDoubleSemuaSheet')
    .addItem('2. Hapus Data Double', 'hapusDataDoubleSemuaSheet')
    .addToUi();
}


/**
 * 2. TANDAI DATA DOUBLE
 *    Double = submitted_at + pa_id + jam_laporan identik.
 */
function tandaiDataDoubleSemuaSheet() {
  var ui = SpreadsheetApp.getUi();
  var ss = getTargetSpreadsheet();
  var sheets = ss.getSheets();
  var timeZone = ss.getSpreadsheetTimeZone();

  ss.toast("Sedang mendeteksi data double...", "Memproses", 5);
  var totalDuplikat = 0;
  var sheetDilewati = [];

  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s];
    var range = sheet.getDataRange();
    var data = range.getValues();
    if (data.length <= 1) continue;

    var idx = getIndexKolomKunci(data[0]);
    if (!idx) { sheetDilewati.push(sheet.getName()); continue; }

    var display = range.getDisplayValues();
    var backgrounds = range.getBackgrounds();
    var jumlahKolom = data[0].length;
    var mapKeys = {};

    for (var i = 1; i < data.length; i++) {
      var key = buatKunciBaris(data[i], display[i], idx, timeZone);
      var warna = null;

      if (key !== null) {
        if (mapKeys[key]) {
          warna = "#f8d7da";
          totalDuplikat++;
        } else {
          mapKeys[key] = true;
        }
      }
      for (var c = 0; c < jumlahKolom; c++) backgrounds[i][c] = warna;
    }

    range.setBackgrounds(backgrounds);
  }

  var pesan = totalDuplikat > 0
    ? "DITEMUKAN: Total " + totalDuplikat + " baris data double (submitted_at + pa_id + jam_laporan sama), ditandai merah muda."
    : "BERHASIL: Tidak ada data double.";
  if (sheetDilewati.length) pesan += "\n\nSheet dilewati (kolom kunci tidak ditemukan): " + sheetDilewati.join(", ");
  ui.alert(pesan);
}


/**
 * 3. HAPUS DATA DOUBLE
 *    Baris pertama disimpan, kemunculan berikutnya dihapus.
 */
function hapusDataDoubleSemuaSheet() {
  var ui = SpreadsheetApp.getUi();
  var konfirmasi = ui.alert(
    "Konfirmasi Hapus Data Double",
    "Hapus semua baris yang submitted_at, pa_id, dan jam_laporan-nya sama? Tindakan ini tidak dapat dibatalkan.",
    ui.ButtonSet.YES_NO
  );
  if (konfirmasi !== ui.Button.YES) return;

  var ss = getTargetSpreadsheet();
  var sheets = ss.getSheets();
  var timeZone = ss.getSpreadsheetTimeZone();

  ss.toast("Sedang membersihkan data double...", "Memproses", 5);
  var totalDihapus = 0;
  var sheetDilewati = [];

  for (var s = 0; s < sheets.length; s++) {
    var sheet = sheets[s];
    var range = sheet.getDataRange();
    var data = range.getValues();
    if (data.length <= 1) continue;

    var idx = getIndexKolomKunci(data[0]);
    if (!idx) { sheetDilewati.push(sheet.getName()); continue; }

    var display = range.getDisplayValues();
    var mapKeys = {};
    var rowsToKeep = [data[0]];
    var duplicateCount = 0;

    for (var i = 1; i < data.length; i++) {
      var key = buatKunciBaris(data[i], display[i], idx, timeZone);

      if (key === null) { rowsToKeep.push(data[i]); continue; }

      if (mapKeys[key]) {
        duplicateCount++;
      } else {
        mapKeys[key] = true;
        rowsToKeep.push(data[i]);
      }
    }

    if (duplicateCount > 0) {
      sheet.clearContents();
      sheet.getRange(1, 1, rowsToKeep.length, rowsToKeep[0].length).setValues(rowsToKeep);

      var currentMaxRows = sheet.getMaxRows();
      var numRowsToDelete = Math.min(duplicateCount, currentMaxRows - rowsToKeep.length);
      if (numRowsToDelete > 0) sheet.deleteRows(rowsToKeep.length + 1, numRowsToDelete);

      totalDihapus += duplicateCount;
    }
  }

  var pesan = totalDihapus > 0
    ? "BERHASIL: Total " + totalDihapus + " baris data double telah dihapus."
    : "INFO: Tidak ditemukan data double untuk dihapus.";
  if (sheetDilewati.length) pesan += "\n\nSheet dilewati (kolom kunci tidak ditemukan): " + sheetDilewati.join(", ");
  ui.alert(pesan);
}


// ==============================================================================
// HELPER FUNCTIONS
// ==============================================================================

// Cari index 3 kolom kunci. Return null jika ada yang tidak ditemukan.
function getIndexKolomKunci(headers) {
  var idx = {
    submitted: cariIndexHeader(headers, HEADER_SUBMITTED),
    paId:      cariIndexHeader(headers, HEADER_PA_ID),
    jam:       cariIndexHeader(headers, HEADER_JAM)
  };
  if (idx.submitted === -1 || idx.paId === -1 || idx.jam === -1) return null;
  return idx;
}

// Kunci = submitted_at | pa_id | jam_laporan. Return null jika ketiganya kosong.
function buatKunciBaris(row, displayRow, idx, timeZone) {
  var submitted = formatNilaiTanggal(row[idx.submitted], timeZone);
  var paId      = String(row[idx.paId]).trim().toUpperCase();
  var jam       = formatJam(displayRow[idx.jam]);

  if (!submitted && !paId && !jam) return null;
  return submitted + " | " + paId + " | " + jam;
}

// Normalisasi jam dari teks tampilan: "17:00", "17.00", "17:00:00", "1:00" -> "HH:mm"
function formatJam(val) {
  var str = String(val || "").trim();
  if (!str) return "";
  var m = str.match(/(\d{1,2})[:.](\d{2})/);
  if (m) return ("0" + parseInt(m[1], 10)).slice(-2) + ":" + m[2];
  return str.toUpperCase();
}

// Helper koneksi spreadsheet
function getTargetSpreadsheet() {
  try {
    var activeSS = SpreadsheetApp.getActiveSpreadsheet();
    if (activeSS && activeSS.getId() === BACKUP_SPREADSHEET_ID) return activeSS;
  } catch (e) {}
  return SpreadsheetApp.openById(BACKUP_SPREADSHEET_ID);
}

// Normalisasi tanggal (Date object & teks DD/MM/YYYY -> yyyy-MM-dd HH:mm:ss)
function formatNilaiTanggal(val, timeZone) {
  if (!val) return "";
  if (val instanceof Date) return Utilities.formatDate(val, timeZone, "yyyy-MM-dd HH:mm:ss");

  if (typeof val === 'string') {
    var str = val.trim();
    var parts = str.split(' ');
    var separator = parts[0].indexOf('/') !== -1 ? '/' : (parts[0].indexOf('-') !== -1 ? '-' : null);

    if (separator) {
      var dParts = parts[0].split(separator);
      if (dParts.length === 3) {
        var p1 = parseInt(dParts[0], 10);
        var p2 = parseInt(dParts[1], 10);
        var p3 = parseInt(dParts[2], 10);
        if (p1 <= 1000 && !isNaN(p2) && !isNaN(p3)) {
          var y = p3 < 100 ? 2000 + p3 : p3;
          return y + "-" + String(p2).padStart(2, '0') + "-" + String(p1).padStart(2, '0') + " " + (parts[1] || "00:00:00");
        }
      }
    }
    return str;
  }
  return String(val).trim();
}

function cariIndexHeader(headers, kataKunciArr) {
  for (var i = 0; i < headers.length; i++) {
    var headerStr = String(headers[i]).toLowerCase().trim();
    if (kataKunciArr.indexOf(headerStr) !== -1) return i;
  }
  return -1;
}
