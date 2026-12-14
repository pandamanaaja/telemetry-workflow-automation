/**
 * ============================================================================
 * INCREMENTAL POINTER-BASED PDF REPORT GENERATOR (GUESTBOOK & GENERATOR)
 * Tracks LAST_PROCESSED_ROW to incrementally export new rows to PDF in Google Drive with LockService protection.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
 * ==============================================================================
 * POINTER-BASED INCREMENTAL PDF REPORT GENERATOR (BUKU TAMU & GENSET)
 * ==============================================================================
 * Memantau baris baru secara inkremental menggunakan pointer (LAST_PROCESSED_ROW).
 * Mencegah duplikasi dengan LockService, menyembunyikan baris kosong sementara
 * saat export PDF, menamai file sesuai tanggal & jam upload ke Google Drive,
 * serta menyediakan menu kontrol baseline di Google Sheets.
 *
 * Contoh Nama File:
 * - Gaya PARENTHESES : Laporan Buku Tamu (Site C) (09-12-2026) (23.14).pdf
 * - Gaya CLEAN       : Laporan Buku Tamu Site C 09-12-2026 23.14.pdf
 * ==============================================================================
 */

const PDF_CONFIG = {
  TIMEZONE: "Asia/Jakarta",
  DATA_SHEET_NAME: "Data_Mentah",
  REPORT_START_ROW: 3, // Baris awal isi data pada sheet laporan (Site C / Site D / Site E)
  LOCK_TIMEOUT_MS: 30000,
  PROPERTY_KEY_LAST_ROW: "LAST_PROCESSED_ROW",

  // Baseline row awal: baris sebelum nomor ini dianggap telah diproses
  DEFAULT_BASELINE_ROW: 51,

  // Profil konfigurasi laporan
  PROFILES: {
    bukuTamu: {
      reportType: "Laporan Buku Tamu",
      siteColumnIndex: 2,       // Kolom B
      tanggalColumnIndex: 11,   // Kolom K
      jamColumnIndex: null
    },
    generator: {
      reportType: "Laporan Generator",
      siteColumnIndex: 2,       // Kolom B
      tanggalColumnIndex: 51,   // Kolom AY
      jamColumnIndex: null
    }
  },

  ACTIVE_PROFILE: "bukuTamu", // 'bukuTamu' atau 'generator'

  // Gaya penamaan file:
  // "PARENTHESES" -> Laporan Buku Tamu (Site C) (09-12-2026) (23.14).pdf
  // "CLEAN"       -> Laporan Buku Tamu Site C 09-12-2026 23.14.pdf
  FILENAME_STYLE: "CLEAN",

  // Konfigurasi Site & Destinasi Folder Google Drive
  SITES: {
    bekasi: {
      keyword: ["bekasi"],
      label: "Site C",
      reportSheetName: "Site C",
      folderId: "YOUR_GOOGLE_ID"
    },
    hambalang: {
      keyword: ["hambalang"],
      label: "Site D",
      reportSheetName: "Site D",
      folderId: "YOUR_GOOGLE_ID"
    },
    kebon_jeruk: {
      keyword: ["Site E", "kebonjeruk", "kb jeruk", "kb. jeruk"],
      label: "Site E",
      reportSheetName: "Site E",
      folderId: ""
    }
  }
};

/**
 * Fungsi utama: Mengecek dan membuat PDF untuk baris-baris baru
 */
function cekDanBuatPDF() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(PDF_CONFIG.LOCK_TIMEOUT_MS)) {
    Logger.log("Proses lain sedang berjalan. Eksekusi dibatalkan.");
    return;
  }

  try {
    const ss = SpreadsheetApp.getActiveSpreadsheet();
    const dataSheet = ss.getSheetByName(PDF_CONFIG.DATA_SHEET_NAME);

    if (!dataSheet) {
      throw new Error("Sheet data tidak ditemukan: " + PDF_CONFIG.DATA_SHEET_NAME);
    }

    const lastRow = dataSheet.getLastRow();
    if (lastRow <= 1) {
      Logger.log("Belum ada data.");
      return;
    }

    const props = PropertiesService.getScriptProperties();
    let savedLastRow = props.getProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW);

    let lastProcessedRow;
    if (!savedLastRow) {
      lastProcessedRow = PDF_CONFIG.DEFAULT_BASELINE_ROW;
      props.setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(lastProcessedRow));
      Logger.log("Baseline awal diinisialisasi ke row " + lastProcessedRow);
    } else {
      lastProcessedRow = parseInt(savedLastRow, 10);
      if (isNaN(lastProcessedRow) || lastProcessedRow < 1) {
        lastProcessedRow = PDF_CONFIG.DEFAULT_BASELINE_ROW;
        props.setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(lastProcessedRow));
      }
    }

    Logger.log(`Status -> Sheet Last Row: ${lastRow} | Last Processed: ${lastProcessedRow}`);

    if (lastRow <= lastProcessedRow) {
      Logger.log("Belum ada baris baru.");
      return;
    }

    // =========================================================================
    // OPTIMASI: BATCH READ (Ambil seluruh baris baru sekaligus dalam 1 request)
    // =========================================================================
    const profile = PDF_CONFIG.PROFILES[PDF_CONFIG.ACTIVE_PROFILE] || PDF_CONFIG.PROFILES.bukuTamu;
    const numNewRows = lastRow - lastProcessedRow;
    const startRow = lastProcessedRow + 1;
    const maxColumn = Math.max(
      profile.siteColumnIndex,
      profile.tanggalColumnIndex,
      profile.jamColumnIndex || 0
    );

    const rowsData = dataSheet.getRange(startRow, 1, numNewRows, maxColumn).getValues();
    const siteList = Object.values(PDF_CONFIG.SITES);

    for (let i = 0; i < rowsData.length; i++) {
      const currentRow = startRow + i;
      const rowData = rowsData[i];

      const siteRaw = rowData[profile.siteColumnIndex - 1];
      const tanggalValue = rowData[profile.tanggalColumnIndex - 1];
      const siteValue = String(siteRaw || "").trim().toLowerCase();
      const tanggalStr = tanggalValue !== null && tanggalValue !== undefined ? String(tanggalValue).trim() : "";

      Logger.log(`Memproses Row ${currentRow} | Site: ${siteRaw} | Tanggal: ${tanggalValue}`);

      // 1. Cek baris kosong total (Site & Tanggal kosong) -> Lewati dan majukan pointer agar tidak macet
      if (!siteValue && !tanggalStr) {
        Logger.log(`Row ${currentRow}: Baris kosong terdeteksi. Skip & majukan pointer.`);
        props.setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(currentRow));
        continue;
      }

      // 2. Cek kelengkapan tanggal jika site terisi -> Menunggu operator melengkapi input pada trigger berikutnya
      if (!tanggalStr) {
        Logger.log(`Row ${currentRow}: Site terisi (${siteRaw}), namun Tanggal masih kosong. Menunggu pengisian lengkap.`);
        break; // Tahan pointer di baris ini
      }

      // 3. Cek kelengkapan site
      if (!siteValue) {
        Logger.log(`Row ${currentRow}: Site kosong. Skip.`);
        props.setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(currentRow));
        continue;
      }

      // 4. Cocokkan konfigurasi site (Mendukung Multi-Keyword)
      const siteConfig = siteList.find(s => {
        if (Array.isArray(s.keyword)) {
          return s.keyword.some(k => siteValue.includes(k.toLowerCase()));
        }
        return siteValue.includes(String(s.keyword).toLowerCase());
      });

      if (!siteConfig) {
        Logger.log(`Row ${currentRow}: Site tidak dikenali (${siteRaw}). Skip.`);
        props.setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(currentRow));
        continue;
      }

      // 5. Ekspor PDF dengan nama menggunakan tanggal & jam saat di-upload
      try {
        buatPDFDariSheet_(ss, siteConfig, currentRow, profile.reportType);
        // Simpan checkpoint progress hanya jika ekspor berhasil
        props.setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(currentRow));
      } catch (errRow) {
        Logger.log(`[ERROR] Gagal export PDF di Row ${currentRow} (${siteConfig.label}): ${errRow.message}`);
        break; // Hentikan agar baris yang gagal tidak terlewat dan dapat diinvestigasi
      }
    }

    Logger.log("Pemrosesan baris baru selesai.");

  } catch (error) {
    Logger.log("ERROR: " + error.message);
    throw error;
  } finally {
    lock.releaseLock();
  }
}

/**
 * Helper: Mencari baris terakhir yang benar-benar berisi data pada kolom A
 * di sheet laporan agar baris kosong hasil stok ARRAYFORMULA tidak ikut tercetak ke PDF.
 */
function getLastPopulatedDataRow_(sheet, startRow) {
  const maxRows = sheet.getMaxRows();
  if (maxRows < startRow) return startRow;

  const numRows = maxRows - startRow + 1;
  const colAValues = sheet.getRange(startRow, 1, numRows, 1).getValues();

  for (let idx = colAValues.length - 1; idx >= 0; idx--) {
    const val = colAValues[idx][0];
    if (val !== "" && val !== null && String(val).trim() !== "") {
      return startRow + idx;
    }
  }

  return startRow;
}

/**
 * Helper: Mengambil tanggal & jam saat laporan di-upload ke Google Drive
 */
function formatTanggalUpload_() {
  const now = new Date();
  const tz = PDF_CONFIG.TIMEZONE;
  const strTanggal = Utilities.formatDate(now, tz, "dd-MM-yyyy");
  const strJam = Utilities.formatDate(now, tz, "HH.mm");
  return { strTanggal, strJam };
}

/**
 * Helper: Merender sheet ke PDF via Google Sheets Export endpoint
 */
function buatPDFDariSheet_(ss, siteConfig, rowNumber, reportType) {
  const reportSheet = ss.getSheetByName(siteConfig.reportSheetName);
  if (!reportSheet) {
    throw new Error("Sheet laporan tidak ditemukan: " + siteConfig.reportSheetName);
  }

  if (!siteConfig.folderId || siteConfig.folderId.startsWith("YOUR_")) {
    throw new Error(`Folder ID untuk site "${siteConfig.label}" belum dikonfigurasi.`);
  }

  // Paksa flushing kalkulasi formula sheet sebelum mengecek baris terisi & export PDF
  SpreadsheetApp.flush();

  const lastDataRow = getLastPopulatedDataRow_(reportSheet, PDF_CONFIG.REPORT_START_ROW);
  const maxRows = reportSheet.getMaxRows();
  const hideStartRow = lastDataRow + 1;
  const numRowsToHide = maxRows - hideStartRow + 1;
  let hidRows = false;

  try {
    if (numRowsToHide > 0) {
      reportSheet.hideRows(hideStartRow, numRowsToHide);
      hidRows = true;
      SpreadsheetApp.flush();
    }

    const folder = DriveApp.getFolderById(siteConfig.folderId);
    const token = ScriptApp.getOAuthToken();

    // Tanggal & jam saat laporan di-upload ke Google Drive
    const { strTanggal, strJam } = formatTanggalUpload_();

    const fileName = PDF_CONFIG.FILENAME_STYLE === "PARENTHESES"
      ? `${reportType} (${siteConfig.label}) (${strTanggal}) (${strJam}).pdf`
      : `${reportType} ${siteConfig.label} ${strTanggal} ${strJam}.pdf`;

    const exportUrl =
      "https://docs.google.com/spreadsheets/d/" + ss.getId() + "/export" +
      "?format=pdf" +
      "&gid=" + reportSheet.getSheetId() +
      "&size=A4" +
      "&portrait=true" +
      "&fitw=true" +
      "&sheetnames=false" +
      "&printtitle=false" +
      "&pagenumbers=false" +
      "&gridlines=false" +
      "&fzr=false" +
      "&top_margin=0.30" +
      "&bottom_margin=0.30" +
      "&left_margin=0.30" +
      "&right_margin=0.30";

    const response = UrlFetchApp.fetch(exportUrl, {
      headers: {
        Authorization: "Bearer " + token
      },
      muteHttpExceptions: true
    });

    const responseCode = response.getResponseCode();
    if (responseCode !== 200) {
      throw new Error(
        "Gagal export PDF untuk sheet '" + reportSheet.getName() +
        "'. HTTP " + responseCode +
        ". Body: " + response.getContentText()
      );
    }

    const file = folder.createFile(response.getBlob().setName(fileName));
    Logger.log(`[SUKSES] Row ${rowNumber} -> PDF berhasil dibuat: ${file.getName()} (s/d baris ${lastDataRow})`);
  } finally {
    if (hidRows) {
      reportSheet.showRows(hideStartRow, numRowsToHide);
      SpreadsheetApp.flush();
    }
  }
}

// ==========================================
// PENGATURAN BASELINE (MANUAL & MENU UI)
// ==========================================

/**
 * Menambahkan menu kustom di Spreadsheet saat file dibuka
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('âš™ï¸ Otomasi PDF')
    .addItem('â–¶ï¸ Jalankan Cek Data Sekarang', 'testPDFManual')
    .addSeparator()
    .addItem('ðŸŽ¯ Set Baseline Baris (Dialog)', 'setBaselineManualUI')
    .addItem('ðŸ”„ Reset Baseline (Default)', 'resetLastProcessedRow')
    .addItem('ðŸ“Š Cek Status Baseline', 'cekStatusBaseline')
    .addToUi();
}

function setBaselineManualUI() {
  const ui = SpreadsheetApp.getUi();
  const response = ui.prompt(
    'Set Baseline Baris Terakhir',
    'Masukkan nomor baris terakhir yang ingin dijadikan acuan (baseline):',
    ui.ButtonSet.OK_CANCEL
  );

  if (response.getSelectedButton() == ui.Button.OK) {
    const inputRow = parseInt(response.getResponseText().trim(), 10);

    if (isNaN(inputRow) || inputRow < 1) {
      ui.alert('Error', 'Nomor baris tidak valid. Harap masukkan angka yang benar.', ui.ButtonSet.OK);
      return;
    }

    PropertiesService.getScriptProperties().setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(inputRow));
    ui.alert('Sukses', 'Baseline berhasil diset ke row ' + inputRow + '.', ui.ButtonSet.OK);
    Logger.log("Baseline diset manual ke row " + inputRow);
  }
}

function setBaselineKeBarisTertentu(nomorBaris) {
  const targetRow = nomorBaris || PDF_CONFIG.DEFAULT_BASELINE_ROW;
  PropertiesService.getScriptProperties().setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(targetRow));
  Logger.log("Baseline berhasil diset manual ke row " + targetRow);
}

function resetLastProcessedRow() {
  const defaultRow = PDF_CONFIG.DEFAULT_BASELINE_ROW;
  PropertiesService.getScriptProperties().setProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW, String(defaultRow));
  Logger.log("Baseline berhasil di-reset ke DEFAULT_BASELINE_ROW: " + defaultRow);

  try {
    const ui = SpreadsheetApp.getUi();
    ui.alert(
      'Reset Berhasil',
      `Baseline telah dikembalikan ke baris default (Row ${defaultRow}). Eksekusi berikutnya akan memproses baris setelah Row ${defaultRow}.`,
      ui.ButtonSet.OK
    );
  } catch (e) {
    // Aman jika dipanggil di luar konteks UI aktif
  }
}

function cekStatusBaseline() {
  const props = PropertiesService.getScriptProperties();
  const savedLastRow = props.getProperty(PDF_CONFIG.PROPERTY_KEY_LAST_ROW);
  const statusText = savedLastRow
    ? `Baseline saat ini: Row ${savedLastRow}`
    : `Baseline belum diset (default: Row ${PDF_CONFIG.DEFAULT_BASELINE_ROW})`;

  Logger.log(statusText);

  try {
    const ui = SpreadsheetApp.getUi();
    ui.alert('Status Baseline', statusText, ui.ButtonSet.OK);
  } catch (e) {
    // Aman jika dipanggil di luar konteks UI aktif
  }
}

function testPDFManual() {
  cekDanBuatPDF();
}
