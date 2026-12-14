/**
 * ============================================================================
 * UTILITY BILL LETTER NUMBER FIX HELPER
 * Helper script to replace unmerged month placeholders in letter numbers.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

function perbaikiNomorSuratSCTV() {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  // Ganti teks mentah menjadi angka bulan 11
  ss.createTextFinder('<<Bulan Jatuh Tempo dalam angka>>').replaceAllWith('11');
  // Rapikan spasi setelah titik dua
  ss.createTextFinder(':11/').replaceAllWith(': 11/');
}
