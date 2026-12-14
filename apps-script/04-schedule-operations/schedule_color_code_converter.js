/**
 * ============================================================================
 * SCHEDULE CELL COLOR-TO-SHIFT CODE CUSTOM FUNCTION
 * Google Sheets custom function that maps cell text and background color to standardized shift codes.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
 * Mengubah nilai sel berdasarkan kriteria gabungan (Warna & Nilai).
 * * @param {string} cellAddress Alamat sel yang akan diperiksa (contoh: "A1").
 * @returns Nilai baru (a-z, X, Y, Z) atau nilai asli sel.
 * @customfunction
 */
function UBAH_Warna_SCTV(cellAddress) {
  // Dapatkan sel dan nilai
  var sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  var range = sheet.getRange(cellAddress);
  var value = range.getValue().toString().trim(); // Ambil nilai sebagai teks
  var backgroundColor = range.getBackground();

  // KODE HEX UNTUK WARNA STANDAR GOOGLE SHEETS
  // Sesuaikan nilai HEX jika warna pada sheet Anda berbeda.
  var YELLOW_HEX = "#ffff00"; 
  var GREEN_HEX = "#92d050"; // Contoh: Light Green 3
  var RED_HEX = "#ff0000";    // Contoh: Light Red 3
  var BLUE_HEX = "#00ffff";   // Contoh: Light Blue 3

  // --- KONDISI KHUSUS (Berlaku untuk warna apa pun yang ditentukan) ---

  // 1. Jika cell berwarna Kuning ATAU Hijau bertuliskan "OFF", ubah ke "X"
  if ((backgroundColor === YELLOW_HEX || backgroundColor === GREEN_HEX) && value.toUpperCase() === "OFF") {
    return "OFF";
  }

  // 2. Jika cell berwarna Merah dan bertuliskan "CUTI", ubah ke "Y"
  if (backgroundColor === RED_HEX && value.toUpperCase() === "CUTI") {
    return "CUTI";
  }
  
  // 3. Jika cell berwarna Biru dan bertuliskan "TL", ubah ke "Z"
  if (backgroundColor === BLUE_HEX && value.toUpperCase() === "TL") {
    return "B49";
  }


  // --- KONDISI BERDASARKAN WARNA (Logika utama) ---

  // Logika 1: Jika sel berwarna KUNING
  if (backgroundColor === YELLOW_HEX) {
    switch (value) {
      case "1":
        return "A15";
      case "2":
        return "A31";
      case "3":
        return "A47";
      case "1*":
        return "B49";
      case "3*":
        return "B50";
      default:
        // Jika kuning tapi nilainya tidak cocok dengan kriteria
        return value;
    }
  } 
  
  // Logika 2: Jika sel berwarna HIJAU
  else if (backgroundColor === GREEN_HEX) {
    switch (value) {
      case "1":
        return "A17";
      case "2":
        return "A33";
      case "3":
        return "A01";
      case "1*":
        return "B53";
      case "3*":
        return "B54";
      default:
        // Jika hijau tapi nilainya tidak cocok dengan kriteria
        return value;
    }
  }
  
  // Kembalikan nilai sel asli jika tidak ada kondisi di atas yang terpenuhi
  return value; 
}
