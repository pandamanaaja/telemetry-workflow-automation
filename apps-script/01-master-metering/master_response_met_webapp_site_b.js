/**
 * ============================================================================
 * MASTER RESPONSE MET WEBAPP v8.4 â€” SITE B AUDIT, AUTO-FIX & n8n BRIDGE
 * WebApp endpoint (doGet/doPost) and statistical audit/auto-fix engine for Site B telemetry backups.
 * ----------------------------------------------------------------------------
 * Sanitized for GitHub: replace YOUR_* placeholders with your own IDs/secrets.
 * ============================================================================
 */

/**
 * ==============================================================================
 * MASTER-RESPONSE-MET (Site B): SUITE DETEKSI, PERBAIKAN & N8N WEBAPP (v8.4)
 * ==============================================================================
 * Target Spreadsheet: MASTER-RESPONSE-MET (172 Kolom: A..FP)
 * ID Master : 1ryU3DEKUUsmVAusyJtXjhXHeXMflHwSd3d6QqKGp5lc
 * ID Backup : 1A_RkMggxSb0yqI2mXiqe6uRi_cebSwckQgukvFetHy0
 *
 * Pembaruan v8.4 (Integrasi Penuh Workflow 5-Agent n8n):
 * 1. Tambah doGet(e) untuk n8n:
 *    - action=baseline   : Ambil header exact A..FP (aman header duplikat), 24 baris terakhir,
 *                          statistik master_baseline, backup_baseline (BACKUP_BULAN terbaru),
 *                          dan 3 anchor terakhir backup (backup_last_anchors).
 *    - action=read_master: Baca rentang baris historis (start, limit max 50) untuk tool baca AI Agent.
 * 2. Perluas doPost(e) untuk menerima batch `patches`, `escalations`, dan `manual_verifications`
 *    dari n8n + pencatatan otomatis ke sheet `AUDIT_LOG` (tetap kompatibel dengan scan_metering
 *    dan update_metering_cell versi v8.3).
 * 3. Pertahankan seluruh menu & engine audit v8.3 (typo non-numerik, counter monoton, batas fisik,
 *    korelasi Panel TX, IQR/MAD, urut kronologis, dan backup).
 * ==============================================================================
 */

const SHEET_NAME       = "MASTER-RESPONSE-MET";
const AUDIT_LOG_SHEET  = "AUDIT_LOG";
const SOURCE_ID        = "YOUR_GOOGLE_ID";
const TARGET_ID        = "YOUR_GOOGLE_ID";

const COLOR_ANOMALY    = "#FF4D4D"; // Merah: Anomali / NEED_HUMAN
const COLOR_PREDICTED  = "#D9EAD3"; // Hijau Pastel: Hasil Perbaikan Otomatis / Teknisi
const COLOR_VERIFIED   = "#FFF2CC"; // Kuning Pastel: Terverifikasi Fisik (SESUAI)

const N8N_WEBHOOK_URL  = "https://your-n8n-host.example.com/webhook/master-response-met-audit";
const N8N_SECRET_TOKEN = "YOUR_SECRET_TOKEN";


function onOpen() {
  const ui = getSafeUi();
  if (!ui) return;

  ui.createMenu('âš¡ Audit & Perbaikan v8.4')
    .addItem('ðŸš€ Audit AI n8n â€” Baris Terakhir (Input Manual)', 'auditBarisTerakhirKeN8n')
    .addItem('ðŸŽ¯ Audit AI n8n â€” Baris Sedang Dipilih (Kursor)', 'auditBarisAktifKeN8n')
    .addSeparator()
    .addItem('1. ðŸ” Pindai SEMUA Anomali (Sertakan Nilai Rekomendasi)', 'pindaiSemuaAnomali')
    .addItem('2. âš¡ PERBAIKI SEMUA ANOMALI OTOMATIS (Terapkan Rekomendasi)', 'perbaikiSemuaAnomaliOtomatis')
    .addSeparator()
    .addItem('3. ðŸ§¹ Bersihkan Penanda Warna & Catatan', 'bersihkanPenanda')
    .addItem('   âœ¨ Reset Total Semua Warna Data', 'resetTotalSemuaWarnaData')
    .addSeparator()
    .addItem('4. ðŸ“… Urutkan Kronologis Waktu (Waktu Riil)', 'urutkanBarisKronologis')
    .addSeparator()
    .addItem('âš™ï¸ Backup Otomatis (2 Bulan Lalu)', 'backupOtomatis2BulanLalu')
    .addItem('âš™ï¸ Backup Manual Berdasarkan Bulan (YYYY-MM)', 'backupManualSesuaiBulan')
    .addItem('âš™ï¸ Backup Manual (Tanggal YYYY-MM-DD)', 'backupManualSesuaiTanggal')
    .addItem('âš™ï¸ Backup LENGKAP Semua Data', 'backupLengkapSemuaData')
    .addToUi();
}

/**
 * ==============================================================================
 * 1. ðŸ” PINDAI SEMUA ANOMALI
 * ==============================================================================
 */
function pindaiSemuaAnomali() {
  eksekusiAuditDanPerbaikan(false);
}

/**
 * ==============================================================================
 * 2. âš¡ PERBAIKI SEMUA ANOMALI OTOMATIS
 * ==============================================================================
 */
function perbaikiSemuaAnomaliOtomatis() {
  const ui = getSafeUi();
  if (ui) {
    const konfirmasi = ui.alert(
      "âš¡ Konfirmasi Perbaikan Menyeluruh (v8.4)",
      "Sistem akan langsung menerapkan nilai rekomendasi ke seluruh sel anomali:\n\n" +
      "â€¢ Typo Non-Numerik: spasi, titik/minus ganda, huruf nyasar\n" +
      "â€¢ Counter & KWH: MODE UPS, TIMING (desimal/drop/spike), KWH, E DEL\n" +
      "â€¢ Non-KWH & Utility: Frekuensi, tegangan/arus 3 fasa, outlier adaptif IQR/MAD, setpoint tertukar\n" +
      "â€¢ Proteksi Khusus: Kolom konstan murni (Min=Max) terlindungi aman\n\n" +
      "Lanjutkan perbaikan otomatis sekarang?",
      ui.ButtonSet.YES_NO
    );
    if (konfirmasi !== ui.Button.YES) return;
  }
  eksekusiAuditDanPerbaikan(true);
}

/**
 * ==============================================================================
 * ENGINE UTAMA v8.4 (HIGH-PRECISION + ADAPTIVE MAD/IQR + NON-NUMERIC GUARD)
 * ==============================================================================
 */
function eksekusiAuditDanPerbaikan(isApply = false) {
  const ui = getSafeUi();
  const ss = SpreadsheetApp.openById(SOURCE_ID);
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();

  const START_ROW = 2;
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow < START_ROW || lastCol < 1) return;

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const numRows = lastRow - START_ROW + 1;
  const range = sheet.getRange(START_ROW, 1, numRows, lastCol);
  const values = range.getValues();
  const backgrounds = range.getBackgrounds();
  const notes = range.getNotes();

  const result = jalankanEngineAudit(headers, values, backgrounds, notes, isApply);

  range.setBackgrounds(backgrounds);
  range.setNotes(notes);
  if (isApply) range.setValues(values);

  if (ui) {
    if (isApply) {
      ui.alert(
        "âœ… Perbaikan Otomatis Selesai (v8.4)",
        `Berhasil menormalkan ${result.totalDiperbaiki} sel anomali pada seluruh data:\n\n` +
        `â€¢ Typo Non-Numerik         : ${result.statNonNumCount} sel\n` +
        `â€¢ Anomali KWH / Counter    : ${result.statKwhCount} sel\n` +
        `â€¢ Anomali Non-KWH & Utility    : ${result.statNonKwhCount} sel\n\n` +
        `Rincian Kolom Terkoreksi:\n` +
        `â€¢ ${result.ringkasanKolom.slice(0, 15).join('\nâ€¢ ')}` +
        (result.ringkasanKolom.length > 15 ? `\n...dan ${result.ringkasanKolom.length - 15} kolom lainnya.` : '') +
        `\n\nSeluruh nilai rekomendasi telah diterapkan dan ditandai Hijau Pastel (${COLOR_PREDICTED}).`,
        ui.ButtonSet.OK
      );
    } else {
      ui.alert(
        "ðŸ” Pemindaian Selesai (v8.4)",
        `Ditemukan total ${result.totalDitemukan} sel anomali pada seluruh sheet:\n\n` +
        `â€¢ Typo Non-Numerik : ${result.statNonNumCount} sel (spasi, titik/minus ganda, huruf)\n` +
        `â€¢ KWH & Counter    : ${result.statKwhCount} sel (MODE UPS, TIMING, KWH, E DEL)\n` +
        `â€¢ Non-KWH & Utility    : ${result.statNonKwhCount} sel (Frekuensi, korelasi, outlier MAD/IQR)\n\n` +
        `Catatan rekomendasi telah disematkan pada setiap sel yang ditandai Merah (${COLOR_ANOMALY}).\n\n` +
        "Klik menu '2. âš¡ PERBAIKI SEMUA ANOMALI OTOMATIS' untuk menerapkan nilai rekomendasi.",
        ui.ButtonSet.OK
      );
    }
  }
}

function jalankanEngineAudit(headers, values, backgrounds, notes, isApply) {
  const numRows = values.length;
  const lastCol = headers.length;

  let vavgIdx = -1, iavgIdx = -1, cosfiIdx = -1, ptotIdx = -1;
  for (let c = 0; c < lastCol; c++) {
    const hl = String(headers[c] || '').trim().toLowerCase();
    if (hl === "vavg") vavgIdx = c;
    if (hl === "iavg") iavgIdx = c;
    if (hl.includes("cos fi") || hl.includes("power faktor")) cosfiIdx = c;
    if (hl === "ptot") ptotIdx = c;
  }

  let txIStart = -1;
  if (vavgIdx >= 3) {
    const hPrev1 = String(headers[vavgIdx - 1] || '').toLowerCase();
    const hPrev2 = String(headers[vavgIdx - 2] || '').toLowerCase();
    const hPrev3 = String(headers[vavgIdx - 3] || '').toLowerCase();
    if (hPrev1.includes("current") && hPrev2.includes("current") && hPrev3.includes("current")) {
      txIStart = vavgIdx - 3;
    }
  }

  let totalDitemukan = 0;
  let totalDiperbaiki = 0;
  const ringkasanKolom = [];
  let statNonNumCount = 0, statKwhCount = 0, statNonKwhCount = 0;

  for (let c = 0; c < lastCol; c++) {
    const h = String(headers[c] || '').trim();
    const hl = h.toLowerCase();

    if (isIgnoredColumn(hl) || isStatusOrTextColumn(hl)) continue;

    const validVals = [];
    let nonEmptyCount = 0;
    for (let r = 0; r < numRows; r++) {
      const raw = values[r][c];
      const rawStr = (raw === null || raw === undefined) ? '' : String(raw).trim();
      if (rawStr !== '') nonEmptyCount++;
      const v = parseCleanNumber(raw);
      if (v !== null) validVals.push(v);
    }
    if (validVals.length < 3) continue;
    if (nonEmptyCount > 0 && (validVals.length / nonEmptyCount) < 0.8) continue;

    const sortedVals = validVals.slice().sort((a, b) => a - b);
    const nVal = sortedVals.length;
    const colMin = sortedVals[0];
    const colMax = sortedVals[nVal - 1];
    const colP02 = sortedVals[Math.floor(nVal * 0.02)];
    const colP98 = sortedVals[Math.min(nVal - 1, Math.floor(nVal * 0.98))];
    const colMed = sortedVals[Math.floor(nVal / 2)];
    const colQ1  = sortedVals[Math.floor(nVal * 0.25)];
    const colQ3  = sortedVals[Math.floor(nVal * 0.75)];
    const colIqr = colQ3 - colQ1;

    const absDevs = sortedVals.map(v => Math.abs(v - colMed)).sort((a, b) => a - b);
    const colMad = absDevs[Math.floor(nVal / 2)];
    let equalMedCount = 0;
    for (let i = 0; i < nVal; i++) {
      if (Math.abs(sortedVals[i] - colMed) < 0.00001) equalMedCount++;
    }
    const equalMedRatio = equalMedCount / nVal;
    const hasNonNumericCells = (nonEmptyCount > validVals.length);

    if (Math.abs(colMax - colMin) < 0.0001 && !hasNonNumericCells) continue;

    const isKwh = isKwhColumn(hl);
    const isEdel = hl.includes("e del");
    const isIntCounter = isIntegerCounterColumn(hl);
    const isModeUps = hl.includes("mode ups");
    const isCounterBatt = hl.includes("counter");

    let medDelta = 1.1;
    if (isKwh) {
      const deltas = [];
      for (let r = 1; r < numRows; r++) {
        const vC = parseCleanNumber(values[r][c]);
        const vP = parseCleanNumber(values[r - 1][c]);
        if (vC !== null && vP !== null && vC > vP) deltas.push(vC - vP);
      }
      deltas.sort((a, b) => a - b);
      if (deltas.length > 0) medDelta = deltas[Math.floor(deltas.length / 2)];
      else medDelta = isEdel ? 0.0002 : (isIntCounter ? 2.0 : 1.1);
    }

    const isBad = new Array(numRows).fill(false);
    const badReasons = new Array(numRows).fill("");
    const recomVals = new Array(numRows).fill(null);
    const useDirectRecom = new Array(numRows).fill(false);
    let consecStagnanCount = 1;
    let lastGoodVal = null;
    let lastGoodIdx = -1;

    for (let r = 0; r < numRows; r++) {
      const raw = values[r][c];
      const rawStr = (raw === null || raw === undefined) ? '' : String(raw).trim();
      const cur = parseCleanNumber(raw);

      if (cur === null) {
        consecStagnanCount = 1;
        if (rawStr !== '' && rawStr !== '-' && rawStr.toUpperCase() !== 'OFF' && rawStr.toUpperCase() !== 'TRIP') {
          isBad[r] = true;
          const sanitized = sanitizeTypoNumber(rawStr);
          if (sanitized !== null && Math.abs(sanitized - colMed) <= Math.max(Math.abs(colMed) * 0.5, 10)) {
            recomVals[r] = sanitized;
            useDirectRecom[r] = true;
          } else {
            recomVals[r] = getLocalAnchorMedian(values, c, r, numRows, colMed);
            useDirectRecom[r] = false;
          }
          badReasons[r] = `Typo Karakter Non-Numerik: "${rawStr}"`;
          statNonNumCount++;
        }
      } else if (isKwh) {
        if (isIntCounter && Math.abs(cur - Math.round(cur)) > 0.00001) {
          isBad[r] = true;
          recomVals[r] = Math.round(cur);
          useDirectRecom[r] = true;
          badReasons[r] = `Counter Bulat Mengandung Desimal: ${cur} (Seharusnya ${Math.round(cur)})`;
        }

        const prev = lastGoodVal;
        const stepSpan = lastGoodIdx >= 0 ? (r - lastGoodIdx) : 1;
        const expectedDelta = medDelta * stepSpan;

        if (!isBad[r] && prev !== null) {
          const diff = cur - prev;

          if (r < numRows - 1) {
            const next = parseCleanNumber(values[r + 1][c]);
            if (next !== null) {
              const diffNext = cur - next;
              const spkThresh = isEdel ? 0.001 : Math.max(2.0 * expectedDelta, 3.0);
              if (diff > spkThresh && diffNext > 0) {
                isBad[r] = true;
                recomVals[r] = (prev + next) / 2;
                badReasons[r] = `Typo Lonjakan Counter: ${cur} (Diapit ${prev} & ${next})`;
              }
            }
          }

          if (!isBad[r]) {
            if (cur < prev * 0.5 && prev > 10000) {
              isBad[r] = true;
              recomVals[r] = prev + expectedDelta;
              badReasons[r] = `Typo Digit Depan Counter: ${cur} (Sebelumnya ${prev})`;
            } else if (cur > prev * 5 && cur > 100000) {
              isBad[r] = true;
              recomVals[r] = prev + expectedDelta;
              badReasons[r] = `Typo Titik Desimal 10x: ${cur} (Sebelumnya ${prev})`;
            } else if (diff < (isEdel ? -0.00005 : -0.1)) {
              isBad[r] = true;
              recomVals[r] = prev + expectedDelta;
              badReasons[r] = `Counter/Meter Turun: ${cur} (Sebelumnya ${prev})`;
            } else if (Math.abs(diff) < 0.00001 && !isEdel && !isIntCounter) {
              isBad[r] = true;
              recomVals[r] = prev + expectedDelta;
              badReasons[r] = `Meter Macet/Kembar: ${cur}`;
            } else if (diff > 0 && diff <= 0.35 * expectedDelta && !isEdel && !isIntCounter) {
              isBad[r] = true;
              recomVals[r] = prev + expectedDelta;
              badReasons[r] = `Merayap Mikro: +${diff.toFixed(2)} (Normal: +${expectedDelta.toFixed(2)})`;
            }
          }
        }

        if (!isBad[r] && !isModeUps && !isCounterBatt && !hl.includes("timing") && prev !== null && r < numRows - 2) {
          if (cur - prev > 2.0 * expectedDelta) {
            const next1 = parseCleanNumber(values[r + 1][c]);
            const next2 = parseCleanNumber(values[r + 2][c]);
            if (next1 !== null && next2 !== null && (next1 - cur <= 0.45 * medDelta || next2 - next1 <= 0.45 * medDelta)) {
              isBad[r] = true;
              recomVals[r] = prev + expectedDelta;
              badReasons[r] = `Lompatan Prematur: +${(cur - prev).toFixed(2)} vs Normal +${expectedDelta.toFixed(2)}`;
            }
          }
        }

        if (isBad[r]) {
          statKwhCount++;
        } else {
          lastGoodVal = cur;
          lastGoodIdx = r;
        }
      } else {
        if (Math.abs(cur - colMed) < 0.00001) {
          consecStagnanCount = 1;
          continue;
        }

        const checkPhy = cekBatasFisik(hl, cur);
        if (checkPhy.isError) {
          isBad[r] = true;
          recomVals[r] = getLocalAnchorMedian(values, c, r, numRows, colMed);
          badReasons[r] = checkPhy.reason;
        }

        if (!isBad[r] && hl === "ptot" && vavgIdx !== -1 && iavgIdx !== -1 && cosfiIdx !== -1) {
          const vVal = parseCleanNumber(values[r][vavgIdx]);
          const iVal = parseCleanNumber(values[r][iavgIdx]);
          const pfVal = parseCleanNumber(values[r][cosfiIdx]);
          if (vVal !== null && iVal !== null && pfVal !== null) {
            const pTeoretis = (3 * vVal * iVal * pfVal) / 1000;
            if (Math.abs(cur - pTeoretis) > 18.0) {
              isBad[r] = true;
              recomVals[r] = pTeoretis;
              badReasons[r] = `Anomali Korelasi Daya Utility: PTOT ${cur} kW vs Teoretis ${pTeoretis.toFixed(1)} kW`;
            }
          }
        }

        if (!isBad[r] && txIStart !== -1 && c >= txIStart && c < txIStart + 3 && iavgIdx !== -1) {
          const iavgVal = parseCleanNumber(values[r][iavgIdx]);
          if (iavgVal !== null && Math.abs(cur - iavgVal) > 6.5) {
            const others = [];
            for (let k = txIStart; k < txIStart + 3; k++) {
              if (k !== c) {
                const ov = parseCleanNumber(values[r][k]);
                if (ov !== null) others.push(ov);
              }
            }
            if (others.length === 2 && Math.abs(others[0] - iavgVal) <= 4.0 && Math.abs(others[1] - iavgVal) <= 4.0) {
              isBad[r] = true;
              recomVals[r] = getLocalAnchorMedian(values, c, r, numRows, colMed);
              badReasons[r] = `Anomali Korelasi Arus Panel TX: ${cur} A vs IAVG ${iavgVal} A`;
            }
          }
        }

        if (!isBad[r]) {
          const wVals = [];
          for (let k = Math.max(0, r - 2); k <= Math.min(numRows - 1, r + 2); k++) {
            const vNum = parseCleanNumber(values[k][c]);
            if (vNum !== null) wVals.push(vNum);
          }

          if (wVals.length >= 3) {
            wVals.sort((a, b) => a - b);
            const wMed = wVals[Math.floor(wVals.length / 2)];

            if (wMed >= 85 && wMed <= 260 && Math.abs(wMed - cur - 100) < 25) {
              isBad[r] = true;
              recomVals[r] = cur + 100;
              useDirectRecom[r] = true;
              badReasons[r] = `Typo Hilang Ratusan: ${cur} (Normal ~${wMed.toFixed(1)})`;
            } else if (wMed >= 85 && cur < 30 && Math.abs(cur - Math.floor(wMed / 10)) <= 2) {
              isBad[r] = true;
              recomVals[r] = wMed;
              badReasons[r] = `Typo Hilang Digit Belakang: ${cur} (Normal ~${wMed.toFixed(1)})`;
            } else if (wMed > 5 && Math.abs(cur - wMed * 10) < wMed * 2.5) {
              isBad[r] = true;
              recomVals[r] = cur / 10;
              useDirectRecom[r] = true;
              badReasons[r] = `Typo Titik Desimal 10x: ${cur} (Normal ~${wMed.toFixed(1)})`;
            } else if (wMed > 10 && Math.abs(cur - wMed / 10) < Math.max(wMed * 0.08, 2)) {
              isBad[r] = true;
              recomVals[r] = cur * 10;
              useDirectRecom[r] = true;
              badReasons[r] = `Typo Titik Desimal 0.1x: ${cur} (Normal ~${wMed.toFixed(1)})`;
            } else if ((cur > wMed + 35 && cur > wMed * 1.8) || (wMed > 0 && cur > wMed * 3.5 && cur - wMed > 15)) {
              isBad[r] = true;
              recomVals[r] = wMed;
              badReasons[r] = `Spike Naik Ekstrim: ${cur} (Normal ~${wMed.toFixed(1)})`;
            } else if (wMed > 15 && cur < wMed * 0.60 && (wMed - cur) > 10) {
              isBad[r] = true;
              recomVals[r] = wMed;
              badReasons[r] = `Spike Anjlok Turun: ${cur} (Normal ~${wMed.toFixed(1)})`;
            }
          }

          if (!isBad[r] && !isSatelliteSignalColumn(hl) && (colIqr === 0 || equalMedRatio >= 0.93)) {
            const devFromMed = Math.abs(cur - colMed);
            const isSetpoint = hl.includes(" sv ") || hl.endsWith(" sv") || hl.includes("tank sv");
            const minMeaningfulDiff = isSetpoint
              ? 0.05
              : Math.max(4.5, Math.abs(colMed) * 0.015);

            let sameOrMoreExtreme = 0;
            for (let i = 0; i < nVal; i++) {
              if (Math.abs(sortedVals[i] - colMed) >= devFromMed - 0.00001) sameOrMoreExtreme++;
            }
            if (devFromMed >= minMeaningfulDiff && (sameOrMoreExtreme / nVal) <= 0.025) {
              isBad[r] = true;
              recomVals[r] = colMed;
              useDirectRecom[r] = isSetpoint;
              badReasons[r] = `Outlier pada Kolom Semi-Konstan: ${cur} (Normal konstan ${colMed})`;
            }
          }

          if (!isBad[r] && !isSatelliteSignalColumn(hl) && colIqr > 0) {
            const loIqr = colQ1 - 4.0 * colIqr;
            const hiIqr = colQ3 + 4.0 * colIqr;
            const madEff = Math.max(colMad, colIqr * 0.25, 0.05);
            const modZ = (0.6745 * (cur - colMed)) / madEff;

            const localBase = getLocalAnchorMedian(values, c, r, numRows, colMed);
            const localDiff = Math.abs(cur - localBase);
            const minLocalDiff = getMinOutlierJump(hl, colMed, colIqr);

            if ((cur < loIqr || cur > hiIqr) && Math.abs(modZ) > 9.0 && localDiff >= minLocalDiff) {
              isBad[r] = true;
              recomVals[r] = localBase;
              badReasons[r] = `Outlier Statistik (Z=${modZ.toFixed(1)}): ${cur} (Normal ~${localBase.toFixed(2)})`;
            }
          }

          if (!isBad[r] && !isSatelliteSignalColumn(hl) && (cur < colP02 || cur > colP98) && r > 0 && r < numRows - 1) {
            const prev = parseCleanNumber(values[r - 1][c]);
            const next = parseCleanNumber(values[r + 1][c]);
            if (prev !== null && next !== null) {
              const base = (prev + next) / 2;
              const diffP = cur - prev;
              const diffN = cur - next;

              if (diffP > 0 && diffN > 0) {
                const jump = Math.min(diffP, diffN);
                if ((base > 15 && jump / base > 0.35 && jump > 8) || jump >= 25) {
                  isBad[r] = true;
                  recomVals[r] = base;
                  badReasons[r] = `Spike Naik Tajam: ${cur} (Diapit ${prev} & ${next})`;
                }
              } else if (diffP < 0 && diffN < 0) {
                const drop = Math.min(Math.abs(diffP), Math.abs(diffN));
                if ((base > 15 && drop / base > 0.35 && drop > 8) || drop >= 25) {
                  isBad[r] = true;
                  recomVals[r] = base;
                  badReasons[r] = `Spike Turun Tajam: ${cur} (Diapit ${prev} & ${next})`;
                }
              }
            }
          }
        }

        if (!isBad[r] && isDynamicAnalogColumn(hl)) {
          if (r > 0) {
            const prev = parseCleanNumber(values[r - 1][c]);
            if (prev !== null && Math.abs(cur - prev) < 0.00001) {
              consecStagnanCount++;
              if (consecStagnanCount >= 5) {
                isBad[r] = true;
                recomVals[r] = colMed;
                badReasons[r] = `Sensor Stagnan/Macet: Nilai ${cur} konstan ${consecStagnanCount} shift berturut-turut`;
              }
            } else {
              consecStagnanCount = 1;
            }
          } else {
            consecStagnanCount = 1;
          }
        } else {
          consecStagnanCount = 1;
        }

        if (isBad[r]) statNonKwhCount++;
      }

      if (isBad[r]) {
        totalDitemukan++;
        const decP = getDecPlaces(hl, colMed, colMed);
        const recomVal = recomVals[r] !== null ? recomVals[r] : colMed;
        const recomFormatted = decP === 0 ? String(Math.round(recomVal)) : Number(recomVal).toFixed(decP);

        if (!isApply) {
          backgrounds[r][c] = COLOR_ANOMALY;
          notes[r][c] = `[ANOMALI TERDETEKSI v8.4]\n` +
                        `â€¢ Parameter: ${h}\n` +
                        `â€¢ Nilai Terbaca: ${rawStr}\n` +
                        `â€¢ Nilai Rekomendasi: ${recomFormatted}\n` +
                        `â€¢ Keterangan: ${badReasons[r]}`;
        }
      }
    }

    if (isApply) {
      let r = 0;
      let colFixed = 0;

      while (r < numRows) {
        if (isBad[r]) {
          let startIdx = r - 1;
          while (startIdx >= 0 && isBad[startIdx]) startIdx--;

          let endIdx = r;
          while (endIdx < numRows && isBad[endIdx]) endIdx++;

          const vStart = (startIdx >= 0 && startIdx < numRows) ? parseCleanNumber(values[startIdx][c]) : null;
          const vEnd   = (endIdx >= 0 && endIdx < numRows) ? parseCleanNumber(values[endIdx][c]) : null;

          const anchorA = vStart !== null ? vStart : vEnd;
          const anchorB = vEnd !== null ? vEnd : vStart;

          const totalSteps = endIdx - startIdx;
          const slope = (anchorA !== null && anchorB !== null && totalSteps > 0) ? (anchorB - anchorA) / totalSteps : 0;
          const decPlaces = getDecPlaces(hl, anchorA !== null ? anchorA : colMed, anchorB !== null ? anchorB : colMed);
          const decFactor = Math.pow(10, decPlaces);

          for (let k = Math.max(0, startIdx + 1); k < Math.min(numRows, endIdx); k++) {
            const oldVal = values[k][c];
            let finalVal;

            if (useDirectRecom[k] && recomVals[k] !== null) {
              finalVal = decPlaces === 0
                ? Math.round(recomVals[k])
                : Math.round(recomVals[k] * decFactor) / decFactor;
            } else if (anchorA !== null && anchorB !== null) {
              const calculated = anchorA + ((k - startIdx) * slope);
              finalVal = decPlaces === 0
                ? Math.round(calculated)
                : Math.round(calculated * decFactor) / decFactor;
            } else {
              finalVal = decPlaces === 0 ? Math.round(colMed) : Math.round(colMed * decFactor) / decFactor;
            }

            if (isKwh && !isCounterBatt && k > 0 && values[k - 1]) {
              const prevVal = parseCleanNumber(values[k - 1][c]);
              if (prevVal !== null && finalVal < prevVal) {
                finalVal = Math.round((prevVal + (1 / decFactor)) * decFactor) / decFactor;
              }
            }

            values[k][c] = finalVal;
            backgrounds[k][c] = COLOR_PREDICTED;
            notes[k][c] = `[TERKOREKSI OTOMATIS v8.4]\n` +
                          `â€¢ Parameter: ${h}\n` +
                          `â€¢ Nilai Lama: ${oldVal}\n` +
                          `â€¢ Nilai Baru (Rekomendasi): ${finalVal}\n` +
                          `â€¢ Alasan: ${badReasons[k]}`;
            colFixed++;
            totalDiperbaiki++;
          }
          r = endIdx;
        } else {
          r++;
        }
      }
      if (colFixed > 0) ringkasanKolom.push(`${h} (${colFixed} sel)`);
    }
  }

  return {
    totalDitemukan,
    totalDiperbaiki,
    ringkasanKolom,
    statNonNumCount,
    statKwhCount,
    statNonKwhCount
  };
}

/**
 * ==============================================================================
 * 3. ðŸ§¹ BERSIHKAN PENANDA WARNA & CATATAN
 * ==============================================================================
 */
function bersihkanPenanda() {
  const ui = getSafeUi();
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const START_ROW = 2;
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow < START_ROW || lastCol < 1) return;

  const numRows = lastRow - START_ROW + 1;
  const range = sheet.getRange(START_ROW, 1, numRows, lastCol);

  range.clearNote();
  const bgs = range.getBackgrounds();
  let count = 0;

  for (let r = 0; r < numRows; r++) {
    for (let c = 0; c < lastCol; c++) {
      const color = String(bgs[r][c] || '').toLowerCase().trim();
      if (color === '#ff4d4d' || color === '#d9ead3' || color === '#fff2cc' || color === '#f4cccc' || color === '#b6d7a8') {
        bgs[r][c] = '#ffffff';
        count++;
      }
    }
  }

  range.setBackgrounds(bgs);
  if (ui) ui.alert("ðŸ§¹ Pembersihan Selesai", `Berhasil membersihkan ${count} sel penanda warna dan menghapus seluruh catatan sel.`, ui.ButtonSet.OK);
}

function resetTotalSemuaWarnaData() {
  const ui = getSafeUi();
  const sheet = SpreadsheetApp.getActiveSpreadsheet().getActiveSheet();
  const START_ROW = 2;
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow < START_ROW || lastCol < 1) return;

  const range = sheet.getRange(START_ROW, 1, lastRow - START_ROW + 1, lastCol);
  range.setBackground(null);
  range.clearNote();

  if (ui) ui.alert("Seluruh warna data dan catatan berhasil di-reset bersih.");
}

/**
 * ==============================================================================
 * 4. ðŸ“… PENGURUTAN BARIS KRONOLOGIS
 * ==============================================================================
 */
function urutkanBarisKronologis() {
  const ui = getSafeUi();
  const ss = SpreadsheetApp.openById(SOURCE_ID);
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();
  if (lastRow < 2 || lastCol < 1) return;

  const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  let tsIdx = -1, jamIdx = -1;
  for (let c = 0; c < lastCol; c++) {
    const h = String(headers[c]).toLowerCase();
    if (h.includes("timestamp") || h.includes("tanggal")) tsIdx = c;
    if (h.includes("jam metering") || h === "jam") jamIdx = c;
  }

  const numRows = lastRow - 1;
  const tsVals = sheet.getRange(2, tsIdx + 1, numRows, 1).getValues();
  const jamVals = jamIdx !== -1 ? sheet.getRange(2, jamIdx + 1, numRows, 1).getValues() : null;
  const sortKeys = new Array(numRows);
  let lastDate = null;

  for (let r = 0; r < numRows; r++) {
    const d = parseTanggal(tsVals[r][0], lastDate);
    if (d) lastDate = d;
    const t = parseJam(jamVals ? jamVals[r][0] : null);
    if (d && t) {
      sortKeys[r] = [new Date(d.getFullYear(), d.getMonth(), d.getDate(), t.hh, t.mm, 0).getTime() + (r / 100000)];
    } else {
      sortKeys[r] = [9999999999999 + r];
    }
  }

  const helperCol = lastCol + 1;
  sheet.getRange(2, helperCol, numRows, 1).setValues(sortKeys);
  sheet.getRange(2, 1, numRows, helperCol).sort({ column: helperCol, ascending: true });
  sheet.deleteColumn(helperCol);

  if (ui) ui.alert("Data berhasil diurutkan sesuai urutan waktu riil.");
}

/**
 * ==============================================================================
 * 5. âš™ï¸ BACKUP DATA
 * ==============================================================================
 */
function backupLengkapSemuaData() {
  prosesBackup(() => true, "LENGKAP");
}

function backupOtomatis2BulanLalu() {
  const now = new Date();
  const target = new Date(now.getFullYear(), now.getMonth() - 2, 1);
  prosesBackup(d => d.getMonth() === target.getMonth() && d.getFullYear() === target.getFullYear(), "2 BULAN LALU");
}

function backupManualSesuaiBulan() {
  const ui = getSafeUi();
  if (!ui) return;

  const res = ui.prompt(
    "âš™ï¸ Backup Manual Berdasarkan Bulan",
    "Masukkan Bulan & Tahun yang ingin dipindahkan ke Backup:\n\n" +
    "Format yang didukung:\n" +
    "â€¢ YYYY-MM (misal: 2026-10)\n" +
    "â€¢ MM/YYYY (misal: 10/2026)\n" +
    "â€¢ Nama Bulan (misal: Oktober 2026)",
    ui.ButtonSet.OK_CANCEL
  );

  if (res.getSelectedButton() !== ui.Button.OK) return;

  const input = res.getResponseText().trim();
  if (!input) {
    ui.alert("Peringatan", "Input bulan tidak boleh kosong.", ui.ButtonSet.OK);
    return;
  }

  let targetYear = null;
  let targetMonth = null;

  const m1 = input.match(/^(\d{4})[\/\-](\d{1,2})$/);
  if (m1) {
    targetYear = parseInt(m1[1], 10);
    targetMonth = parseInt(m1[2], 10);
  }

  const m2 = input.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (!m1 && m2) {
    targetMonth = parseInt(m2[1], 10);
    targetYear = parseInt(m2[2], 10);
  }

  if (!targetYear || !targetMonth) {
    const monthNames = [
      ["jan", 1], ["feb", 2], ["mar", 3], ["apr", 4], ["mei", 5], ["may", 5],
      ["jun", 6], ["jul", 7], ["agu", 8], ["aug", 8], ["sep", 9], ["okt", 10],
      ["oct", 10], ["nov", 11], ["des", 12], ["dec", 12]
    ];
    const lower = input.toLowerCase();
    for (const [mName, mNum] of monthNames) {
      if (lower.includes(mName)) {
        targetMonth = mNum;
        break;
      }
    }
    const yearMatch = input.match(/\b(20\d{2})\b/);
    if (yearMatch) targetYear = parseInt(yearMatch[1], 10);
  }

  if (!targetYear || !targetMonth || targetMonth < 1 || targetMonth > 12) {
    ui.alert("Format Tidak Valid", `Input "${input}" tidak dikenali.\n\nGunakan format: YYYY-MM (misal: 2026-10).`, ui.ButtonSet.OK);
    return;
  }

  const paddedMonth = String(targetMonth).padStart(2, "0");
  const labelBulan = `${targetYear}-${paddedMonth}`;

  const konfirmasi = ui.alert(
    "âš ï¸ Konfirmasi Pemindahan Backup",
    `Apakah Anda yakin ingin memindahkan seluruh data bulan [${labelBulan}] ke file Backup?\n\n` +
    `Data yang dipindahkan akan dihapus dari sheet Master dan disimpan permanen di sheet Backup.`,
    ui.ButtonSet.YES_NO
  );

  if (konfirmasi !== ui.Button.YES) return;

  prosesBackup(d => {
    return d.getFullYear() === targetYear && (d.getMonth() + 1) === targetMonth;
  }, `BULAN ${labelBulan}`);
}

function backupManualSesuaiTanggal() {
  const ui = getSafeUi();
  const res = ui.prompt("Backup Tanggal", "Masukkan tanggal: YYYY-MM-DD", ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() === ui.Button.OK) {
    const tgl = res.getResponseText().trim();
    prosesBackup(d => {
      const s = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
      return s === tgl;
    }, tgl);
  }
}

function prosesBackup(filterFn, label) {
  const ui = getSafeUi();
  const srcSS = SpreadsheetApp.openById(SOURCE_ID);
  const tgtSS = SpreadsheetApp.openById(TARGET_ID);
  const srcSheet = srcSS.getSheetByName(SHEET_NAME) || srcSS.getActiveSheet();
  const tgtSheet = tgtSS.getSheetByName("Backupdata Master") || tgtSS.getActiveSheet();

  const data = srcSheet.getDataRange().getValues();
  if (data.length <= 1) return;

  const toBackup = [], toKeep = [data[0]];
  for (let i = 1; i < data.length; i++) {
    const d = parseTanggal(data[i][0]);
    if (d && filterFn(d)) toBackup.push(data[i]);
    else toKeep.push(data[i]);
  }

  if (toBackup.length > 0) {
    tgtSheet.getRange(tgtSheet.getLastRow() + 1, 1, toBackup.length, toBackup[0].length).setValues(toBackup);
    srcSheet.clearContents();
    srcSheet.getRange(1, 1, toKeep.length, toKeep[0].length).setValues(toKeep);
    if (ui) ui.alert(`[${label}]: Berhasil memindahkan ${toBackup.length} baris ke sheet backup.`);
  } else {
    if (ui) ui.alert(`[${label}]: Tidak ada baris yang cocok.`);
  }
}

/**
 * ==============================================================================
 * 6. INTEGRASI PENUH KE N8N (WEBHOOK ON-SUBMIT, doGet BASELINE/READ, doPost PATCH)
 * ==============================================================================
 */
function postKeWebhookN8nDenganRetry(payload, maxRetries) {
  const attempts = maxRetries || 3;
  let lastCode = 0;
  let lastBody = "";

  for (let i = 1; i <= attempts; i++) {
    try {
      const res = UrlFetchApp.fetch(N8N_WEBHOOK_URL, {
        method: "post",
        contentType: "application/json",
        payload: JSON.stringify(payload),
        muteHttpExceptions: true
      });
      lastCode = res.getResponseCode();
      lastBody = res.getContentText();
      if (lastCode >= 200 && lastCode < 300) {
        Logger.log(`Webhook n8n OK pada percobaan ke-${i} (HTTP ${lastCode})`);
        return { ok: true, code: lastCode, body: lastBody, attempt: i };
      }
      Logger.log(`Webhook n8n gagal percobaan ke-${i} (HTTP ${lastCode}): ${lastBody}`);
    } catch (err) {
      lastBody = String(err);
      Logger.log(`Webhook n8n error jaringan percobaan ke-${i}: ${lastBody}`);
    }
    if (i < attempts) Utilities.sleep(5000); // jeda 5 detik sebelum retry
  }

  return { ok: false, code: lastCode, body: lastBody, attempt: attempts };
}

function onFormSubmitNotifyN8n(e) {
  const rowNumber = e && e.range ? e.range.getRow() : null;
  const sheetName = e && e.range ? e.range.getSheet().getName() : SHEET_NAME;

  const payload = {
    source_spreadsheet_id: SOURCE_ID,
    domain: "METERING_JOGLO",
    sheet_name: sheetName,
    target_row: rowNumber,
    target_rows: rowNumber ? [rowNumber] : [],
    submitted_at: new Date().toISOString()
  };

  const result = postKeWebhookN8nDenganRetry(payload, 3);
  if (!result.ok) {
    throw new Error(`Gagal memicu webhook n8n setelah ${result.attempt} percobaan (HTTP ${result.code}): ${result.body}`);
  }
}

function jsonOut(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}

function formatCellValueForJson(val) {
  if (val === null || val === undefined) return "";
  if (val instanceof Date) {
    // Jika ini nilai jam saja (Google Sheets serial time tahun 1899)
    if (val.getFullYear() === 1899) {
      const hh = String(val.getHours()).padStart(2, '0');
      const mm = String(val.getMinutes()).padStart(2, '0');
      return `${hh}:${mm}`;
    }
    return Utilities.formatDate(val, "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
  }
  return val;
}

/**
 * Memberikan label header unik & deskriptif per huruf kolom (aman untuk 8 header duplikat)
 */
function buildDisambiguatedHeaders(headers) {
  const map = {};
  for (let c = 0; c < headers.length; c++) {
    const col = idxToColLetter(c);
    let h = String(headers[c] || '').replace(/\s+/g, ' ').trim();
    if (c >= 48 && c <= 53) h += " (Panel 1)";
    else if (c >= 54 && c <= 59) h += " (Panel 2)";
    else if (c >= 61 && c <= 66) h += " (Panel Utility)";
    else if (c >= 73 && c <= 78) h += " (Panel TX)";
    else if (col === "E") h += " (Section 1)";
    else if (col === "EI") h += " (Section Akhir)";
    else if (col === "FP") h += " (Duplikat Kosong)";
    map[col] = h;
  }
  return map;
}

function computeColumnStats(headersMap, dataRows, maxCols) {
  const cols = {};
  for (let c = 0; c < maxCols; c++) {
    const col = idxToColLetter(c);
    const colName = headersMap[col] || col;
    const hl = colName.toLowerCase();
    if (isIgnoredColumn(hl) || isStatusOrTextColumn(hl)) continue;

    const nums = [];
    for (let r = 0; r < dataRows.length; r++) {
      const v = parseCleanNumber(dataRows[r][c]);
      if (v !== null) nums.push(v);
    }
    if (nums.length < 5) continue;

    nums.sort((a, b) => a - b);
    const n = nums.length;
    const med = n % 2 ? nums[Math.floor(n / 2)] : (nums[n / 2 - 1] + nums[n / 2]) / 2;
    const devs = nums.map(x => Math.abs(x - med)).sort((a, b) => a - b);
    const mad = n % 2 ? devs[Math.floor(n / 2)] : (devs[n / 2 - 1] + devs[n / 2]) / 2;
    const p5 = nums[Math.floor(n * 0.05)];
    const p95 = nums[Math.min(n - 1, Math.floor(n * 0.95))];
    const q1 = nums[Math.floor(n * 0.25)];
    const q3 = nums[Math.floor(n * 0.75)];

    cols[col] = {
      col: col,
      col_name: colName,
      n: n,
      median: Math.round(med * 10000) / 10000,
      mad: Math.round(mad * 10000) / 10000,
      iqr: Math.round((q3 - q1) * 10000) / 10000,
      q1: Math.round(q1 * 10000) / 10000,
      q3: Math.round(q3 * 10000) / 10000,
      p5: Math.round(p5 * 10000) / 10000,
      p95: Math.round(p95 * 10000) / 10000,
      min: nums[0],
      max: nums[n - 1],
      isNeg: (hl.includes("im tx") || hl === "per" || med < -0.5)
    };
  }
  return cols;
}

/**
 * WebApp GET Endpoint untuk n8n:
 * - ?secret=YOUR_SECRET&action=baseline (atau &target_row=404)
 * - ?secret=YOUR_SECRET&action=read_master&start=350&limit=30
 */
function doGet(e) {
  const p = (e && e.parameter) ? e.parameter : {};
  const secret = p.secret || p.token || "";
  if (secret !== N8N_SECRET_TOKEN) {
    return jsonOut({ error: "unauthorized" });
  }

  const action = String(p.action || "baseline").toLowerCase();
  const ss = SpreadsheetApp.openById(SOURCE_ID);
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();
  const lastRow = sheet.getLastRow();
  const lastCol = sheet.getLastColumn();

  if (lastRow < 2 || lastCol < 1) {
    return jsonOut({ empty: true, total_rows: 0, headers: {}, recent_rows: [] });
  }

  const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  const headersMap = buildDisambiguatedHeaders(rawHeaders);

  // 1) action=read_master (untuk AI Agent tool read_master_*)
  if (action === "read_master") {
    const startRow = Math.max(2, parseInt(p.start || "2", 10) || 2);
    const limit = Math.min(50, Math.max(1, parseInt(p.limit || "20", 10) || 20));
    if (startRow > lastRow) {
      return jsonOut({ start: startRow, count: 0, total_rows: lastRow - 1, rows: [] });
    }
    const numToRead = Math.min(limit, lastRow - startRow + 1);
    const vals = sheet.getRange(startRow, 1, numToRead, lastCol).getValues();
    const outRows = [];
    for (let i = 0; i < vals.length; i++) {
      const cells = {};
      for (let c = 0; c < lastCol; c++) {
        const v = formatCellValueForJson(vals[i][c]);
        if (v !== "") cells[idxToColLetter(c)] = v;
      }
      outRows.push({ row_number: startRow + i, cells: cells });
    }
    return jsonOut({
      sheet: sheet.getName(),
      start: startRow,
      count: outRows.length,
      last_row: lastRow,
      rows: outRows
    });
  }

  // 2) action=baseline (inisialisasi n8n: 24 baris terakhir + master_baseline + backup_baseline + backup_last_anchors)
  const allData = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  const masterCols = computeColumnStats(headersMap, allData, lastCol);

  // Ambil 24 baris terakhir (atau di sekitar target_row jika dikirim)
  const reqTargetRow = parseInt(p.target_row || "0", 10) || lastRow;
  const effectiveTargetRow = Math.min(lastRow, Math.max(2, reqTargetRow));
  const targetIdx0 = effectiveTargetRow - 2; // 0-based di allData
  const sliceStart0 = Math.max(0, targetIdx0 - 23);
  const recentRows = [];

  for (let i = sliceStart0; i <= targetIdx0; i++) {
    const cells = {};
    for (let c = 0; c < lastCol; c++) {
      cells[idxToColLetter(c)] = formatCellValueForJson(allData[i][c]);
    }
    recentRows.push({
      row_number: i + 2,
      cells: cells
    });
  }

  // Hitung Backup Baseline & Backup Last Anchors dari tab BACKUP_BULAN terbaru
  let backupBaseline = null;
  let backupTabsAvailable = [];
  let backupLastAnchors = [];
  try {
    const bss = SpreadsheetApp.openById(TARGET_ID);
    const bSheets = bss.getSheets();
    const monthlyTabs = [];
    for (let i = 0; i < bSheets.length; i++) {
      const nm = bSheets[i].getName();
      backupTabsAvailable.push(nm);
      if (/^BACKUP_BULAN_\d{6}$/i.test(nm)) monthlyTabs.push(nm);
    }
    monthlyTabs.sort().reverse();
    const chosenTabName = monthlyTabs.length > 0 ? monthlyTabs[0] : "Backupdata Master";
    const bSheet = bss.getSheetByName(chosenTabName);

    if (bSheet && bSheet.getLastRow() >= 2) {
      const bLastRow = bSheet.getLastRow();
      const bLastCol = Math.min(bSheet.getLastColumn(), lastCol);
      const bVals = bSheet.getRange(2, 1, bLastRow - 1, bLastCol).getValues()
        .filter(r => r[0] !== "" && r[0] !== null);

      if (bVals.length > 0) {
        backupBaseline = {
          source: chosenTabName,
          total_rows: bVals.length,
          columns: computeColumnStats(headersMap, bVals, bLastCol)
        };

        const anchorSlice = bVals.slice(-3);
        backupLastAnchors = anchorSlice.map(r => ({
          Timestamp: formatCellValueForJson(r[0]),
          Jam: formatCellValueForJson(r[2]),
          AT_MODE_UPS: parseCleanNumber(r[45]),
          AU_COUNTER_BATT: parseCleanNumber(r[46]),
          BS_KWH_IVM: parseCleanNumber(r[70]),
          BT_KWH_ELSHINTA: parseCleanNumber(r[71]),
          CE_E_DEL: parseCleanNumber(r[82]),
          EM_TIMING_OP: parseCleanNumber(r[142])
        }));
      }
    }
  } catch (err) {
    backupBaseline = { error: String(err) };
  }

  return jsonOut({
    spreadsheet_id: SOURCE_ID,
    backup_spreadsheet_id: TARGET_ID,
    sheet_name: sheet.getName(),
    last_row: lastRow,
    last_col: lastCol,
    target_row: effectiveTargetRow,
    headers: headersMap,
    recent_rows: recentRows,
    master_baseline: {
      source: SHEET_NAME,
      total_rows: allData.length,
      columns: masterCols
    },
    backup_baseline: backupBaseline,
    backup_tabs_available: backupTabsAvailable,
    backup_last_anchors: backupLastAnchors
  });
}

function getOrCreateAuditLogSheet(ss) {
  let logSheet = ss.getSheetByName(AUDIT_LOG_SHEET);
  if (!logSheet) {
    logSheet = ss.insertSheet(AUDIT_LOG_SHEET);
    logSheet.appendRow([
      "Timestamp Audit", "Baris", "Kolom", "Nama Parameter",
      "Nilai Lama", "Nilai Baru", "Status", "Keterangan"
    ]);
    logSheet.setFrozenRows(1);
  }
  return logSheet;
}

/**
 * WebApp POST Endpoint untuk n8n:
 * 1) Batch payload v8.4: { secret: "YOUR_SECRET_TOKEN", target_sheet, patches: [...], escalations: [...], manual_verifications: [...] }
 * 2) Legacy v8.3: action="scan_metering" & action="update_metering_cell"
 */
function doPost(e) {
  const body = JSON.parse((e && e.postData && e.postData.contents) ? e.postData.contents : "{}");
  const auth = body.secret || body.token || "";
  if (auth !== N8N_SECRET_TOKEN) {
    return jsonOut({ error: "unauthorized" });
  }

  const ss = SpreadsheetApp.openById(SOURCE_ID);
  const sheet = ss.getSheetByName(body.target_sheet || SHEET_NAME) || ss.getActiveSheet();

  // --- MODE BATCH N8N v8.4 (patches / escalations / manual_verifications) ---
  if (Array.isArray(body.patches) || Array.isArray(body.escalations) || Array.isArray(body.manual_verifications)) {
    const lastCol = sheet.getLastColumn();
    const rawHeaders = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const headersMap = buildDisambiguatedHeaders(rawHeaders);
    const logSheet = getOrCreateAuditLogSheet(ss);
    const nowStr = Utilities.formatDate(new Date(), "Asia/Jakarta", "yyyy-MM-dd HH:mm:ss");
    const logRows = [];

    const patches = Array.isArray(body.patches) ? body.patches : [];
    const escalations = Array.isArray(body.escalations) ? body.escalations : [];
    const manualVerifs = Array.isArray(body.manual_verifications) ? body.manual_verifications : [];

    // 1. Terapkan Patches (Auto-Fix AI / Koreksi Teknisi / Timeout Auto-Fix)
    let appliedPatches = 0;
    for (const p of patches) {
      const rowNum = Number(p.row);
      const colLetter = String(p.col || "").toUpperCase().trim();
      const colIdx = colLetter ? colLetterToIdx(colLetter) : -1;
      if (!rowNum || rowNum < 2 || colIdx < 0 || colIdx >= lastCol) continue;

      const cell = sheet.getRange(rowNum, colIdx + 1);
      const oldVal = formatCellValueForJson(cell.getValue());
      const newVal = (p.new_val !== undefined) ? p.new_val : p.new_value;
      const colName = p.col_name || headersMap[colLetter] || colLetter;
      const reason = p.reason || "Auto-Fix AI n8n";

      cell.setValue(newVal);
      cell.setBackground(COLOR_PREDICTED);
      cell.setNote(
        `[TERKOREKSI AI n8n v8.4]\n` +
        `â€¢ Parameter: ${colName} [${colLetter}]\n` +
        `â€¢ Nilai Lama: ${oldVal}\n` +
        `â€¢ Nilai Baru: ${newVal}\n` +
        `â€¢ Alasan: ${reason}\n` +
        `â€¢ Waktu: ${nowStr}`
      );
      logRows.push([nowStr, rowNum, colLetter, colName, oldVal, newVal, "AUTO_FIX", reason]);
      appliedPatches++;
    }

    // 2. Tandai Escalations (NEED_HUMAN)
    let markedEscalations = 0;
    for (const esc of escalations) {
      const rowNum = Number(esc.row);
      const colLetter = String(esc.col || "").toUpperCase().trim();
      const colIdx = colLetter ? colLetterToIdx(colLetter) : -1;
      if (!rowNum || rowNum < 2 || colIdx < 0 || colIdx >= lastCol) continue;

      const cell = sheet.getRange(rowNum, colIdx + 1);
      const curVal = formatCellValueForJson(cell.getValue());
      const colName = esc.col_name || headersMap[colLetter] || colLetter;
      const reason = esc.reason || "Perlu pengecekan fisik teknisi";

      cell.setBackground(COLOR_ANOMALY);
      cell.setNote(
        `[NEED HUMAN - CEK FISIK]\n` +
        `â€¢ Parameter: ${colName} [${colLetter}]\n` +
        `â€¢ Nilai Terbaca: ${curVal === "" ? "(KOSONG)" : curVal}\n` +
        `â€¢ Alasan: ${reason}\n` +
        `â€¢ Waktu: ${nowStr}`
      );
      logRows.push([nowStr, rowNum, colLetter, colName, curVal, "", "NEED_HUMAN", reason]);
      markedEscalations++;
    }

    // 3. Terapkan Manual Verifications (Teknisi klik SESUAI via Telegram)
    let appliedVerifs = 0;
    for (const mv of manualVerifs) {
      const rowNum = Number(mv.row);
      const colLetter = String(mv.col || "").toUpperCase().trim();
      const colIdx = colLetter ? colLetterToIdx(colLetter) : -1;
      if (!rowNum || rowNum < 2 || colIdx < 0 || colIdx >= lastCol) continue;

      const cell = sheet.getRange(rowNum, colIdx + 1);
      const curVal = formatCellValueForJson(cell.getValue());
      const colName = mv.col_name || headersMap[colLetter] || colLetter;
      const note = mv.note || "Terverifikasi sesuai lapangan via Telegram";

      cell.setBackground(COLOR_VERIFIED);
      cell.setNote(
        `[TERVERIFIKASI FISIK]\n` +
        `â€¢ Parameter: ${colName} [${colLetter}]\n` +
        `â€¢ Nilai: ${curVal}\n` +
        `â€¢ Catatan: ${note}\n` +
        `â€¢ Waktu: ${nowStr}`
      );
      logRows.push([nowStr, rowNum, colLetter, colName, curVal, curVal, "VERIFIED_SESUAI", note]);
      appliedVerifs++;
    }

    if (logRows.length > 0) {
      logSheet.getRange(logSheet.getLastRow() + 1, 1, logRows.length, logRows[0].length).setValues(logRows);
    }

    return jsonOut({
      status: "ok",
      action: "batch_apply",
      applied_patches: appliedPatches,
      marked_escalations: markedEscalations,
      applied_verifications: appliedVerifs,
      logged_rows: logRows.length
    });
  }

  // --- LEGACY v8.3: scan_metering ---
  if (body.action === "scan_metering") {
    urutkanBarisKronologis();
    pindaiSemuaAnomali();

    const lastRow = sheet.getLastRow();
    const lastCol = sheet.getLastColumn();
    const targetRows = (body.target_rows && body.target_rows.length > 0) ? body.target_rows : [lastRow];
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    const submitted = [];

    for (const r of targetRows) {
      if (r < 2 || r > lastRow) continue;
      const vals  = sheet.getRange(r, 1, 1, lastCol).getValues()[0];
      const bgs   = sheet.getRange(r, 1, 1, lastCol).getBackgrounds()[0];
      const notes = sheet.getRange(r, 1, 1, lastCol).getNotes()[0];
      const anomalies = [];
      for (let c = 0; c < lastCol; c++) {
        if (String(bgs[c]).toLowerCase() === "#ff4d4d") {
          anomalies.push({
            column: headers[c],
            col_index: c + 1,
            col_letter: idxToColLetter(c),
            value: vals[c],
            note: notes[c]
          });
        }
      }
      submitted.push({
        row_number: r,
        timestamp: vals[0],
        teknisi: vals[1],
        jam_metering: vals[2],
        anomalies_count: anomalies.length,
        anomalies: anomalies
      });
    }

    return jsonOut({ status: "ok", action: "scan_metering", submitted_rows: submitted });
  }

  // --- LEGACY v8.3: update_metering_cell ---
  if (body.action === "update_metering_cell") {
    const lastCol = sheet.getLastColumn();
    const headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];

    let colIdx = -1;
    if (body.col_index !== undefined && body.col_index !== null && !isNaN(Number(body.col_index))) {
      colIdx = Number(body.col_index) - 1;
    } else if (body.col_letter) {
      colIdx = colLetterToIdx(String(body.col_letter));
    } else if (body.column) {
      colIdx = headers.findIndex(h => String(h).trim().toLowerCase() === String(body.column).trim().toLowerCase());
    }

    if (colIdx < 0 || colIdx >= lastCol) {
      return jsonOut({ error: "column_not_found", column: body.column, col_index: body.col_index, col_letter: body.col_letter });
    }

    const colName = headers[colIdx] || body.column || idxToColLetter(colIdx);
    const cell = sheet.getRange(Number(body.row_number), colIdx + 1);
    const oldVal = cell.getValue();
    const numVal = Number(body.new_value);
    cell.setValue(isNaN(numVal) ? body.new_value : numVal);
    cell.setBackground(COLOR_PREDICTED);
    cell.setNote(`[TERKOREKSI AI + v8.4]\nâ€¢ Parameter: ${colName}\nâ€¢ Nilai Lama: ${oldVal}\nâ€¢ Nilai Baru: ${body.new_value}`);

    return jsonOut({
      status: "ok",
      action: "update_metering_cell",
      row: body.row_number,
      column: colName,
      col_index: colIdx + 1,
      col_letter: idxToColLetter(colIdx),
      old_value: oldVal,
      new_value: body.new_value
    });
  }

  return jsonOut({ status: "unknown_action" });
}

/**
 * ==============================================================================
 * 7. HELPER & IDENTIFIKASI FISIK OPERASIONAL Utility (v8.4)
 * ==============================================================================
 */
function getSafeUi() {
  try { return SpreadsheetApp.getUi(); } catch (e) { return null; }
}

function idxToColLetter(idx) {
  let res = "";
  let n = idx + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    res = String.fromCharCode(65 + rem) + res;
    n = Math.floor((n - 1) / 26);
  }
  return res;
}

function colLetterToIdx(colStr) {
  let res = 0;
  const s = colStr.trim().toUpperCase();
  for (let i = 0; i < s.length; i++) {
    res = res * 26 + (s.charCodeAt(i) - 64);
  }
  return res - 1;
}

function parseCleanNumber(val) {
  if (val === null || val === undefined || val === '') return null;
  if (typeof val === 'number') return isNaN(val) ? null : val;
  if (typeof val === 'string') {
    let s = val.trim();
    if (s === '' || s === '-' || s === 'OFF' || s === 'TRIP') return null;
    if (s.includes(',') && !s.includes('.')) s = s.replace(',', '.');
    else if (s.includes('.') && s.includes(',')) s = s.replace(/\./g, '').replace(',', '.');
    const num = Number(s);
    return isNaN(num) ? null : num;
  }
  return null;
}

function sanitizeTypoNumber(rawStr) {
  let s = String(rawStr || '').trim();
  if (/[a-zA-Z]/.test(s)) return null;
  s = s.replace(/\s+/g, '');
  s = s.replace(/,{1,}/g, '.');
  s = s.replace(/\.{2,}/g, '.');
  s = s.replace(/^-{2,}/, '-');
  const num = Number(s);
  return isNaN(num) ? null : num;
}

function getLocalAnchorMedian(values, colIdx, rowIdx, numRows, fallback) {
  const neighbors = [];
  for (let k = Math.max(0, rowIdx - 2); k <= Math.min(numRows - 1, rowIdx + 2); k++) {
    if (k === rowIdx) continue;
    const v = parseCleanNumber(values[k][colIdx]);
    if (v !== null) neighbors.push(v);
  }
  if (neighbors.length === 0) return fallback;
  neighbors.sort((a, b) => a - b);
  return neighbors[Math.floor(neighbors.length / 2)];
}

function getMinOutlierJump(hl, colMed, colIqr) {
  if (hl.includes("freq") || hl.includes("frekuensi") || hl.includes("hz")) return 0.25;
  if (hl === "vavg") return 1.5;
  if (hl.includes("load level")) return 3.0;
  if (hl.includes("rf ex out")) return 4.0;
  if (hl.includes("coolant flow")) return 5.0;
  if (hl.includes("current")) return 6.0;
  if (hl.includes("voltage") || hl.includes("volt") || hl.includes("batt-v")) return 6.0;
  if (hl.includes("dummy load flow")) return 0.25;
  return Math.max(colIqr * 3.0, Math.abs(colMed) * 0.08, 2.0);
}

function isKwhColumn(hl) {
  return hl.includes("kwh") || hl.includes("e del") || hl.includes("wbp") ||
         hl.includes("timing") || hl.includes("mode ups") || hl.includes("counter");
}

function isIntegerCounterColumn(hl) {
  return hl.includes("timing") || hl.includes("mode ups") || hl.includes("counter");
}

function isSatelliteSignalColumn(hl) {
  return hl === "c/n" || hl === "eb/no" || hl === "eb/n0" || hl.includes("link margin");
}

function isIgnoredColumn(hl) {
  return hl.includes("timestamp") || hl.includes("nama teknisi") || hl.includes("jam metering") ||
         hl.includes("section metering") || hl.includes("apakah sudah selesai");
}

function isStatusOrTextColumn(hl) {
  if (hl.includes("cooling status")) return false;
  return hl.includes("status") || hl.includes("lamp") || hl.includes("indikator") ||
         hl.includes("fan") || hl.includes("fheat") || hl.includes("exciter") ||
         hl.includes("control") || hl.includes("u-link") || hl.includes("dummy / bpf") ||
         hl.includes("plc") || hl.includes("apakah") || hl.includes("center freq") ||
         hl.includes("transmitter");
}

function isStaticOrSetpointColumn(hl) {
  return hl.includes("sv") || hl.includes("forward power") || hl.includes("reflected") ||
         hl.includes("counter") || hl.includes("mode") || hl.includes("per") ||
         hl.includes("rf ex out") || hl.includes("ac-io") || hl.includes("snr tx a") ||
         hl.includes("im tx a") || hl.includes("incoming ups voltage") ||
         hl.includes("output voltage freq") || hl.includes("input ac freq") || hl.includes("bypass freq");
}

function isDynamicAnalogColumn(hl) {
  if (isStaticOrSetpointColumn(hl)) return false;
  return hl.includes("elbow") || hl.includes("rigid") || hl.includes("coolant tank pv") ||
         hl.includes("ptot") || hl.includes("coolant flow") || hl.includes("room temperature");
}

function cekBatasFisik(hl, val) {
  if (hl.includes("freq") || hl.includes("frekuensi") || hl.includes("hz")) {
    if (val < 49.0 || val > 50.8) return { isError: true, reason: `Frekuensi abnormal (${val} Hz, standar Utility 49.0-50.8 Hz)` };
    return { isError: false };
  }
  if (hl.includes("faktor") || hl.includes("cos fi") || hl.includes("cos")) {
    if (val < 0.70 || val > 1.00) return { isError: true, reason: `Power factor abnormal (${val}, standar Utility min 0.85)` };
    return { isError: false };
  }
  if (hl === "kw" && (val < 70 || val > 150)) {
    return { isError: true, reason: `Daya KW Plant abnormal (${val} kW, normal 100-130 kW)` };
  }
  if (hl === "ptot" && (val < 50 || val > 95)) {
    return { isError: true, reason: `Daya PTOT Pemancar abnormal (${val} kW, normal 75-85 kW)` };
  }
  if (hl.includes("battery ups voltage")) {
    if (val < 460 || val > 550) return { isError: true, reason: `Tegangan Baterai UPS abnormal (${val}V, normal ~516V)` };
    return { isError: false };
  }
  if (hl.includes("battery ups current")) {
    if (val < 0 || val > 5.0) return { isError: true, reason: `Arus Baterai UPS abnormal (${val}A, normal 0.2-0.5A)` };
    return { isError: false };
  }
  if (hl.includes("dc dc-v")) {
    if (val < 500 || val > 650) return { isError: true, reason: `Tegangan DC Bus abnormal (${val}V, normal ~575V)` };
    return { isError: false };
  }
  if (hl.includes("dc batt-v")) {
    if (val < 320 || val > 440) return { isError: true, reason: `Tegangan DC BATT-V abnormal (${val}V, normal ~375V)` };
    return { isError: false };
  }
  if (hl.includes("r-n") || hl.includes("s-n") || hl.includes("t-n") || hl === "vavg") {
    if (val < 170 || val > 260) return { isError: true, reason: `Tegangan Fasa-Netral abnormal (${val}V, standar Utility ~220V)` };
    return { isError: false };
  }
  if (hl.includes("voltage") || hl.includes("volt") || hl.includes("ac-vo")) {
    if (val < 320 || val > 450) return { isError: true, reason: `Tegangan Fasa-Fasa abnormal (${val}V, normal ~380-410V)` };
    return { isError: false };
  }
  if (hl.includes("current") && !hl.includes("battery") && !hl.includes("ups current") && !hl.includes("batt-i")) {
    if (val < 0 || val > 180) return { isError: true, reason: `Arus AC saluran abnormal (${val} A)` };
    return { isError: false };
  }
  if (hl.includes("cooling status") || hl.includes("coolant tank pv")) {
    if (val < 20 || val > 55) return { isError: true, reason: `Suhu Coolant TX abnormal (${val}Â°C, normal 30-45Â°C)` };
    return { isError: false };
  }
  if (hl.includes("temp") || hl.includes("elbow") || hl.includes("rigid")) {
    if (val < 14 || val > 35) return { isError: true, reason: `Suhu Ruang/Elbow abnormal (${val}Â°C, normal 18-28Â°C)` };
    return { isError: false };
  }
  if (hl.includes("preassure") || hl.includes("pressure")) {
    if (val < 1.5 || val > 6.0) return { isError: true, reason: `Tekanan Waveguide abnormal (${val} bar, normal 2.5-4.5)` };
    return { isError: false };
  }
  if (hl.includes("coolant flow")) {
    if (val < 35 || val > 75) return { isError: true, reason: `Coolant Flow abnormal (${val} L/min, normal 50-65)` };
    return { isError: false };
  }
  if (hl.includes("output tx")) {
    if (val < 5.0 || val > 15.0) return { isError: true, reason: `Output Power TX abnormal (${val} kW, normal ~10 kW)` };
    return { isError: false };
  }
  if (hl.includes("im tx") && val > 0) {
    return { isError: true, reason: `Intermodulation abnormal (+${val} dB, harus bernilai negatif)` };
  }

  return { isError: false };
}

function getDecPlaces(hl, anchorA, anchorB) {
  if (hl.includes("e del")) return 4;
  if (hl.includes("counter") || hl.includes("timing") || hl.includes("mode")) return 0;
  if (hl.includes("freq") || hl.includes("frekuensi") || hl.includes("cos") || hl.includes("faktor") ||
      hl.includes("ptot") || hl.includes("vavg") || hl.includes("iavg") || hl.includes("kwh") ||
      hl.includes("output tx") || hl.includes("reflect tx") || hl.includes("link margin")) return 2;
  if (hl.includes("temp") || hl.includes("elbow") || hl.includes("rigid") || hl.includes("pv") ||
      hl.includes("sv") || hl.includes("load level") || hl.includes("battery") || hl.includes("snr") ||
      hl.includes("pressure") || hl.includes("preassure") || hl.includes("flow") || hl.includes("cooling")) return 1;
  if (anchorA % 1 === 0 && anchorB % 1 === 0) return 0;
  return 1;
}

function parseTanggal(val, prev) {
  if (!val) return prev;
  if (val instanceof Date) return val;
  const str = String(val).trim();
  let mIso = str.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})/);
  if (mIso) return new Date(parseInt(mIso[1], 10), parseInt(mIso[2], 10) - 1, parseInt(mIso[3], 10));
  let m = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})/);
  if (m) return new Date(parseInt(m[3], 10), parseInt(m[1], 10) - 1, parseInt(m[2], 10));
  return prev;
}

function parseJam(val) {
  if (!val) return null;
  if (val instanceof Date) return { hh: val.getHours(), mm: val.getMinutes() };
  const str = String(val).trim();
  const m = str.match(/(\d{1,2})[:.](\d{2})/);
  return m ? { hh: parseInt(m[1], 10) % 24, mm: parseInt(m[2], 10) } : null;
}

/**
 * ==============================================================================
 * 1B. ðŸš€ PICU AI AUDIT N8N LANGSUNG DARI MENU SHEETS (UNTUK INPUT MANUAL ADMIN)
 * ==============================================================================
 */
function auditBarisTerakhirKeN8n() {
  const ss = SpreadsheetApp.openById(SOURCE_ID);
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();
  kirimBarisManualKeN8n(sheet.getLastRow());
}

function auditBarisAktifKeN8n() {
  const ss = SpreadsheetApp.openById(SOURCE_ID);
  const sheet = ss.getSheetByName(SHEET_NAME) || ss.getActiveSheet();
  const activeRow = sheet.getActiveCell() ? sheet.getActiveCell().getRow() : sheet.getLastRow();
  if (activeRow < 2) {
    const ui = getSafeUi();
    if (ui) ui.alert("Pilih salah satu sel pada baris data (baris >= 2) terlebih dahulu.");
    return;
  }
  kirimBarisManualKeN8n(activeRow);
}

function kirimBarisManualKeN8n(rowNumber) {
  const ui = getSafeUi();
  const payload = {
    source_spreadsheet_id: SOURCE_ID,
    domain: "METERING_JOGLO",
    sheet_name: SHEET_NAME,
    target_row: Number(rowNumber),
    target_rows: [Number(rowNumber)],
    trigger_source: "MANUAL_ADMIN_SHEET",
    submitted_at: new Date().toISOString()
  };

  const res = UrlFetchApp.fetch(N8N_WEBHOOK_URL, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(payload),
    muteHttpExceptions: true
  });

  const code = res.getResponseCode();
  if (ui) {
    if (code >= 200 && code < 300) {
      ui.alert(
        "ðŸš€ AI Audit n8n Berjalan",
        `Baris R${rowNumber} berhasil dikirim ke workflow AI Audit n8n.\nSilakan pantau hasil & notifikasi di grup Telegram Metering Site B.`,
        ui.ButtonSet.OK
      );
    } else {
      ui.alert("âš ï¸ Gagal Memicu n8n", `HTTP ${code}: ${res.getContentText()}`, ui.ButtonSet.OK);
    }
  }
}
