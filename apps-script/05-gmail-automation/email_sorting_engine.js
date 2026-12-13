/**
 * =========================================================================
 * GMAIL AUTO-LABEL ENGINE (Google Apps Script)
 * Script ID: YOUR_SCRIPT_ID
 * -------------------------------------------------------------------------
 * Sorts incoming mail into labels using a central rule list. Each rule can
 * match by sender, recipient (To / CC / BCC) and subject phrase, then adds a
 * label and optionally archives the thread.
 *
 * Replace every example address below with your own before use.
 * Subject keywords are matched as whole phrases and are kept in the
 * original language so they still match real mail.
 * =========================================================================
 */

var MAX_EXEC_TIME = 240000;            // Safe limit of 4 minutes to avoid timeouts
var BATCH_SIZE = 50;
var USE_DATE_LIMIT_ON_TRIGGER = true;  // Limit routine scans to the last 30 days to save quota

// -------------------------------------------------------------------------
// CENTRAL RULES
// enabled    : false skips the rule
// keywords   : subject phrases (any match)
// senders    : from addresses (any match)
// recipients : To / CC / BCC addresses (any match)
// labelName  : label to apply (created automatically)
// archive    : true moves the thread out of the inbox
// -------------------------------------------------------------------------
var RULES = [
  // 1. Reports SENT FROM a site mailbox
  { enabled: true, keywords: [], senders: ["site-a@example.com"], recipients: [], labelName: "Sent Reports - Site A", archive: true },
  { enabled: true, keywords: ["TX SITE A", "SITE A"], senders: [], recipients: [], labelName: "Sent Reports - Site A", archive: true },
  { enabled: true, keywords: [], senders: ["site-b@example.com"], recipients: [], labelName: "Sent Reports - Site B", archive: true },
  { enabled: true, keywords: ["TX SITE B", "SITE B"], senders: [], recipients: [], labelName: "Sent Reports - Site B", archive: true },

  // 2. Mail RECEIVED by a site mailbox (To, CC or BCC)
  { enabled: true, keywords: [], senders: [], recipients: ["site-a@example.com"], labelName: "Site A", archive: true },
  { enabled: true, keywords: [], senders: [], recipients: ["site-b@example.com"], labelName: "Site B", archive: true },

  // 3. Other rules
  { enabled: true, keywords: ["PENGAJUAN DUTTY OFFICER"], senders: [], recipients: [], labelName: "Duty Officer Approved", archive: true },
  { enabled: true, keywords: ["Pengganti Tugas Cuti", "Cuti", "Pengajuan Cuti"], senders: [], recipients: [], labelName: "Leave Replacement", archive: true },
  { enabled: true, keywords: [], senders: ["drive-shares-dm-noreply@google.com", "drive-shares-noreply@google.com", "no-reply@accounts.google.com", "noreply-apps-scripts-notifications@google.com"], recipients: [], labelName: "Google Drive Notifications", archive: true },
  { enabled: true, keywords: [], senders: ["all-staff@example.com", "it-alerts@example.com", "helpdesk@example.com"], recipients: [], labelName: "IT Alerts", archive: true },
  { enabled: true, keywords: ["Konfirmasi Absensi Anda", "konfirmasi absensi", "Izin Absen", "Keterangan Absen", "medical", "Pengajuan Medical Reimbursement"], senders: [], recipients: [], labelName: "Attendance Confirmation", archive: true },
  { enabled: true, keywords: [], senders: ["all-users@example.com"], recipients: [], labelName: "Internal Announcements", archive: true },
  { enabled: true, keywords: ["samsung"], senders: [], recipients: [], labelName: "Samsung", archive: true },
  { enabled: true, keywords: ["PEMBAYARAN DUTTY OFFICER"], senders: [], recipients: [], labelName: "Duty Officer Payment", archive: true },
  { enabled: true, keywords: ["Payroll Slip Salary"], senders: [], recipients: [], labelName: "Payroll Slip", archive: true },
  { enabled: true, keywords: [], senders: ["cooperative@example.com"], recipients: [], labelName: "Cooperative", archive: true },
  { enabled: true, keywords: ["duka cita", "duka"], senders: [], recipients: [], labelName: "Condolences", archive: true }
];

// =========================================================================
// 1. MAIN ENGINE
// =========================================================================

/** Routine run (attach a time-driven trigger to this). */
function sortEmailsMultiCriteria() {
  executeEmailSorting(USE_DATE_LIMIT_ON_TRIGGER);
}

/** One-off run over the whole mailbox history. */
function processAllEmailHistory() {
  executeEmailSorting(false);
}

function executeEmailSorting(useDateLimit) {
  var startTime = Date.now();
  var labelCache = initLabelCache();

  for (var i = 0; i < RULES.length; i++) {
    if (Date.now() - startTime > MAX_EXEC_TIME) {
      Logger.log("Time limit near 4 minutes. Run again to continue with the remaining mail.");
      break;
    }

    var rule = RULES[i];
    if (rule.enabled === false) continue;

    var query = buildQuery(rule, RULES, useDateLimit);
    var label = null;

    while (Date.now() - startTime < MAX_EXEC_TIME) {
      var threads = GmailApp.search(query, 0, BATCH_SIZE);
      if (threads.length === 0) break;

      if (!label) {
        label = getOrCreateLabel(rule.labelName, labelCache);
      }

      label.addToThreads(threads);

      if (rule.archive) {
        GmailApp.moveThreadsToArchive(threads);
      }

      Logger.log("[" + rule.labelName + "] Processed " + threads.length + " threads.");

      if (useDateLimit) break;
    }
  }
}

// =========================================================================
// 2. QUERY BUILDER
// Uses exact-phrase subject search so common words are not matched loosely.
// =========================================================================
function buildQuery(rule, allRules, useDateLimit) {
  var queryParts = [];

  if (useDateLimit) {
    queryParts.push('newer_than:30d');
  }

  // Skip threads that already carry any rule label (prevents double labeling)
  var uniqueLabels = [];
  for (var k = 0; k < allRules.length; k++) {
    if (uniqueLabels.indexOf(allRules[k].labelName) === -1) {
      uniqueLabels.push(allRules[k].labelName);
    }
  }
  var excludeLabels = uniqueLabels.map(function (name) { return '-label:"' + name + '"'; }).join(" ");
  queryParts.push(excludeLabels);

  // Sender filter
  if (rule.senders && rule.senders.length > 0) {
    queryParts.push('from:(' + rule.senders.join(' OR ') + ')');
  }

  // Recipient filter (To, CC and BCC)
  if (rule.recipients && rule.recipients.length > 0) {
    var recList = rule.recipients.join(' OR ');
    queryParts.push('(to:(' + recList + ') OR cc:(' + recList + ') OR bcc:(' + recList + '))');
  }

  // Subject filter (whole phrases)
  if (rule.keywords && rule.keywords.length > 0) {
    var formattedKw = rule.keywords.map(function (k) { return 'subject:"' + k + '"'; }).join(' OR ');
    queryParts.push('(' + formattedKw + ')');
  }

  return queryParts.join(" ");
}

// =========================================================================
// 3. LABEL HELPERS
// =========================================================================
function initLabelCache() {
  var cache = {};
  var userLabels = GmailApp.getUserLabels();
  for (var i = 0; i < userLabels.length; i++) {
    cache[userLabels[i].getName().toLowerCase()] = userLabels[i];
  }
  return cache;
}

function getOrCreateLabel(labelName, cache) {
  var lowerName = labelName.toLowerCase();
  if (cache[lowerName]) {
    return cache[lowerName];
  }
  var label = GmailApp.getUserLabelByName(labelName);
  if (!label) {
    label = GmailApp.createLabel(labelName);
  }
  cache[lowerName] = label;
  return label;
}

// =========================================================================
// 4. FULL RESET: delete every rule label, then relabel all history
// WARNING: removes these labels from ALL mail before relabeling.
// =========================================================================
function resetAllLabelsAndRelabel() {
  Logger.log("PHASE 1: Deleting all rule labels...");

  var deletedCount = 0;
  var seen = {};
  for (var i = 0; i < RULES.length; i++) {
    var name = RULES[i].labelName;
    if (seen[name]) continue; // several rules can share one label
    seen[name] = true;

    var label = GmailApp.getUserLabelByName(name);
    if (label) {
      label.deleteLabel();
      deletedCount++;
      Logger.log("Deleted label: " + name);
    }
  }

  Logger.log("PHASE 1 done (" + deletedCount + " labels deleted). Waiting 3 seconds for Gmail to sync...");
  Utilities.sleep(3000);

  Logger.log("PHASE 2: Relabeling the full mailbox history...");
  executeEmailSorting(false);

  Logger.log("DONE. All mail has been relabeled using the current rules.");
  return "Done. All labels were reset and applied again from scratch.";
}
