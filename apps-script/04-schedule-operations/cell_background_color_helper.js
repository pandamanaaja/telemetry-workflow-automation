/**
 * ============================================================================
 * CELL BACKGROUND HEX COLOR CUSTOM FUNCTION
 * Google Sheets custom function returning the background hex color of a cell.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
 * Mengembalikan kode warna heksadesimal dari latar belakang sel.
 *
 * @param {string} range Notasi A1 dari sel yang akan diperiksa.
 * @return {string} Kode warna heksadesimal dari latar belakang sel.
 * @customfunction
 */
function GETWARNA(range) {
  return SpreadsheetApp.getActiveSpreadsheet().getRange(range).getBackground();
}
