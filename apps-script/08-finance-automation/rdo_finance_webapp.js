/**
 * ============================================================================
 * OPERATING FUND (RDO) FINANCE AUTOMATION WEB APP v3 (Google Apps Script)
 * Transmission Station (Site A)
 * ============================================================================
 * v3 features:
 * - Supports multi-receipt auto-crop results from one scanned sheet
 * - Anti-double counting between the main receipt and its companion payment proof
 *   (tab Database_Bukti_Bayar):
 *     * Bank transfer / EDC slips are matched to a receipt with the same amount
 *       and date (max 1 day apart) -> status LINKED (never counted twice)
 *     * Payment proof images are placed in the "Bukti Bayar" tab of the receipt form
 * - Builds 3 FINAL files in Drive (File 1 nominal sheet, File 2 receipts PDF,
 *   File 3 merged PDF) plus a full cross-check for the final verifier agent
 *
 * SETUP: replace every YOUR_* value below (or set them in the Pengaturan_RDO tab).
 * Sheet / tab names and Telegram texts stay in Indonesian because the templates
 * and the n8n workflow reference them.
 * ============================================================================
 */

const CONFIG = {
  DB_SPREADSHEET_ID: SpreadsheetApp.getActiveSpreadsheet().getId(),

  // REPLACE THESE IDs WITH YOUR CLEAN TEMPLATES AND DRIVE FOLDERS
  TEMPLATE_NOMINAL_ID: 'YOUR_NOMINAL_TEMPLATE_SPREADSHEET_ID',    // Nominal sheet (always copied)
  TEMPLATE_KWITANSI_ID: 'YOUR_RECEIPT_TEMPLATE_SPREADSHEET_ID',   // Receipt sheet (always copied)
  ROOT_DRIVE_FOLDER_ID: 'YOUR_ROOT_DRIVE_FOLDER_ID',              // Parent Drive folder (one folder per month)
  API_SECRET: 'YOUR_API_SECRET',
  N8N_WEBHOOK_URL: 'https://your-n8n-host.example.com/webhook/rdo-gdrive-scan',
  DEFAULT_TG_CHAT_ID: 'YOUR_TELEGRAM_CHAT_ID',
  TG_BOT_TOKEN: 'YOUR_TELEGRAM_BOT_TOKEN',
  SCAN_INBOX_FOLDER_ID: 'YOUR_SCAN_INBOX_FOLDER_ID',

  SHEET_DRAFT: 'Database_Draft',
  SHEET_KWITANSI: 'Database_Kwitansi',
  SHEET_ITEM: 'Database_Item',
  SHEET_BUKTI_BAYAR: 'Database_Bukti_Bayar',
  SHEET_KATEGORI: 'Master_Kategori',
  SHEET_POLA_SCAN: 'Memori_Pola_Scan',
  SHEET_MONITORING: 'Monitoring_Kwitansi',
  SHEET_PENGATURAN: 'Pengaturan_RDO',
  AUTO_APPROVE_MIN_CONFIDENCE: 0.85,
  DRAFT_EXPIRE_HOURS: 24,
  MAX_FILES_PER_MIN: 5,
  BBM_MOTOR_MAX_RP: 75000
};

let _SETTINGS_CACHE_ = null;
function getSetting_(key, fallback) {
  if (_SETTINGS_CACHE_ === null) {
    _SETTINGS_CACHE_ = {};
    try {
      const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
      const sh = ss.getSheetByName(CONFIG.SHEET_PENGATURAN);
      if (sh && sh.getLastRow() >= 2) {
        const vals = sh.getDataRange().getValues();
        for (let i = 1; i < vals.length; i++) {
          const k = String(vals[i][0] || '').trim();
          const v = vals[i][1];
          if (k && v !== '' && v !== null && v !== undefined) _SETTINGS_CACHE_[k] = v;
        }
      }
    } catch (e) {}
  }
  if (_SETTINGS_CACHE_[key] !== undefined) return _SETTINGS_CACHE_[key];
  if (CONFIG[key] !== undefined) return CONFIG[key];
  return fallback;
}

const CATEGORY_CATALOG = [
  { rank: 1,  group: 'A. PETTY CASH',         name: 'G&A Exp - Gasoline',                        kwitansiTab: 'Gasoline',               gridCols: 3 },
  { rank: 2,  group: 'A. PETTY CASH',         name: 'G&A Exp - Parking & Toll',                  kwitansiTab: 'Parking dan toll',       gridCols: 3 },
  { rank: 3,  group: 'A. PETTY CASH',         name: 'G&A Exp - Courier',                         kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 4,  group: 'A. PETTY CASH',         name: 'G&A Exp - Printed Material',                kwitansiTab: 'Printed material',       gridCols: 2 },
  { rank: 5,  group: 'A. PETTY CASH',         name: 'G&A Exp - Office Stationery',               kwitansiTab: 'Office stationary',      gridCols: 2 },
  { rank: 6,  group: 'A. PETTY CASH',         name: 'G&A Exp - Photocopy Material',              kwitansiTab: 'Printed material',       gridCols: 2 },
  { rank: 7,  group: 'A. PETTY CASH',         name: 'G&A Exp - Library Books',                   kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 8,  group: 'A. PETTY CASH',         name: 'G&A Exp - Canteen Supplies',                kwitansiTab: 'Canteen',                gridCols: 2 },
  { rank: 9,  group: 'A. PETTY CASH',         name: 'G&A Exp - Computer Supplies',               kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 10, group: 'A. PETTY CASH',         name: 'G&A Exp - Material Cleaning',               kwitansiTab: 'Canteen',                gridCols: 2 },
  { rank: 11, group: 'A. PETTY CASH',         name: 'G&A Exp - Small Tools',                     kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 12, group: 'A. PETTY CASH',         name: 'G&A Exp - Other Office Supplies',           kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 13, group: 'A. PETTY CASH',         name: 'G&A Exp - Bank Charge (Admin Bank)',        kwitansiTab: 'Bank Charge',            gridCols: 3 },
  { rank: 14, group: 'B. UTILITIES',          name: 'G&A Exp - Telephone',                       kwitansiTab: 'M Comucation',           gridCols: 3 },
  { rank: 15, group: 'B. UTILITIES',          name: 'G&A Exp - Misc. Communication',             kwitansiTab: 'M Comucation',           gridCols: 3 },
  { rank: 16, group: 'B. UTILITIES',          name: 'G&A Exp - Internet Provider',               kwitansiTab: 'M Comucation',           gridCols: 3 },
  { rank: 17, group: 'B. UTILITIES',          name: 'G&A Exp - Water Consumption',               kwitansiTab: 'M Comucation',           gridCols: 3 },
  { rank: 18, group: 'C. LAIN-LAIN (OTHERS)', name: 'G&A Exp - Repair & Maintenance - Material', kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 19, group: 'C. LAIN-LAIN (OTHERS)', name: 'G&A Exp - Repair & Maintenance - Service',  kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 20, group: 'C. LAIN-LAIN (OTHERS)', name: 'G&A Exp - Land Taxes',                      kwitansiTab: 'Others Office Supplies', gridCols: 2 },
  { rank: 21, group: 'C. LAIN-LAIN (OTHERS)', name: 'G&A Exp - Security contribution',           kwitansiTab: 'Others Office Supplies', gridCols: 2 }
];

function doGet(e) {
  return handleRequest_(e.parameter || {}, {});
}

function doPost(e) {
  let body = {};
  try {
    body = JSON.parse((e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return jsonResponse_({ ok: false, error: 'Invalid JSON body: ' + err.message });
  }
  const params = Object.assign({}, e.parameter || {}, body);
  return handleRequest_(params, body);
}

function handleRequest_(params, body) {
  try {
    if (CONFIG.API_SECRET && CONFIG.API_SECRET !== 'YOUR_API_SECRET') {
      if (params.secret !== CONFIG.API_SECRET) return jsonResponse_({ ok: false, error: 'Unauthorized' });
    }
    switch (params.action || '') {
      case 'get_reference_data':   return jsonResponse_(getReferenceData_(params.periode || ''));
      case 'save_draft':           return jsonResponse_(saveDraft_(body));
      case 'get_latest_draft':     return jsonResponse_(getLatestDraft_(params.chat_id || ''));
      case 'update_draft':         return jsonResponse_(updateDraft_(body));
      case 'approve_draft':        return jsonResponse_(approveDraft_(body));
      case 'cancel_draft':         return jsonResponse_(cancelDraft_(body));
      case 'save_payment_proof':   return jsonResponse_(savePaymentProof_(body));
      case 'learn_category':       return jsonResponse_(learnCategory_(body));
      case 'get_pending_bon_plan': return jsonResponse_(computeBonPlan_(params.periode || ''));
      case 'get_file_base64':      return jsonResponse_(getFileBase64_(params.file_id || ''));
      case 'upload_stamped_image': return jsonResponse_(uploadStampedImage_(body));
      case 'record_stamped_file':  return jsonResponse_(recordStampedFile_(body));
      case 'trash_temp_files':     return jsonResponse_(trashTempFiles_(body));
      case 'finalize_tutup_buku':  return jsonResponse_(finalizeTutupBuku_(body));
      case 'export_pdf_now':         return jsonResponse_(preparePdfExportN8n_(body));
      case 'prepare_pdf_export_n8n': return jsonResponse_(preparePdfExportN8n_(body));
      case 'save_final_merged_pdfs': return jsonResponse_(saveFinalMergedPdfs_(body));
      case 'verify_final_report':  return jsonResponse_(verifyFinalReport_(params.periode || '', params.nominal_file_id || '', String(params.skip_close || '') === 'true'));
      case 'telegram_command':     return jsonResponse_(handleTelegramCommand_(params));
      default:                     return jsonResponse_({ ok: false, error: 'Unknown action: ' + params.action });
    }
  } catch (err) {
    return jsonResponse_({ ok: false, error: err.message, stack: err.stack });
  }
}

// ============================================================================
// 1. INITIALIZE THE DATABASE TABS (run once from the Apps Script editor)
// ============================================================================

function initDatabaseSheets() {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);

  ensureSheet_(ss, CONFIG.SHEET_DRAFT, [
    'draft_id', 'chat_id', 'periode', 'input_by', 'raw_file_id', 'raw_file_url',
    'file_mime', 'payload_json', 'status', 'updated_at'
  ]);

  ensureSheet_(ss, CONFIG.SHEET_KWITANSI, [
    'receipt_id', 'periode', 'tanggal_nota', 'vendor', 'jenis_nota',
    'total_nota', 'primary_category', 'sort_rank', 'no_bon',
    'raw_file_id', 'raw_file_url', 'stamped_file_id', 'status', 'input_by', 'created_at'
  ]);

  ensureSheet_(ss, CONFIG.SHEET_ITEM, [
    'item_id', 'receipt_id', 'periode', 'tanggal_nota', 'nama_barang',
    'qty', 'harga_satuan', 'diskon_voucher', 'harga_bersih',
    'kategori', 'sort_rank', 'no_bon', 'kendaraan_jenis', 'catatan'
  ]);

  ensureSheet_(ss, CONFIG.SHEET_BUKTI_BAYAR, [
    'payment_id', 'periode', 'tanggal_bayar', 'nominal', 'channel',
    'merchant_ref', 'linked_receipt_id', 'raw_file_id', 'raw_file_url',
    'status', 'input_by', 'created_at'
  ]);

  const catSheet = ensureSheet_(ss, CONFIG.SHEET_KATEGORI, [
    'keyword_produk', 'kategori_baku', 'sort_rank', 'contoh_vendor', 'frekuensi', 'updated_at'
  ]);
  if (catSheet.getLastRow() === 1) {
    // Example seed data: product keyword -> standard category
    const seed = [
      ['Pertalite', 'G&A Exp - Gasoline', 1, 'Fuel Station', 58, new Date()],
      ['Pertamax', 'G&A Exp - Gasoline', 1, 'Fuel Station', 15, new Date()],
      ['Exit Tol', 'G&A Exp - Parking & Toll', 2, 'Toll Operator', 350, new Date()],
      ['Parkir', 'G&A Exp - Parking & Toll', 2, 'Public Parking', 27, new Date()],
      ['Kopi', 'G&A Exp - Canteen Supplies', 8, 'Supermarket', 15, new Date()],
      ['Teh', 'G&A Exp - Canteen Supplies', 8, 'Supermarket', 10, new Date()],
      ['Mie Instan', 'G&A Exp - Canteen Supplies', 8, 'Supermarket', 8, new Date()],
      ['Gula Tebu', 'G&A Exp - Canteen Supplies', 8, 'Supermarket', 5, new Date()],
      ['Gula Pasir', 'G&A Exp - Canteen Supplies', 8, 'Supermarket', 5, new Date()],
      ['Tissue', 'G&A Exp - Material Cleaning', 10, 'Supermarket', 8, new Date()],
      ['Sabun Cuci Tangan', 'G&A Exp - Material Cleaning', 10, 'Supermarket', 20, new Date()],
      ['Sabun Cuci Piring', 'G&A Exp - Material Cleaning', 10, 'Supermarket', 12, new Date()],
      ['Kamper WC', 'G&A Exp - Material Cleaning', 10, 'Supermarket', 6, new Date()],
      ['Pengharum Ruangan', 'G&A Exp - Material Cleaning', 10, 'Supermarket', 6, new Date()],
      ['Spons Cuci', 'G&A Exp - Material Cleaning', 10, 'Supermarket', 4, new Date()],
      ['Biaya Layanan', 'G&A Exp - Other Office Supplies', 12, 'Online Marketplace', 61, new Date()],
      ['Asuransi Pengiriman', 'G&A Exp - Other Office Supplies', 12, 'Online Marketplace', 26, new Date()],
      ['Biaya Jasa Aplikasi', 'G&A Exp - Other Office Supplies', 12, 'Online Marketplace', 25, new Date()],
      ['Total Ongkos Kirim', 'G&A Exp - Other Office Supplies', 12, 'Online Marketplace', 16, new Date()],
      ['Air Mineral 19 Lt', 'G&A Exp - Other Office Supplies', 12, 'Minimarket', 10, new Date()],
      ['Pengangkutan Sampah', 'G&A Exp - Other Office Supplies', 12, 'Manual Receipt', 12, new Date()],
      ['Pemeliharaan Kebersihan Kendaraan', 'G&A Exp - Other Office Supplies', 12, 'Manual Receipt', 11, new Date()],
      ['Obat - Obatan / Tolak Angin', 'G&A Exp - Other Office Supplies', 12, 'Pharmacy', 8, new Date()],
      ['Sparepart Pompa / Motor / AC / Listrik', 'G&A Exp - Other Office Supplies', 12, 'Marketplace / Hardware Store', 120, new Date()],
      ['Biaya Admin Bank', 'G&A Exp - Bank Charge (Admin Bank)', 13, 'Bank', 6, new Date()],
      ['Pembayaran Handphone Operasional', 'G&A Exp - Misc. Communication', 15, 'Mobile Banking - Postpaid Carrier', 31, new Date()]
    ];
    catSheet.getRange(2, 1, seed.length, seed[0].length).setValues(seed);
  }

  // Auto-learning tab: patterns from every scan approved by the technician
  ensureSheet_(ss, CONFIG.SHEET_POLA_SCAN, [
    'vendor_atau_pola', 'doc_type', 'jenis_nota', 'kategori_dominan',
    'contoh_item', 'contoh_file_id', 'frekuensi', 'updated_at'
  ]);

  const cfgSh = ensureSheet_(ss, CONFIG.SHEET_PENGATURAN, ['key', 'value', 'keterangan']);
  if (cfgSh.getLastRow() === 1) {
    const defaults = [
      ['TEMPLATE_NOMINAL_ID', CONFIG.TEMPLATE_NOMINAL_ID, 'ID Google Sheet template Form Dana Operasional'],
      ['TEMPLATE_KWITANSI_ID', CONFIG.TEMPLATE_KWITANSI_ID, 'ID Google Sheet template Lampiran Kwitansi RDO'],
      ['ROOT_DRIVE_FOLDER_ID', CONFIG.ROOT_DRIVE_FOLDER_ID, 'ID Folder Induk laporan bulanan di Google Drive'],
      ['SCAN_INBOX_FOLDER_ID', CONFIG.SCAN_INBOX_FOLDER_ID, 'ID Folder inbox upload struk'],
      ['N8N_WEBHOOK_URL', CONFIG.N8N_WEBHOOK_URL, 'URL Webhook n8n aktif'],
      ['DEFAULT_TG_CHAT_ID', CONFIG.DEFAULT_TG_CHAT_ID, 'Chat ID grup Telegram tujuan'],
      ['AUTO_APPROVE_MIN_CONFIDENCE', CONFIG.AUTO_APPROVE_MIN_CONFIDENCE, 'Batas minimum keyakinan AI untuk auto-approve (0-1)'],
      ['DRAFT_EXPIRE_HOURS', CONFIG.DRAFT_EXPIRE_HOURS, 'Lama antrean draft sebelum otomatis EXPIRED (jam)'],
      ['MAX_FILES_PER_MIN', CONFIG.MAX_FILES_PER_MIN, 'Maksimal file diproses per menit dari folder Drive'],
      ['BBM_MOTOR_MAX_RP', CONFIG.BBM_MOTOR_MAX_RP, 'Batas nominal fallback BBM Motor vs Mobil (Rp)']
    ];
    cfgSh.getRange(2, 1, defaults.length, 3).setValues(defaults);
  }

  refreshMonitoringSheet_(ss, formatPeriode_(new Date()));
}

// ============================================================================
// 2. REFERENCE DATA FOR ALL AI AGENTS (dictionary + receipts + payment proofs)
// ============================================================================

function getReferenceData_(periode) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const katRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_KATEGORI));
  const kwRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_KWITANSI))
    .filter(r => !periode || formatPeriode_(r.periode) === formatPeriode_(periode));
  const payRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR))
    .filter(r => !periode || formatPeriode_(r.periode) === formatPeriode_(periode));
  const polaRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_POLA_SCAN))
    .sort((a, b) => Number(b.frekuensi || 0) - Number(a.frekuensi || 0))
    .slice(0, 50);

  return {
    ok: true,
    category_catalog: CATEGORY_CATALOG,
    master_kamus: katRows,
    memori_pola_scan: polaRows,
    recent_receipts: kwRows.map(r => ({
      receipt_id: r.receipt_id,
      tanggal_nota: formatDateISO_(r.tanggal_nota),
      vendor: r.vendor,
      total_nota: Number(r.total_nota || 0),
      primary_category: r.primary_category
    })),
    pending_payment_proofs: payRows.filter(p => p.status === 'WAITING_INVOICE').map(p => ({
      payment_id: p.payment_id,
      tanggal_bayar: formatDateISO_(p.tanggal_bayar),
      nominal: Number(p.nominal || 0),
      merchant_ref: p.merchant_ref
    }))
  };
}

// ============================================================================
// 3. SAVE COMPANION PAYMENT PROOF (ANTI-DOUBLE -> goes to the "Bukti Bayar" tab)
// ============================================================================

function savePaymentProof_(payload) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const paySheet = ss.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR);

  const periode = formatPeriode_(payload.periode || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM'));
  const nominal = Number(payload.nominal || 0);
  const tglBayar = formatDateISO_(payload.tanggal_bayar);

  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  let paymentId, rawFileId = '', rawFileUrl = '', linkedReceiptId = '', status;
  try {
    paymentId = 'PAY-' + String(periode).replace('-', '') + '-' + String(Math.max(0, paySheet.getLastRow() - 1) + 1).padStart(3, '0');

    // Save the payment proof image to Drive
    if (payload.file_base64) {
      const periodeFolder = getMonthlyFolder_(periode);
      const payFolder = getOrCreateSubfolder_(periodeFolder, '01_Bukti_Bayar');
      const mime = payload.file_mime || 'image/jpeg';
      const ext = mime.indexOf('png') !== -1 ? 'png' : 'jpg';
      const blob = Utilities.newBlob(Utilities.base64Decode(payload.file_base64), mime, paymentId + '.' + ext);
      const saved = payFolder.createFile(blob);
      rawFileId = saved.getId();
      rawFileUrl = saved.getUrl();
    }

    // Auto-match only to APPROVED receipts of the same period that are not yet linked to another proof
    const kwRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_KWITANSI));
    const alreadyLinked = {};
    readTableAsObjects_(paySheet).forEach(p => { if (p.linked_receipt_id) alreadyLinked[p.linked_receipt_id] = true; });
    for (let i = 0; i < kwRows.length; i++) {
      const r = kwRows[i];
      if (formatPeriode_(r.periode) !== periode) continue;
      if (String(r.status) !== 'APPROVED' || alreadyLinked[r.receipt_id]) continue;
      if (nominal > 0 && Number(r.total_nota) === nominal && dateDiffDays_(formatDateISO_(r.tanggal_nota), tglBayar) <= 1) {
        linkedReceiptId = r.receipt_id;
        break;
      }
    }

    status = linkedReceiptId ? 'LINKED' : 'WAITING_INVOICE';
    paySheet.appendRow([
      paymentId, "'" + periode, tglBayar, nominal,
      payload.channel || 'Mobile Banking / EDC',
      payload.merchant_ref || '-',
      linkedReceiptId, rawFileId, rawFileUrl,
      status, payload.input_by || 'Teknisi', new Date()
    ]);
    SpreadsheetApp.flush();
  } finally {
    lock.releaseLock();
  }

  try {
    learnScanPattern_(ss, {
      vendor_atau_pola: (payload.channel || 'Transfer') + ' - ' + (payload.merchant_ref || '-'),
      doc_type: 'bukti_bayar_pendamping',
      jenis_nota: 'transfer_bank',
      kategori_dominan: 'Bukti Bayar',
      contoh_item: 'Nominal Rp ' + nominal,
      contoh_file_id: rawFileId
    });
  } catch (e) {}

  return {
    ok: true,
    payment_id: paymentId,
    nominal: nominal,
    tanggal_bayar: tglBayar,
    status: status,
    linked_receipt_id: linkedReceiptId,
    message: linkedReceiptId
      ? 'Tertaut otomatis ke kwitansi ' + linkedReceiptId + ' (tidak dihitung dobel, masuk tab Bukti Bayar).'
      : 'Disimpan di tab Bukti Bayar (menunggu invoice rincian Rp ' + nominal + ' diunggah).'
  };
}

// ============================================================================
// 4. DRAFT CYCLE -> MANUAL TECHNICIAN REVISION -> APPROVE & AUTO-LINK PAYMENT PROOF
// ============================================================================

function saveDraft_(payload) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const draftSheet = ss.getSheetByName(CONFIG.SHEET_DRAFT);
  const periode = payload.periode || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  const draftId = 'DRF-' + Date.now() + '-' + Math.floor(Math.random() * 100);
  const chatId = String(payload.chat_id || '');

  let rawFileId = '';
  let rawFileUrl = '';
  if (payload.file_base64) {
    const periodeFolder = getMonthlyFolder_(periode);
    const scanFolder = getOrCreateSubfolder_(periodeFolder, '01_Raw_Scan');
    const mime = payload.file_mime || 'image/jpeg';
    const ext = mime.indexOf('pdf') !== -1 ? 'pdf' : (mime.indexOf('png') !== -1 ? 'png' : 'jpg');
    const blob = Utilities.newBlob(Utilities.base64Decode(payload.file_base64), mime, draftId + '.' + ext);
    const saved = scanFolder.createFile(blob);
    rawFileId = saved.getId();
    rawFileUrl = saved.getUrl();
  }

  const storedPayload = Object.assign({}, payload.extracted_data || {}, {
    _summary_telegram: payload.summary_telegram || ''
  });

  // Lock so 2 items from auto-crop do not read the same queue_position
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  let pendingCount = 1;
  try {
    const nowMs = Date.now();
    const draftRows = draftSheet.getDataRange().getValues();
    for (let i = 1; i < draftRows.length; i++) {
      if (String(draftRows[i][1]) === chatId && draftRows[i][8] === 'PENDING_APPROVAL') {
        const updatedMs = draftRows[i][9] instanceof Date ? draftRows[i][9].getTime() : 0;
        // Expiry window is 24 hours so a queue of 100 receipts does not expire during scanning/review
        if (updatedMs > 0 && (nowMs - updatedMs) > Number(getSetting_('DRAFT_EXPIRE_HOURS', 24)) * 60 * 60 * 1000) {
          draftSheet.getRange(i + 1, 9).setValue('EXPIRED');
        }
      }
    }

    draftSheet.appendRow([
      draftId, chatId, "'" + formatPeriode_(periode), payload.input_by || 'Teknisi',
      rawFileId, rawFileUrl, payload.file_mime || 'image/jpeg',
      JSON.stringify(storedPayload), 'PENDING_APPROVAL', new Date()
    ]);
    SpreadsheetApp.flush();

    // SMART REVIEW: if the date exists, the difference is 0 and every item has
    // confidence >= AUTO_APPROVE_MIN_CONFIDENCE -> auto-approve
    const itemsArr = Array.isArray(storedPayload.items) ? storedPayload.items : [];
    const sumItems = itemsArr.reduce((s, it) => s + Number(it.harga_bersih || 0), 0);
    const totalNotaVal = Number(storedPayload.total_nota || 0);
    const isClean = Boolean(storedPayload.tanggal_nota) &&
                    totalNotaVal > 0 &&
                    Math.abs(totalNotaVal - sumItems) === 0 &&
                    itemsArr.length > 0 &&
                    itemsArr.every(it => Number(it.confidence !== undefined ? it.confidence : 0.9) >= Number(getSetting_('AUTO_APPROVE_MIN_CONFIDENCE', 0.85)));

    if (isClean) {
      const appRes = approveDraftLocked_({ draft_id: draftId, chat_id: chatId });
      return {
        ok: true,
        auto_approved: true,
        draft_id: draftId,
        receipt_id: appRes.receipt_id || '',
        vendor: storedPayload.vendor || '-',
        total_nota: appRes.total_nota || totalNotaVal,
        primary_category: appRes.primary_category || '',
        item_count: appRes.item_count || itemsArr.length,
        raw_file_id: rawFileId,
        raw_file_url: rawFileUrl,
        queue_position: 0,
        should_send_now: false
      };
    }

    pendingCount = countPendingDrafts_(draftSheet, chatId);
  } finally {
    lock.releaseLock();
  }
  return {
    ok: true,
    auto_approved: false,
    draft_id: draftId,
    raw_file_id: rawFileId,
    raw_file_url: rawFileUrl,
    queue_position: pendingCount,
    should_send_now: pendingCount === 1
  };
}

// FIFO: always take the FRONT pending draft (receipt #1 being edited)
function getLatestDraft_(chatId) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const rows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_DRAFT))
    .filter(r => String(r.chat_id) === String(chatId) && String(r.status) === 'PENDING_APPROVAL');
  if (!rows.length) return { ok: false, error: 'Tidak ada draft aktif untuk chat ini' };
  const first = rows[0];
  return {
    ok: true, draft_id: first.draft_id, periode: first.periode, input_by: first.input_by,
    raw_file_id: first.raw_file_id, raw_file_url: first.raw_file_url,
    remaining_count: rows.length,
    extracted_data: JSON.parse(first.payload_json || '{}')
  };
}

function updateDraft_(payload) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.SHEET_DRAFT);
  const data = sheet.getDataRange().getValues();
  // FIFO: find the first PENDING_APPROVAL row from the top
  for (let i = 1; i < data.length; i++) {
    const match = (payload.draft_id && data[i][0] === payload.draft_id) ||
                  (!payload.draft_id && String(data[i][1]) === String(payload.chat_id) && data[i][8] === 'PENDING_APPROVAL');
    if (match) {
      const updatedObj = Object.assign({}, payload.extracted_data || {}, {
        _summary_telegram: payload.summary_telegram || ''
      });
      sheet.getRange(i + 1, 8).setValue(JSON.stringify(updatedObj));
      sheet.getRange(i + 1, 10).setValue(new Date());
      return { ok: true, draft_id: data[i][0], updated: true };
    }
  }
  return { ok: false, error: 'Draft tidak ditemukan' };
}

function approveDraft_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    return approveDraftLocked_(payload);
  } finally {
    lock.releaseLock();
  }
}

function approveDraftLocked_(payload) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const draftSheet = ss.getSheetByName(CONFIG.SHEET_DRAFT);
  const kwSheet = ss.getSheetByName(CONFIG.SHEET_KWITANSI);
  const itemSheet = ss.getSheetByName(CONFIG.SHEET_ITEM);

  const data = draftSheet.getDataRange().getValues();
  let rowIdx = -1;
  // FIFO: process receipt #1 (the topmost PENDING_APPROVAL)
  for (let i = 1; i < data.length; i++) {
    const match = (payload.draft_id && data[i][0] === payload.draft_id) ||
                  (!payload.draft_id && String(data[i][1]) === String(payload.chat_id) && data[i][8] === 'PENDING_APPROVAL');
    if (match) { rowIdx = i; break; }
  }
  if (rowIdx === -1) {
    return { ok: true, already_processed: true, message: 'Kwitansi sudah diproses sebelumnya.', has_next_draft: false, remaining_count: 0 };
  }
  if (data[rowIdx][8] !== 'PENDING_APPROVAL') {
    return { ok: true, already_processed: true, status: data[rowIdx][8], message: 'Kwitansi sudah diproses sebelumnya.', has_next_draft: false, remaining_count: 0 };
  }

  const draftRow = data[rowIdx];
  const chatId = String(draftRow[1]);
  const periode = formatPeriode_(draftRow[2]);
  const inputBy = draftRow[3];
  const rawFileId = draftRow[4];
  const rawFileUrl = draftRow[5];
  const extData = JSON.parse(draftRow[7] || '{}');
  const items = extData.items || [];
  if (!items.length) return { ok: false, error: 'Draft tidak memiliki item' };

  const receiptId = 'RCP-' + String(periode).replace('-', '') + '-' + String(Math.max(0, kwSheet.getLastRow() - 1) + 1).padStart(3, '0');
  let minRank = 999;
  let primaryCategory = items[0].kategori;
  const itemRows = [];

  items.forEach((it, idx) => {
    const rank = getCategoryRank_(it.kategori);
    if (rank < minRank) { minRank = rank; primaryCategory = it.kategori; }
    itemRows.push([
      receiptId + '-' + (idx + 1), receiptId, "'" + periode, extData.tanggal_nota,
      it.nama_barang, Number(it.qty || 1), Number(it.harga_satuan || it.harga_bersih || 0),
      Number(it.diskon_voucher || 0), Number(it.harga_bersih || 0),
      it.kategori, rank, '', it.kendaraan_jenis || '', it.catatan || ''
    ]);
  });

  const totalNota = Number(extData.total_nota || itemRows.reduce((s, r) => s + r[8], 0));
  kwSheet.appendRow([
    receiptId, "'" + periode, extData.tanggal_nota, extData.vendor || '-', extData.jenis_nota || 'print',
    totalNota, primaryCategory, minRank, '', rawFileId, rawFileUrl, '', 'APPROVED', inputBy, new Date()
  ]);
  itemSheet.getRange(itemSheet.getLastRow() + 1, 1, itemRows.length, itemRows[0].length).setValues(itemRows);
  draftSheet.getRange(rowIdx + 1, 9).setValue('SAVED:' + receiptId);

  // FAST AUTO-LEARNING (one sheet read, not one per item)
  try {
    batchLearnCategories_(ss, items, extData.vendor || '-');
    learnScanPattern_(ss, {
      vendor_atau_pola: extData.vendor || items[0].nama_barang,
      doc_type: extData.doc_type || 'kwitansi_utama',
      jenis_nota: extData.jenis_nota || 'print',
      kategori_dominan: primaryCategory,
      contoh_item: items.slice(0, 3).map(i => i.nama_barang).join(', '),
      contoh_file_id: rawFileId
    });
  } catch (learnErr) {}

  const linkedPaymentId = autoLinkWaitingPayment_(ss, periode, receiptId, totalNota, formatDateISO_(extData.tanggal_nota));
  // Defer the nominal form and monitoring sync to the background watcher (1 minute) so the approve click is instant
  try {
    PropertiesService.getScriptProperties().setProperty('DIRTY_SYNC_PERIODE_' + formatPeriode_(periode), String(Date.now()));
  } catch (e) {}
  const nextInfo = peekNextPendingDraft_(draftSheet, chatId);

  return {
    ok: true, receipt_id: receiptId, total_nota: totalNota,
    item_count: itemRows.length, primary_category: primaryCategory,
    linked_payment_id: linkedPaymentId,
    has_next_draft: nextInfo.has_next,
    remaining_count: nextInfo.remaining_count,
    next_summary_telegram: nextInfo.next_summary
  };
}

function autoLinkWaitingPayment_(ss, periode, receiptId, totalNota, tglNota) {
  const paySheet = ss.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR);
  if (!paySheet || paySheet.getLastRow() < 2) return '';
  const vals = paySheet.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    if (formatPeriode_(vals[i][1]) === formatPeriode_(periode) && vals[i][9] === 'WAITING_INVOICE' &&
        Number(vals[i][3]) === Number(totalNota) && dateDiffDays_(formatDateISO_(vals[i][2]), tglNota) <= 1) {
      paySheet.getRange(i + 1, 7).setValue(receiptId);
      paySheet.getRange(i + 1, 10).setValue('LINKED');
      return vals[i][0];
    }
  }
  return '';
}

function cancelDraft_(payload) {
  const lock = LockService.getScriptLock();
  lock.waitLock(15000);
  try {
    const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
    const sheet = ss.getSheetByName(CONFIG.SHEET_DRAFT);
    const chatId = String(payload.chat_id || '');
    const data = sheet.getDataRange().getValues();
    // FIFO: cancel the active draft #1, then continue with the next in the queue
    for (let i = 1; i < data.length; i++) {
      if (String(data[i][1]) === chatId && data[i][8] === 'PENDING_APPROVAL') {
        sheet.getRange(i + 1, 9).setValue('CANCELLED');
        SpreadsheetApp.flush();
        const nextInfo = peekNextPendingDraft_(sheet, chatId);
        return {
          ok: true,
          draft_id: data[i][0],
          has_next_draft: nextInfo.has_next,
          remaining_count: nextInfo.remaining_count,
          next_summary_telegram: nextInfo.next_summary
        };
      }
    }
    return { ok: true, already_processed: true, message: 'Tidak ada draft aktif (sudah diproses).', has_next_draft: false, remaining_count: 0 };
  } finally {
    lock.releaseLock();
  }
}

function countPendingDrafts_(draftSheet, chatId) {
  if (!draftSheet || draftSheet.getLastRow() < 2) return 0;
  const data = draftSheet.getDataRange().getValues();
  let c = 0;
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]) === String(chatId) && data[i][8] === 'PENDING_APPROVAL') c++;
  }
  return c;
}

function peekNextPendingDraft_(draftSheet, chatId) {
  const data = draftSheet.getDataRange().getValues();
  const pending = [];
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][1]) === String(chatId) && data[i][8] === 'PENDING_APPROVAL') pending.push(data[i]);
  }
  if (!pending.length) return { has_next: false, remaining_count: 0, next_summary: '' };
  const nextObj = JSON.parse(pending[0][7] || '{}');
  const fallbackText = 'ðŸ“… Tanggal: ' + (nextObj.tanggal_nota || '-') + '\nðŸª Vendor: ' + (nextObj.vendor || '-') + '\nðŸ’° Total: Rp ' + (nextObj.total_nota || 0);
  return {
    has_next: true,
    remaining_count: pending.length,
    next_summary: nextObj._summary_telegram || fallbackText
  };
}

function batchLearnCategories_(ss, items, vendor) {
  const sheet = ss.getSheetByName(CONFIG.SHEET_KATEGORI);
  if (!sheet || !items.length) return;
  const data = sheet.getDataRange().getValues();
  const indexByKey = {};
  for (let i = 1; i < data.length; i++) {
    indexByKey[String(data[i][0]).trim().toLowerCase()] = i + 1;
  }
  const toAppend = [];
  const now = new Date();
  items.forEach(it => {
    const kw = String(it.nama_barang || '').trim();
    const kat = String(it.kategori || '').trim();
    if (!kw || !kat) return;
    const rank = getCategoryRank_(kat);
    const key = kw.toLowerCase();
    if (indexByKey[key]) {
      const r = indexByKey[key];
      const freq = Number(data[r - 1][4] || 0) + 1;
      data[r - 1][4] = freq;
      sheet.getRange(r, 2, 1, 5).setValues([[kat, rank, vendor || data[r - 1][3], freq, now]]);
    } else {
      indexByKey[key] = -1;
      toAppend.push([kw, kat, rank, vendor || '-', 1, now]);
    }
  });
  if (toAppend.length) {
    sheet.getRange(sheet.getLastRow() + 1, 1, toAppend.length, toAppend[0].length).setValues(toAppend);
  }
}

function learnCategory_(payload) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const sheet = ss.getSheetByName(CONFIG.SHEET_KATEGORI);
  const keyword = String(payload.keyword_produk || '').trim();
  const kategori = String(payload.kategori_baku || '').trim();
  if (!keyword || !kategori) return { ok: false, error: 'keyword_produk & kategori_baku wajib' };
  const rank = getCategoryRank_(kategori);
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === keyword.toLowerCase()) {
      sheet.getRange(i + 1, 2, 1, 5).setValues([[kategori, rank, payload.vendor || data[i][3], Number(data[i][4] || 0) + 1, new Date()]]);
      return { ok: true, updated: true };
    }
  }
  sheet.appendRow([keyword, kategori, rank, payload.vendor || '-', 1, new Date()]);
  return { ok: true, created: true };
}

function learnScanPattern_(ss, rec) {
  const sheet = ss.getSheetByName(CONFIG.SHEET_POLA_SCAN);
  if (!sheet) return;
  const key = String(rec.vendor_atau_pola || '').trim();
  if (!key || key === '-') return;
  const data = sheet.getDataRange().getValues();
  for (let i = 1; i < data.length; i++) {
    if (String(data[i][0]).toLowerCase() === key.toLowerCase() && String(data[i][1]) === String(rec.doc_type)) {
      sheet.getRange(i + 1, 3, 1, 6).setValues([[
        rec.jenis_nota || data[i][2],
        rec.kategori_dominan || data[i][3],
        rec.contoh_item || data[i][4],
        rec.contoh_file_id || data[i][5],
        Number(data[i][6] || 0) + 1,
        new Date()
      ]]);
      return;
    }
  }
  sheet.appendRow([
    key, rec.doc_type || 'kwitansi_utama', rec.jenis_nota || 'print',
    rec.kategori_dominan || '-', rec.contoh_item || '-',
    rec.contoh_file_id || '', 1, new Date()
  ]);
}

// ============================================================================
// 5. BON SEQUENCER + FINALIZE 3 FILES (including the "Bukti Bayar" tab)
// ============================================================================

function computeBonPlan_(periode) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const kwRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_KWITANSI))
    .filter(r => formatPeriode_(r.periode) === formatPeriode_(periode) && String(r.status) === 'APPROVED');

  kwRows.sort((a, b) => {
    const rDiff = Number(a.sort_rank) - Number(b.sort_rank);
    if (rDiff !== 0) return rDiff;
    const dA = formatDateISO_(a.tanggal_nota);
    const dB = formatDateISO_(b.tanggal_nota);
    if (dA !== dB) return dA.localeCompare(dB);
    return String(a.receipt_id).localeCompare(String(b.receipt_id));
  });

  const bonPlan = kwRows.map((r, idx) => ({
    no_bon: idx + 1,
    receipt_id: r.receipt_id,
    tanggal_nota: formatDateISO_(r.tanggal_nota),
    vendor: r.vendor,
    total_nota: Number(r.total_nota || 0),
    primary_category: r.primary_category,
    sort_rank: Number(r.sort_rank),
    kwitansi_tab: getKwitansiTab_(r.primary_category),
    raw_file_id: r.raw_file_id,
    stamped_file_id: r.stamped_file_id || r.raw_file_id
  }));
  return { ok: true, periode: periode, total_bon: bonPlan.length, bon_plan: bonPlan };
}

function getFileBase64_(fileId) {
  if (!fileId) return { ok: false, error: 'file_id kosong' };
  const file = DriveApp.getFileById(fileId);
  const blob = file.getBlob();
  return { ok: true, file_id: fileId, name: file.getName(), mime_type: blob.getContentType(), base64: Utilities.base64Encode(blob.getBytes()) };
}

function recordStampedFile_(payload) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const kwSheet = ss.getSheetByName(CONFIG.SHEET_KWITANSI);
  const vals = kwSheet.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] === payload.receipt_id) {
      kwSheet.getRange(i + 1, 9).setValue(Number(payload.no_bon));
      if (payload.stamped_file_id) kwSheet.getRange(i + 1, 12).setValue(payload.stamped_file_id);
      break;
    }
  }
  return { ok: true, receipt_id: payload.receipt_id, no_bon: payload.no_bon, stamped_file_id: payload.stamped_file_id || '' };
}

function trashTempFiles_(payload) {
  const ids = Array.isArray(payload.file_ids) ? payload.file_ids : [];
  ids.forEach(id => { try { if (id) DriveApp.getFileById(id).setTrashed(true); } catch (e) {} });
  return { ok: true, trashed: ids.length };
}

function uploadStampedImage_(payload) {
  const periode = payload.periode || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  const periodeFolder = getMonthlyFolder_(periode);
  const stampedFolder = getOrCreateSubfolder_(periodeFolder, '02_Stamped_BON');
  const blob = Utilities.newBlob(
    Utilities.base64Decode(payload.file_base64),
    payload.file_mime || 'image/jpeg',
    'BON_' + String(payload.no_bon).padStart(2, '0') + '_' + payload.receipt_id + '.jpg'
  );
  const saved = stampedFolder.createFile(blob);

  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const kwSheet = ss.getSheetByName(CONFIG.SHEET_KWITANSI);
  const vals = kwSheet.getDataRange().getValues();
  for (let i = 1; i < vals.length; i++) {
    if (vals[i][0] === payload.receipt_id) {
      const oldStamped = String(vals[i][11] || '');
      const rawId = String(vals[i][9] || '');
      if (oldStamped && oldStamped !== rawId && oldStamped !== saved.getId()) {
        try { DriveApp.getFileById(oldStamped).setTrashed(true); } catch (e) {}
      }
      kwSheet.getRange(i + 1, 9).setValue(Number(payload.no_bon));
      kwSheet.getRange(i + 1, 12).setValue(saved.getId());
      break;
    }
  }
  return { ok: true, receipt_id: payload.receipt_id, no_bon: payload.no_bon, stamped_file_id: saved.getId() };
}

const INTERNAL_DB_TABS = [
  'Monitoring_Kwitansi',
  'Database_Draft',
  'Database_Kwitansi',
  'Database_Item',
  'Database_Bukti_Bayar',
  'Master_Kategori',
  'Memori_Pola_Scan',
  'âœ… KONFIRMASI_EXPORT',
  'Pengaturan_RDO'
];

function stripInternalDbTabs_(ss) {
  INTERNAL_DB_TABS.forEach(name => {
    const sh = ss.getSheetByName(name);
    if (sh && ss.getSheets().length > 1) {
      ss.deleteSheet(sh);
    }
  });
}

function getOrCreateLiveNominalFile_(periode) {
  const cleanP = formatPeriode_(periode);
  const props = PropertiesService.getScriptProperties();
  const propKey = 'LIVE_NOMINAL_FILE_' + cleanP;
  const monthFolder = getMonthlyFolder_(cleanP);
  const monthFolderId = monthFolder.getId();
  const existingId = props.getProperty(propKey);
  if (existingId) {
    try {
      const f = DriveApp.getFileById(existingId);
      if (!f.isTrashed()) {
        const parents = f.getParents();
        while (parents.hasNext()) {
          if (parents.next().getId() === monthFolderId) return f;
        }
      }
    } catch (e) {}
  }
  const meta = getPeriodeMeta_(cleanP);
  const targetName = 'Form Dana Operasional ' + meta.label_bulan;
  const existingIt = monthFolder.getFilesByName(targetName);
  if (existingIt.hasNext()) {
    const found = existingIt.next();
    props.setProperty(propKey, found.getId());
    return found;
  }
  const copy = DriveApp.getFileById(String(getSetting_('TEMPLATE_NOMINAL_ID', CONFIG.TEMPLATE_NOMINAL_ID))).makeCopy(targetName, monthFolder);
  try {
    const copySs = SpreadsheetApp.openById(copy.getId());
    stripInternalDbTabs_(copySs);
    SpreadsheetApp.flush();
  } catch (e) {}
  props.setProperty(propKey, copy.getId());
  return copy;
}

function syncLiveNominalSheet_(dbSs, periode, payload) {
  // If the active database spreadsheet also has a "Rincian Dana Operasional" tab, fill it directly
  if (dbSs.getSheetByName('Rincian Dana Operasional')) {
    populateNominalSheet_(dbSs, dbSs, periode, payload || {});
  }
  const file = getOrCreateLiveNominalFile_(periode);
  if (file.getId() !== dbSs.getId()) {
    const nominalSs = SpreadsheetApp.openById(file.getId());
    populateNominalSheet_(nominalSs, dbSs, periode, payload || {});
  }
  SpreadsheetApp.flush();
  return { id: file.getId(), url: file.getUrl(), name: file.getName() };
}

function finalizeTutupBuku_(payload) {
  const periode = payload.periode || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const planRes = computeBonPlan_(periode);
  const bonPlan = planRes.bon_plan;
  if (!bonPlan.length) throw new Error('Tidak ada kwitansi APPROVED untuk periode ' + periode);

  const bonByReceipt = {};
  bonPlan.forEach(b => { bonByReceipt[b.receipt_id] = b.no_bon; });
  writeBonNumbersToDatabase_(ss, periode, bonByReceipt);

  try { refreshMonitoringSheet_(ss, periode); } catch (e) {}
  try { syncLiveNominalSheet_(ss, periode, payload); } catch (e) {}
  const outputFolder = getMonthlyFolder_(periode);

  // FILE 1: update the live nominal sheet of the current month with the final BON numbers (light, no images pasted)
  const nominalCopy = getOrCreateLiveNominalFile_(periode);
  const nominalSs = SpreadsheetApp.openById(nominalCopy.getId());
  stripInternalDbTabs_(nominalSs);
  populateNominalSheet_(nominalSs, ss, periode, payload);
  SpreadsheetApp.flush();

  const metaOut = getPeriodeMeta_(periode);
  const pendingKey = 'PENDING_PDF_EXPORT_' + formatPeriode_(periode);

  // Build a light manifest of receipt and payment proof files, assembled into full-resolution PDFs in n8n (pdf-lib)
  const filesManifest = [];
  const tabOrder = [];
  CATEGORY_CATALOG.forEach(c => {
    if (tabOrder.indexOf(c.kwitansiTab) === -1) tabOrder.push(c.kwitansiTab);
  });

  bonPlan.forEach(b => {
    if (!b.stamped_file_id) return;
    const catMeta = CATEGORY_CATALOG.find(c => c.name === b.primary_category) || { gridCols: 2, kwitansiTab: 'Others Office Supplies' };
    const tabName = b.kwitansi_tab || catMeta.kwitansiTab;
    filesManifest.push({
      file_id: b.stamped_file_id,
      no_bon: b.no_bon,
      receipt_id: b.receipt_id,
      kwitansi_tab: tabName,
      tab_order: tabOrder.indexOf(tabName) === -1 ? 99 : tabOrder.indexOf(tabName),
      header_title: KWITANSI_TAB_HEADERS[tabName] || ('G&A EXP - ' + tabName.toUpperCase()),
      grid_cols: catMeta.gridCols,
      is_payment_proof: false,
      caption: ''
    });
  });

  const payRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR))
    .filter(p => formatPeriode_(p.periode) === formatPeriode_(periode) && p.raw_file_id && String(p.status) !== 'CLOSED' &&
      (String(p.status) === 'WAITING_INVOICE' || (p.linked_receipt_id && bonByReceipt[p.linked_receipt_id])));
  payRows.forEach((p, idx) => {
    const bonNum = p.linked_receipt_id && bonByReceipt[p.linked_receipt_id] ? ('BON ' + bonByReceipt[p.linked_receipt_id]) : p.status;
    filesManifest.push({
      file_id: p.raw_file_id,
      no_bon: '',
      receipt_id: p.payment_id || '',
      kwitansi_tab: 'Bukti Bayar',
      tab_order: 999,
      header_title: KWITANSI_TAB_HEADERS['Bukti Bayar'],
      grid_cols: 3,
      is_payment_proof: true,
      caption: (idx + 1) + '. ' + (p.merchant_ref || 'Transfer') + ' (' + bonNum + ')'
    });
  });

  // Create the "âœ… KONFIRMASI_EXPORT" checkbox tab in the nominal sheet for manual review before the n8n PDF export
  let chkTab = nominalSs.getSheetByName('âœ… KONFIRMASI_EXPORT');
  if (!chkTab) chkTab = nominalSs.insertSheet('âœ… KONFIRMASI_EXPORT', 0);
  chkTab.clear();
  chkTab.getRange('A1:C1').merge().setValue('KONFIRMASI EXPORT PDF FINAL â€” PERIODE ' + periode)
    .setFontWeight('bold').setFontSize(13).setBackground('#1a73e8').setFontColor('#ffffff');
  chkTab.getRange('A2:C2').merge().setValue('No. Surat: ' + metaOut.no_surat.replace(/^:\s*/, '') + ' | Teknisi: ' + (payload.nama_teknisi || '-'));
  chkTab.getRange('A4').setValue('CENTANG KOTAK DI KANAN JIKA SHEET SUDAH DICEK & SIAP EXPORT PDF ->').setFontWeight('bold');
  chkTab.getRange('B4').insertCheckboxes().setValue(false).setBackground('#e6f4ea');
  chkTab.getRange('C4').setValue('Status: MENUNGGU CEKLIS TEKNISI').setFontStyle('italic');
  chkTab.getRange('A6:C6').merge().setValue('Catatan: Silakan cek & edit manual tab tn1-jkt, Rincian Dana Operasional, dan Record Perjalanan. Setelah klik tombol di Telegram (atau centang B4), n8n akan merakit PDF Kwitansi resolusi asli & PDF Gabungan secara instan.');
  chkTab.setColumnWidth(1, 460);
  chkTab.setColumnWidth(2, 80);
  chkTab.setColumnWidth(3, 280);
  nominalSs.setActiveSheet(chkTab);
  SpreadsheetApp.flush();

  const pendingObj = {
    periode: periode,
    nominal_id: nominalCopy.getId(),
    nominal_url: nominalCopy.getUrl(),
    nominal_name: nominalCopy.getName(),
    folder_id: outputFolder.getId(),
    folder_url: outputFolder.getUrl(),
    folder_name: outputFolder.getName(),
    no_surat: metaOut.no_surat.replace(/^:\s*/, ''),
    nama_bulan: metaOut.nama_bulan,
    tahun: metaOut.tahun,
    nama_teknisi: payload.nama_teknisi || '',
    chat_id: String(payload.chat_id || CONFIG.DEFAULT_TG_CHAT_ID),
    bon_receipt_ids: bonPlan.map(b => b.receipt_id),
    files_manifest: filesManifest
  };
  PropertiesService.getScriptProperties().setProperty(pendingKey, JSON.stringify(pendingObj));

  return {
    ok: true,
    mode: 'wait_for_sheet_review',
    periode: periode,
    no_surat: pendingObj.no_surat,
    nama_teknisi: pendingObj.nama_teknisi,
    folder_bulan: { id: outputFolder.getId(), name: outputFolder.getName(), url: outputFolder.getUrl() },
    total_bon: bonPlan.length,
    file_1_nominal_sheet: { id: nominalCopy.getId(), url: nominalCopy.getUrl(), name: nominalCopy.getName() },
    file_2_kwitansi_pdf: { id: '', url: 'â³ Klik tombol Export PDF Final di Telegram atau centang B4 di Sheet', name: '' },
    file_3_gabungan_pdf: { id: '', url: 'â³ Klik tombol Export PDF Final di Telegram atau centang B4 di Sheet', name: '' }
  };
}

function getPrevPeriode_(periode) {
  const m = String(periode || '').match(/^(\d{4})-(\d{2})$/);
  if (!m) return '';
  let y = parseInt(m[1], 10);
  let mo = parseInt(m[2], 10) - 1;
  if (mo < 1) { mo = 12; y -= 1; }
  return y + '-' + String(mo).padStart(2, '0');
}

function formatTglIndo_(dateObj) {
  const d = dateObj.getDate();
  const m = BULAN_ID[dateObj.getMonth()];
  const y = dateObj.getFullYear();
  return 'Tgl. ' + d + ' ' + m + ' ' + y;
}

function getPreviousMonthReportData_(periode) {
  const prevPeriode = getPrevPeriode_(periode);
  const prevMeta = getPeriodeMeta_(prevPeriode);
  const result = { prev_total: null, prev_saldo_akhir: null, prev_end_date: null };

  try {
    const root = DriveApp.getFolderById(String(getSetting_('ROOT_DRIVE_FOLDER_ID', CONFIG.ROOT_DRIVE_FOLDER_ID)));
    const targetSheetName = 'Form Dana Operasional ' + prevMeta.label_bulan;
    let prevFile = null;
    const prevFolderIt = root.getFoldersByName(prevMeta.folder_name);
    if (prevFolderIt.hasNext()) {
      const pf = prevFolderIt.next();
      const fIt = pf.getFilesByName(targetSheetName);
      if (fIt.hasNext()) prevFile = fIt.next();
    }
    if (!prevFile) {
      const sIt = DriveApp.getFilesByName(targetSheetName);
      while (sIt.hasNext()) {
        const cand = sIt.next();
        if (cand.getMimeType() === MimeType.GOOGLE_SHEETS && !cand.isTrashed()) {
          prevFile = cand;
          break;
        }
      }
    }
    if (prevFile) {
      const prevSs = SpreadsheetApp.openById(prevFile.getId());
      const cov = prevSs.getSheetByName('tn1-jkt');
      if (cov) {
        const vals = cov.getRange(1, 1, Math.min(50, cov.getLastRow()), 10).getValues();
        for (let r = 0; r < vals.length; r++) {
          const rowStr = vals[r].join(' ').toUpperCase();
          if (rowStr.indexOf('PERIODA') !== -1) {
            const tglMatches = vals[r].map(c => String(c || '').trim()).filter(c => /^Tgl\./i.test(c));
            if (tglMatches.length >= 2) result.prev_end_date = tglMatches[tglMatches.length - 1];
          } else if (rowStr.indexOf('TOTAL') !== -1 && rowStr.indexOf('GRAND') === -1 && rowStr.indexOf('SALDO') === -1) {
            const num = Number(vals[r][6] || 0);
            if (num > 0) result.prev_total = num;
          } else if (rowStr.indexOf('SALDO AKHIR DANA OPERASIONAL') !== -1) {
            result.prev_saldo_akhir = Number(vals[r][6] || 0);
          }
        }
      }
    }
  } catch (e) {}

  return result;
}

function populateNominalSheet_(nominalSs, dbSs, periode, payload) {
  const kwRows = readTableAsObjects_(dbSs.getSheetByName(CONFIG.SHEET_KWITANSI))
    .filter(r => formatPeriode_(r.periode) === formatPeriode_(periode) && String(r.status) === 'APPROVED');
  const activeIds = {};
  kwRows.forEach(r => { activeIds[r.receipt_id] = true; });

  const items = readTableAsObjects_(dbSs.getSheetByName(CONFIG.SHEET_ITEM))
    .filter(r => formatPeriode_(r.periode) === formatPeriode_(periode) && activeIds[r.receipt_id])
    .sort((a, b) => (Number(a.sort_rank) - Number(b.sort_rank)) || (Number(a.no_bon || 9999) - Number(b.no_bon || 9999)) || formatDateISO_(a.tanggal_nota).localeCompare(formatDateISO_(b.tanggal_nota)));

  const byCat = {};
  items.forEach(it => {
    const key = matchCategory_(it.kategori).name;
    (byCat[key] = byCat[key] || []).push(it);
  });

  const meta = getPeriodeMeta_(periode);
  const coverSheet = nominalSs.getSheetByName('tn1-jkt');
  if (coverSheet) {
    coverSheet.getRange('D9').setValue(meta.no_surat);
  }

  const rdoSheet = nominalSs.getSheetByName('Rincian Dana Operasional');
  if (rdoSheet) {
    rdoSheet.getRange('C7').setValue('Bulan : ' + meta.label_bulan);
    const totalCells = [];
    CATEGORY_CATALOG.slice().reverse().forEach(cat => {
      const catItems = byCat[cat.name] || [];
      const headerRow = findCategoryRow_(rdoSheet, 2, cat.name);
      if (headerRow === -1) {
        if (catItems.length) throw new Error('Header kategori "' + cat.name + '" tidak ditemukan di Rincian Dana Operasional.');
        return;
      }
      const totalRow = findNextTotalRow_(rdoSheet, 2, headerRow);
      if (totalRow === -1) {
        if (catItems.length) throw new Error('Baris Total untuk "' + cat.name + '" tidak ditemukan di Rincian Dana Operasional.');
        return;
      }
      const slots = totalRow - headerRow - 1;
      const targetRows = Math.max(1, catItems.length);
      if (targetRows > slots) {
        rdoSheet.insertRowsBefore(totalRow, targetRows - slots);
      } else if (slots > targetRows) {
        rdoSheet.deleteRows(headerRow + 1 + targetRows, slots - targetRows);
      }
      const newTotalRow = headerRow + targetRows + 1;
      const itemRange = rdoSheet.getRange(headerRow + 1, 2, targetRows, 2);
      itemRange.clearContent();
      // Same format for all item rows (column B left, column C right, not the right-aligned Total row)
      if (targetRows > 1) {
        rdoSheet.getRange(headerRow + 1, 2, 1, 2).copyTo(itemRange, SpreadsheetApp.CopyPasteType.PASTE_FORMAT, false);
      }
      rdoSheet.getRange(headerRow + 1, 2, targetRows, 1).setHorizontalAlignment('left').setFontWeight('normal');
      rdoSheet.getRange(headerRow + 1, 3, targetRows, 1).setHorizontalAlignment('right').setFontWeight('normal');
      if (catItems.length) {
        rdoSheet.getRange(headerRow + 1, 2, catItems.length, 2).setValues(
          catItems.map(it => [it.nama_barang + (Number(it.no_bon) > 0 ? ' (BON ' + it.no_bon + ')' : ' (Draft)'), Number(it.harga_bersih)])
        );
      }
      rdoSheet.getRange(newTotalRow, 3).setFormula('=SUM(C' + (headerRow + 1) + ':C' + (newTotalRow - 1) + ')');
    });

    // Make sure GRAND TOTAL DANA OPERASIONAL sums all category Total rows accurately
    SpreadsheetApp.flush();
    const grandRow = findRowByText_(rdoSheet, 2, 'GRAND TOTAL DANA OPERASIONAL');
    if (grandRow !== -1) {
      const expectedTotal = items.reduce((s, it) => s + Number(it.harga_bersih || 0), 0);
      const currentGrand = Number(rdoSheet.getRange(grandRow, 3).getValue() || 0);
      if (currentGrand !== expectedTotal) {
        CATEGORY_CATALOG.forEach(cat => {
          const hRow = findCategoryRow_(rdoSheet, 2, cat.name);
          if (hRow === -1) return;
          const tRow = findNextTotalRow_(rdoSheet, 2, hRow);
          if (tRow !== -1) totalCells.push('C' + tRow);
        });
        if (totalCells.length) {
          rdoSheet.getRange(grandRow, 3).setFormula('=' + totalCells.join('+'));
          SpreadsheetApp.flush();
        }
      }
      if (coverSheet) {
        const groupSums = { 'A. PETTY CASH': 0, 'B. UTILITIES': 0, 'C. LAIN-LAIN': 0 };
        items.forEach(it => {
          const grp = matchCategory_(it.kategori).group;
          if (grp.indexOf('PETTY CASH') !== -1) groupSums['A. PETTY CASH'] += Number(it.harga_bersih || 0);
          else if (grp.indexOf('UTILITIES') !== -1) groupSums['B. UTILITIES'] += Number(it.harga_bersih || 0);
          else groupSums['C. LAIN-LAIN'] += Number(it.harga_bersih || 0);
        });
        const prevData = getPreviousMonthReportData_(periode);
        const lastDayOfMonth = new Date(parseInt(meta.tahun, 10), parseInt(meta.bulan2, 10), 0).getDate();
        const startDateStr = 'Tgl. 1 ' + meta.label_bulan;
        const endDateStr = 'Tgl. ' + lastDayOfMonth + ' ' + meta.label_bulan;

        const covVals = coverSheet.getRange(1, 1, Math.min(50, coverSheet.getLastRow()), 10).getValues();
        for (let r = 0; r < covVals.length; r++) {
          const rowText = covVals[r].join(' ').toUpperCase();
          if (rowText.indexOf('PERIODA') !== -1) {
            const tglCols = [];
            for (let c = 0; c < covVals[r].length; c++) {
              if (/^Tgl\./i.test(String(covVals[r][c] || '').trim())) tglCols.push(c + 1);
            }
            if (tglCols.length >= 2) {
              coverSheet.getRange(r + 1, tglCols[0]).setValue(startDateStr);
              coverSheet.getRange(r + 1, tglCols[tglCols.length - 1]).setValue(endDateStr);
            }
          } else if (rowText.indexOf('SISA DANA OPERASIONAL BULAN LALU') !== -1 && prevData.prev_saldo_akhir !== null) {
            coverSheet.getRange(r + 1, 7).setValue(prevData.prev_saldo_akhir);
          } else if (rowText.indexOf('JUMLAH PEMASUKAN') !== -1 && prevData.prev_total !== null) {
            coverSheet.getRange(r + 1, 7).setValue(prevData.prev_total);
          } else if (rowText.indexOf('1. PETTY CASH') !== -1) {
            coverSheet.getRange(r + 1, 7).setValue(groupSums['A. PETTY CASH']);
          } else if (rowText.indexOf('2. UTILITIES') !== -1) {
            coverSheet.getRange(r + 1, 7).setValue(groupSums['B. UTILITIES']);
          } else if (rowText.indexOf('3. LAIN-LAIN') !== -1) {
            coverSheet.getRange(r + 1, 7).setValue(groupSums['C. LAIN-LAIN']);
          }
        }
        let totalCovRow = 43;
        for (let r = 0; r < covVals.length; r++) {
          const rt = covVals[r].join(' ').toUpperCase();
          if (rt.indexOf('TOTAL') !== -1 && rt.indexOf('GRAND') === -1 && rt.indexOf('SALDO') === -1 && rt.indexOf('PETTY') === -1) {
            totalCovRow = r + 1;
            break;
          }
        }
        const covVal = Number(coverSheet.getRange(totalCovRow, 7).getValue() || 0);
        if (covVal !== expectedTotal) {
          coverSheet.getRange(totalCovRow, 7).setFormula("='Rincian Dana Operasional'!C" + grandRow);
        }
        // Write the technician name just above the "Technician" label (the "prepared by" column)
        const namaTeknisi = String(payload.nama_teknisi || '').trim();
        if (namaTeknisi) {
          const sigLastRow = Math.min(75, coverSheet.getLastRow());
          const sigVals = coverSheet.getRange(1, 1, sigLastRow, Math.min(12, coverSheet.getLastColumn())).getValues();
          for (let r = 1; r < sigVals.length; r++) {
            for (let c = 0; c < sigVals[r].length; c++) {
              const cellTxt = String(sigVals[r][c] || '').trim().toLowerCase();
              if (cellTxt === 'technician' || cellTxt === 'tehnician') {
                coverSheet.getRange(r, c + 1).setValue(namaTeknisi);
                break;
              }
            }
          }
          const memoSheet = nominalSs.getSheets().find(s => s.getName().toLowerCase().indexOf('memo') !== -1);
          if (memoSheet && memoSheet.getLastRow() > 1) {
            const mVals = memoSheet.getRange(1, 1, Math.min(80, memoSheet.getLastRow()), Math.min(10, memoSheet.getLastColumn())).getValues();
            for (let r = 1; r < mVals.length; r++) {
              for (let c = 0; c < mVals[r].length; c++) {
                const cellTxt = String(mVals[r][c] || '').trim().toLowerCase();
                if (cellTxt === 'technician' || cellTxt === 'tehnician') {
                  memoSheet.getRange(r, c + 1).setValue(namaTeknisi);
                  break;
                }
              }
            }
          }
        }
      }
    }
  }

  // Split fuel data into the Motorbike Trip Record (<= 6 liters) vs Car Trip Record (> 6 liters)
  const gasItems = byCat['G&A Exp - Gasoline'] || [];
  const gasMotor = [];
  const gasMobil = [];
  gasItems.forEach(it => {
    const jenis = String(it.kendaraan_jenis || '').trim().toLowerCase();
    if (jenis === 'mobil') {
      gasMobil.push(it);
    } else if (jenis === 'motor') {
      gasMotor.push(it);
    } else {
      if (Number(it.harga_bersih || 0) > Number(getSetting_('BBM_MOTOR_MAX_RP', 75000))) gasMobil.push(it);
      else gasMotor.push(it);
    }
  });

  const fillRecordSheet_ = (sheetName, list, labelJenis) => {
    const sh = nominalSs.getSheetByName(sheetName) ||
      nominalSs.getSheets().find(s => s.getName().trim().toLowerCase() === sheetName.trim().toLowerCase());
    if (!sh) return;
    if (list.length > 10) {
      Logger.log('PERINGATAN: ' + list.length + ' struk BBM ' + labelJenis + ' > 10 baris template ' + sh.getName());
    }
    const hdrVals = sh.getRange(13, 1, 3, Math.min(20, sh.getLastColumn())).getValues();
    let colTgl = 2, colJenis = 13, colBbm = 15, startRow = 16;
    for (let r = 0; r < hdrVals.length; r++) {
      for (let c = 0; c < hdrVals[r].length; c++) {
        const txt = String(hdrVals[r][c] || '').trim().toLowerCase();
        if (txt === 'tanggal') colTgl = c + 1;
        else if (txt === 'kendaraan' || txt === 'jenis') colJenis = c + 1;
        else if (txt.indexOf('pembelian bbm') !== -1 || txt === '(rp)') colBbm = c + 1;
      }
    }
    sh.getRange(startRow, 1, 10, 1).clearContent();
    sh.getRange(startRow, colTgl, 10, 1).clearContent();
    sh.getRange(startRow, colJenis, 10, 1).clearContent();
    sh.getRange(startRow, colBbm, 10, 1).clearContent();
    if (colJenis !== 6) sh.getRange(startRow, 6, 10, 1).clearContent();
    if (colBbm !== 7) sh.getRange(startRow, 7, 10, 1).clearContent();
    list.forEach((it, i) => {
      sh.getRange(startRow + i, 1).setValue(i + 1);
      sh.getRange(startRow + i, colTgl).setValue(it.tanggal_nota);
      sh.getRange(startRow + i, colJenis).setValue(labelJenis);
      sh.getRange(startRow + i, colBbm).setValue(Number(it.harga_bersih));
    });
  };

  fillRecordSheet_('Record Perjalanan Motor Ops. ', gasMotor, 'Motor');
  fillRecordSheet_('Record Perjalanan Mobil Ops.', gasMobil, 'Mobil');
}

const KWITANSI_TAB_HEADERS = {
  'Gasoline':               'G&A EXP - GASOLINE',
  'Parking dan toll':       'G&A EXP - PARKING & TOLL',
  'Printed material':       'G&A EXP - PRINTED MATERIAL',
  'Office stationary':      'G&A EXP - OFFICE STATIONARY',
  'Canteen':                'G&A EXP - CANTEEN SUPPLIES, MATERIAL CLEANING, OTHERS OFFICE SUPPLIES',
  'Others Office Supplies': 'G&A EXP - OTHERS OFFICE SUPPLIES',
  'Bank Charge':            'G&A EXP - BANK CHARGE',
  'M Comucation':           'G&A EXP - MISC. COMMUNICATION',
  'Bukti Bayar':            'Bukti Pembayaran E-Commerce'
};

// ============================================================================
// 6. FINAL CROSS-CHECK FOR THE VERIFIER AGENT (incl. payment proofs without invoice)
// ============================================================================

function verifyFinalReport_(periode, nominalFileId, skipClose) {
  if (!periode || !nominalFileId) {
    return {
      ok: false,
      pass: false,
      error: 'Parameter periode atau nominal_file_id kosong (Agent 7 gagal membuat file).'
    };
  }
  const dbSs = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const cleanP = formatPeriode_(periode);
  const kwRows = readTableAsObjects_(dbSs.getSheetByName(CONFIG.SHEET_KWITANSI))
    .filter(r => formatPeriode_(r.periode) === cleanP && String(r.status) === 'APPROVED');
  const activeIds = {};
  kwRows.forEach(r => { activeIds[r.receipt_id] = true; });

  const itemRows = readTableAsObjects_(dbSs.getSheetByName(CONFIG.SHEET_ITEM))
    .filter(r => formatPeriode_(r.periode) === cleanP && activeIds[r.receipt_id] && Number(r.no_bon) > 0);
  const payRows = readTableAsObjects_(dbSs.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR))
    .filter(p => formatPeriode_(p.periode) === cleanP && String(p.status) !== 'CLOSED');

  const dbTotalKwitansi = kwRows.reduce((s, r) => s + Number(r.total_nota || 0), 0);
  const dbTotalItems = itemRows.reduce((s, r) => s + Number(r.harga_bersih || 0), 0);
  const bonNums = kwRows.map(r => Number(r.no_bon)).sort((a, b) => a - b);
  const missingBons = [];
  for (let i = 1; i <= bonNums.length; i++) {
    if (bonNums[i - 1] !== i) missingBons.push(i);
  }

  let sheetGrandTotal = null;
  let coverTotal = null;
  if (nominalFileId) {
    const nomSs = SpreadsheetApp.openById(nominalFileId);
    const rdo = nomSs.getSheetByName('Rincian Dana Operasional');
    const cov = nomSs.getSheetByName('tn1-jkt');
    const grandRow = findRowByText_(rdo, 2, 'GRAND TOTAL DANA OPERASIONAL');
    if (grandRow !== -1) sheetGrandTotal = Number(rdo.getRange(grandRow, 3).getValue() || 0);
    if (cov) {
      let cRow = 43;
      const cVals = cov.getRange(1, 1, Math.min(50, cov.getLastRow()), 8).getValues();
      for (let r = 0; r < cVals.length; r++) {
        const rt = cVals[r].join(' ').toUpperCase();
        if (rt.indexOf('TOTAL') !== -1 && rt.indexOf('GRAND') === -1 && rt.indexOf('SALDO') === -1 && rt.indexOf('PETTY') === -1) {
          cRow = r + 1;
          break;
        }
      }
      coverTotal = Number(cov.getRange(cRow, 7).getValue() || 0);
    }
  }

  const selisihDb = Math.abs(dbTotalKwitansi - dbTotalItems);
  const selisihSheet = sheetGrandTotal !== null ? Math.abs(dbTotalItems - sheetGrandTotal) : 0;
  const selisihCover = (coverTotal !== null && sheetGrandTotal !== null) ? Math.abs(coverTotal - sheetGrandTotal) : 0;
  const unmatchedPayments = payRows.filter(p => p.status === 'WAITING_INVOICE').length;
  const passed = kwRows.length > 0 && selisihDb === 0 && selisihSheet === 0 && selisihCover === 0 && missingBons.length === 0;

  if (passed && !skipClose) {
    const kwSheet = dbSs.getSheetByName(CONFIG.SHEET_KWITANSI);
    const kwVals = kwSheet.getDataRange().getValues();
    for (let i = 1; i < kwVals.length; i++) {
      if (activeIds[kwVals[i][0]] && String(kwVals[i][12]) === 'APPROVED') {
        kwSheet.getRange(i + 1, 13).setValue('CLOSED');
      }
    }
    const paySheet = dbSs.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR);
    const payVals = paySheet.getDataRange().getValues();
    for (let i = 1; i < payVals.length; i++) {
      if (activeIds[payVals[i][6]] && String(payVals[i][9]) === 'LINKED') {
        paySheet.getRange(i + 1, 10).setValue('CLOSED');
      }
    }
    try {
      PropertiesService.getScriptProperties().deleteProperty('LIVE_NOMINAL_FILE_' + cleanP);
      refreshMonitoringSheet_(dbSs, cleanP);
    } catch (e) {}
    SpreadsheetApp.flush();
  }

  return {
    ok: true,
    pass: passed,
    closed_count: passed ? kwRows.length : 0,
    periode: periode,
    total_bon_db: kwRows.length,
    bukti_bayar_linked: payRows.filter(p => p.status === 'LINKED').length,
    bukti_bayar_waiting_invoice: unmatchedPayments,
    missing_or_duplicate_bons: missingBons,
    db_total_kwitansi: dbTotalKwitansi,
    db_total_items: dbTotalItems,
    sheet_grand_total: sheetGrandTotal,
    cover_total: coverTotal,
    selisih_db: selisihDb,
    selisih_sheet: selisihSheet,
    selisih_cover: selisihCover
  };
}

// ============================================================================
// 7. TELEGRAM COMMANDS WITHOUT AI TOKENS (/rekap, /list, /antrean, /hapus, /help)
// ============================================================================

function handleTelegramCommand_(params) {
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const cmd = String(params.cmd || '').toLowerCase().trim();
  const arg = String(params.arg || '').trim();
  const chatId = String(params.chat_id || '');
  const periode = params.periode || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  const fmtRp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');

  if (cmd === '/help' || cmd === '/menu') {
    return {
      ok: true,
      reply_text:
        'ðŸ“Œ DAFTAR COMMAND BOT RDO\n\n' +
        'â€¢ Kirim Foto/PDF â†’ Input kwitansi baru\n' +
        'â€¢ /rekap [YYYY-MM] â†’ Total sementara per kategori\n' +
        'â€¢ /list [YYYY-MM] â†’ Daftar 15 kwitansi terakhir\n' +
        'â€¢ /antrean â†’ Cek draft yang belum disetujui\n' +
        'â€¢ /hapus <receipt_id> â†’ Hapus kwitansi tersimpan (contoh: /hapus RCP-202612-003)\n' +
        'â€¢ /tutup_buku [YYYY-MM] â†’ Auto-BON + buat 3 file final'
    };
  }

  if (cmd === '/rekap') {
    const kwRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_KWITANSI))
      .filter(r => formatPeriode_(r.periode) === formatPeriode_(periode) && String(r.status) === 'APPROVED');
    const itemRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_ITEM))
      .filter(r => formatPeriode_(r.periode) === formatPeriode_(periode));
    const payRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR))
      .filter(p => formatPeriode_(p.periode) === formatPeriode_(periode));
    const pendingDrafts = countPendingDrafts_(ss.getSheetByName(CONFIG.SHEET_DRAFT), chatId);

    const activeIds = {};
    kwRows.forEach(r => { activeIds[r.receipt_id] = true; });
    const byCat = {};
    let grandTotal = 0;
    itemRows.forEach(it => {
      if (!activeIds[it.receipt_id]) return;
      const amt = Number(it.harga_bersih || 0);
      byCat[it.kategori] = (byCat[it.kategori] || 0) + amt;
      grandTotal += amt;
    });

    const lines = ['ðŸ“Š REKAP SEMENTARA ' + periode + ' (' + kwRows.length + ' kwitansi)'];
    Object.keys(byCat).forEach(cat => {
      lines.push('â€¢ ' + cat.replace('G&A Exp - ', '') + ': ' + fmtRp(byCat[cat]));
    });
    lines.push('\nðŸ’° Grand Total: ' + fmtRp(grandTotal));
    lines.push('ðŸ’³ Bukti Bayar: ' + payRows.filter(p => p.status === 'LINKED').length + ' tertaut, ' +
               payRows.filter(p => p.status === 'WAITING_INVOICE').length + ' menunggu invoice');
    lines.push('â³ Antrean Draft Belum Disetujui: ' + pendingDrafts);
    const monSh = ss.getSheetByName(CONFIG.SHEET_MONITORING);
    try {
      const liveF = getOrCreateLiveNominalFile_(periode);
      lines.push('\nðŸ“„ Sheet Laporan Live (tn1 & Rincian):\n' + liveF.getUrl());
    } catch (e) {}
    if (monSh) lines.push('ðŸ“‹ Monitoring Tabel:\n' + ss.getUrl() + '#gid=' + monSh.getSheetId());
    return { ok: true, reply_text: lines.join('\n') };
  }

  if (cmd === '/list') {
    const kwRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_KWITANSI))
      .filter(r => formatPeriode_(r.periode) === formatPeriode_(periode) && String(r.status) === 'APPROVED');
    if (!kwRows.length) {
      return { ok: true, reply_text: 'ðŸ“­ Belum ada kwitansi tersimpan untuk periode ' + periode + '.' };
    }
    const recent = kwRows.slice(-15);
    const lines = ['ðŸ§¾ DAFTAR KWITANSI ' + periode + ' (tampil ' + recent.length + ' dari ' + kwRows.length + '):'];
    recent.forEach(r => {
      lines.push('â€¢ ' + r.receipt_id + ' | ' + formatDateISO_(r.tanggal_nota) + ' | ' +
                 (r.vendor || '-') + ' | ' + fmtRp(r.total_nota) + ' [' +
                 String(r.primary_category || '').replace('G&A Exp - ', '') + ']');
    });
    lines.push('\nUntuk menghapus salah satu, ketik: /hapus <receipt_id>');
    return { ok: true, reply_text: lines.join('\n') };
  }

  if (cmd === '/antrean') {
    const draftSheet = ss.getSheetByName(CONFIG.SHEET_DRAFT);
    const rows = readTableAsObjects_(draftSheet)
      .filter(r => String(r.chat_id) === chatId && String(r.status) === 'PENDING_APPROVAL');
    if (!rows.length) {
      return { ok: true, reply_text: 'âœ… Tidak ada antrean draft. Semua kwitansi sudah selesai disetujui.' };
    }
    const lines = ['â³ ANTREAN DRAFT BELUM DISETUJUI (' + rows.length + ' kwitansi):'];
    rows.forEach((r, idx) => {
      const p = JSON.parse(r.payload_json || '{}');
      lines.push((idx + 1) + '. ' + (p.tanggal_nota || '-') + ' | ' + (p.vendor || '-') + ' | ' + fmtRp(p.total_nota || 0));
    });
    return { ok: true, reply_text: lines.join('\n') };
  }

  if (cmd === '/hapus') {
    if (!arg) {
      return { ok: true, reply_text: 'âš ï¸ Format salah. Ketik: /hapus <receipt_id>\nContoh: /hapus RCP-202612-003\n(Lihat daftar ID lewat /list)' };
    }
    const targetId = arg.toUpperCase();
    const delLock = LockService.getScriptLock();
    delLock.waitLock(15000);
    let vendorDel = '-';
    let totalDel = 0;
    let periodeDel = periode;
    try {
      const kwSheet = ss.getSheetByName(CONFIG.SHEET_KWITANSI);
      const kwVals = kwSheet.getDataRange().getValues();
      let foundRow = -1;
      for (let i = 1; i < kwVals.length; i++) {
        if (String(kwVals[i][0]).toUpperCase() === targetId && String(kwVals[i][12]) === 'APPROVED') {
          foundRow = i + 1;
          vendorDel = kwVals[i][3];
          totalDel = kwVals[i][5];
          periodeDel = formatPeriode_(kwVals[i][1]);
          break;
        }
      }
      if (foundRow === -1) {
        return { ok: true, reply_text: 'âŒ Receipt ID ' + targetId + ' tidak ditemukan, sudah dihapus, atau sudah CLOSED (tutup buku).' };
      }
      kwSheet.getRange(foundRow, 13).setValue('DELETED');

      const itSheet = ss.getSheetByName(CONFIG.SHEET_ITEM);
      const itVals = itSheet.getDataRange().getValues();
      for (let i = itVals.length - 1; i >= 1; i--) {
        if (String(itVals[i][1]).toUpperCase() === targetId) {
          itSheet.deleteRow(i + 1);
        }
      }

      const paySheet = ss.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR);
      if (paySheet && paySheet.getLastRow() >= 2) {
        const pVals = paySheet.getDataRange().getValues();
        for (let i = 1; i < pVals.length; i++) {
          if (String(pVals[i][6]).toUpperCase() === targetId) {
            paySheet.getRange(i + 1, 7).setValue('');
            paySheet.getRange(i + 1, 10).setValue('WAITING_INVOICE');
          }
        }
      }

      SpreadsheetApp.flush();
    } finally {
      delLock.releaseLock();
    }

    try { refreshMonitoringSheet_(ss, periodeDel); } catch (e) {}
    try { syncLiveNominalSheet_(ss, periodeDel); } catch (e) {}
    return {
      ok: true,
      reply_text: 'ðŸ—‘ï¸ Kwitansi ' + targetId + ' (' + vendorDel + ' | ' + fmtRp(totalDel) + ') berhasil dihapus dari laporan.'
    };
  }

  return { ok: true, reply_text: 'â“ Command tidak dikenal. Ketik /help untuk melihat daftar command.' };
}

// ============================================================================
// 8. DRIVE FOLDER WATCHER ("00_Scan_Masuk") -> FIRES THE N8N WEBHOOK
//    Add a time-driven trigger (every 1 minute) in Apps Script for this function!
// ============================================================================

function watchDriveScanFolder() {
  const props = PropertiesService.getScriptProperties();
  const busyUntil = Number(props.getProperty('WATCHER_BUSY_UNTIL') || 0);
  if (Date.now() < busyUntil) return { ok: true, skipped: 'watcher masih berjalan' };
  props.setProperty('WATCHER_BUSY_UNTIL', String(Date.now() + 6 * 60 * 1000));

  let result = { ok: true, triggered: 0 };
  try {
    try { result = scanInboxToN8n_(props); } catch (e) { Logger.log('scanInbox error: ' + e.message); }
    try { syncPendingLiveSheets_(); } catch (e) { Logger.log('syncPendingLiveSheets_ error: ' + e.message); }
    try { checkPendingPdfExports_(); } catch (e) { Logger.log('checkPendingPdfExports_ error: ' + e.message); }
  } finally {
    props.deleteProperty('WATCHER_BUSY_UNTIL');
  }
  return result;
}

function scanInboxToN8n_(props) {
  const inbox = DriveApp.getFolderById(String(getSetting_('SCAN_INBOX_FOLDER_ID', CONFIG.SCAN_INBOX_FOLDER_ID)));
  const doneMap = JSON.parse(props.getProperty('PROCESSED_DRIVE_FILES') || '{}');
  const periode = Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');

  const files = inbox.getFiles();
  const MAX_FILES_PER_RUN = Number(getSetting_('MAX_FILES_PER_MIN', 5));
  let triggered = 0;
  while (files.hasNext()) {
    if (triggered >= MAX_FILES_PER_RUN) break;
    const file = files.next();
    const fid = file.getId();
    if (doneMap[fid]) continue;

    const mime = file.getMimeType();
    if (mime.indexOf('image/') !== 0 && mime !== 'application/pdf') continue;

    const payload = {
      source: 'gdrive_upload',
      secret: CONFIG.API_SECRET,
      file_id: fid,
      file_name: file.getName(),
      file_mime: mime,
      periode: periode,
      chat_id: CONFIG.DEFAULT_TG_CHAT_ID,
      user_name: 'Drive Upload'
    };

    try {
      const resp = UrlFetchApp.fetch(CONFIG.N8N_WEBHOOK_URL, {
        method: 'post',
        contentType: 'application/json',
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      if (resp.getResponseCode() >= 200 && resp.getResponseCode() < 300) {
        doneMap[fid] = 1;
        const archiveFolder = getOrCreateSubfolder_(getMonthlyFolder_(periode), '01_Raw_Scan');
        file.moveTo(archiveFolder);
        triggered++;
        if (triggered < MAX_FILES_PER_RUN) Utilities.sleep(2000);
      }
    } catch (e) {
      Logger.log('Gagal kirim ke webhook n8n untuk ' + file.getName() + ': ' + e.message);
    }
  }

  const keys = Object.keys(doneMap);
  if (keys.length > 120) {
    keys.slice(0, keys.length - 120).forEach(k => delete doneMap[k]);
  }
  props.setProperty('PROCESSED_DRIVE_FILES', JSON.stringify(doneMap));
  return { ok: true, triggered: triggered };
}

// ============================================================================
// 9. LIVE MONITORING TAB ("Monitoring_Kwitansi") - EASY FOR ADMIN/TECHNICIAN TO READ
// ============================================================================

function syncPendingLiveSheets_() {
  const props = PropertiesService.getScriptProperties();
  const allProps = props.getProperties();
  const dirtyKeys = Object.keys(allProps).filter(k => k.indexOf('DIRTY_SYNC_PERIODE_') === 0);
  if (!dirtyKeys.length) return;
  const ss = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  dirtyKeys.forEach(k => {
    const p = k.replace('DIRTY_SYNC_PERIODE_', '');
    const stampBefore = allProps[k];
    try { refreshMonitoringSheet_(ss, p); } catch (e) {}
    try { syncLiveNominalSheet_(ss, p); } catch (e) {}
    if (props.getProperty(k) === stampBefore) props.deleteProperty(k);
  });
}

function refreshMonitoringSheet_(ss, periode) {
  const targetPeriode = formatPeriode_(periode);
  let sh = ss.getSheetByName(CONFIG.SHEET_MONITORING);
  if (!sh) sh = ss.insertSheet(CONFIG.SHEET_MONITORING);
  sh.clear();

  const kwRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_KWITANSI))
    .filter(r => formatPeriode_(r.periode) === targetPeriode && String(r.status) === 'APPROVED')
    .sort((a, b) => (Number(a.sort_rank) - Number(b.sort_rank)) || formatDateISO_(a.tanggal_nota).localeCompare(formatDateISO_(b.tanggal_nota)));

  const itemRows = readTableAsObjects_(ss.getSheetByName(CONFIG.SHEET_ITEM))
    .filter(r => formatPeriode_(r.periode) === targetPeriode);

  const itemsByReceipt = {};
  itemRows.forEach(it => {
    (itemsByReceipt[it.receipt_id] = itemsByReceipt[it.receipt_id] || []).push(it);
  });

  sh.getRange('A1:I1').merge()
    .setValue('MONITORING DATA KWITANSI MASUK â€” PERIODE ' + targetPeriode + ' (Update: ' + Utilities.formatDate(new Date(), 'Asia/Jakarta', 'dd/MM/yyyy HH:mm') + ')')
    .setFontWeight('bold').setFontSize(12).setBackground('#1a73e8').setFontColor('#ffffff');

  const totalNominal = kwRows.reduce((s, r) => s + Number(r.total_nota || 0), 0);
  sh.getRange('A2:C2').setValues([['Total Kwitansi Masuk', kwRows.length + ' nota', 'Total Nominal: Rp ' + totalNominal.toLocaleString('id-ID')]]).setFontWeight('bold');

  const headers = ['No', 'Receipt ID', 'Tanggal Nota', 'Vendor / Toko', 'Rincian Item', 'Kategori Utama', 'Nominal (Rp)', 'No. BON', 'Bukti Scan'];
  sh.getRange(4, 1, 1, headers.length).setValues([headers]).setFontWeight('bold').setBackground('#e8f0fe');
  sh.setFrozenRows(4);

  if (!kwRows.length) {
    sh.getRange(5, 1).setValue('Belum ada kwitansi masuk untuk periode ' + targetPeriode);
    return;
  }

  const rows = kwRows.map((r, idx) => {
    const list = itemsByReceipt[r.receipt_id] || [];
    const rincian = list.map(i => i.nama_barang + ' (Rp ' + Number(i.harga_bersih || 0).toLocaleString('id-ID') + ')').join('; ');
    const linkFormula = r.raw_file_url ? '=HYPERLINK("' + r.raw_file_url + '", "Lihat Scan")' : '-';
    return [
      idx + 1,
      r.receipt_id,
      formatDateISO_(r.tanggal_nota),
      r.vendor || '-',
      rincian || '-',
      r.primary_category || '-',
      Number(r.total_nota || 0),
      r.no_bon ? ('BON ' + r.no_bon) : 'Menunggu /tutup_buku',
      linkFormula
    ];
  });

  sh.getRange(5, 1, rows.length, headers.length).setValues(rows);
  sh.getRange(5, 7, rows.length, 1).setNumberFormat('#,##0');
  sh.autoResizeColumns(1, headers.length);
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================

function writeBonNumbersToDatabase_(ss, periode, bonByReceipt) {
  const kwSheet = ss.getSheetByName(CONFIG.SHEET_KWITANSI);
  const kwVals = kwSheet.getDataRange().getValues();
  for (let i = 1; i < kwVals.length; i++) {
    if (formatPeriode_(kwVals[i][1]) === formatPeriode_(periode) && bonByReceipt[kwVals[i][0]]) {
      kwSheet.getRange(i + 1, 9).setValue(bonByReceipt[kwVals[i][0]]);
    }
  }
  const itSheet = ss.getSheetByName(CONFIG.SHEET_ITEM);
  const itVals = itSheet.getDataRange().getValues();
  for (let i = 1; i < itVals.length; i++) {
    if (formatPeriode_(itVals[i][2]) === formatPeriode_(periode) && bonByReceipt[itVals[i][1]]) {
      itSheet.getRange(i + 1, 12).setValue(bonByReceipt[itVals[i][1]]);
    }
  }
}

function exportSpreadsheetToPdf_(spreadsheetId, filename) {
  const url = 'https://docs.google.com/spreadsheets/d/' + spreadsheetId +
    '/export?format=pdf&size=A4&portrait=true&fitw=true&sheetnames=false&printtitle=false&gridlines=false';
  const resp = UrlFetchApp.fetch(url, { headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() } });
  return resp.getBlob().setName(filename);
}

function dateDiffDays_(isoA, isoB) {
  if (!isoA || !isoB) return 999;
  const dA = new Date(isoA + 'T00:00:00Z');
  const dB = new Date(isoB + 'T00:00:00Z');
  return Math.abs(Math.round((dA - dB) / 86400000));
}

function matchCategory_(rawName) {
  const rawCat = String(rawName || '').trim().toLowerCase();
  return CATEGORY_CATALOG.find(c => c.name.toLowerCase() === rawCat)
    || CATEGORY_CATALOG.find(c => rawCat && rawCat.indexOf(c.name.replace(/^G&A Exp -\s*/i, '').toLowerCase()) !== -1)
    || CATEGORY_CATALOG.find(c => c.name === 'G&A Exp - Other Office Supplies');
}

function getCategoryRank_(name) {
  const f = CATEGORY_CATALOG.find(c => c.name.toLowerCase() === String(name || '').toLowerCase());
  return f ? f.rank : 12;
}

function getKwitansiTab_(name) {
  const f = CATEGORY_CATALOG.find(c => c.name.toLowerCase() === String(name || '').toLowerCase());
  return f ? f.kwitansiTab : 'Others Office Supplies';
}

function findCategoryRow_(sheet, col, catName) {
  const exact = findRowByText_(sheet, col, catName);
  if (exact !== -1) return exact;
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) return -1;
  const norm = s => String(s || '').trim().toLowerCase().replace(/\s+/g, ' ').replace(/\bothers\b/g, 'other');
  const target = norm(catName);
  const shortTarget = target.replace(/^g&a exp -\s*/i, '');
  const vals = sheet.getRange(1, col, lastRow, 1).getValues();
  for (let i = 0; i < vals.length; i++) {
    const cell = norm(vals[i][0]);
    if (cell === target || (shortTarget && cell.indexOf(shortTarget) !== -1)) return i + 1;
  }
  return -1;
}

function findRowByText_(sheet, col, text) {
  const lastRow = sheet.getLastRow();
  if (lastRow < 1) return -1;
  const vals = sheet.getRange(1, col, lastRow, 1).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toLowerCase() === String(text).trim().toLowerCase()) return i + 1;
  }
  return -1;
}

function findNextTotalRow_(sheet, col, startRow) {
  const numRows = sheet.getLastRow() - startRow;
  if (numRows < 1) return -1;
  const vals = sheet.getRange(startRow + 1, col, numRows, 1).getValues();
  for (let i = 0; i < vals.length; i++) {
    if (String(vals[i][0]).trim().toLowerCase() === 'total') return startRow + 1 + i;
  }
  return -1;
}

function ensureSheet_(ss, name, headers) {
  let sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sh.setFrozenRows(1);
  }
  return sh;
}

function readTableAsObjects_(sheet) {
  if (!sheet || sheet.getLastRow() < 2) return [];
  const data = sheet.getDataRange().getValues();
  const headers = data[0];
  return data.slice(1).map(row => {
    const obj = {};
    headers.forEach((h, i) => { obj[h] = row[i]; });
    return obj;
  });
}

function getOrCreateSubfolder_(parent, name) {
  const it = parent.getFoldersByName(name);
  return it.hasNext() ? it.next() : parent.createFolder(name);
}

const BULAN_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
const BULAN_ROMAWI = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

function getPeriodeMeta_(periode) {
  const m = String(periode || '').match(/^(\d{4})-(\d{2})$/);
  const now = new Date();
  const tahun = m ? m[1] : Utilities.formatDate(now, 'Asia/Jakarta', 'yyyy');
  const bulanNum = m ? parseInt(m[2], 10) : parseInt(Utilities.formatDate(now, 'Asia/Jakarta', 'MM'), 10);
  const idx = Math.max(0, Math.min(11, bulanNum - 1));
  const bulan2 = String(idx + 1).padStart(2, '0');
  const namaBulan = BULAN_ID[idx];
  const romawi = BULAN_ROMAWI[idx];
  return {
    tahun: tahun,
    bulan2: bulan2,
    nama_bulan: namaBulan,
    romawi: romawi,
    label_bulan: namaBulan + ' ' + tahun,
    folder_name: bulan2 + ' ' + namaBulan + ' ' + tahun,
    // Letter number format: NN/<unit>-Operating Fund-<customer>/<roman month>/<year>
    no_surat: ': ' + bulan2 + '/SITE-A-Dana Operasional-CUSTOMER/' + romawi + '/' + tahun
  };
}

function getMonthlyFolder_(periode) {
  const meta = getPeriodeMeta_(periode);
  return getOrCreateSubfolder_(DriveApp.getFolderById(String(getSetting_('ROOT_DRIVE_FOLDER_ID', CONFIG.ROOT_DRIVE_FOLDER_ID))), meta.folder_name);
}

function formatPeriode_(val) {
  if (!val) return Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM');
  if (val instanceof Date) return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM');
  const s = String(val).trim();
  if (/^\d{4}-\d{2}$/.test(s)) return s;
  const parsed = new Date(s);
  if (!isNaN(parsed.getTime())) return Utilities.formatDate(parsed, 'Asia/Jakarta', 'yyyy-MM');
  return s;
}

function formatDateISO_(val) {
  if (!val) return '';
  if (val instanceof Date) return Utilities.formatDate(val, 'Asia/Jakarta', 'yyyy-MM-dd');
  return String(val).slice(0, 10);
}

function jsonResponse_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function checkPendingPdfExports_() {
  // Light: if the technician ticks B4 manually in the sheet, just send a webhook signal to n8n (pdf-lib), no PDF work in Apps Script
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const all = props.getProperties();
    const keys = Object.keys(all).filter(k => k.indexOf('PENDING_PDF_EXPORT_') === 0);
    keys.forEach(k => {
      let info;
      try { info = JSON.parse(all[k]); } catch (e) { props.deleteProperty(k); return; }
      if (!info || !info.nominal_id || info.export_triggered_at && (Date.now() - info.export_triggered_at < 180000)) return;
      let nominalSs;
      try { nominalSs = SpreadsheetApp.openById(info.nominal_id); } catch (e) { props.deleteProperty(k); return; }
      const chkTab = nominalSs.getSheetByName('âœ… KONFIRMASI_EXPORT');
      if (!chkTab || chkTab.getRange('B4').getValue() !== true) return;

      info.export_triggered_at = Date.now();
      props.setProperty(k, JSON.stringify(info));
      chkTab.getRange('C4').setValue('Status: MEMPROSES PDF DI N8N...');
      SpreadsheetApp.flush();

      const webhookUrl = String(getSetting_('N8N_WEBHOOK_URL', CONFIG.N8N_WEBHOOK_URL) || '');
      if (webhookUrl) {
        UrlFetchApp.fetch(webhookUrl, {
          method: 'post',
          contentType: 'application/json',
          payload: JSON.stringify({
            source: 'gdrive_export_pdf',
            secret: CONFIG.API_SECRET,
            periode: info.periode,
            chat_id: info.chat_id || CONFIG.DEFAULT_TG_CHAT_ID
          }),
          muteHttpExceptions: true
        });
      }
    });
  } finally {
    lock.releaseLock();
  }
}

function preparePdfExportN8n_(payload) {
  // Light (<3 s): only export the 5 pages of the nominal sheet to base64 PDF + send the receipt file_id list to n8n
  const cleanP = formatPeriode_(payload.periode || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM'));
  const props = PropertiesService.getScriptProperties();
  const key = 'PENDING_PDF_EXPORT_' + cleanP;
  const raw = props.getProperty(key);
  if (!raw) return { ok: false, error: 'Tidak ada Sheet review aktif untuk periode ' + cleanP + ' (mungkin sudah di-export).' };
  const info = JSON.parse(raw);

  const nominalSs = SpreadsheetApp.openById(info.nominal_id);
  const chkTab = nominalSs.getSheetByName('âœ… KONFIRMASI_EXPORT');
  if (chkTab) {
    chkTab.getRange('B4').setValue(true);
    chkTab.getRange('C4').setValue('Status: MERAKIT PDF DI N8N...');
    SpreadsheetApp.flush();
  }

  let outputFolder;
  try {
    outputFolder = DriveApp.getFolderById(info.folder_id);
    if (outputFolder.isTrashed()) outputFolder = getMonthlyFolder_(info.periode);
  } catch (e) {
    outputFolder = getMonthlyFolder_(info.periode);
  }

  const cleanNominalCopy = DriveApp.getFileById(info.nominal_id).makeCopy('Temp_Nominal_PDF_' + info.periode, outputFolder);
  const cleanNominalSs = SpreadsheetApp.openById(cleanNominalCopy.getId());
  stripInternalDbTabs_(cleanNominalSs);
  SpreadsheetApp.flush();
  const nominalPdfBlob = exportSpreadsheetToPdf_(cleanNominalCopy.getId(), 'Temp_Nominal.pdf');
  cleanNominalCopy.setTrashed(true);

  return {
    ok: true,
    periode: info.periode,
    no_surat: info.no_surat,
    nama_teknisi: info.nama_teknisi || '-',
    chat_id: info.chat_id || CONFIG.DEFAULT_TG_CHAT_ID,
    folder_id: outputFolder.getId(),
    folder_url: outputFolder.getUrl(),
    nominal_id: info.nominal_id,
    nominal_url: info.nominal_url,
    file2_name: 'File2_Kwitansi_' + info.nama_bulan + '_' + info.tahun + '.pdf',
    gabungan_name: 'Operating_Fund_Reimbursement_' + info.nama_bulan + '_' + info.tahun + '.pdf',
    nominal_pdf_base64: Utilities.base64Encode(nominalPdfBlob.getBytes()),
    files_manifest: info.files_manifest || []
  };
}

function saveFinalMergedPdfs_(payload) {
  // Light (<3 s): save the 2 PDFs assembled by n8n (pdf-lib) to Drive, lock status CLOSED, clean up the confirmation tab
  const cleanP = formatPeriode_(payload.periode || Utilities.formatDate(new Date(), 'Asia/Jakarta', 'yyyy-MM'));
  const props = PropertiesService.getScriptProperties();
  const key = 'PENDING_PDF_EXPORT_' + cleanP;
  const raw = props.getProperty(key);
  if (!raw) return { ok: false, error: 'Data pending export periode ' + cleanP + ' tidak ditemukan.' };
  const info = JSON.parse(raw);

  let outputFolder;
  try {
    outputFolder = DriveApp.getFolderById(info.folder_id);
    if (outputFolder.isTrashed()) outputFolder = getMonthlyFolder_(info.periode);
  } catch (e) {
    outputFolder = getMonthlyFolder_(info.periode);
  }

  const file2Name = payload.file2_name || ('File2_Kwitansi_' + info.nama_bulan + '_' + info.tahun + '.pdf');
  const gabunganName = payload.gabungan_name || ('Operating_Fund_Reimbursement_' + info.nama_bulan + '_' + info.tahun + '.pdf');

  const f2Blob = Utilities.newBlob(Utilities.base64Decode(payload.file2_base64), 'application/pdf', file2Name);
  const f3Blob = Utilities.newBlob(Utilities.base64Decode(payload.file3_base64), 'application/pdf', gabunganName);
  const kwitansiPdfFile = outputFolder.createFile(f2Blob);
  const gabunganPdfFile = outputFolder.createFile(f3Blob);

  // Only receipts that are part of the BON list become CLOSED
  const dbSs = SpreadsheetApp.openById(CONFIG.DB_SPREADSHEET_ID);
  const kwSheet = dbSs.getSheetByName(CONFIG.SHEET_KWITANSI);
  const kwVals = kwSheet.getDataRange().getValues();
  const closedIds = {};
  const bonIds = {};
  (info.bon_receipt_ids || []).forEach(id => { bonIds[id] = true; });
  const useBonFilter = Array.isArray(info.bon_receipt_ids) && info.bon_receipt_ids.length > 0;
  for (let i = 1; i < kwVals.length; i++) {
    if (formatPeriode_(kwVals[i][1]) === cleanP && String(kwVals[i][12]) === 'APPROVED' &&
        (!useBonFilter || bonIds[kwVals[i][0]])) {
      kwSheet.getRange(i + 1, 13).setValue('CLOSED');
      closedIds[kwVals[i][0]] = true;
    }
  }
  const paySheet = dbSs.getSheetByName(CONFIG.SHEET_BUKTI_BAYAR);
  const payVals = paySheet.getDataRange().getValues();
  for (let i = 1; i < payVals.length; i++) {
    if (closedIds[payVals[i][6]] && String(payVals[i][9]) === 'LINKED') {
      paySheet.getRange(i + 1, 10).setValue('CLOSED');
    }
  }

  props.deleteProperty('LIVE_NOMINAL_FILE_' + cleanP);
  props.deleteProperty(key);
  try {
    const nominalSs = SpreadsheetApp.openById(info.nominal_id);
    const chkTab = nominalSs.getSheetByName('âœ… KONFIRMASI_EXPORT');
    if (chkTab && nominalSs.getSheets().length > 1) nominalSs.deleteSheet(chkTab);
  } catch (e) {}
  try { refreshMonitoringSheet_(dbSs, cleanP); } catch (e) {}
  SpreadsheetApp.flush();

  return {
    ok: true,
    periode: info.periode,
    no_surat: info.no_surat,
    nama_teknisi: info.nama_teknisi || '-',
    chat_id: info.chat_id || CONFIG.DEFAULT_TG_CHAT_ID,
    folder_url: outputFolder.getUrl(),
    nominal_url: info.nominal_url,
    file2_url: kwitansiPdfFile.getUrl(),
    file3_url: gabunganPdfFile.getUrl()
  };
}

