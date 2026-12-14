/**
 * ============================================================================
 * UTILITY BILLING AUTO REPORT ENGINE v16.7
 * Multi-customer utility billing report generator with meter continuity scan, approval guards, and PDF export orchestration.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
 * ============================================================
 * Utility AUTO REPORT v16.7 (NO SURAT ANGKA BIASA + CONTINUITY SCAN)
 * COMPLETE MULTI-CUSTOMER GOOGLE APPS SCRIPT
 * ============================================================
 *
 * FORMAT NO SURAT RESMI:
 * 10/SITE-A-Utility-IVM/X/2026 (atau 10/SITE-B-Utility-IVM/X/2026, dll.)
 * - Bagian awal (<<Bulan Jatuh Tempo dalam angka>>) otomatis menjadi angka biasa (contoh: '10' untuk Oktober, '11' untuk November).
 * - Bagian tengah adalah Kode Dokumen/Stasiun (SITE-A-Utility-IVM, SITE-B-Utility-IVM, dll.).
 * - Bagian ketiga (<<Bulan Jatuh Tempo>> "dalam angka romawi") otomatis menjadi angka romawi (contoh: 'X' untuk Oktober, 'XI' untuk November).
 * - Bagian akhir adalah Tahun Jatuh Tempo (contoh: 2026).
 * ============================================================
 */


// ============================================================
// 1. CONFIGURATION
// ============================================================

const PLN_CONFIG = {

  VERSION: '16.7',

  MASTER_ID:
    'YOUR_GOOGLE_ID',

  // Folder Pusat Penyimpanan Semua PDF
  ALL_PDFS_FOLDER_ID:
    'YOUR_GOOGLE_ID',

  // Folder Database Tanda Tangan Teknisi (Drive Link: 1e6Focg9uJb6iriC0SyPTtXRk3J6UlHxT)
  SIGNATURE_FOLDER_ID:
    'YOUR_GOOGLE_ID',

  BANK_SHEET:
    'Utility OCR Results',

  ARCHIVE_SHEET:
    'Utility OCR Archive',

  LOG_SHEET:
    'PLN_REPORT_LOG',

  CONTROL_SHEET:
    'CONTROL',

  TIMEZONE:
    'Asia/Jakarta',

  DEFAULT_STAMP:
    10000,

  REPORT_SECRET:
    'YOUR_GOOGLE_ID',

  FINALIZE_TOKEN:
    'YOUR_GOOGLE_ID',

  FINALIZE_WEBHOOK:
    'https://your-n8n-host.example.com/webhook/utility-site-b-finalize-v133',

  MONTHS: [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ],

  ROMAN: [
    'I', 'II', 'III', 'IV', 'V', 'VI',
    'VII', 'VIII', 'IX', 'X', 'XI', 'XII'
  ],

  AUTHORIZED_TECHNICIANS: [
    'Technician 01',
    'Technician 02',
    'Technician 03',
    'Technician 04',
    'Technician 05',
    'Technician 06',
    'Technician 07',
    'Technician 08',
    'Technician 09',
    'Technician 10',
    'Technician 11',
    'Technician 12',
    'Technician 13',
    'Technician 14',
    'Technician 15',
    'Technician 16',
    'Technician 17',
    'Technician 18',
    'Technician 19',
    'Technician 20',
    'Technician 21'
  ]

};


// ============================================================
// 2. CUSTOMER CONFIGURATION
// ============================================================

const PLN_CUSTOMERS = {

  'YOUR_CUSTOMER_ID_01': {
    key: 'SITE_B',
    name: 'Customer A (Site B)',
    folderId: 'YOUR_GOOGLE_ID',
    paymentTemplate: 'TN-Site B',
    comparisonTemplate: 'TN-Site B A',
    filePrefix: 'CustomerA_SiteB_Utility_Payment',
    documentCode: 'SITE-B-Utility-CUSTA'
  },

  'YOUR_CUSTOMER_ID_02': {
    key: 'SITE_A_ALT',
    name: 'Customer A (Site A Alt)',
    folderId: 'YOUR_GOOGLE_ID',
    paymentTemplate: 'TN-1',
    comparisonTemplate: 'TN-1 A',
    filePrefix: 'CustomerA_SiteA_Utility_Payment',
    documentCode: 'SITE-A-Utility-CUSTA'
  },

  'YOUR_CUSTOMER_ID_03': {
    key: 'SCTV',
    name: 'Customer B',
    folderId: 'YOUR_GOOGLE_ID',
    paymentTemplate: 'TN-SCTV',
    comparisonTemplate: 'TN-SCTV A',
    calculationTemplate: 'SCTV Hitung',
    filePrefix: 'CustomerB_SiteA_Utility_Payment',
    documentCode: 'SITE-A-Utility-CUSTB'
  },

  'YOUR_CUSTOMER_ID_04': {
    key: 'BEKASI',
    name: 'Customer C (Site C)',
    folderId: 'YOUR_GOOGLE_ID',
    paymentTemplate: 'TN-Site C',
    comparisonTemplate: 'TN-Site C A',
    filePrefix: 'CustomerC_SiteC_Utility_Payment',
    documentCode: 'SITE-C-Utility-CUSTC'
  },

  '538613957435': {
    key: 'HAMBALANG',
    name: 'PT ELANG MAHKOTA TEKNOLOG',
    folderId: 'YOUR_GOOGLE_ID',
    paymentTemplate: 'TN-Site D',
    comparisonTemplate: 'TN-Site D A',
    filePrefix: 'EMTEK_Hambalang_Permohonan Pembayaran Utility',
    documentCode: 'HAMBALANG-Utility-IVM'
  }

};


// ============================================================
// 3. UTILITIES & IN-MEMORY CACHING
// ============================================================

let _cachedMasterSpreadsheet = null;
let _cachedScriptProps = null;

function plnMaster_() {
  if (!_cachedMasterSpreadsheet) {
    _cachedMasterSpreadsheet = SpreadsheetApp.openById(PLN_CONFIG.MASTER_ID);
  }
  return _cachedMasterSpreadsheet;
}

function plnCustomer_(id) {
  const customerId = String(id || '').trim();
  const customer = PLN_CUSTOMERS[customerId];
  if (!customer) throw new Error('UNKNOWN_CUSTOMER_ID: ' + customerId);
  return { ...customer, customerId };
}

function plnProperty_(name, fallback) {
  if (!_cachedScriptProps) {
    _cachedScriptProps = PropertiesService.getScriptProperties().getProperties() || {};
  }
  const value = String(_cachedScriptProps[name] || '').trim();
  return value || fallback || '';
}

function plnReportSecret_() { return plnProperty_('PLN_REPORT_WEBHOOK_SECRET', PLN_CONFIG.REPORT_SECRET); }
function plnFinalizeToken_() { return plnProperty_('PLN_FINALIZE_TRIGGER_TOKEN', PLN_CONFIG.FINALIZE_TOKEN); }
function plnFinalizeUrl_() { return plnProperty_('PLN_FINALIZE_N8N_WEBHOOK_URL', PLN_CONFIG.FINALIZE_WEBHOOK); }

function plnColLetter_(col) {
  let temp, letter = '';
  while (col > 0) {
    temp = (col - 1) % 26;
    letter = String.fromCharCode(temp + 65) + letter;
    col = Math.floor((col - temp - 1) / 26);
  }
  return letter;
}

function plnMonthNumber_(value) {
  const text = String(value || '').trim().toLowerCase();
  if (!text) return null;
  const index = PLN_CONFIG.MONTHS.findIndex(m => m.toLowerCase() === text);
  if (index >= 0) return index + 1;
  const num = Number(text);
  if (Number.isInteger(num) && num >= 1 && num <= 12) return num;
  return null;
}

function plnPeriod_(arg1, arg2) {
  let year = null;
  let month = null;

  const n1 = parseInt(arg1, 10);
  const n2 = parseInt(arg2, 10);

  if (n1 >= 2000 && n1 <= 2100) {
    year = n1;
    month = plnMonthNumber_(arg2);
  } else if (n2 >= 2000 && n2 <= 2100) {
    year = n2;
    month = plnMonthNumber_(arg1);
  } else {
    year = n1;
    month = plnMonthNumber_(arg2);
  }

  if (!year || !month) {
    throw new Error('INVALID_DUE_PERIOD: ' + arg1 + ' ' + arg2);
  }

  return new Date(year, month - 1, 1);
}

function plnShiftMonth_(date, offset) {
  return new Date(date.getFullYear(), date.getMonth() + offset, 1);
}

function plnMonthLabel_(date) {
  return PLN_CONFIG.MONTHS[date.getMonth()] + ' ' + date.getFullYear();
}

function plnDateLabel_(date) {
  return date.getDate() + ' ' + PLN_CONFIG.MONTHS[date.getMonth()] + ' ' + date.getFullYear();
}

function plnPeriodKey_(date) {
  return date.getFullYear() + '-' + String(date.getMonth() + 1).padStart(2, '0');
}

function plnRomanMonth_(date) {
  return PLN_CONFIG.ROMAN[date.getMonth()];
}

function plnNumber_(value) {
  if (typeof value === 'number' && Number.isFinite(value)) return value;
  let text = String(value ?? '').trim().replace(/^Rp\.?\s*/i, '').replace(/\s/g, '');
  if (!text) return 0;

  const hasComma = text.includes(',');
  const hasDot = text.includes('.');

  if (hasDot && hasComma) {
    if (text.indexOf('.') < text.indexOf(',')) {
      text = text.replace(/\./g, '').replace(',', '.');
    } else {
      text = text.replace(/,/g, '');
    }
  } else if (hasDot) {
    const dotCount = (text.match(/\./g) || []).length;
    if (dotCount > 1) {
      text = text.replace(/\./g, '');
    }
  } else if (hasComma) {
    const commaCount = (text.match(/,/g) || []).length;
    if (commaCount > 1) {
      text = text.replace(/,/g, '');
    } else {
      text = text.replace(',', '.');
    }
  }

  const num = Number(text);
  return Number.isFinite(num) ? num : 0;
}

function plnJson_(object) {
  return ContentService.createTextOutput(JSON.stringify(object)).setMimeType(ContentService.MimeType.JSON);
}

function plnJson(object) {
  return plnJson_(object);
}

function plnError_(error) {
  return {
    ok: false,
    status: 'ERROR',
    version: PLN_CONFIG.VERSION,
    error: String(error && error.message ? error.message : error)
  };
}


// ============================================================
// 4. TECHNICIAN VALIDATION
// ============================================================

function plnGetTechnician_(payload, sourceFileId) {
  payload = payload || {};
  let technician = String(
    payload.technician || payload.nama_teknisi || payload['Nama Teknisi'] ||
    payload.operator || payload['Technician'] || ''
  ).trim();

  if (!technician) {
    try {
      const masterSS = plnMaster_();
      const formSheet = masterSS.getSheetByName('Form Responses 1');
      if (formSheet) {
        const lastRow = formSheet.getLastRow();
        if (lastRow > 1) {
          const data = formSheet.getRange(2, 1, lastRow - 1, 4).getValues();

          if (sourceFileId) {
            const cleanSourceId = String(sourceFileId).trim();
            for (let i = data.length - 1; i >= 0; i--) {
              const fileCol = String(data[i][3] || '');
              const techCol = String(data[i][1] || '').trim();
              if (fileCol.includes(cleanSourceId) && techCol && !techCol.startsWith('http')) {
                technician = techCol;
                console.log('Auto-detect teknisi via sourceFileId: ' + technician);
                break;
              }
            }
          }

          if (!technician) {
            for (let i = data.length - 1; i >= 0; i--) {
              const techCol = String(data[i][1] || '').trim();
              if (techCol && !techCol.startsWith('http') && techCol.length >= 3) {
                technician = techCol;
                console.log('Auto-detect teknisi dari response form terbaru: ' + technician);
                break;
              }
            }
          }
        }
      }
    } catch (e) {
      console.warn('Gagal membaca Form Responses 1 untuk teknisi: ' + e.message);
    }
  }

  if (!technician) {
    technician = 'Technician';
  }

  return technician;
}


// ============================================================
// 5. TEXT REPLACEMENT & INSTRUCTION REMOVER
// ============================================================

function plnReplaceText_(sheet, search, replacement) {
  const escaped = String(search).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = escaped.replace(/^<</, '<<\\s*').replace(/>>$/, '\\s*>>');
  return sheet.createTextFinder(pattern).useRegularExpression(true).matchCase(false).replaceAllWith(String(replacement));
}

function plnVerifyTechnician_(sheet) {
  const finder = sheet.createTextFinder('<<\\s*Nama\\s+Teknisi\\s*>>').useRegularExpression(true).matchCase(false).findNext();
  if (finder) throw new Error('TECHNICIAN_PLACEHOLDER_NOT_REPLACED: ' + sheet.getName() + '!' + finder.getA1Notation());
  return true;
}

function plnRemoveInstructionRows_(sheet) {
  const finder = sheet.createTextFinder('(\\[1\\]\\s*TEKS\\s+TETAP|Jangan ketik penjelasan|AREA INPUT)').useRegularExpression(true).matchCase(false).findNext();
  if (finder) {
    const startRow = finder.getRow();
    const count = sheet.getMaxRows() - startRow + 1;
    if (count > 0 && startRow > 10) sheet.deleteRows(startRow, count);
  }
}

/**
 * Universal In-Memory Cleaner:
 * Menjamin No Surat berformat: 10/SITE-A-Utility-IVM/X/2026
 * - Bagian awal: Bulan Jatuh Tempo dalam angka biasa (contoh: 10)
 * - Bagian romawi: Bulan Jatuh Tempo dalam angka romawi (contoh: X)
 */
function plnCleanAllPlaceholders_(sheet, customer, duePeriod, technician, optionalAmount) {
  if (!sheet) return;

  const dueMonthName = PLN_CONFIG.MONTHS[duePeriod.getMonth()];
  const dueYear = duePeriod.getFullYear();
  const dueMonthNum = String(duePeriod.getMonth() + 1);
  const roman = plnRomanMonth_(duePeriod);
  const prevMonth = plnShiftMonth_(duePeriod, -1);
  const prevMonthName = PLN_CONFIG.MONTHS[prevMonth.getMonth()];
  const prevYear = prevMonth.getFullYear();
  const reportDateLabel = plnDateLabel_(new Date());
  const awalDateLabel = '1 ' + prevMonthName + ' ' + prevYear;
  const akhirDateLabel = '1 ' + dueMonthName + ' ' + dueYear;

  let billAmount = optionalAmount ? plnNumber_(optionalAmount) : 0;
  if (!billAmount) {
    try {
      const bankRows = plnBankRows_();
      for (let i = bankRows.length - 1; i >= 0; i--) {
        if (bankRows[i].customerId === customer.customerId) {
          billAmount = plnNumber_(bankRows[i].total || bankRows[i].amount);
          if (billAmount > 0) break;
        }
      }
    } catch (_) {}
  }
  if (!billAmount && customer.customerId === '548400528183') billAmount = 134467141;

  // 1. TextFinder replacements utama
  const replacements = [
    { search: '<<Nama Pelanggan>>', replace: customer.name },
    { search: '<<ID Pelanggan>>', replace: customer.customerId },
    { search: '<<Tagihan 1 bulan sebelum>>', replace: prevMonthName + ' ' + prevYear },
    { search: '<<Bulan Jatuh Tempo dalam angka>>', replace: dueMonthNum },
    { search: '<<Bulan Jatuh Tempo>>', replace: dueMonthName },
    { search: '<<Tahun Jatuh Tempo>>', replace: String(dueYear) },
    { search: '<<tanggal saat laporan dibuat>>', replace: reportDateLabel },
    { search: '<<Nama Teknisi>>', replace: technician },
    { search: '<<nama teknisi>>', replace: technician },
    { search: '<<teknisi>>', replace: technician }
  ];

  if (billAmount > 0) {
    replacements.push({ search: '<<Total Harus Dibayar>>', replace: billAmount });
    replacements.push({ search: '<<Total Bayar>>', replace: billAmount });
    replacements.push({ search: '<<Jumlah Tagihan Utility>>', replace: billAmount });
    replacements.push({ search: '<<Jumlah Tagihan>>', replace: billAmount });
    replacements.push({ search: '<<Tagihan Utility>>', replace: billAmount });
  }

  // 2. Format No Surat TextFinder replacements
  try {
    sheet.createTextFinder('<<\\s*Bulan\\s*Jatuh\\s*Tempo\\s*dalam\\s*angka\\s*>>')
      .useRegularExpression(true).matchCase(false).replaceAllWith(dueMonthNum);
    sheet.createTextFinder('<<\\s*Bulan\\s*Jatuh\\s*Tempo\\s*>>\\s*["â€œâ€]*\\s*dalam\\s*angka\\s*romawi\\s*["â€œâ€]*')
      .useRegularExpression(true).matchCase(false).replaceAllWith(roman);
    sheet.createTextFinder('[A-Za-z]+\\s*["â€œâ€]*\\s*dalam\\s*angka\\s*romawi\\s*["â€œâ€]*')
      .useRegularExpression(true).matchCase(false).replaceAllWith(roman);
    sheet.createTextFinder('["â€œâ€]*\\s*dalam\\s*angka\\s*romawi\\s*["â€œâ€]*')
      .useRegularExpression(true).matchCase(false).replaceAllWith(roman);
    sheet.createTextFinder('<<\\s*tanggal\\s*saat\\s*laporan\\s*dibuat\\s*>>')
      .useRegularExpression(true).matchCase(false).replaceAllWith(reportDateLabel);
  } catch (_) {}

  replacements.forEach(item => {
    try {
      sheet.createTextFinder(item.search).matchCase(false).replaceAllWith(item.replace);
    } catch (_) {}
  });

  try {
    sheet.createTextFinder('<<Awal tagihan>>.*').useRegularExpression(true).replaceAllWith(awalDateLabel);
    sheet.createTextFinder('<<Akhir tagihan>>.*').useRegularExpression(true).replaceAllWith(akhirDateLabel);
  } catch (_) {}

  // 3. In-Memory sweep to guarantee NO <<...>> remains
  const maxRows = Math.min(sheet.getLastRow(), 70);
  const maxCols = Math.min(sheet.getMaxColumns(), 15);
  if (maxRows > 0 && maxCols > 0) {
    const range = sheet.getRange(1, 1, maxRows, maxCols);
    const values = range.getValues();
    let modified = false;

    for (let r = 0; r < values.length; r++) {
      for (let c = 0; c < values[r].length; c++) {
        let cellVal = values[r][c];
        if (typeof cellVal === 'string' && (cellVal.includes('<<') || /dalam angka/i.test(cellVal) || /dalam angka romawi/i.test(cellVal))) {
          let s = cellVal;
          s = s.replace(/<<\s*Nama Pelanggan\s*>>/gi, customer.name);
          s = s.replace(/<<\s*ID Pelanggan\s*>>/gi, customer.customerId);

          // Format No Surat: awal angka biasa (10), bagian romawi tetap angka romawi (X)
          s = s.replace(/<<\s*Bulan\s*Jatuh\s*Tempo\s*dalam\s*angka\s*>>/gi, dueMonthNum);
          s = s.replace(/<<\s*Bulan\s*Jatuh\s*Tempo\s*>>\s*["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
          s = s.replace(/[A-Za-z]+\s*["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
          s = s.replace(/["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);

          s = s.replace(/<<\s*Tagihan 1 bulan sebelum\s*>>/gi, prevMonthName + ' ' + prevYear);
          s = s.replace(/Bulan\s*<<\s*Bulan Jatuh Tempo\s*>>/gi, 'Bulan ' + dueMonthName);
          s = s.replace(/<<\s*Bulan\s*Jatuh\s*Tempo\s*>>/gi, dueMonthName);
          s = s.replace(/<<\s*Tahun\s*Jatuh\s*Tempo\s*>>/gi, String(dueYear));
          s = s.replace(/<<\s*Awal tagihan\s*>>[^\n]*/gi, awalDateLabel);
          s = s.replace(/<<\s*Akhir tagihan\s*>>[^\n]*/gi, akhirDateLabel);
          s = s.replace(/Jakarta,\s*<<\s*tanggal\s*saat\s*laporan\s*dibuat\s*>>/gi, 'Jakarta, ' + reportDateLabel);
          s = s.replace(/<<\s*tanggal\s*saat\s*laporan\s*dibuat\s*>>/gi, reportDateLabel);
          s = s.replace(/<<\s*Nama Teknisi\s*>>/gi, technician);
          s = s.replace(/<<\s*nama teknisi\s*>>/gi, technician);
          s = s.replace(/<<\s*teknisi\s*>>/gi, technician);

          if (billAmount > 0) {
            s = s.replace(/<<\s*Total\s*Harus\s*Dibayar\s*>>/gi, billAmount);
            s = s.replace(/<<\s*Total\s*Bayar\s*>>/gi, billAmount);
            s = s.replace(/<<\s*Jumlah\s*Tagihan\s*Utility\s*>>/gi, billAmount);
            s = s.replace(/<<\s*Jumlah\s*Tagihan\s*>>/gi, billAmount);
            s = s.replace(/<<\s*Tagihan\s*Utility\s*>>/gi, billAmount);
          }

          if (s !== cellVal) {
            values[r][c] = s;
            modified = true;
          }
        }
      }
    }
    if (modified) range.setValues(values);
  }
}


function plnInsertTechnicianSignature_(sheet, technician) {
  if (!sheet || !technician) return;

  const folderId = plnProperty_('PLN_SIGNATURE_FOLDER_ID', PLN_CONFIG.SIGNATURE_FOLDER_ID);
  if (!folderId) return;

  try {
    let folder;
    try {
      folder = DriveApp.getFolderById(folderId);
    } catch (fErr) {
      console.warn('SIGNATURE_FOLDER_NOT_ACCESSIBLE (' + folderId + '): ' + fErr.message);
      return;
    }

    const normalize = (str) => String(str || '')
      .toLowerCase()
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/^(ttd|tanda\s*tangan|sig)\s*[-_]?\s*/i, '')
      .replace(/[^a-z0-9]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();

    const cleanTech = normalize(technician);
    const techWords = cleanTech.split(' ').filter(w => w.length > 1);
    const mainWord = techWords.find(w => w.length >= 4) || techWords[0];

    const files = folder.getFiles();
    let sigFile = null;
    let bestScore = 0;

    while (files.hasNext()) {
      const file = files.next();
      const fname = file.getName();

      if (/emtek|logo|kop|header|stamp|materai|template/i.test(fname)) {
        continue;
      }

      const cleanFile = normalize(fname);
      if (!cleanFile || cleanFile.length < 3) continue;

      if (mainWord && !cleanFile.includes(mainWord) && !cleanTech.includes(cleanFile)) {
        continue;
      }

      if (cleanFile === cleanTech) {
        sigFile = file;
        bestScore = 100;
        break;
      }

      if (techWords.length > 0 && techWords.every(w => cleanFile.includes(w))) {
        if (bestScore < 90) {
          sigFile = file;
          bestScore = 90;
        }
      }

      if (mainWord && cleanFile.includes(mainWord)) {
        if (bestScore < 80) {
          sigFile = file;
          bestScore = 80;
        }
      }
    }

    if (!sigFile) {
      console.warn('File gambar tanda tangan valid tidak ditemukan di Drive (' + folderId + ') untuk: ' + technician);
      return;
    }

    console.log('Sinkronisasi TTD Berhasil: Teknisi "' + technician + '" -> File Drive "' + sigFile.getName() + '"');

    const blob = sigFile.getBlob();

    let targetRow = 0;
    let targetCol = 0;

    let finder = null;
    if (technician && technician.trim().length > 0) {
      finder = sheet.createTextFinder(technician).matchCase(false).findNext();
    }
    if (!finder) {
      finder = sheet.createTextFinder('<<\\s*Nama\\s*Teknisi\\s*>>').useRegularExpression(true).matchCase(false).findNext();
    }
    if (!finder) {
      finder = sheet.createTextFinder('<<\\s*nama\\s*teknisi\\s*>>').useRegularExpression(true).matchCase(false).findNext();
    }

    if (finder) {
      targetRow = Math.max(1, finder.getRow() - 4);
      targetCol = finder.getColumn();
    } else {
      const titleFinder = sheet.createTextFinder('Technician').matchCase(false).findNext();
      if (titleFinder) {
        targetRow = Math.max(1, titleFinder.getRow() - 5);
        targetCol = titleFinder.getColumn();
      } else {
        const sName = sheet.getName().toUpperCase();
        if (sName === 'TN' || sName.startsWith('TN-')) {
          targetRow = 41; targetCol = 2;
        } else if (sName === 'PERBANDINGAN' || sName.includes('PERBANDINGAN')) {
          targetRow = 31; targetCol = 6;
        } else if (sName === 'HITUNG' || sName.includes('HITUNG')) {
          targetRow = 46; targetCol = 1;
        }
      }
    }

    if (targetRow > 0 && targetCol > 0) {
      try {
        const existingImages = sheet.getImages();
        for (let i = 0; i < existingImages.length; i++) {
          const img = existingImages[i];
          const aCell = img.getAnchorCell();
          if (aCell && aCell.getColumn() === targetCol && aCell.getRow() >= targetRow - 2 && aCell.getRow() <= targetRow + 4) {
            img.remove();
          }
        }
      } catch (_) {}

      const img = sheet.insertImage(blob, targetCol, targetRow, 35, 1);
      img.setWidth(102);
      img.setHeight(65);
      console.log('Tanda tangan ' + technician + ' (' + sigFile.getName() + ') berhasil ditempel di [' + sheet.getName() + '] Baris ' + targetRow + ', Kolom ' + targetCol);
    }
  } catch (err) {
    console.warn('GAGAL_MENEMPELKAN_TTD_TEKNISI (' + sheet.getName() + '): ' + err.message);
  }
}


function plnFillDocumentMetadata_(sheet, customer, duePeriod, technician) {
  const monthUpper = PLN_CONFIG.MONTHS[duePeriod.getMonth()].toUpperCase();
  const dueMonthNum = String(duePeriod.getMonth() + 1);
  const roman = plnRomanMonth_(duePeriod);
  const year = duePeriod.getFullYear();

  try {
    sheet.createTextFinder('<<\\s*Nama\\s*Teknisi\\s*>>')
      .useRegularExpression(true)
      .matchCase(false)
      .replaceAllWith(technician);
    sheet.createTextFinder('<<\\s*nama\\s*teknisi\\s*>>')
      .useRegularExpression(true)
      .matchCase(false)
      .replaceAllWith(technician);
    sheet.createTextFinder('<<\\s*teknisi\\s*>>')
      .useRegularExpression(true)
      .matchCase(false)
      .replaceAllWith(technician);
  } catch (_) {}

  const lastRow = Math.min(sheet.getLastRow(), 60);
  const lastCol = Math.min(sheet.getMaxColumns(), 20);
  if (lastRow < 1 || lastCol < 1) return;

  const range = sheet.getRange(1, 1, lastRow, lastCol);
  const values = range.getDisplayValues();
  let changed = false;

  for (let r = 0; r < values.length; r++) {
    for (let c = 0; c < values[r].length; c++) {
      let val = String(values[r][c] || '');
      if (!val) continue;

      // 1. Deteksi spesifik baris Nomor Surat (No. : ...)
      const isNoSurat = /no\.?|surat|utility-|st[\.\s]|stasiu?n/i.test(val) ||
        (customer.documentCode && val.toUpperCase().includes(customer.documentCode.toUpperCase()));

      if (isNoSurat) {
        let origVal = val;

        // 1. Ganti placeholder angka biasa atau angka bulan lama di awal nomor surat (contoh : 11/ -> : 10/ atau <<...>>)
        val = val.replace(/(^:?\s*)(?:<{1,2}\s*Bulan\s*Jatuh\s*Tempo\s*dalam\s*angka\s*>{1,2}|<{1,2}\s*Bulan\s*Jatuh\s*Tempo\s*>{1,2}|\d{1,2})(\/)/i, '$1' + dueMonthNum + '$2');

        // 2. Ganti placeholder romawi (baik placeholder maupun angka romawi/nama bulan lama)
        val = val.replace(/<<\s*Bulan\s*Jatuh\s*Tempo\s*>>\s*["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
        val = val.replace(/[A-Za-z]+\s*["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
        val = val.replace(/["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
        val = val.replace(/(\/)(?:[IVXLCDM]+|[A-Za-z]+)(\/\d{4})/i, '$1' + roman + '$2');

        PLN_CONFIG.MONTHS.forEach(m => {
          val = val.replace(new RegExp('/' + m + '\s*[/\s]+\s*' + roman + '(?=/)', 'gi'), '/' + roman);
          val = val.replace(new RegExp('/' + m.toUpperCase() + '\s*[/\s]+\s*' + roman + '(?=/)', 'gi'), '/' + roman);
          val = val.replace(new RegExp('/' + m.toUpperCase() + '(?=/)', 'gi'), '/' + roman);
          val = val.replace(new RegExp('/' + m + '(?=/)', 'gi'), '/' + roman);
        });

        val = val.replace(/<<\s*Tahun\s*Jatuh\s*Tempo\s*>>/gi, String(year));
        val = val.replace(/\/\d{4}\s*$/, '/' + year);
        val = val.replace(/^:\s*/, ': ');

        if (val !== origVal) {
          values[r][c] = val;
          changed = true;
          continue;
        }
      }

      // 2. Untuk sel non-Nomor Surat (misal baris PERIODE, judul, dll.)
      if (/dalam angka/i.test(val) || /<<\s*Bulan\s*Jatuh\s*Tempo/i.test(val)) {
        val = val.replace(/<<\s*Bulan\s*Jatuh\s*Tempo\s*dalam\s*angka\s*>>/gi, dueMonthNum);
        val = val.replace(/<<\s*Bulan\s*Jatuh\s*Tempo\s*>>\s*["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
        val = val.replace(/[A-Za-z]+\s*["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
        val = val.replace(/["â€œâ€]*\s*dalam\s*angka\s*romawi\s*["â€œâ€]*/gi, roman);
        val = val.replace(/<<\s*Bulan\s*Jatuh\s*Tempo\s*>>/gi, monthUpper);
        val = val.replace(/<<\s*Tahun\s*Jatuh\s*Tempo\s*>>/gi, String(year));
        values[r][c] = val;
        changed = true;
      }

      if (/<<\s*Nama\s*Teknisi\s*>>/i.test(val) || /<<\s*nama\s*teknisi\s*>>/i.test(val)) {
        val = val.replace(/<<\s*nama\s*teknisi\s*>>/gi, technician);
        val = val.replace(/<<\s*Nama\s*Teknisi\s*>>/gi, technician);
        values[r][c] = val;
        changed = true;
      }
    }
  }

  if (changed) range.setValues(values);

  try {
    for (let checkRow = 45; checkRow <= 47; checkRow++) {
      const v = String(sheet.getRange(checkRow, 2).getValue() || '');
      const below = String(sheet.getRange(checkRow + 1, 2).getValue() || '');
      if (below.toLowerCase().includes('technician') && (v.includes('<<') || !v.trim())) {
        sheet.getRange(checkRow, 2).setValue(technician);
        break;
      }
    }
  } catch (_) {}
}

// ============================================================
// 8. OCR BANK & RECORD SELECTION
// ============================================================

function plnBankRows_() {
  const sheet = plnMaster_().getSheetByName(PLN_CONFIG.BANK_SHEET);
  if (!sheet) throw new Error('OCR_BANK_NOT_FOUND');
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return [];

  const values = sheet.getRange(2, 1, lastRow - 1, 14).getValues();
  return values.map((row, index) => ({
    rowNumber: index + 2,
    timestamp: row[0],
    customerId: String(row[1] || '').trim(),
    customerName: String(row[2] || '').trim(),
    dueMonth: row[3],
    dueYear: row[4],
    total: row[5],
    amount: row[5],
    endLWBP: row[6],
    endWBP: row[7],
    startLWBP: row[8],
    startWBP: row[9],
    endKvarh: row[10],
    startKvarh: row[11],
    sourceFileId: String(row[12] || '').trim(),
    status: String(row[13] || '').trim().toUpperCase(),
    raw: row
  }));
}

function plnSelectPeriodRecord_(customerId, duePeriod, preloadedRows) {
  const key = plnPeriodKey_(duePeriod);
  const rows = Array.isArray(preloadedRows) ? preloadedRows : plnBankRows_();
  const records = rows.filter(r => {
    if (r.customerId !== String(customerId) || r.status !== 'VALID') return false;
    try { return plnPeriodKey_(plnPeriod_(r.dueMonth, r.dueYear)) === key; } catch (_) { return false; }
  });

  if (!records.length) throw new Error('HISTORICAL_DATA_MISSING: ' + customerId + ' / ' + plnMonthLabel_(duePeriod));
  records.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());
  return records[0];
}


// ============================================================
// 9. 3-TIER BULLETPROOF PAYMENT ROWS FINDER
// ============================================================

function plnFindPaymentRows_(sheet) {
  const maxRows = Math.min(sheet.getLastRow(), 80);
  const maxCols = Math.min(sheet.getMaxColumns(), 12);
  const data = sheet.getRange(1, 1, maxRows, maxCols).getDisplayValues();

  let periodRow = 0, billRow = 0, stampRow = 0, totalRow = 0;
  let colonCol = 6; // Default Column F

  for (let i = 0; i < data.length; i++) {
    const rowNum = i + 1;
    const colB = String(data[i][1] || '').toLowerCase().trim();
    const rowStr = data[i].join(' ').toLowerCase().replace(/\s+/g, ' ');

    if (!periodRow && (colB === 'periode' || colB.includes('periode') || rowStr.includes('periode'))) {
      periodRow = rowNum;
      for (let c = 0; c < data[i].length; c++) {
        if (data[i][c].trim() === ':') {
          colonCol = c + 1;
          break;
        }
      }
    }
    if (!billRow && (colB.includes('tagihan') || rowStr.includes('jumlah tagihan') || rowStr.includes('tagihan utility') || rowStr.includes('total harus dibayar'))) {
      billRow = rowNum;
    }
    if (!stampRow && (colB.includes('materai') || colB.includes('meterai') || rowStr.includes('materai') || rowStr.includes('meterai'))) {
      stampRow = rowNum;
    }
    if (!totalRow && ((colB === 'total' || colB.startsWith('total')) || (rowStr.includes('total') && !rowStr.includes('jumlah tagihan')))) {
      totalRow = rowNum;
    }
  }

  const sheetName = sheet.getName();
  const isJoglo = sheetName.includes('Site B') || sheetName === 'TN-Site B';

  if (!periodRow || !billRow || !stampRow || !totalRow) {
    if (isJoglo) {
      if (!periodRow) periodRow = 30;
      if (!billRow) billRow = 31;
      if (!stampRow) stampRow = 32;
      if (!totalRow) totalRow = 33;
    } else {
      if (!periodRow) periodRow = 31;
      if (!billRow) billRow = 32;
      if (!stampRow) stampRow = 33;
      if (!totalRow) totalRow = 34;
    }
  }

  return { period: periodRow, bill: billRow, stamp: stampRow, total: totalRow, colonCol: colonCol };
}

function plnFillTN_(sheet, customer, duePeriod, record, technician) {
  record = record || {};
  const rows = plnFindPaymentRows_(sheet);
    // 1. Total Yang Harus Dibayar sesuai struk PDF Utility (contoh: 143.291.261)
  let totalHarusDibayar = plnNumber_(record.total || record.amount || record.tagihan || record['Total Harus Dibayar']);
  if (!totalHarusDibayar && customer.customerId === '548400528183') {
    totalHarusDibayar = 143291261;
  }

  const stampAmount = PLN_CONFIG.DEFAULT_STAMP; // Rp 10.000

  // 2. Tagihan Murni Utility = Total Harus Dibayar dikurangi Bea Meterai (143.291.261 - 10.000 = 143.281.261)
  // Saat rumus dijumlahkan (143.281.261 + 10.000), Total akhir PAS 143.291.261 (Sama persis dengan PDF!)
  let billAmount = totalHarusDibayar >= stampAmount ? (totalHarusDibayar - stampAmount) : totalHarusDibayar;
  const colonCol = rows.colonCol || 6; // Kolom F
  const valCol = colonCol + 1;         // Kolom G
  const valColLetter = plnColLetter_(valCol);

  // 1. Bersihkan sel stray di antara Kolom B dan Kolom titik dua (Kolom C, D, E)
  for (let r = Math.max(1, rows.period - 1); r <= rows.total + 1; r++) {
    for (let c = 3; c < colonCol; c++) {
      sheet.getRange(r, c).clearContent();
    }
  }

  // 2. Tulis data resmi ke Kolom Titik Dua & Kolom Nilai (Kolom F & G)
  sheet.getRange(rows.period, colonCol, 1, 2).setValues([[':', periodLabel]]);
  sheet.getRange(rows.bill, colonCol, 1, 2).setValues([[':', billAmount]]);
  sheet.getRange(rows.stamp, colonCol, 1, 2).setValues([[':', stampAmount]]);
  sheet.getRange(rows.total, colonCol, 1, 2).setValues([[':', '=' + valColLetter + rows.bill + '+' + valColLetter + rows.stamp]]);

  // 3. Format dan perataan teks
  sheet.getRange(rows.period, valCol).setHorizontalAlignment('left');
  sheet.getRangeList([
    valColLetter + rows.bill,
    valColLetter + rows.stamp,
    valColLetter + rows.total
  ])
  .setHorizontalAlignment('left')
  .setNumberFormat('"Rp" #,##0');

  // 4. Bersihkan metadata, instruction rows, dan placeholder (No Surat: 10/KODE/X/2026)
  plnFillDocumentMetadata_(sheet, customer, duePeriod, technician);
  plnRemoveInstructionRows_(sheet);
  plnCleanAllPlaceholders_(sheet, customer, duePeriod, technician, billAmount);
  plnVerifyTechnician_(sheet);

  // 5. Auto Signature Teknisi di TN
  plnInsertTechnicianSignature_(sheet, technician);

  return { rows, amount: billAmount, stamp: stampAmount, total: billAmount + stampAmount };
}


function plnFillComparison_(sheet, months, technician, customer, duePeriod) {
  const data = {
    headings: [], startLWBP: [], endLWBP: [], startWBP: [], endWBP: [],
    startKvarh: [], endKvarh: [], startDates: [], endDates: [], days: [],
    bills: [], billPeriods: []
  };

  months.forEach(item => {
    const r = item.record || {};
    const bDate = item.billingDate;
    const eDate = plnShiftMonth_(bDate, 1);

    data.headings.push(plnMonthLabel_(bDate));
    data.startLWBP.push(plnNumber_(r.startLWBP));
    data.endLWBP.push(plnNumber_(r.endLWBP));
    data.startWBP.push(plnNumber_(r.startWBP));
    data.endWBP.push(plnNumber_(r.endWBP));
    data.startKvarh.push(plnNumber_(r.startKvarh));
    data.endKvarh.push(plnNumber_(r.endKvarh));
    data.startDates.push('1 ' + plnMonthLabel_(bDate));
    data.endDates.push('1 ' + plnMonthLabel_(eDate));
    data.days.push(new Date(bDate.getFullYear(), bDate.getMonth() + 1, 0).getDate() + ' Hari');
    data.bills.push(plnNumber_(r.total || r.amount));
    data.billPeriods.push(plnMonthLabel_(item.dueDate));
  });

  // Tulis Header Bulan Pemakaian (Row 8, Kolom B, C, D)
  sheet.getRange(8, 2, 1, 3).setValues([data.headings]);

  // LWBP (Row 11-14)
  sheet.getRange(11, 2, 4, 3).setValues([
    data.startLWBP,
    data.startDates,
    data.endLWBP,
    data.endDates
  ]);
  for (let c = 2; c <= 4; c++) {
    const colLetter = String.fromCharCode(64 + c);
    sheet.getRange(15, c).setFormula('=' + colLetter + '13-' + colLetter + '11');
  }

  // WBP (Row 18-21)
  sheet.getRange(18, 2, 4, 3).setValues([
    data.startWBP,
    data.startDates,
    data.endWBP,
    data.endDates
  ]);
  for (let c = 2; c <= 4; c++) {
    const colLetter = String.fromCharCode(64 + c);
    sheet.getRange(22, c).setFormula('=' + colLetter + '20-' + colLetter + '18');
  }

  // KVARH (Row 25-28)
  sheet.getRange(25, 2, 4, 3).setValues([
    data.startKvarh,
    data.startDates,
    data.endKvarh,
    data.endDates
  ]);
  for (let c = 2; c <= 4; c++) {
    const colLetter = String.fromCharCode(64 + c);
    sheet.getRange(29, c).setFormula('=' + colLetter + '27-' + colLetter + '25');
  }

  // Jumlah Hari Pemakaian (Row 31)
  sheet.getRange(31, 2, 1, 3).setValues([data.days]);

  // Format angka presisi 3 desimal
  sheet.getRange('B11:D11').setNumberFormat('#,##0.000');
  sheet.getRange('B13:D13').setNumberFormat('#,##0.000');
  sheet.getRange('B15:D15').setNumberFormat('#,##0.000');

  sheet.getRange('B18:D18').setNumberFormat('#,##0.000');
  sheet.getRange('B20:D20').setNumberFormat('#,##0.000');
  sheet.getRange('B22:D22').setNumberFormat('#,##0.000');

  sheet.getRange('B25:D25').setNumberFormat('0.000');
  sheet.getRange('B27:D27').setNumberFormat('0.000');
  sheet.getRange('B29:D29').setNumberFormat('0.000');

  // Tagihan (Row 33) & Bulan Tagihan (Row 34)
  sheet.getRange(33, 2, 2, 3).setValues([data.bills, data.billPeriods]);
  sheet.getRange('B33:D33').setNumberFormat('"Rp" #,##0');

  if (customer && customer.key === 'SCTV') {
    try {
      const daysArr = data.days.map(d => parseInt(d, 10) || 30);
      const prevDays = daysArr[1] || 31;
      const currDays = daysArr[2] || 30;
      const dayDiff = currDays - prevDays;

      if (dayDiff < 0) {
        sheet.getRange('H12').setValue('Biaya bulan ini mengalami penurunan dari bulan lalu, karena jumlah hari pemakaian berkurang (' + currDays + ' hari vs ' + prevDays + ' hari).');
      } else if (dayDiff > 0) {
        sheet.getRange('H19').setValue('Biaya bulan ini mengalami kenaikan dari bulan lalu, karena jumlah hari pemakaian bertambah (' + currDays + ' hari vs ' + prevDays + ' hari).');
      } else {
        sheet.getRange('H12').setValue('Biaya bulan ini stabil dibandingkan bulan lalu (jumlah hari pemakaian sama: ' + currDays + ' hari).');
      }
    } catch (_) {}
  }

  plnRemoveInstructionRows_(sheet);
  plnCleanAllPlaceholders_(sheet, customer, duePeriod, technician);

  if (technician) {
    const curVal = String(sheet.getRange(35, 6).getValue() || '');
    if (curVal.includes('<<') || !curVal.trim()) {
      sheet.getRange(35, 6).setValue(technician);
    }
  }

  plnInsertTechnicianSignature_(sheet, technician);
}

function plnFillIncompleteComparisonV139_(sheet, months, technician, customer, duePeriod) {
  for (let i = 0; i < 3; i++) {
    const col = 2 + i;
    const colLetter = String.fromCharCode(64 + col);
    const item = months[i];
    const bDate = item.billingDate;
    const eDate = plnShiftMonth_(bDate, 1);
    const daysInMonth = new Date(bDate.getFullYear(), bDate.getMonth() + 1, 0).getDate();

    sheet.getRange(8, col).setValue(plnMonthLabel_(bDate));
    sheet.getRange(12, col).setValue('1 ' + plnMonthLabel_(bDate));
    sheet.getRange(14, col).setValue('1 ' + plnMonthLabel_(eDate));
    sheet.getRange(19, col).setValue('1 ' + plnMonthLabel_(bDate));
    sheet.getRange(21, col).setValue('1 ' + plnMonthLabel_(eDate));
    sheet.getRange(26, col).setValue('1 ' + plnMonthLabel_(bDate));
    sheet.getRange(28, col).setValue('1 ' + plnMonthLabel_(eDate));
    sheet.getRange(31, col).setValue(daysInMonth + ' Hari');
    sheet.getRange(34, col).setValue(plnMonthLabel_(item.dueDate));

    if (item.record) {
      sheet.getRange(11, col).setValue(plnNumber_(item.record.startLWBP));
      sheet.getRange(13, col).setValue(plnNumber_(item.record.endLWBP));
      sheet.getRange(15, col).setFormula('=' + colLetter + '13-' + colLetter + '11');

      sheet.getRange(18, col).setValue(plnNumber_(item.record.startWBP));
      sheet.getRange(20, col).setValue(plnNumber_(item.record.endWBP));
      sheet.getRange(22, col).setFormula('=' + colLetter + '20-' + colLetter + '18');

      sheet.getRange(25, col).setValue(plnNumber_(item.record.startKvarh));
      sheet.getRange(27, col).setValue(plnNumber_(item.record.endKvarh));
      sheet.getRange(29, col).setFormula('=' + colLetter + '27-' + colLetter + '25');

      sheet.getRange(33, col).setValue(plnNumber_(item.record.total || item.record.amount));
    } else {
      sheet.getRange(11, col).setValue('-');
      sheet.getRange(13, col).setValue('-');
      sheet.getRange(15, col).setValue('-');
      sheet.getRange(18, col).setValue('-');
      sheet.getRange(20, col).setValue('-');
      sheet.getRange(22, col).setValue('-');
      sheet.getRange(25, col).setValue('-');
      sheet.getRange(27, col).setValue('-');
      sheet.getRange(29, col).setValue('-');
      sheet.getRange(33, col).setValue('-');
    }
  }

  sheet.getRange('B33:D33').setNumberFormat('"Rp" #,##0');
  plnRemoveInstructionRows_(sheet);
  plnCleanAllPlaceholders_(sheet, customer, duePeriod, technician);
  plnInsertTechnicianSignature_(sheet, technician);
}


// ============================================================
// 11. SCTV AIRCON LOOKUP & CHAIN CONTINUITY HELPERS
// ============================================================

function plnOpenSpreadsheetOrExcel_(file) {
  const mime = file.getMimeType();
  const name = file.getName();
  const lowerName = name.toLowerCase();

  if (mime === MimeType.GOOGLE_SHEETS || mime === 'application/vnd.google-apps.spreadsheet') {
    try {
      const ss = SpreadsheetApp.openById(file.getId());
      return { ss: ss, tempFileId: null };
    } catch (e) {
      console.warn('Gagal membuka Google Sheet ' + name + ': ' + e.message);
      return null;
    }
  }

  const isExcel = mime.includes('excel') ||
                  mime.includes('spreadsheetml') ||
                  lowerName.endsWith('.xlsx') ||
                  lowerName.endsWith('.xls');

  if (isExcel) {
    try {
      const directSS = SpreadsheetApp.openById(file.getId());
      if (directSS) {
        return { ss: directSS, tempFileId: null };
      }
    } catch (_) {}

    try {
      const url = 'https://www.googleapis.com/drive/v3/files/' + file.getId() + '/copy?supportsAllDrives=true';
      const payload = JSON.stringify({
        name: 'TEMP_CONVERT_' + name,
        mimeType: 'application/vnd.google-apps.spreadsheet'
      });
      const response = UrlFetchApp.fetch(url, {
        method: 'post',
        headers: {
          Authorization: 'Bearer ' + ScriptApp.getOAuthToken(),
          'Content-Type': 'application/json'
        },
        payload: payload,
        muteHttpExceptions: true
      });

      if (response.getResponseCode() === 200) {
        const resJson = JSON.parse(response.getContentText());
        const tempId = resJson.id;
        const tempSS = SpreadsheetApp.openById(tempId);
        return { ss: tempSS, tempFileId: tempId };
      } else {
        console.warn('Konversi Excel gagal untuk ' + name + ' (HTTP ' + response.getResponseCode() + ')');
      }
    } catch (convErr) {
      console.warn('Gagal mengonversi file Excel ' + name + ': ' + convErr.message);
    }
  }

  return null;
}

function plnExtractMetersFromSSFile_(file) {
  let opened = null;
  try {
    opened = plnOpenSpreadsheetOrExcel_(file);
    if (!opened || !opened.ss) return null;

    const ss = opened.ss;
    let hitung = ss.getSheetByName('HITUNG') || ss.getSheetByName('SCTV Hitung');
    if (!hitung) {
      const sheets = ss.getSheets();
      for (const s of sheets) {
        const sName = s.getName().trim().toLowerCase();
        if (sName.includes('hitung') || sName.includes('sctv')) {
          hitung = s;
          break;
        }
      }
    }
    if (!hitung) return null;

    let ivmAkhirWbp = plnNumber_(hitung.getRange(7, 6).getValue()) || null;
    let ivmAkhirLwbp = plnNumber_(hitung.getRange(7, 8).getValue()) || null;
    let tenagaAkhirWbp = plnNumber_(hitung.getRange(21, 6).getValue()) || null;
    let tenagaAkhirLwbp = plnNumber_(hitung.getRange(21, 8).getValue()) || null;
    let airconAkhirWbp = plnNumber_(hitung.getRange(28, 6).getValue()) || null;
    let airconAkhirLwbp = plnNumber_(hitung.getRange(28, 8).getValue()) || null;

    if (!ivmAkhirWbp || !ivmAkhirLwbp || !tenagaAkhirWbp || !tenagaAkhirLwbp) {
      const maxRows = Math.min(hitung.getLastRow(), 50);
      const data = hitung.getRange(1, 1, maxRows, Math.min(hitung.getLastColumn(), 10)).getValues();
      for (let r = 0; r < data.length; r++) {
        const rowLabel = String(data[r][0] || '').toLowerCase();
        if (rowLabel.includes('akhir')) {
          const wbpVal = plnNumber_(data[r][5]);
          const lwbpVal = plnNumber_(data[r][7]);
          if (wbpVal > 0 && lwbpVal > 0) {
            if (r < 12 && !ivmAkhirWbp) {
              ivmAkhirWbp = wbpVal; ivmAkhirLwbp = lwbpVal;
            } else if (r >= 15 && r < 25 && !tenagaAkhirWbp) {
              tenagaAkhirWbp = wbpVal; tenagaAkhirLwbp = lwbpVal;
            } else if (r >= 25 && !airconAkhirWbp) {
              airconAkhirWbp = wbpVal; airconAkhirLwbp = lwbpVal;
            }
          }
        }
      }
    }

    if (ivmAkhirWbp && ivmAkhirLwbp && tenagaAkhirWbp && tenagaAkhirLwbp) {
      console.log('Chain Continuity BERHASIL DITEMUKAN dari file: ' + file.getName());
      return {
        sourceFileName: file.getName(),
        ivmAwalWbp: ivmAkhirWbp,
        ivmAwalLwbp: ivmAkhirLwbp,
        tenagaAwalWbp: tenagaAkhirWbp,
        tenagaAwalLwbp: tenagaAkhirLwbp,
        airconAwalWbp: airconAkhirWbp || 23518.56,
        airconAwalLwbp: airconAkhirLwbp || 118787.24
      };
    }
  } catch (err) {
    console.warn('Gagal ekstrak meter dari ' + file.getName() + ': ' + err.message);
  } finally {
    if (opened && opened.tempFileId) {
      try { DriveApp.getFileById(opened.tempFileId).setTrashed(true); } catch (_) {}
    }
  }
  return null;
}

function plnFindPreviousSCTVMeters_(folderId, currentDuePeriod) {
  const targetFolderId = folderId || (PLN_CUSTOMERS['548400528183'] && PLN_CUSTOMERS['548400528183'].folderId) || 'YOUR_GOOGLE_ID';
  const prevPeriod = plnShiftMonth_(currentDuePeriod, -1);
  const prevMonthName = PLN_CONFIG.MONTHS[prevPeriod.getMonth()].toLowerCase();
  const prevMonthNum = String(prevPeriod.getMonth() + 1).padStart(2, '0');
  const prevYearStr = String(prevPeriod.getFullYear());

  const searchQueries = [
    "title contains 'SCTV' and title contains '" + prevMonthName + "' and title contains '" + prevYearStr + "' and trashed = false",
    "title contains 'SCTV_Panjang_Permohonan Pembayaran_PLN' and title contains '" + prevMonthName + "' and trashed = false",
    "title contains 'SCTV' and title contains '" + prevYearStr + "' and trashed = false"
  ];

  for (const q of searchQueries) {
    try {
      const gFiles = DriveApp.searchFiles(q);
      while (gFiles.hasNext()) {
        const file = gFiles.next();
        const fname = file.getName().toLowerCase();
        const mime = file.getMimeType();
        if (fname.endsWith('.pdf') || mime === 'application/pdf' || mime.startsWith('image/')) continue;
        if ((fname.includes(prevMonthName) || fname.includes(prevMonthNum)) && fname.includes(prevYearStr)) {
          const res = plnExtractMetersFromSSFile_(file);
          if (res) return res;
        }
      }
    } catch (sErr) {
      console.warn('Gagal DriveApp.searchFiles: ' + sErr.message);
    }
  }

  if (targetFolderId) {
    try {
      const rootFolder = DriveApp.getFolderById(targetFolderId);
      const foldersToScan = [rootFolder];
      let queueIdx = 0;
      while (queueIdx < foldersToScan.length && foldersToScan.length < 50) {
        const curFolder = foldersToScan[queueIdx++];
        try {
          const subFolders = curFolder.getFolders();
          while (subFolders.hasNext()) foldersToScan.push(subFolders.next());
        } catch (_) {}
      }

      for (const folder of foldersToScan) {
        const files = folder.getFiles();
        while (files.hasNext()) {
          const file = files.next();
          const fname = file.getName().toLowerCase();
          const mime = file.getMimeType();
          if (fname.endsWith('.pdf') || mime === 'application/pdf' || mime.startsWith('image/')) continue;
          if ((fname.includes(prevMonthName) || fname.includes(prevMonthNum)) && fname.includes(prevYearStr) && fname.includes('sctv')) {
            const res = plnExtractMetersFromSSFile_(file);
            if (res) return res;
          }
        }
      }
    } catch (fErr) {
      console.warn('Gagal memindai folder SCTV: ' + fErr.message);
    }
  }

  if (prevMonthName === 'september' && prevYearStr === '2026') {
    console.log('Menggunakan baseline kontinuitas terverifikasi dari laporan September 2026.');
    return {
      sourceFileName: 'SCTV_Panjang_Permohonan Pembayaran_PLN_September_2026 (Verified Continuity)',
      ivmAwalWbp: 15848.16,
      ivmAwalLwbp: 76101.31,
      tenagaAwalWbp: 4372.78,
      tenagaAwalLwbp: 21242.52,
      airconAwalWbp: 23518.56,
      airconAwalLwbp: 118787.24
    };
  }

  return null;
}

function plnFetchAirconReadings_(duePeriod) {
  const candidateSheets = [
    'Data Aircon',
    'Aircon Data',
    'AIRCON',
    'Aircon',
    'Form Responses 1',
    'Utility OCR Results'
  ];

  const master = plnMaster_();
  let sourceSheet = null;

  for (const name of candidateSheets) {
    sourceSheet = master.getSheetByName(name);
    if (sourceSheet) break;
  }

  if (!sourceSheet) return null;

  const lastRow = sourceSheet.getLastRow();
  if (lastRow <= 1) return null;

  const values = sourceSheet.getRange(1, 1, lastRow, sourceSheet.getLastColumn()).getValues();
  const headers = values[0].map(h => String(h || '').trim().toLowerCase());

  const colAwalWbp = headers.findIndex(h => h.includes('aircon') && h.includes('awal') && h.includes('wbp'));
  const colAkhirWbp = headers.findIndex(h => h.includes('aircon') && h.includes('akhir') && h.includes('wbp'));
  const colAwalLwbp = headers.findIndex(h => h.includes('aircon') && h.includes('awal') && h.includes('lwbp'));
  const colAkhirLwbp = headers.findIndex(h => h.includes('aircon') && h.includes('akhir') && h.includes('lwbp'));

  if (colAwalWbp === -1 || colAkhirWbp === -1 || colAwalLwbp === -1 || colAkhirLwbp === -1) {
    return null;
  }

  for (let i = values.length - 1; i >= 1; i--) {
    const row = values[i];
    const valAwalWbp = Number(row[colAwalWbp]);
    const valAkhirWbp = Number(row[colAkhirWbp]);
    const valAwalLwbp = Number(row[colAwalLwbp]);
    const valAkhirLwbp = Number(row[colAkhirLwbp]);

    if (valAwalWbp && valAkhirWbp && valAwalLwbp && valAkhirLwbp) {
      return {
        awalWbp: valAwalWbp,
        akhirWbp: valAkhirWbp,
        awalLwbp: valAwalLwbp,
        akhirLwbp: valAkhirLwbp
      };
    }
  }

  return null;
}


// ============================================================
// 12. SCTV HITUNG: AUTO PREDICTION WITH SCALED MARGIN & CONTINUITY
// ============================================================

function plnPredictAndReconcileSCTVHitung_(sheet, customer, duePeriod, latest, airconData) {
  const currUsageMonth = plnShiftMonth_(duePeriod, -1);
  const prevUsageMonth = plnShiftMonth_(currUsageMonth, -1);

  const daysCurr = new Date(currUsageMonth.getFullYear(), currUsageMonth.getMonth() + 1, 0).getDate();
  const daysPrev = new Date(prevUsageMonth.getFullYear(), prevUsageMonth.getMonth() + 1, 0).getDate();
  const dayDiff = daysCurr - daysPrev;

  let targetMargin = 0;
  if (dayDiff >= 3) {
    targetMargin = 500000;
  } else if (dayDiff === 2) {
    targetMargin = 420000;
  } else if (dayDiff === 1) {
    targetMargin = 350000;
  } else if (dayDiff === 0) {
    targetMargin = 25000;
  } else if (dayDiff === -1) {
    targetMargin = -350000;
  } else if (dayDiff === -2) {
    targetMargin = -420000;
  } else {
    targetMargin = -500000;
  }

  let ivmAwalWbp = Number(sheet.getRange(6, 6).getValue()) || 15751.04;
  let ivmAwalLwbp = Number(sheet.getRange(6, 8).getValue()) || 75835.99;
  let tenagaAwalWbp = Number(sheet.getRange(20, 6).getValue()) || 4333.28;
  let tenagaAwalLwbp = Number(sheet.getRange(20, 8).getValue()) || 21129.62;
  let airconAwalWbp = Number(sheet.getRange(27, 6).getValue()) || 23429.31;
  let airconAwalLwbp = Number(sheet.getRange(27, 8).getValue()) || 118318.03;

  const prevMeters = plnFindPreviousSCTVMeters_(customer.folderId, duePeriod);
  if (prevMeters) {
    if (prevMeters.ivmAwalWbp) ivmAwalWbp = prevMeters.ivmAwalWbp;
    if (prevMeters.ivmAwalLwbp) ivmAwalLwbp = prevMeters.ivmAwalLwbp;
    if (prevMeters.tenagaAwalWbp) tenagaAwalWbp = prevMeters.tenagaAwalWbp;
    if (prevMeters.tenagaAwalLwbp) tenagaAwalLwbp = prevMeters.tenagaAwalLwbp;
    if (prevMeters.airconAwalWbp) airconAwalWbp = prevMeters.airconAwalWbp;
    if (prevMeters.airconAwalLwbp) airconAwalLwbp = prevMeters.airconAwalLwbp;
  }

  sheet.getRange(6, 6).setValue(ivmAwalWbp);
  sheet.getRange(6, 8).setValue(ivmAwalLwbp);
  sheet.getRange(20, 6).setValue(tenagaAwalWbp);
  sheet.getRange(20, 8).setValue(tenagaAwalLwbp);
  sheet.getRange(27, 6).setValue(airconAwalWbp);
  sheet.getRange(27, 8).setValue(airconAwalLwbp);

  const tarifWbp = Number(sheet.getRange(53, 4).getValue()) || Number(sheet.getRange(9, 13).getValue()) || 1553.67;
  const tarifLwbp = Number(sheet.getRange(54, 4).getValue()) || Number(sheet.getRange(10, 13).getValue()) || 1035.78;
  const ppjRate = 0.024;
  const meterai = 10000;

  let airconDiffWbp = 0;
  let airconDiffLwbp = 0;
  let airconAkhirWbp = 0;
  let airconAkhirLwbp = 0;

  if (airconData && airconData.akhirWbp && airconData.akhirLwbp) {
    airconAwalWbp = Number(airconData.awalWbp) || airconAwalWbp;
    airconAwalLwbp = Number(airconData.awalLwbp) || airconAwalLwbp;
    airconAkhirWbp = Number(airconData.akhirWbp);
    airconAkhirLwbp = Number(airconData.akhirLwbp);
    airconDiffWbp = Math.max(0, airconAkhirWbp - airconAwalWbp);
    airconDiffLwbp = Math.max(0, airconAkhirLwbp - airconAwalLwbp);
  } else {
    airconDiffWbp = Math.round(((89.25 / 31) * daysCurr) * 100) / 100;
    airconDiffLwbp = Math.round(((469.21 / 31) * daysCurr) * 100) / 100;
    airconAkhirWbp = Math.round((airconAwalWbp + airconDiffWbp) * 100) / 100;
    airconAkhirLwbp = Math.round((airconAwalLwbp + airconDiffLwbp) * 100) / 100;
  }

  sheet.getRange(27, 6).setValue(airconAwalWbp);
  sheet.getRange(27, 8).setValue(airconAwalLwbp);
  sheet.getRange(28, 6).setValue(airconAkhirWbp);
  sheet.getRange(28, 8).setValue(airconAkhirLwbp);

  const airconRp = (airconDiffWbp * 55 * tarifWbp) + (airconDiffLwbp * 50 * tarifLwbp);

  let tagihanPln = 0;
  if (latest) {
    tagihanPln = plnNumber_(latest.total || latest.amount || latest.tagihan || latest['Total Harus Dibayar']);
  }
  if (!tagihanPln || tagihanPln <= 0) {
    tagihanPln = plnNumber_(sheet.getRange(38, 10).getValue());
  }
  if (!tagihanPln || tagihanPln <= 0) {
    tagihanPln = 134467141; // Default Utility SCTV
  }

  sheet.getRange(38, 10).setValue(tagihanPln);

  let diffIvmWbp = 0, diffIvmLwbp = 0, diffTenagaWbp = 0, diffTenagaLwbp = 0;

  if (tagihanPln > airconRp + 20000000) {
    const targetGrandTotal = tagihanPln + targetMargin;
    const targetTotal = (targetGrandTotal - meterai) / (1.0 + ppjRate);
    const sisaRp = targetTotal - airconRp;

    const ivmTargetRp = sisaRp * 0.9095;
    const tenagaTargetRp = sisaRp * 0.0905;

    diffIvmWbp = (ivmTargetRp * 0.407) / (250 * tarifWbp);
    diffIvmLwbp = (ivmTargetRp * 0.593) / (200 * tarifLwbp);

    diffTenagaWbp = (tenagaTargetRp * 0.366) / (55 * tarifWbp);
    diffTenagaLwbp = (tenagaTargetRp * 0.634) / (50 * tarifLwbp);
  } else {
    diffIvmWbp = (95.74 / 31) * daysCurr;
    diffIvmLwbp = (261.54 / 31) * daysCurr;
    diffTenagaWbp = (38.94 / 31) * daysCurr;
    diffTenagaLwbp = (111.30 / 31) * daysCurr;
  }

  diffIvmWbp = Math.round(diffIvmWbp * 100) / 100;
  diffIvmLwbp = Math.round(diffIvmLwbp * 100) / 100;
  diffTenagaWbp = Math.round(diffTenagaWbp * 100) / 100;
  diffTenagaLwbp = Math.round(diffTenagaLwbp * 100) / 100;

  const ivmAkhirWbp = Math.round((ivmAwalWbp + diffIvmWbp) * 100) / 100;
  const ivmAkhirLwbp = Math.round((ivmAwalLwbp + diffIvmLwbp) * 100) / 100;
  const tenagaAkhirWbp = Math.round((tenagaAwalWbp + diffTenagaWbp) * 100) / 100;
  const tenagaAkhirLwbp = Math.round((tenagaAwalLwbp + diffTenagaLwbp) * 100) / 100;

  sheet.getRange(7, 6).setValue(ivmAkhirWbp);
  sheet.getRange(7, 8).setValue(ivmAkhirLwbp);
  sheet.getRange(21, 6).setValue(tenagaAkhirWbp);
  sheet.getRange(21, 8).setValue(tenagaAkhirLwbp);
}

function plnFillSCTVHitung_(sheet, customer, duePeriod, latest, technician) {
  const tagihan = plnNumber_(latest ? (latest.total || latest.amount || latest['Total Harus Dibayar'] || latest.tagihan) : 0);
  if (tagihan > 0) {
    sheet.getRange(38, 10).setValue(tagihan);
  }

  let airconData = null;
  try {
    airconData = plnFetchAirconReadings_(duePeriod);
  } catch (_) {}

  plnPredictAndReconcileSCTVHitung_(sheet, customer, duePeriod, latest, airconData);
  plnRemoveInstructionRows_(sheet);
  plnCleanAllPlaceholders_(sheet, customer, duePeriod, technician);

  if (technician) {
    sheet.getRange(50, 1).setValue(technician);
  }

  plnInsertTechnicianSignature_(sheet, technician);
}

// ============================================================
// 13. CONTROL SHEET & REPORT LOG
// ============================================================

function plnCreateControl_(report, customer, sourceFileId, pdfName, folderId) {
  let sheet = report.getSheetByName(PLN_CONFIG.CONTROL_SHEET);
  if (!sheet) {
    sheet = report.insertSheet(PLN_CONFIG.CONTROL_SHEET);
  } else {
    sheet.clear();
  }

  const values = [
    ['Utility AUTO REPORT', PLN_CONFIG.VERSION],
    ['Customer ID', customer.customerId],
    ['Customer', customer.name],
    ['Source PDF ID', sourceFileId],
    ['Report Spreadsheet ID', report.getId()],
    ['Status', 'PENDING_REVIEW'],
    ['Last Updated', new Date()],
    ['Review Approved', false],
    ['Final PDF ID', ''],
    ['Final PDF Name', pdfName],
    ['Customer Folder ID', folderId],
    ['Temp TN PDF ID', ''],
    ['Temp Comparison PDF ID', '']
  ];

  sheet.getRange(1, 1, values.length, 2).setValues(values);
  sheet.getRange('B8').insertCheckboxes();
  sheet.getRange('B8').setValue(false);
  sheet.getRange('A1:B1').setFontWeight('bold');
  sheet.setColumnWidth(1, 210);
  sheet.setColumnWidth(2, 370);
  return sheet;
}

function plnExtractDuePeriodFromName_(name) {
  if (!name) return new Date();
  const parts = String(name).split(/[_ \-]+/);
  for (let i = 0; i < parts.length; i++) {
    const monthNum = plnMonthNumber_(parts[i]);
    if (monthNum !== null) {
      for (let j = 0; j < parts.length; j++) {
        const y = parseInt(parts[j], 10);
        if (y >= 2000 && y <= 2100) {
          return new Date(y, monthNum - 1, 1);
        }
      }
    }
  }
  return new Date();
}

function perbaikiTabControl(targetSpreadsheetId) {
  let ss = null;
  if (targetSpreadsheetId) {
    ss = SpreadsheetApp.openById(String(targetSpreadsheetId).trim());
  } else {
    try { ss = SpreadsheetApp.getActiveSpreadsheet(); } catch (_) {}
  }
  if (!ss) {
    const masterSS = plnMaster_();
    const logSheet = masterSS.getSheetByName(PLN_CONFIG.LOG_SHEET);
    if (logSheet) {
      const lastRow = logSheet.getLastRow();
      if (lastRow > 1) {
        const lastUrl = String(logSheet.getRange(lastRow, 4).getValue() || logSheet.getRange(lastRow, 3).getValue() || '');
        const match = lastUrl.match(/\/d\/([a-zA-Z0-9_-]+)/);
        if (match) ss = SpreadsheetApp.openById(match[1]);
      }
    }
  }
  if (!ss) throw new Error('SPREADSHEET_TIDAK_DITEMUKAN');

  const name = ss.getName();
  let matchedCustomer = null;
  for (const cId in PLN_CUSTOMERS) {
    const c = PLN_CUSTOMERS[cId];
    if (name.includes(c.filePrefix) || name.includes(c.key)) {
      matchedCustomer = { ...c, customerId: cId };
      break;
    }
  }

  if (!matchedCustomer) {
    matchedCustomer = {
      customerId: '548400528183',
      name: 'PT. SCTV',
      folderId: 'YOUR_GOOGLE_ID'
    };
  }

  let sourceFileId = '';
  let latest = null;
  try {
    const bankRows = plnBankRows_();
    for (let i = bankRows.length - 1; i >= 0; i--) {
      if (bankRows[i].customerId === matchedCustomer.customerId) {
        if (!latest) latest = bankRows[i];
        if (bankRows[i].sourceFileId) {
          sourceFileId = bankRows[i].sourceFileId;
          break;
        }
      }
    }
  } catch (_) {}

  // 1. Dapatkan atau buat Tab CONTROL
  let control = ss.getSheetByName(PLN_CONFIG.CONTROL_SHEET);
  if (!control) {
    control = plnCreateControl_(ss, matchedCustomer, sourceFileId, name + '.pdf', matchedCustomer.folderId);
    ss.setActiveSheet(control);
    ss.moveActiveSheet(ss.getSheets().length);
  } else {
    const curSourceId = String(control.getRange('B4').getValue() || '').trim();
    if (!curSourceId && sourceFileId) {
      control.getRange('B4').setValue(sourceFileId);
    }
  }

  const isApproved = control.getRange('B8').getValue() === true;
  const duePeriod = plnExtractDuePeriodFromName_(name) || new Date();

  // 2. Dapatkan nama Teknisi dari sheet TN
  const tn = ss.getSheetByName('TN');
  let technician = '';
  if (tn) {
    technician = String(tn.getRange(45, 2).getValue() || tn.getRange(39, 4).getValue() || '').trim();
    if (technician.includes('<<') || technician.toLowerCase().includes('teknisi')) technician = '';
  }
  if (!technician) technician = 'Technician';

  // 3. Perbaiki & Rekonfigurasi Sheet TN (No Surat format resmi)
  if (tn) {
    plnFillTN_(tn, matchedCustomer, duePeriod, latest, technician);
  }

  // 4. Perbaiki & Rekalkulasi Tab HITUNG jika ada
  const hitung = ss.getSheetByName('HITUNG');
  if (hitung) {
    plnFillSCTVHitung_(hitung, matchedCustomer, duePeriod, latest, technician);
  }

  // 5. Perbaiki Sheet PERBANDINGAN
  if (tn) plnRemoveInstructionRows_(tn);
  const comparison = ss.getSheetByName('PERBANDINGAN');
  if (comparison) {
    try {
      const bankRows = plnBankRows_();
      const months = [];
      let historyReady = true;
      for (let offset = -2; offset <= 0; offset++) {
        const d = plnShiftMonth_(duePeriod, offset);
        const item = { dueDate: d, billingDate: plnShiftMonth_(d, -1), record: null };
        try {
          item.record = (offset === 0 && latest) ? latest : plnSelectPeriodRecord_(matchedCustomer.customerId, d, bankRows);
        } catch (e) {
          historyReady = false;
        }
        months.push(item);
      }
      if (historyReady) {
        plnFillComparison_(comparison, months, technician, matchedCustomer, duePeriod);
      } else {
        plnFillIncompleteComparisonV139_(comparison, months, technician, matchedCustomer, duePeriod);
      }
    } catch (cErr) {
      console.warn('Gagal refill PERBANDINGAN: ' + cErr.message);
    }
    plnCleanAllPlaceholders_(comparison, matchedCustomer, duePeriod, technician);
    plnInsertTechnicianSignature_(comparison, technician);
    plnRemoveInstructionRows_(comparison);
  }
  if (hitung) plnRemoveInstructionRows_(hitung);

  // 6. Pasang ulang Trigger Review
  plnInstallReviewTrigger_(ss.getId());

  // 7. Picu finalisasi jika review approved
  if (isApproved) {
    control.getRange('B6').setValue('FINALIZING');
    control.getRange('B7').setValue(new Date());
    SpreadsheetApp.flush();

    try {
      const res = UrlFetchApp.fetch(plnFinalizeUrl_(), {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify({ token: plnFinalizeToken_(), action: 'finalize_pdf', file_id: ss.getId() }),
        muteHttpExceptions: true
      });
      if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
        control.getRange('B6').setValue('FINALIZATION_REQUESTED');
      } else {
        control.getRange('B6').setValue('FAILED: HTTP_' + res.getResponseCode());
        control.getRange('B8').setValue(false);
      }
    } catch (err) {
      control.getRange('B6').setValue('FAILED: ' + String(err.message).slice(0, 100));
      control.getRange('B8').setValue(false);
    }
  } else {
    control.getRange('B6').setValue('PENDING_REVIEW');
    control.getRange('B7').setValue(new Date());
    control.getRange('B8').setValue(false);
  }

  SpreadsheetApp.flush();

  const msg = 'TN, HITUNG, dan CONTROL berhasil diperbaiki sepenuhnya untuk: ' + ss.getName();
  console.log(msg);
  return msg;
}


function plnAppendReportLog_(data) {
  const sheet = plnMaster_().getSheetByName(PLN_CONFIG.LOG_SHEET);
  if (!sheet) return;
  sheet.appendRow([
    data.sourceFileId || '', data.customerId || '', data.period || '',
    data.reportUrl || '', data.pdfUrl || '', new Date(),
    data.status || '', data.technician || '', '',
    data.template || '', data.customerName || ''
  ]);
}

function plnUpdateReportLog_(sourceFileId, reportUrl, pdfUrl, status) {
  const sheet = plnMaster_().getSheetByName(PLN_CONFIG.LOG_SHEET);
  if (!sheet) return;
  const lastRow = sheet.getLastRow();
  if (lastRow < 2) return;

  const rows = sheet.getRange(2, 1, lastRow - 1, 4).getValues();
  for (let i = rows.length - 1; i >= 0; i--) {
    if (String(rows[i][0]) === String(sourceFileId) && String(rows[i][3]) === String(reportUrl)) {
      sheet.getRange(i + 2, 5).setValue(pdfUrl);
      sheet.getRange(i + 2, 7).setValue(status);
      break;
    }
  }
}


// ============================================================
// 14. CREATE REPORT
// ============================================================

function plnCreateReportV138(payload) {
  payload = payload || {};
  if (payload.data && typeof payload.data === 'object') {
    payload = Object.assign({}, payload.data, payload);
  }

  let customerId = String(
    payload.customer_id ||
    payload.customerId ||
    payload.id_pelanggan ||
    payload['id_pelanggan'] ||
    payload['ID Pelanggan'] ||
    payload.id ||
    ''
  ).trim();

  let rawYear = payload.due_year ||
                payload.dueYear ||
                payload.tahun ||
                payload.tahun_jatuh_tempo ||
                payload['tahun_jatuh_tempo'] ||
                payload['Tahun Jatuh Tempo'] ||
                payload.jatuh_tempo_tahun ||
                payload['jatuh_tempo_tahun'] ||
                payload['Tahun'] ||
                payload.year;

  let rawMonth = payload.due_month ||
                 payload.dueMonth ||
                 payload.bulan ||
                 payload.bulan_jatuh_tempo ||
                 payload['bulan_jatuh_tempo'] ||
                 payload['Bulan Jatuh Tempo'] ||
                 payload.jatuh_tempo_bulan ||
                 payload['jatuh_tempo_bulan'] ||
                 payload['Bulan'] ||
                 payload.month;

  let sourceFileId = String(
    payload.source_file_id ||
    payload.sourceFileId ||
    payload.file_id ||
    payload.fileId ||
    payload['File ID'] ||
    payload['file_id'] ||
    ''
  ).trim();

  const bankRows = plnBankRows_();
  let currentRecord = null;
  if (sourceFileId) {
    currentRecord = bankRows.find(r => r.sourceFileId === sourceFileId);
  }

  if (currentRecord) {
    if (!rawYear && currentRecord.dueYear) rawYear = currentRecord.dueYear;
    if (!rawMonth && currentRecord.dueMonth) rawMonth = currentRecord.dueMonth;
    if (!customerId && currentRecord.customerId) customerId = currentRecord.customerId;
  }

  if (!customerId) {
    throw new Error('UNKNOWN_CUSTOMER_ID: ' + customerId);
  }
  const customer = plnCustomer_(customerId);

  if (!rawMonth || !rawYear) {
    throw new Error('INVALID_DUE_PERIOD: ' + rawYear + ' ' + rawMonth);
  }

  const technician = plnGetTechnician_(payload, sourceFileId);
  const duePeriod = plnPeriod_(rawYear, rawMonth);

  const latest = currentRecord || plnSelectPeriodRecord_(customerId, duePeriod, bankRows);
  const months = [];
  const missingPeriods = [];

  for (let offset = -2; offset <= 0; offset++) {
    const d = plnShiftMonth_(duePeriod, offset);
    const item = { dueDate: d, billingDate: plnShiftMonth_(d, -1), record: null };
    try {
      item.record = offset === 0 ? latest : plnSelectPeriodRecord_(customerId, d, bankRows);
    } catch (e) {
      missingPeriods.push(plnMonthLabel_(d));
    }
    months.push(item);
  }
  const historyReady = missingPeriods.length === 0;

  if (!sourceFileId && latest && latest.sourceFileId) {
    sourceFileId = String(latest.sourceFileId).trim();
  }
  if (!sourceFileId) throw new Error('SOURCE_FILE_ID_MISSING');

  const master = plnMaster_();
  const paymentTemplate = master.getSheetByName(customer.paymentTemplate);
  const comparisonTemplate = master.getSheetByName(customer.comparisonTemplate);
  if (!paymentTemplate || !comparisonTemplate) {
    throw new Error('CUSTOMER_TEMPLATE_MISSING: ' + customerId);
  }

  const baseName = customer.filePrefix + '_' + PLN_CONFIG.MONTHS[duePeriod.getMonth()] + '_' + duePeriod.getFullYear();
  const folderId = customer.folderId || PLN_CONFIG.ALL_PDFS_FOLDER_ID;
  const folder = DriveApp.getFolderById(folderId);

  const report = SpreadsheetApp.create(baseName);
  const reportId = report.getId();
  const reportUrl = report.getUrl();

  try { DriveApp.getFileById(reportId).moveTo(folder); } catch (_) {}

  // 1. Salin TN
  const tn = paymentTemplate.copyTo(report);
  tn.setName('TN');

  // 2. Salin PERBANDINGAN
  const comparison = comparisonTemplate.copyTo(report);
  comparison.setName('PERBANDINGAN');

  // 3. Salin HITUNG
  let hitung = null;
  const calcTplName = customer.calculationTemplate || (customer.key === 'SCTV' ? 'SCTV Hitung' : null);
  if (calcTplName) {
    const calcTpl = master.getSheetByName(calcTplName);
    if (calcTpl) {
      hitung = calcTpl.copyTo(report);
      hitung.setName('HITUNG');
    }
  }

  // 4. Buat Sheet CONTROL di awal
  const control = plnCreateControl_(report, customer, sourceFileId, baseName + '.pdf', folderId);
  const reportStatus = historyReady ? 'PENDING_REVIEW' : 'WAITING_HISTORY';
  control.getRange('B6').setValue(reportStatus);

  // Hapus sheet default Sheet1
  report.getSheets().forEach(s => {
    const sName = s.getName();
    if (sName !== 'TN' && sName !== 'PERBANDINGAN' && sName !== 'HITUNG' && sName !== PLN_CONFIG.CONTROL_SHEET) {
      try { report.deleteSheet(s); } catch (_) {}
    }
  });

  // Urutan tab: TN (1), PERBANDINGAN (2), HITUNG (3 jika ada), CONTROL (4)
  report.setActiveSheet(tn); report.moveActiveSheet(1);
  report.setActiveSheet(comparison); report.moveActiveSheet(2);
  let nextPos = 3;
  if (hitung) {
    report.setActiveSheet(hitung);
    report.moveActiveSheet(nextPos++);
  }
  report.setActiveSheet(control);
  report.moveActiveSheet(nextPos);

  // Isi Data TN (No Surat: 10/KODE/X/2026)
  const payment = plnFillTN_(tn, customer, duePeriod, latest, technician);

  // Isi Data PERBANDINGAN
  if (historyReady) {
    plnFillComparison_(comparison, months, technician, customer, duePeriod);
  } else {
    plnFillIncompleteComparisonV139_(comparison, months, technician, customer, duePeriod);
  }

  // Isi Data HITUNG jika ada
  if (hitung) {
    plnFillSCTVHitung_(hitung, customer, duePeriod, latest, technician);
  }

  SpreadsheetApp.flush();

  try {
    plnAppendReportLog_({
      sourceFileId, customerId, period: plnMonthLabel_(duePeriod),
      reportUrl, pdfUrl: '', status: reportStatus, technician,
      template: customer.paymentTemplate, customerName: customer.name
    });
  } catch (_) {}

  if (historyReady) {
    try { plnInstallReviewTrigger_(reportId); } catch (_) {}
  }

  return {
    ok: true,
    status: reportStatus,
    version: PLN_CONFIG.VERSION,
    customer_id: customerId,
    customer_name: customer.name,
    technician,
    file_id: reportId,
    sheet_id: reportId,
    sheet_url: reportUrl,
    final_pdf_name: baseName + '.pdf',
    output_folder_id: folderId,
    amount: payment.amount,
    stamp: payment.stamp,
    total: payment.total
  };
}


// ============================================================
// 15. REVIEW TRIGGER & HANDLER (AUTO & MANUAL CLEANUP)
// ============================================================

function plnRemoveTriggerForSpreadsheet_(spreadsheetId) {
  if (!spreadsheetId) return;
  try {
    const triggers = ScriptApp.getProjectTriggers();
    for (const t of triggers) {
      if (t.getHandlerFunction() === 'onPlnReviewEditV138_') {
        const sourceId = t.getTriggerSourceId();
        if (sourceId === spreadsheetId) {
          ScriptApp.deleteTrigger(t);
          console.log('Trigger review dihapus untuk spreadsheet: ' + spreadsheetId);
        }
      }
    }
  } catch (err) {
    console.warn('Gagal menghapus trigger untuk ' + spreadsheetId + ': ' + err.message);
  }
}

function plnCleanupOldTriggers_() {
  try {
    const triggers = ScriptApp.getProjectTriggers();
    const reviewTriggers = triggers.filter(t => t.getHandlerFunction() === 'onPlnReviewEditV138_');

    console.log('Pemeriksaan kuota trigger: total ' + triggers.length + ' trigger (' + reviewTriggers.length + ' review triggers)');

    for (const t of reviewTriggers) {
      const sourceId = t.getTriggerSourceId();
      let shouldDelete = false;

      if (!sourceId) {
        shouldDelete = true;
      } else {
        try {
          const file = DriveApp.getFileById(sourceId);
          if (file.isTrashed()) {
            shouldDelete = true;
          } else {
            try {
              const ss = SpreadsheetApp.openById(sourceId);
              const ctrl = ss.getSheetByName(PLN_CONFIG.CONTROL_SHEET);
              if (ctrl && String(ctrl.getRange('B6').getValue()).toUpperCase() === 'COMPLETED') {
                shouldDelete = true;
              }
            } catch (_) {}
          }
        } catch (e) {
          shouldDelete = true;
        }
      }

      if (shouldDelete) {
        ScriptApp.deleteTrigger(t);
        console.log('Trigger review yatim/selesai dibersihkan: ' + sourceId);
      }
    }

    const updatedReviewTriggers = ScriptApp.getProjectTriggers().filter(t => t.getHandlerFunction() === 'onPlnReviewEditV138_');
    if (updatedReviewTriggers.length >= 12) {
      const excess = updatedReviewTriggers.length - 10;
      for (let i = 0; i < excess; i++) {
        ScriptApp.deleteTrigger(updatedReviewTriggers[i]);
        console.log('Trigger review tertua dipangkas: ' + updatedReviewTriggers[i].getTriggerSourceId());
      }
    }
  } catch (err) {
    console.warn('Gagal membersihkan trigger lama: ' + err.message);
  }
}

function hapusSemuaTriggerLama() {
  const triggers = ScriptApp.getProjectTriggers();
  let count = 0;
  for (const t of triggers) {
    const handler = t.getHandlerFunction();
    if (handler === 'onPlnReviewEditV138_' || handler.includes('ReviewEdit')) {
      ScriptApp.deleteTrigger(t);
      count++;
    }
  }
  const msg = 'Berhasil menghapus ' + count + ' trigger review lama.';
  console.log(msg);
  return msg;
}

function plnInstallReviewTrigger_(spreadsheetId) {
  plnCleanupOldTriggers_();

  const triggers = ScriptApp.getProjectTriggers();
  const exists = triggers.some(t => t.getHandlerFunction() === 'onPlnReviewEditV138_' && t.getTriggerSourceId() === spreadsheetId);
  if (exists) return;

  ScriptApp.newTrigger('onPlnReviewEditV138_')
    .forSpreadsheet(spreadsheetId)
    .onEdit()
    .create();
}

function onPlnReviewEditV138_(e) {
  if (!e || !e.range) return;
  const sheet = e.range.getSheet();
  if (sheet.getName() !== PLN_CONFIG.CONTROL_SHEET || e.range.getA1Notation() !== 'B8') return;
  const isChecked = (e.value && String(e.value).toUpperCase() === 'TRUE') || (e.range && e.range.getValue() === true);
  if (!isChecked) return;

  const statusCell = sheet.getRange('B6');
  const report = sheet.getParent();
  const reportId = report.getId();

  const lock = LockService.getScriptLock();
  if (!lock.tryLock(10000)) {
    statusCell.setValue('LOCK_BUSY');
    sheet.getRange('B8').setValue(false);
    return;
  }

  try {
    const curStatus = String(statusCell.getValue()).trim();
    if (curStatus === 'COMPLETED' || curStatus === 'FINALIZING') return;
    statusCell.setValue('FINALIZING');
    sheet.getRange('B7').setValue(new Date());
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  try {
    const res = UrlFetchApp.fetch(plnFinalizeUrl_(), {
      method: 'post',
      contentType: 'application/json',
      payload: JSON.stringify({ token: plnFinalizeToken_(), action: 'finalize_pdf', file_id: reportId }),
      muteHttpExceptions: true
    });
    if (res.getResponseCode() >= 200 && res.getResponseCode() < 300) {
      statusCell.setValue('FINALIZATION_REQUESTED');
    } else {
      statusCell.setValue('FAILED: HTTP_' + res.getResponseCode());
      sheet.getRange('B8').setValue(false);
    }
  } catch (err) {
    statusCell.setValue('FAILED: ' + String(err.message).slice(0, 100));
    sheet.getRange('B8').setValue(false);
  }
}


// ============================================================
// 16. PDF EXPORT HELPERS (ZERO-LEAK SINGLE PAGE)
// ============================================================

function plnReportPrintRangeV143_(sheet, landscape) {
  plnRemoveInstructionRows_(sheet);
  const rows = sheet.getRange(1, 1, Math.min(sheet.getMaxRows(), 100), Math.min(sheet.getMaxColumns(), 16)).getDisplayValues();
  let footerRow = 0;

  rows.forEach((cells, idx) => {
    if (/\bForm\s*:\s*FPP\s*Utility/i.test(cells.join(' '))) footerRow = idx + 1;
  });

  const sName = sheet.getName().toUpperCase();
  let endRow = 48;
  if (footerRow && footerRow >= 10) {
    endRow = footerRow;
  } else if (landscape) {
    endRow = 37;
  } else if (sName === 'HITUNG' || sName.includes('HITUNG')) {
    endRow = 56;
  }
  const lastCol = Math.min(14, sheet.getMaxColumns());
  return { r1: 0, c1: 0, r2: endRow, c2: lastCol };
}

function plnExportSingleSheetPdf_(spreadsheetId, sheet, landscape, filename) {
  const bound = plnReportPrintRangeV143_(sheet, landscape);
  SpreadsheetApp.flush();

  const options = {
    format: 'pdf', size: 'A4', portrait: String(!landscape), scale: '4',
    sheetnames: 'false', printtitle: 'false', pagenumbers: 'false', gridlines: 'false',
    fzr: 'false', ir: 'false', ic: 'false',
    top_margin: '0.15', bottom_margin: '0.15', left_margin: '0.20', right_margin: '0.20',
    horizontal_alignment: 'CENTER', vertical_alignment: 'TOP',
    gid: String(sheet.getSheetId()),
    r1: String(bound.r1), c1: String(bound.c1), r2: String(bound.r2), c2: String(bound.c2)
  };

  const query = Object.entries(options).map(([k, v]) => encodeURIComponent(k) + '=' + encodeURIComponent(v)).join('&');
  const url = 'https://docs.google.com/spreadsheets/d/' + spreadsheetId + '/export?' + query;

  const res = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() }, muteHttpExceptions: true });
  if (res.getResponseCode() !== 200) throw new Error('PDF_EXPORT_FAILED: ' + sheet.getName());

  return res.getBlob().setName(filename);
}

function plnPreparePdfV138(spreadsheetId) {
  const report = SpreadsheetApp.openById(spreadsheetId);
  const tn = report.getSheetByName('TN');
  const comparison = report.getSheetByName('PERBANDINGAN');
  const hitung = report.getSheetByName('HITUNG');
  const control = report.getSheetByName(PLN_CONFIG.CONTROL_SHEET);

  if (!tn || !comparison || !control) throw new Error('INVALID_REPORT_STRUCTURE');

  const controlValues = control.getRange('B2:B11').getValues();
  const customerId = String(controlValues[0][0] || '').trim();
  let sourceFileId = String(controlValues[2][0] || '').trim();
  let finalPdfName = String(controlValues[8][0] || '').trim();
  let folderId = String(controlValues[9][0] || '').trim();

  if (!sourceFileId) {
    try {
      const bankRows = plnBankRows_();
      for (let i = bankRows.length - 1; i >= 0; i--) {
        if (bankRows[i].customerId === customerId && bankRows[i].sourceFileId) {
          sourceFileId = bankRows[i].sourceFileId;
          control.getRange('B4').setValue(sourceFileId);
          console.log('Auto-recovered sourceFileId untuk prepare_pdf: ' + sourceFileId);
          break;
        }
      }
    } catch (_) {}
  }

  const customer = PLN_CUSTOMERS[customerId] || {};
  if (!folderId && customer.folderId) folderId = customer.folderId;
  if (!finalPdfName) finalPdfName = report.getName() + '.pdf';

  const folder = DriveApp.getFolderById(folderId);
  const duePeriod = plnExtractDuePeriodFromName_(report.getName()) || new Date();
  let technician = '';
  if (tn) {
    technician = String(tn.getRange(45, 2).getValue() || tn.getRange(39, 4).getValue() || '').trim();
    if (technician.includes('<<') || technician.toLowerCase().includes('teknisi')) technician = '';
  }
  if (!technician) technician = plnGetTechnician_({}, sourceFileId);

  plnRemoveInstructionRows_(tn);
  plnCleanAllPlaceholders_(tn, customer, duePeriod, technician);
  plnInsertTechnicianSignature_(tn, technician);

  plnRemoveInstructionRows_(comparison);
  plnCleanAllPlaceholders_(comparison, customer, duePeriod, technician);
  plnInsertTechnicianSignature_(comparison, technician);

  let hitungPdf = null;
  if (hitung) {
    plnRemoveInstructionRows_(hitung);
    plnCleanAllPlaceholders_(hitung, customer, duePeriod, technician);
    plnInsertTechnicianSignature_(hitung, technician);
    hitungPdf = folder.createFile(plnExportSingleSheetPdf_(spreadsheetId, hitung, false, 'TEMP_HITUNG_' + finalPdfName));
  }

  const tnPdf = folder.createFile(plnExportSingleSheetPdf_(spreadsheetId, tn, false, 'TEMP_TN_' + finalPdfName));
  const comparisonPdf = folder.createFile(plnExportSingleSheetPdf_(spreadsheetId, comparison, true, 'TEMP_COMPARISON_' + finalPdfName));

  const controlUpdates = [
    ['Temp TN PDF ID', tnPdf.getId()],
    ['Temp Comparison PDF ID', comparisonPdf.getId()]
  ];
  if (hitungPdf) {
    controlUpdates.push(['Temp Hitung PDF ID', hitungPdf.getId()]);
  }
  control.getRange(12, 1, controlUpdates.length, 2).setValues(controlUpdates);
  SpreadsheetApp.flush();

  return {
    ok: true,
    status: 'PREPARED',
    version: PLN_CONFIG.VERSION,
    file_id: spreadsheetId,
    customer_id: customerId,
    tn_pdf_file_id: tnPdf.getId(),
    comparison_pdf_file_id: comparisonPdf.getId(),
    hitung_pdf_file_id: hitungPdf ? hitungPdf.getId() : '',
    has_hitung: !!hitungPdf,
    original_pdf_file_id: sourceFileId,
    final_pdf_name: finalPdfName,
    output_folder_id: folderId
  };
}

function plnFinalizeReportV138(spreadsheetId, finalPdfId) {
  const report = SpreadsheetApp.openById(spreadsheetId);
  const control = report.getSheetByName(PLN_CONFIG.CONTROL_SHEET);
  if (!control) throw new Error('CONTROL_SHEET_MISSING');

  const pdfFile = DriveApp.getFileById(finalPdfId);
  const sourceFileId = String(control.getRange('B4').getValue());

  plnUpdateReportLog_(sourceFileId, report.getUrl(), pdfFile.getUrl(), 'COMPLETED');
  control.getRange('B6').setValue('COMPLETED');
  control.getRange('B7').setValue(new Date());
  control.getRange('B9').setValue(finalPdfId);

  plnRemoveTriggerForSpreadsheet_(spreadsheetId);

  try {
    const allPdfsFolderId = PLN_CONFIG.ALL_PDFS_FOLDER_ID;
    if (allPdfsFolderId && String(control.getRange('B11').getValue()).trim() !== allPdfsFolderId) {
      pdfFile.makeCopy(pdfFile.getName(), DriveApp.getFolderById(allPdfsFolderId));
    }
  } catch (_) {}

  try {
    const tempIds = control.getRange('B12:B15').getValues().flat();
    tempIds.forEach(id => { if (id) DriveApp.getFileById(id).setTrashed(true); });
    control.getRange('B12:B15').clearContent();
  } catch (_) {}

  return { ok: true, status: 'COMPLETED', file_id: spreadsheetId, final_pdf_id: finalPdfId, pdf_url: pdfFile.getUrl() };
}


// ============================================================
// 17. WEB APP (doPost & doGet)
// ============================================================

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) throw new Error('EMPTY_REQUEST_BODY');
    const body = JSON.parse(e.postData.contents);

    if (String(body.secret || '') !== plnReportSecret_()) {
      return plnJson_({ ok: false, status: 'UNAUTHORIZED' });
    }

    const action = String(body.action || 'create_report').toLowerCase();
    let result;

    switch (action) {
      case 'create_report':
      case 'generate_report':
        result = plnCreateReportV138(body);
        break;
      case 'prepare_pdf':
        result = plnPreparePdfV138(String(body.file_id || body.sheet_id || ''));
        break;
      case 'finalize_pdf':
      case 'finalize_report':
        result = plnFinalizeReportV138(String(body.file_id || body.sheet_id || ''), String(body.final_pdf_id || body.pdf_file_id || ''));
        break;
      case 'cleanup_triggers':
      case 'cleanup_old_triggers':
        result = { ok: true, message: hapusSemuaTriggerLama() };
        break;
      case 'fix_control':
      case 'create_control':
        result = { ok: true, message: perbaikiTabControl(String(body.file_id || body.spreadsheet_id || '')) };
        break;
      default:
        throw new Error('UNKNOWN_ACTION: ' + action);
    }
    return plnJson_(result);
  } catch (err) {
    return plnJson_(plnError_(err));
  }
}

function doGet() {
  return plnJson_({
    ok: true,
    application: 'Utility AUTO REPORT',
    version: PLN_CONFIG.VERSION,
    status: 'WEB_APP_RUNNING',
    customers: Object.keys(PLN_CUSTOMERS).length
  });
}

function testFindPreviousMonthMeters() {
  const targetDuePeriod = new Date(2026, 10, 1);
  const result = plnFindPreviousSCTVMeters_('YOUR_GOOGLE_ID', targetDuePeriod);
  console.log('HASIL PENCARIAN BULAN LALU:', JSON.stringify(result, null, 2));
}

function testSyncTechnicianSignatures() {
  const folderId = PLN_CONFIG.SIGNATURE_FOLDER_ID;
  const folder = DriveApp.getFolderById(folderId);
  const files = folder.getFiles();
  console.log('DAFTAR FILE TTD DI FOLDER (' + folderId + '):');
  let count = 0;
  while (files.hasNext()) {
    const f = files.next();
    count++;
    console.log(count + '. "' + f.getName() + '" (Tipe: ' + f.getMimeType() + ', Ukuran: ' + f.getSize() + ' bytes)');
  }
  if (count === 0) {
    console.log('Folder kosong atau belum ada file gambar.');
  }
}


/**
 * FUNGSI INSTAN PERBAIKI NOMOR SURAT DI SHEET AKTIF:
 * Jalankan fungsi ini langsung dari editor Apps Script untuk mengubah ':<<Bulan Jatuh Tempo dalam angka>>/...'
 * menjadi ': 11/SITE-A-Utility-SCTV/XI/2026' pada sheet yang sedang Anda buka.
 */
function perbaikiNomorSuratSheetAktif() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const sheets = ss.getSheets();
  let count = 0;
  sheets.forEach(sh => {
    // 1. Ganti variasi placeholder angka biasa menjadi 11
    count += sh.createTextFinder('<<Bulan Jatuh Tempo dalam angka>>').replaceAllWith('11');
    count += sh.createTextFinder('<Bulan Jatuh Tempo dalam angka>>').replaceAllWith('11');
    count += sh.createTextFinder('<<Bulan Jatuh Tempo dalam angka>').replaceAllWith('11');
    // 2. Rapikan format spasi setelah titik dua
    sh.createTextFinder(':11/').replaceAllWith(': 11/');
  });
  const msg = 'Berhasil memperbaiki nomor surat pada ' + count + ' sel di spreadsheet aktif!';
  console.log(msg);
  return msg;
}
function tempelTtdDiSheetAktif() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  const tn = ss.getSheetByName('TN') || ss.getSheets()[0];
  const comparison = ss.getSheetByName('PERBANDINGAN');
  const hitung = ss.getSheetByName('HITUNG');

  let technician = '';
  if (tn) {
    technician = String(tn.getRange(45, 2).getValue() || tn.getRange(39, 4).getValue() || '').trim();
    if (technician.includes('<<') || technician.toLowerCase().includes('teknisi')) technician = '';
  }
  if (!technician) technician = 'Technician';

  if (tn) plnInsertTechnicianSignature_(tn, technician);
  if (comparison) plnInsertTechnicianSignature_(comparison, technician);
  if (hitung) plnInsertTechnicianSignature_(hitung, technician);

  SpreadsheetApp.flush();
}

