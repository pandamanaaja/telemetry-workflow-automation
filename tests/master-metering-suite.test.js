const { describe, it } = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

// Read and extract helper functions from master_metering_suite.js (v19.0)
const suitePath = path.join(__dirname, '..', 'apps-script', '01-master-metering', 'master_metering_suite.js');
const suiteCode = fs.readFileSync(suitePath, 'utf8');

// Mock GAS globals for evaluation
const SpreadsheetApp = {
  getActiveSpreadsheet: () => ({ getSheets: () => [] }),
  getUi: () => null
};
const PropertiesService = {
  getScriptProperties: () => ({ getProperty: () => null, setProperty: () => {} })
};
const Utilities = {
  formatDate: (d) => d.toISOString().split('T')[0]
};

// Evaluate suite code in safe sandbox
const sandboxFunc = new Function('SpreadsheetApp', 'PropertiesService', 'Utilities', `
  ${suiteCode}
  return {
    CONFIG,
    formatTimeHHmm,
    isNaturallyNegativeColumn,
    isWhitelistedStaticCol,
    colLetterToIndex,
    colIndexToLetter,
    parseUserDailyInput,
    parseUserMonthlyInput,
    parseNum,
    getColumnCategory,
    detectNonKwhAnomaly,
    kwhEnforceTariffAndReconcileV19
  };
`);

const {
  CONFIG,
  formatTimeHHmm,
  isNaturallyNegativeColumn,
  isWhitelistedStaticCol,
  colLetterToIndex,
  colIndexToLetter,
  parseUserDailyInput,
  parseUserMonthlyInput,
  parseNum,
  getColumnCategory,
  detectNonKwhAnomaly,
  kwhEnforceTariffAndReconcileV19
} = sandboxFunc(SpreadsheetApp, PropertiesService, Utilities);

describe('Master Metering Suite v19.0 Tests', () => {
  it('formatTimeHHmm: normalizes string, Date, and numeric sheet fractions into HH:mm', () => {
    assert.strictEqual(formatTimeHHmm('7:00'), '07:00');
    assert.strictEqual(formatTimeHHmm('01:00:00'), '01:00');
    assert.strictEqual(formatTimeHHmm('23:00'), '23:00');
    assert.strictEqual(formatTimeHHmm(new Date(1899, 11, 30, 7, 0, 0)), '07:00');
    assert.strictEqual(formatTimeHHmm(7 / 24), '07:00');
  });

  it('isNaturallyNegativeColumn: protects negative telemetry parameters from being inverted to positive', () => {
    assert.strictEqual(isNaturallyNegativeColumn('PER', -7.0), true);
    assert.strictEqual(isNaturallyNegativeColumn('GRID VOLTAGE TX A', -106.8), true);
    assert.strictEqual(isNaturallyNegativeColumn('GRID VOLTAGE TX B', -128.5), true);
    assert.strictEqual(isNaturallyNegativeColumn('PLN IVM Voltage R-S', 395.0), false);
    assert.strictEqual(isNaturallyNegativeColumn('CUSTOM_SENSOR', -45.0), true);
  });

  it('isWhitelistedStaticCol: ignores static dead meters regardless of extra whitespace', () => {
    assert.strictEqual(isWhitelistedStaticCol('PLN SCTV KWH-1'), true);
    assert.strictEqual(isWhitelistedStaticCol('PLN SCTV  KWH-1'), true);
    assert.strictEqual(isWhitelistedStaticCol('PLN IVM KWH-1'), false);
  });

  it('colLetterToIndex & colIndexToLetter: accurately round-trip A1 column references', () => {
    assert.strictEqual(colLetterToIndex('A'), 1);
    assert.strictEqual(colLetterToIndex('W'), 23);
    assert.strictEqual(colLetterToIndex('AP'), 42);
    assert.strictEqual(colIndexToLetter(1), 'A');
    assert.strictEqual(colIndexToLetter(23), 'W');
    assert.strictEqual(colIndexToLetter(42), 'AP');
  });

  it('parseUserDailyInput: supports flexible Indonesian and standard date formats', () => {
    assert.deepStrictEqual(parseUserDailyInput('2026-03-05'), { year: 2026, month: 3, day: 5 });
    assert.deepStrictEqual(parseUserDailyInput('05/03/2026'), { year: 2026, month: 3, day: 5 });
    assert.deepStrictEqual(parseUserDailyInput('5 Maret 2026'), { year: 2026, month: 3, day: 5 });
  });

  it('parseUserMonthlyInput: supports flexible monthly archive inputs', () => {
    assert.deepStrictEqual(parseUserMonthlyInput('2026-03'), { year: 2026, month: 3 });
    assert.deepStrictEqual(parseUserMonthlyInput('Maret 2026'), { year: 2026, month: 3 });
    assert.deepStrictEqual(parseUserMonthlyInput('3'), { year: 2026, month: 3 });
  });

  it('getColumnCategory: categorizes columns into KWH, WBP, LWBP, HOUR_METER, HOURS, and PURE_PATTERN', () => {
    assert.strictEqual(getColumnCategory('Timestamp'), 'SKIP_TEXT');
    assert.strictEqual(getColumnCategory('WAKTU METERING'), 'SKIP_TEXT');
    assert.strictEqual(getColumnCategory('TEKNISI'), 'SKIP_TEXT');
    assert.strictEqual(getColumnCategory('LAMP INDIKATOR'), 'SKIP_TEXT');
    assert.strictEqual(getColumnCategory('PLN IVM KWH'), 'KWH');
    assert.strictEqual(getColumnCategory('LWBP TX A'), 'LWBP');
    assert.strictEqual(getColumnCategory('WBP TX A'), 'WBP');
    assert.strictEqual(getColumnCategory('HOUR METER TX A'), 'HOUR_METER_TX');
    assert.strictEqual(getColumnCategory('HOURS'), 'HOURS_GENERAL');
    assert.strictEqual(getColumnCategory('GRID VOLTAGE TX A'), 'PURE_PATTERN_NON_KWH');
    assert.strictEqual(getColumnCategory('PER'), 'PURE_PATTERN_NON_KWH');
  });

  it('detectNonKwhAnomaly: flags 10x spikes, missing minus signs, and isolated 1-digit typos', () => {
    const negTypo = detectNonKwhAnomaly('GRID VOLTAGE TX A', 106.8, -106.5, -106.9, -106.8, 0.2);
    assert.ok(negTypo);
    assert.strictEqual(negTypo.recommended, -106.8);

    const digitTypo = detectNonKwhAnomaly('PLN VOLTAGE', 300, 380, 381, 380, 1);
    assert.ok(digitTypo);
    assert.strictEqual(digitTypo.recommended, 381);

    const normal = detectNonKwhAnomaly('PLN VOLTAGE', 380, 379, 381, 380, 1);
    assert.strictEqual(normal, null);
  });

  it('kwhEnforceTariffAndReconcileV19: aligns KWH=WBP+LWBP and enforces PLN tariff windows', () => {
    const ctx = {
      values: [
        ['19:00', 100.00, 20.00, 80.00],
        ['21:00', 102.00, 21.00, 81.00], // LWBP wrongly increased at 21:00 (WBP-only slot)
        ['23:00', 104.00, 22.50, 81.50]
      ],
      bgs: Array.from({ length: 3 }, () => ['', '', '', '']),
      notes: Array.from({ length: 3 }, () => ['', '', '', '']),
      colJam: 0,
      tolSum: CONFIG.PATTERN_SETTINGS.TOLERANCE_KWH_SUM,
      tolRound: CONFIG.PATTERN_SETTINGS.TOLERANCE_KWH_ROUNDING,
      fixed: 0,
      flagged: 0
    };
    kwhEnforceTariffAndReconcileV19(ctx, { kwh: 1, wbp: 2, lwbp: 3 });
    assert.strictEqual(ctx.values[1][3], 80.00);
    assert.strictEqual(ctx.values[1][2], 22.00);
    assert.ok(ctx.fixed >= 2);
  });

  it('CONFIG credentials are properly sanitized for public repository safety', () => {
    assert.strictEqual(CONFIG.BACKUP_SPREADSHEET_ID, 'YOUR_BACKUP_SPREADSHEET_ID');
    assert.strictEqual(CONFIG.WEBHOOK_SECRET, 'YOUR_WEBHOOK_SECRET');
  });
});
