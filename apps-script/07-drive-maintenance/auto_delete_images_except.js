/**
 * ============================================================================
 * GOOGLE DRIVE IMAGE CLEANUP UTILITIES
 * Deletes temporary image files in My Drive while excluding specified protected folder IDs.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
 * ==============================================================================
 * AUTO DELETE IMAGES MY DRIVE (HIGH PERFORMANCE - SERVER-SIDE SEARCH)
 * Menghapus semua file gambar di My Drive KECUALI folder tertentu & subfoldernya
 * ==============================================================================
 */

function autoDeleteImagesMyDriveExcept() {
  const startTime = new Date().getTime();
  const MAX_EXECUTION_TIME_MS = 5 * 60 * 1000; // Pengaman: Berhenti otomatis di menit ke-5 agar tidak timeout

  // ID Folder yang INGIN DIKECUALIKAN (beserta seluruh subfoldernya)
  const EXCLUDED_FOLDER_ID = 'YOUR_GOOGLE_ID';

  // 1. PENGAMAN KEAMANAN: Pastikan folder pengecualian benar-benar ada
  const excludedFolderIds = new Set();
  try {
    const excludedFolder = DriveApp.getFolderById(EXCLUDED_FOLDER_ID);
    Logger.log(`Memetakan folder pengecualian: "${excludedFolder.getName()}"...`);
    collectAllSubfolderIds(excludedFolder, excludedFolderIds);
    Logger.log(`Total folder & subfolder yang dilindungi: ${excludedFolderIds.size} folder.`);
  } catch (err) {
    Logger.log(`ERROR KRITIS: Folder pengecualian ID '${EXCLUDED_FOLDER_ID}' tidak ditemukan! Operasi dibatalkan demi keamanan: ${err.message}`);
    return;
  }

  // 2. QUERY CEPAT SERVER-SIDE (Hanya mencari gambar milik sendiri yang belum di tong sampah)
  // Tidak perlu memindai file PDF, Docs, Sheets, Video, dll.
  const query = "mimeType contains 'image/' and trashed = false and 'me' in owners";
  const imageFiles = DriveApp.searchFiles(query);

  let deletedCount = 0;
  let protectedCount = 0;
  let isTimedOut = false;

  Logger.log("Mulai memproses file gambar...");

  // 3. PROSES FILE GAMBAR
  while (imageFiles.hasNext()) {
    // Cek batas waktu 5 menit agar script berhenti dengan aman
    if (new Date().getTime() - startTime > MAX_EXECUTION_TIME_MS) {
      isTimedOut = true;
      Logger.log("Peringatan: Batas waktu 5 menit tercapai. Script berhenti dengan aman untuk menghindari error timeout.");
      break;
    }

    const file = imageFiles.next();
    const parents = file.getParents();

    let isProtected = false;
    while (parents.hasNext()) {
      const parentId = parents.next().getId();
      if (excludedFolderIds.has(parentId)) {
        isProtected = true;
        break;
      }
    }

    if (isProtected) {
      protectedCount++;
    } else {
      file.setTrashed(true); // Pindahkan ke Sampah (Aman & bisa di-restore)
      deletedCount++;
    }
  }

  // 4. LAPORAN HASIL EKSEKUSI
  const durationSec = Math.round((new Date().getTime() - startTime) / 1000);
  Logger.log("================ HASIL PEMBERSIHAN ================");
  Logger.log(`Waktu Eksekusi   : ${durationSec} detik`);
  Logger.log(`Gambar Dihapus   : ${deletedCount} file`);
  Logger.log(`Gambar Dilindungi: ${protectedCount} file (di folder pengecualian)`);
  if (isTimedOut) {
    Logger.log("Status           : BELUM SELESAI SEMUA. Silakan jalankan script sekali lagi untuk melanjutkan sisa file.");
  } else {
    Logger.log("Status           : SELESAI SEMPURNA (Semua gambar di luar folder pengecualian telah dibersihkan).");
  }
  Logger.log("===================================================");
}


/**
 * Helper: Mengumpulkan ID folder utama dan seluruh anak subfoldernya ke dalam Set
 */
function collectAllSubfolderIds(folder, idSet) {
  idSet.add(folder.getId());
  const subfolders = folder.getFolders();
  while (subfolders.hasNext()) {
    collectAllSubfolderIds(subfolders.next(), idSet);
  }
}

// --- Recursive Folder Cleanup Variant ---

function autoDeleteImagesRecursive() {
  // Masukkan ID folder yang ingin DIKECUALIKAN (bisa lebih dari satu jika perlu)
  const EXCLUDED_FOLDER_IDS = [
    'YOUR_GOOGLE_ID'
  ];
  
  // Mengambil root folder langsung dari "My Drive"
  const rootFolder = DriveApp.getRootFolder();
  
  const state = { 
    count: 0, 
    excludedFolderIds: EXCLUDED_FOLDER_IDS,
    startTime: new Date().getTime(),
    // Google Apps Script memiliki limit eksekusi 6 menit. 
    // Kami beri batas aman 5 menit (300.000 ms) agar berhenti dengan rapi jika file sangat banyak.
    maxExecutionTimeMs: 5 * 60 * 1000 
  }; 
  
  Logger.log("Mulai memindai dan menghapus gambar dari My Drive...");
  processFolderSafe(rootFolder, state);
  
  Logger.log(`Selesai/Sesi berakhir. Total gambar yang dipindahkan ke Sampah: ${state.count}`);
}

function processFolderSafe(folder, state) {
  // Cek apakah waktu eksekusi mendekati batas 5 menit
  if (new Date().getTime() - state.startTime > state.maxExecutionTimeMs) {
    Logger.log("Waktu eksekusi mencapai batas aman 5 menit. Jalankan script kembali untuk melanjutkan sisa file.");
    return;
  }

  // Cek apakah folder saat ini termasuk folder yang dikecualikan
  if (state.excludedFolderIds.includes(folder.getId())) {
    Logger.log(`[DILEWATI] Folder pengecualian: "${folder.getName()}" (ID: ${folder.getId()})`);
    return; // Keluar sehingga folder ini dan seluruh sub-folder di dalamnya tidak diproses
  }

  // 1. Hapus file gambar yang ada di folder ini (termasuk langsung di root My Drive)
  const files = folder.getFiles();
  while (files.hasNext()) {
    if (new Date().getTime() - state.startTime > state.maxExecutionTimeMs) return;

    const file = files.next();
    try {
      if (file.getMimeType().startsWith('image/')) {
        file.setTrashed(true); // Memindahkan file ke Sampah (Trash)
        state.count++;
        
        if (state.count % 50 === 0) {
          Logger.log(`Progress: ${state.count} gambar telah dipindahkan ke sampah...`);
        }
      }
    } catch (e) {
      Logger.log(`Gagal memproses file "${file.getName()}": ${e.message}`);
    }
  }
  
  // 2. Rekursif telusuri seluruh sub-folder di dalamnya
  const subfolders = folder.getFolders();
  while (subfolders.hasNext()) {
    if (new Date().getTime() - state.startTime > state.maxExecutionTimeMs) return;

    const subfolder = subfolders.next();
    processFolderSafe(subfolder, state);
  }
}
