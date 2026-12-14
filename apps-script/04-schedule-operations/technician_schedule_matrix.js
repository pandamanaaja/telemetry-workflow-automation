/**
 * ============================================================================
 * CENTRAL TECHNICIAN SCHEDULE MATRIX v5.5
 * Pulls monthly technician schedules, converts color-coded cells to shift codes, and builds daily transpose tables.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
 * =========================================================================
 * KONFIGURASI TERPUSAT JADWAL IVM (FULL AUTO FINAL SAFE V5.5)
 * =========================================================================
 * 1. 'Rumus Warna' : Menampung tabel jadwal, TABEL KONVERSI KODE, 
 *                    dan TABEL TRANSPOSE HARIAN (Vertikal: 31 Baris x 9 Kolom).
 * 2. 'Draft Jadwal': Master 15 teknisi utuh. Baris 12-19 membaca rumus dari 'Rumus Warna'.
 * 3. 'Copy of 1 - 15' & 'Copy of 16 - 31': Otomatis update C1:C2 (Periode Absensi).
 * 4. MENU PEMULIHAN: Tombol 'Pulihkan Tab Draft Jadwal' untuk mereset tabel jika terganggu.
 * =========================================================================
 */
const JADWAL_CONFIG = {
  SOURCE_SPREADSHEET_ID: "YOUR_GOOGLE_ID",
  TARGET_NAMES: [
    "Technician",
    "Technician",
    "Technician",
    "Technician",
    "Technician",
    "Technician",
    "Technician",
    "Technician"
  ],
  BORDER_COLOR: "#d0d0d0",
  TIMEZONE: "Asia/Jakarta"
};

const NAMA_BULAN_INDO = [
  "Januari", "Februari", "Maret", "April", "Mei", "Juni",
  "Juli", "Agustus", "September", "Oktober", "November", "Desember"
];

function getUiSafely_() {
  try { return SpreadsheetApp.getUi(); } catch (e) { return null; }
}

function kirimNotifikasi_(ui, title, message) {
  if (ui) {
    ui.alert(title, message, ui.ButtonSet.OK);
  } else {
    console.log(`[${title}] ${message}`);
  }
}

function toColLetter_(col) {
  let temp, letter = '';
  while (col > 0) {
    temp = (col - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    col = Math.floor((col - temp - 1) / 26);
  }
  return letter;
}

function ambilPilihanBulanTahun_(targetSS) {
  if (!targetSS) return "";
  const activeSheet = targetSS.getActiveSheet();
  const rumusSheet  = targetSS.getSheetByName("Rumus Warna");
  const draftSheet  = targetSS.getSheetByName("Draft Jadwal");

  const candidates = [
    rumusSheet ? rumusSheet.getRange("B1").getValue() : null,
    activeSheet ? activeSheet.getRange("B1").getValue() : null,
    (draftSheet && draftSheet.getRange("C2").getValue()) 
      ? `${draftSheet.getRange("C2").getValue()} ${draftSheet.getRange("C3").getValue()}` : null,
    (activeSheet && activeSheet.getRange("C2").getValue()) 
      ? `${activeSheet.getRange("C2").getValue()} ${activeSheet.getRange("C3").getValue()}` : null,
    targetSS.getActiveCell() ? targetSS.getActiveCell().getValue() : null
  ];

  for (const raw of candidates) {
    if (!raw) continue;
    let text = "";
    if (raw instanceof Date) {
      text = `${NAMA_BULAN_INDO[raw.getMonth()]} ${raw.getFullYear()}`;
    } else {
      text = String(raw).trim();
    }
    const lower = text.toLowerCase();
    const hasMonth = NAMA_BULAN_INDO.some(b => lower.includes(b.toLowerCase()));
    if (hasMonth) {
      const parts = text.split(/\s+/).filter(Boolean);
      if (parts.length === 1) {
        let yr = new Date().getFullYear();
        if (draftSheet) {
          const valC3 = draftSheet.getRange("C3").getValue();
          if (valC3 && !isNaN(parseInt(valC3, 10))) yr = parseInt(valC3, 10);
        }
        return `${parts[0]} ${yr}`;
      }
      return text;
    }
  }

  return "";
}

function cariSheetSumberCerdas_(allSheets, kataBulan, kataTahun) {
  const bulanAbbr = kataBulan.slice(0, 3);
  const tahun2Digit = kataTahun ? kataTahun.slice(-2) : "";

  for (const sh of allSheets) {
    const n = sh.getName().toLowerCase();
    if ((n.includes(kataBulan) || n.includes(bulanAbbr)) && kataTahun && n.includes(kataTahun)) return sh;
  }
  if (tahun2Digit) {
    for (const sh of allSheets) {
      const n = sh.getName().toLowerCase();
      if ((n.includes(kataBulan) || n.includes(bulanAbbr)) && n.includes(tahun2Digit)) return sh;
    }
  }
  for (const sh of allSheets) {
    if (sh.getName().toLowerCase().includes(kataBulan)) return sh;
  }
  for (const sh of allSheets) {
    if (sh.getName().toLowerCase().includes(bulanAbbr)) return sh;
  }
  return null;
}

function cariBarisTeknisi_(targetName, rowMap, sourceValues, nameColIdx) {
  const targetClean = targetName.toLowerCase().replace(/[^a-z0-9]/g, ' ').trim();
  if (rowMap[targetClean] !== undefined) return rowMap[targetClean];

  const targetWords = targetClean.split(/\s+/).filter(w => w.length >= 3);
  const primaryWord = targetWords[0] || targetClean;

  for (let r = 0; r < sourceValues.length; r++) {
    const srcVal = String(sourceValues[r][nameColIdx] || "").toLowerCase();
    const srcWords = srcVal.replace(/[^a-z0-9]/g, ' ').split(/\s+/);
    if (srcWords.includes(primaryWord)) return r;
  }
  for (let r = 0; r < sourceValues.length; r++) {
    const srcVal = String(sourceValues[r][nameColIdx] || "").toLowerCase();
    if (srcVal.includes(primaryWord)) return r;
  }
  return -1;
}

/**
 * MENU CUSTOM GOOGLE SHEETS
 */
function onOpen() {
  const ui = getUiSafely_();
  if (!ui) return;
  ui.createMenu('ðŸ” Jadwal IVM')
    .addItem('1. Tarik Jadwal (Pilih dari B1 / C2)', 'jadwalIVMB1')
    .addItem('2. Tarik Jadwal (Bulan Ini)', 'jadwalIVMBulanIni')
    .addSeparator()
    .addItem('ðŸ› ï¸ Pulihkan / Reset Tab Draft Jadwal', 'pulihkanDraftJadwal')
    .addToUi();
}

function jadwalIVMB1() {
  const ui = getUiSafely_();
  const targetSS = SpreadsheetApp.getActiveSpreadsheet();
  if (!targetSS) return;

  let pilihan = ambilPilihanBulanTahun_(targetSS);

  if (!pilihan && ui) {
    const resp = ui.prompt(
      "Pilih Bulan & Tahun",
      "Ketik Bulan dan Tahun yang ingin ditarik:\n(Contoh: Maret 2026)",
      ui.ButtonSet.OK_CANCEL
    );
    if (resp.getSelectedButton() === ui.Button.OK) {
      pilihan = resp.getResponseText().trim();
    }
  }

  if (!pilihan) {
    kirimNotifikasi_(ui, "Batal", "Penarikan jadwal dibatalkan atau pilihan bulan kosong.");
    return;
  }

  prosesTarikJadwal(pilihan);
}

function jadwalIVMBulanIni() {
  const now = new Date();
  const monthIdx = Number(Utilities.formatDate(now, JADWAL_CONFIG.TIMEZONE, "M")) - 1;
  const yearNum = Number(Utilities.formatDate(now, JADWAL_CONFIG.TIMEZONE, "yyyy"));
  const pilihanAuto = `${NAMA_BULAN_INDO[monthIdx]} ${yearNum}`;

  prosesTarikJadwal(pilihanAuto);
}

/**
 * FUNGSI UTAMA: PROSES TARIK DATA JADWAL
 */
function prosesTarikJadwal(pilihanBulanTahun) {
  const ui = getUiSafely_();
  const targetSS = SpreadsheetApp.getActiveSpreadsheet();
  if (!targetSS) return;

  const rumusWarnaSheet = targetSS.getSheetByName("Rumus Warna") || targetSS.getSheets()[0];
  if (!rumusWarnaSheet) {
    kirimNotifikasi_(ui, "Error", "Tab 'Rumus Warna' tidak ditemukan.");
    return;
  }

  let sourceSS;
  try {
    sourceSS = SpreadsheetApp.openById(JADWAL_CONFIG.SOURCE_SPREADSHEET_ID);
  } catch (err) {
    kirimNotifikasi_(ui, "Error Koneksi", "Gagal membuka file sumber jadwal. Pastikan ID valid dan memiliki akses.");
    return;
  }

  const bagian = pilihanBulanTahun.toLowerCase().split(/\s+/).filter(Boolean);
  const kataBulan = bagian[0] || "";
  const kataTahun = bagian.length > 1 ? bagian[1] : "";
  
  const monthIndex = NAMA_BULAN_INDO.findIndex(b => b.toLowerCase() === kataBulan);
  const yearVal = parseInt(kataTahun, 10) || new Date().getFullYear();

  const allSheets = sourceSS.getSheets();
  const sourceSheet = cariSheetSumberCerdas_(allSheets, kataBulan, kataTahun);

  if (!sourceSheet) {
    const daftarNamaTab = allSheets.map(s => `"${s.getName()}"`).join(", ");
    kirimNotifikasi_(ui, "Sheet Tidak Ditemukan", `Tab untuk '${pilihanBulanTahun}' tidak ditemukan di file sumber!\n\nTab yang tersedia:\n${daftarNamaTab}`);
    return;
  }

  // 1. Update Metadata Periode di Tab Terkait
  if (monthIndex !== -1) {
    const namaBulanKapital = kataBulan.charAt(0).toUpperCase() + kataBulan.slice(1);
    const maxDaysInMonth = new Date(yearVal, monthIndex + 1, 0).getDate();
    const sheetsInTarget = targetSS.getSheets();

    for (let s = 0; s < sheetsInTarget.length; s++) {
      const sh = sheetsInTarget[s];
      const sName = sh.getName().toLowerCase();

      if (sName.includes("1 - 15") || sName.includes("1-15") || (sName.includes("15") && !sName.includes("16"))) {
        sh.getRange("C1:C2").setValues([[`: 1 s/d 15 ${namaBulanKapital}`], [`: ${yearVal}`]]);
      } else if (sName.includes("16 - 31") || sName.includes("16-31") || sName.includes("16")) {
        sh.getRange("C1:C2").setValues([[`: 16 s/d ${maxDaysInMonth} ${namaBulanKapital}`], [`: ${yearVal}`]]);
      } else if (sName.includes("draft jadwal") || sName.includes("jadwal kerja")) {
        sh.getRange("C2").setValue(namaBulanKapital);
        sh.getRange("C3").setValue(yearVal);
      } else if (sName.includes("rumus warna") || sName.includes("rumus")) {
        sh.getRange("B1").setValue(`${namaBulanKapital} ${yearVal}`);
      }
    }
  }

  // 2. Ambil data sumber
  const sourceDataRange = sourceSheet.getDataRange();
  const sourceValues    = sourceDataRange.getValues();
  const sourceBg        = sourceDataRange.getBackgrounds();
  const sourceFC        = sourceDataRange.getFontColors();
  const sourceFW        = sourceDataRange.getFontWeights();

  if (sourceValues.length < 2) {
    kirimNotifikasi_(ui, "Data Kosong", `Sheet sumber '${sourceSheet.getName()}' tidak memiliki baris data.`);
    return;
  }

  let nameColIdx = -1;
  let headerRowCandidate = -1;

  for (let r = 0; r < Math.min(10, sourceValues.length); r++) {
    for (let c = 0; c < Math.min(6, sourceValues[r].length); c++) {
      const val = String(sourceValues[r][c] || "").trim().toLowerCase();
      if (val === "teknisi" || val === "nama" || val === "nama teknisi") {
        nameColIdx = c;
        headerRowCandidate = r;
        break;
      }
    }
    if (nameColIdx !== -1) break;
  }

  if (nameColIdx === -1) {
    nameColIdx = 0;
    headerRowCandidate = 3;
  }

  function parseDayNumber(cellVal) {
    if (cellVal instanceof Date) return cellVal.getDate();
    if (typeof cellVal === "number") return (cellVal >= 1 && cellVal <= 31) ? Math.floor(cellVal) : NaN;
    if (!cellVal) return NaN;
    const num = parseInt(String(cellVal).trim(), 10);
    return (!isNaN(num) && num >= 1 && num <= 31) ? num : NaN;
  }

  let dateRowIdx = headerRowCandidate + 1;
  let dayRowIdx  = headerRowCandidate;

  let dateNumbersCount1 = 0;
  let dateNumbersCount2 = 0;
  if (sourceValues[dateRowIdx]) {
    for (let c = nameColIdx + 1; c < sourceValues[dateRowIdx].length; c++) {
      if (!isNaN(parseDayNumber(sourceValues[dateRowIdx][c]))) dateNumbersCount1++;
    }
  }
  if (sourceValues[dayRowIdx]) {
    for (let c = nameColIdx + 1; c < sourceValues[dayRowIdx].length; c++) {
      if (!isNaN(parseDayNumber(sourceValues[dayRowIdx][c]))) dateNumbersCount2++;
    }
  }

  if (dateNumbersCount2 > dateNumbersCount1) {
    dateRowIdx = headerRowCandidate;
    dayRowIdx = headerRowCandidate + 1;
  }

  let lastDateCol = nameColIdx;
  for (let c = nameColIdx + 1; c < sourceValues[dateRowIdx].length; c++) {
    if (!isNaN(parseDayNumber(sourceValues[dateRowIdx][c]))) lastDateCol = c;
  }

  const totalColsNeeded = (lastDateCol - nameColIdx) + 1;
  if (totalColsNeeded < 2) {
    kirimNotifikasi_(ui, "Format Tidak Sesuai", `Gagal mendeteksi kolom tanggal di sheet sumber.`);
    return;
  }

  const rowMap = {};
  for (let r = 0; r < sourceValues.length; r++) {
    const raw = String(sourceValues[r][nameColIdx] || "").trim().toLowerCase().replace(/\s+/g, ' ');
    if (raw) rowMap[raw] = r;
  }

  // 3. Bersihkan Area Kerja HANYA di 'Rumus Warna'
  const clearRows = Math.max(rumusWarnaSheet.getLastRow() - 4, 75);
  const clearCols = Math.max(rumusWarnaSheet.getLastColumn(), totalColsNeeded);
  rumusWarnaSheet.getRange(5, 1, clearRows, clearCols)
                 .clearContent()
                 .clearFormat()
                 .setBorder(false, false, false, false, false, false);

  // 4. Tulis Header Harian di 'Rumus Warna'
  const dayRowData = sourceValues[dayRowIdx].slice(nameColIdx + 1, lastDateCol + 1);
  const dateRowData = sourceValues[dateRowIdx].slice(nameColIdx + 1, lastDateCol + 1);

  for (let d = 0; d < dateRowData.length; d++) {
    const dayNum = parseDayNumber(dateRowData[d]);
    if (!isNaN(dayNum)) dateRowData[d] = dayNum;
  }

  dayRowData.unshift("Teknisi");
  dateRowData.unshift("");

  const headerRange = rumusWarnaSheet.getRange(5, 1, 2, totalColsNeeded);
  headerRange.setValues([dayRowData, dateRowData])
             .setBackgrounds([new Array(totalColsNeeded).fill("#ffffff"), new Array(totalColsNeeded).fill("#c9daf8")])
             .setFontColors([new Array(totalColsNeeded).fill("#000000"), new Array(totalColsNeeded).fill("#1155cc")])
             .setFontWeight("bold")
             .setHorizontalAlignment("center")
             .setVerticalAlignment("middle")
             .setBorder(true, true, true, true, true, true, JADWAL_CONFIG.BORDER_COLOR, SpreadsheetApp.BorderStyle.SOLID);

  // 5. Tulis Jadwal 9 Teknisi Target di 'Rumus Warna'
  const targetNames = JADWAL_CONFIG.TARGET_NAMES;
  const newValues = [];
  const newBg     = [];
  const newFC     = [];
  const newFW     = [];
  let foundCount  = 0;

  for (let k = 0; k < targetNames.length; k++) {
    const foundRow = cariBarisTeknisi_(targetNames[k], rowMap, sourceValues, nameColIdx);

    if (foundRow !== -1) {
      foundCount++;
      const scheduleOnly = sourceValues[foundRow].slice(nameColIdx + 1, lastDateCol + 1);
      const bgOnly       = sourceBg[foundRow].slice(nameColIdx + 1, lastDateCol + 1);
      const fcOnly       = sourceFC[foundRow].slice(nameColIdx + 1, lastDateCol + 1);
      const fwOnly       = sourceFW[foundRow].slice(nameColIdx + 1, lastDateCol + 1);

      scheduleOnly.unshift(targetNames[k]);
      bgOnly.unshift("#ffffff");
      fcOnly.unshift("#000000");
      fwOnly.unshift("bold");

      newValues.push(scheduleOnly);
      newBg.push(bgOnly);
      newFC.push(fcOnly);
      newFW.push(fwOnly);
    } else {
      const emptyRow = new Array(totalColsNeeded).fill("");
      emptyRow[0] = targetNames[k];
      newValues.push(emptyRow);

      const bgEmpty = new Array(totalColsNeeded).fill("#ffffff");
      const fcEmpty = new Array(totalColsNeeded).fill("#000000");
      const fwEmpty = new Array(totalColsNeeded).fill("normal");
      fwEmpty[0] = "bold";

      newBg.push(bgEmpty);
      newFC.push(fcEmpty);
      newFW.push(fwEmpty);
    }
  }

  const startRowJadwal = 7;
  rumusWarnaSheet.getRange(startRowJadwal, 1, newValues.length, totalColsNeeded)
                 .setValues(newValues)
                 .setBackgrounds(newBg)
                 .setFontColors(newFC)
                 .setFontWeights(newFW)
                 .setVerticalAlignment("middle")
                 .setBorder(true, true, true, true, true, true, JADWAL_CONFIG.BORDER_COLOR, SpreadsheetApp.BorderStyle.SOLID);

  rumusWarnaSheet.getRange(startRowJadwal, 1, newValues.length, 1).setHorizontalAlignment("left").setFontWeight("bold");
  rumusWarnaSheet.getRange(startRowJadwal, 2, newValues.length, totalColsNeeded - 1).setHorizontalAlignment("center");
  rumusWarnaSheet.setColumnWidth(1, 140);

  // 6. Tulis TABEL KONVERSI KODE di 'Rumus Warna'
  const headerRowConverted = startRowJadwal + newValues.length + 1;
  const startRowConverted  = headerRowConverted + 1;
  const convertedValues    = [];

  for (let i = 0; i < newValues.length; i++) {
    const convertedRow = [targetNames[i]];
    for (let j = 1; j < totalColsNeeded; j++) {
      convertedRow.push(konversiKodeWarna(newValues[i][j], newBg[i][j]));
    }
    convertedValues.push(convertedRow);
  }

  rumusWarnaSheet.getRange(headerRowConverted, 1).setValue("TABEL KONVERSI KODE").setFontWeight("bold").setFontSize(11);
  rumusWarnaSheet.getRange(startRowConverted, 1, convertedValues.length, totalColsNeeded)
                 .setValues(convertedValues)
                 .setHorizontalAlignment("center")
                 .setVerticalAlignment("middle")
                 .setBorder(true, true, true, true, true, true, JADWAL_CONFIG.BORDER_COLOR, SpreadsheetApp.BorderStyle.SOLID);

  rumusWarnaSheet.getRange(startRowConverted, 1, convertedValues.length, 1).setHorizontalAlignment("left").setFontWeight("bold");

  // 7. TABEL TRANSPOSE HARIAN VERTIKAL (30/31 Baris x 9 Kolom Teknisi)
  const startRowTranspose = startRowConverted + convertedValues.length + 1;
  rumusWarnaSheet.getRange(startRowTranspose, 1).setValue("TABEL TRANSPOSE HARIAN").setFontWeight("bold").setFontSize(11);

  const numDays = totalColsNeeded - 1;
  const numTechs = convertedValues.length;
  const transposedData = [];

  for (let d = 1; d <= numDays; d++) {
    const dayRow = [];
    for (let t = 0; t < numTechs; t++) {
      dayRow.push(convertedValues[t][d] || "");
    }
    transposedData.push(dayRow);
  }

  if (transposedData.length > 0) {
    rumusWarnaSheet.getRange(startRowTranspose + 1, 1, 40, Math.max(numTechs, 15))
                   .clearContent()
                   .clearFormat()
                   .setBorder(false, false, false, false, false, false);

    rumusWarnaSheet.getRange(startRowTranspose + 1, 1, transposedData.length, numTechs)
                   .setValues(transposedData)
                   .setHorizontalAlignment("center")
                   .setVerticalAlignment("middle")
                   .setBorder(true, true, true, true, true, true, JADWAL_CONFIG.BORDER_COLOR, SpreadsheetApp.BorderStyle.SOLID);
  }

  SpreadsheetApp.flush();
  kirimNotifikasi_(ui, "Tarik Jadwal Sukses", `Berhasil menarik jadwal '${sourceSheet.getName()}'!\n- Transpose Harian: ${transposedData.length} Hari x ${numTechs} Teknisi vertikal.\n- Tab Absensi & Draft Jadwal terupdate.`);
}

/**
 * FUNGSI 3: MEMULIHKAN / MERESET TAB 'DRAFT JADWAL' SECARA OTOMATIS
 * Mengembalikan master 15 teknisi utuh dan menghubungkan rumus ke 'Rumus Warna'.
 */
function pulihkanDraftJadwal() {
  const ui = getUiSafely_();
  const targetSS = SpreadsheetApp.getActiveSpreadsheet();
  if (!targetSS) return;

  const draftSheet = targetSS.getSheetByName("Draft Jadwal");
  if (!draftSheet) {
    kirimNotifikasi_(ui, "Error", "Tab 'Draft Jadwal' tidak ditemukan.");
    return;
  }

  // 1. Bersihkan seluruh area yang terganggu (Baris 4 ke bawah)
  const lastRow = Math.max(draftSheet.getLastRow(), 70);
  const lastCol = Math.max(draftSheet.getLastColumn(), 36);
  draftSheet.getRange(4, 1, lastRow - 3, lastCol)
            .clearContent()
            .clearFormat()
            .setBorder(false, false, false, false, false, false);

  // Bersihkan teks periode/tanggal acak di sel B1 dan C1
  draftSheet.getRange("B1:C1").clearContent();

  // 2. Setel Judul & Bulan/Tahun di Bagian Atas
  draftSheet.getRange("A1").setValue("JADWAL TEKNISI STASIUN TRANSMISI JAKARTA").setFontWeight("bold").setFontSize(12);
  draftSheet.getRange("A2").setValue("Bulan").setFontWeight("bold");
  draftSheet.getRange("A3").setValue("Tahun").setFontWeight("bold");

  let bulanAktif = "Maret";
  let tahunAktif = 2026;
  const rumusSheet = targetSS.getSheetByName("Rumus Warna");
  if (rumusSheet) {
    const valB1 = String(rumusSheet.getRange("B1").getValue() || "").trim();
    const parts = valB1.split(/\s+/).filter(Boolean);
    if (parts.length >= 1) bulanAktif = parts[0];
    if (parts.length >= 2) tahunAktif = parseInt(parts[1], 10) || 2026;
  }

  draftSheet.getRange("C2").setValue(bulanAktif).setFontWeight("bold");
  draftSheet.getRange("C3").setValue(tahunAktif).setFontWeight("bold");

  // 3. Tulis Header Kolom di Baris 4
  const headerCols = ["NO", "NIK", "NAMA", "COMPANY"];
  for (let d = 1; d <= 31; d++) headerCols.push(d);

  draftSheet.getRange(4, 1, 1, headerCols.length)
            .setValues([headerCols])
            .setFontWeight("bold")
            .setHorizontalAlignment("center")
            .setVerticalAlignment("middle")
            .setBackground("#ffffff")
            .setBorder(true, true, true, true, true, true, JADWAL_CONFIG.BORDER_COLOR, SpreadsheetApp.BorderStyle.SOLID);

  // 4. Data Master 15 Teknisi (Baris 5 s/d 19)
  const masterTeknisi = [
    [1, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [2, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [3, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [4, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [5, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [6, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [7, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [8, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [9, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [10, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [11, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [12, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [13, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [14, "YOUR_EMPLOYEE_ID", "Technician", "9/30/2026"],
    [15, "", "Technician", "9/30/2026"]
  ];

  const dataRows = [];
  for (let i = 0; i < masterTeknisi.length; i++) {
    const row = [...masterTeknisi[i]];
    for (let d = 1; d <= 31; d++) row.push("");
    dataRows.push(row);
  }

  draftSheet.getRange(5, 1, dataRows.length, headerCols.length)
            .setValues(dataRows)
            .setVerticalAlignment("middle")
            .setBorder(true, true, true, true, true, true, JADWAL_CONFIG.BORDER_COLOR, SpreadsheetApp.BorderStyle.SOLID);

  draftSheet.getRange(5, 1, dataRows.length, 1).setHorizontalAlignment("center");
  draftSheet.getRange(5, 2, dataRows.length, 1).setHorizontalAlignment("center").setNumberFormat("@");
  draftSheet.getRange(5, 3, dataRows.length, 1).setHorizontalAlignment("left");
  draftSheet.getRange(5, 4, dataRows.length, 1).setHorizontalAlignment("center");
  draftSheet.getRange(5, 5, dataRows.length, 31).setHorizontalAlignment("center");

  // 5. Pasang Rumus Referensi ke 'Rumus Warna' pada Baris 12 s/d 19
  const outsourcingFormulas = [];
  for (let techIdx = 0; techIdx < 8; techIdx++) {
    const sourceRow = 18 + techIdx;
    const rowFormula = [];
    for (let day = 1; day <= 31; day++) {
      const colLetter = toColLetter_(day + 1); // Tanggal 1 ada di Kolom B (2) 'Rumus Warna'
      rowFormula.push(`='Rumus Warna'!${colLetter}${sourceRow}`);
    }
    outsourcingFormulas.push(rowFormula);
  }

  draftSheet.getRange(12, 5, outsourcingFormulas.length, 31).setFormulas(outsourcingFormulas);

  SpreadsheetApp.flush();
  kirimNotifikasi_(ui, "Sukses Pemulihan", "Tab 'Draft Jadwal' berhasil dipulihkan ke format master 15 teknisi dengan rumus otomatis terhubung!");
}

function konversiKodeWarna(val, bg) {
  const value = String(val == null ? "" : val).trim();
  const backgroundColor = String(bg || "").toLowerCase();

  const YELLOW_SHADES = new Set(["#ffff00", "#fff2cc", "#ffe599", "#ffd966"]);
  const GREEN_SHADES  = new Set(["#92d050", "#38761d", "#6aa84f", "#8fce00", "#d9ead3", "#b6d7a8"]);
  const RED_SHADES    = new Set(["#ff0000", "#f44336", "#e6b8b8", "#fce5cd", "#f4ccd0"]);
  const BLUE_SHADES   = new Set(["#00ffff", "#00b0f0", "#9fc5e8", "#c9daf8", "#4a86e8"]);

  const isYellow = YELLOW_SHADES.has(backgroundColor);
  const isGreen  = GREEN_SHADES.has(backgroundColor);
  const isRed    = RED_SHADES.has(backgroundColor);
  const isBlue   = BLUE_SHADES.has(backgroundColor);

  const valUpper = value.toUpperCase();

  if (valUpper === "DT") return "C47*";
  if (valUpper === "FS") return "C47'";
  if (valUpper === "SAKIT") return "SAKIT";
  if ((isYellow || isGreen) && valUpper === "OFF") return "OFF";
  if (isRed && valUpper === "CUTI") return "CUTI";
  if (isBlue && valUpper === "TL") return "D49*";

  if (isYellow) {
    switch (value) {
      case "1":  return "C15";
      case "2":  return "C31";
      case "3":  return "C47";
      case "1*": return "D49";
      case "3*": return "D50";
      default:   return value;
    }
  } 
  
  if (isGreen) {
    switch (value) {
      case "1":  return "C17";
      case "2":  return "C33";
      case "3":  return "C01";
      case "1*": return "D53";
      case "3*": return "D54";
      default:   return value;
    }
  }

  return value;
}
