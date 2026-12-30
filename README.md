# Telemetry Workflow Automation

![n8n](https://img.shields.io/badge/n8n-workflows-EA4B71) ![Apps Script](https://img.shields.io/badge/Google-Apps%20Script-4285F4) ![FastAPI](https://img.shields.io/badge/Python-FastAPI-009688) ![AWS](https://img.shields.io/badge/AWS-EC2-FF9900) ![NGINX](https://img.shields.io/badge/NGINX-reverse%20proxy-009639)

Automation for field telemetry and maintenance operations: collecting meter readings, checking data quality with AI, generating periodic reports, extracting data from utility bills with OCR, and backing up spreadsheets. The repository also documents the AWS EC2 and NGINX setup used to host an optional Python service.

**Author:** Pramadhita Arfiamanda
**Repository:** [pandamanaaja/telemetry-workflow-automation](https://github.com/pandamanaaja/telemetry-workflow-automation)

> These are inactive templates. Site A–D and Customer A/B are generic labels. Configure each integration privately before running it.

---

## Contents

1. [How it works](#how-it-works)
2. [n8n workflows](#n8n-workflows)
3. [Google Apps Script modules](#google-apps-script-modules)
4. [Standalone Python service](#standalone-python-service)
5. [AWS EC2 and NGINX setup](#aws-ec2-and-nginx-setup)
6. [Cloud database mini project](#cloud-database-mini-project)
7. [Repository structure](#repository-structure)
8. [Getting started](#getting-started)
9. [Testing](#testing)
10. [Security](#security)

---

## How it works

```mermaid
flowchart LR
    subgraph Input["1. Data input"]
        F["Google Forms and photos"]
        S["Master spreadsheets"]
        B["Utility bills (PDF)"]
    end

    subgraph Apps["2. Google Apps Script"]
        W["Webhook dispatchers"]
        E["Scheduled exporters"]
    end

    subgraph N8N["3. n8n workflows"]
        O["OCR and data extraction"]
        A["AI audit and auto-fix"]
        R["Report and PDF generation"]
        K["Excel backup"]
    end

    subgraph Out["4. Output"]
        D["Google Drive archive"]
        T["Telegram approvals and alerts"]
        M["Master sheets"]
    end

    F --> W --> O --> M
    S --> E --> K --> D
    S --> A --> T
    B --> O --> R --> D
    A --> M
```

Google Apps Script collects data and sends it to n8n by webhook. n8n handles the heavy work (OCR, AI checks, PDF and Excel generation) and writes the results back to Google Drive and Sheets. People approve or review AI corrections through Telegram.

---

## n8n workflows

The 39 workflows live in [`n8n-workflows/`](n8n-workflows/). They are exports of the production workflows, with credentials removed, and every workflow is **inactive** until you enable it.

### Reporting

| # | File | What it does |
|---|------|--------------|
| 01 | `01-master-metering-builder.json` | Builds the monthly master metering spreadsheet from a template (Site A). Works out the number of weeks (4 or 5) and the template to use. |
| 15 | `15-master-metering-builder-site-b.json` | Builds the monthly master metering spreadsheet from a template (Site B). |
| 04 | `04-daily-operations-report.json` | Processes Site A receipts with Telegram approval, hybrid Google Drive v3 / Sheets API v4 PDF & stamped-receipt uploads, `/cek_dobel` MD5 pre-fetch, interactive audit-failure decisions and anti-duplicate export lock. |
| 25 | `25-daily-operations-report-site-b.json` | Processes Site B receipts with Telegram approval, hybrid Google Drive v3 / Sheets API v4 PDF & stamped-receipt uploads, `/cek_dobel` MD5 pre-fetch, interactive audit-failure decisions and anti-duplicate export lock. |
| 21 | `21-generator-master-builder-site-a.json` | Builds the Site A generator master spreadsheet. |
| 05 | `05-cleaning-report-sites-c-d.json` | Pure-n8n webhook entry for Sites C and D cleaning reports; dispatches row processing and PDF rendering sub-workflows. |
| 28 | `28-cleaning-report-row-processor-sites-c-d.json` | Sub-workflow that validates, formats, and writes cleaning report data for Sites C and D before PDF rendering. |
| 29 | `29-cleaning-report-pdf-renderer-sites-c-d.json` | Sub-workflow that builds and exports cleaning report PDFs via Google Docs/Drive APIs for Sites C and D. |
| 08 | `08-routine-visit-report-sites-c-d.json` | Pure-n8n webhook entry for Sites C and D routine visit reports; dispatches row processing and PDF rendering sub-workflows. |
| 26 | `26-visit-report-row-processor-sites-c-d.json` | Sub-workflow that validates, prepares placeholders, and tracks status for routine visit reports (Sites C and D). |
| 27 | `27-visit-report-pdf-renderer-sites-c-d.json` | Sub-workflow that populates the Google Docs template and exports routine visit PDFs to Drive (Sites C and D). |
| 30 | `30-guestbook-report-sites-c-d.json` | Event-driven guestbook PDF report generator for Sites C and D using pointer state in n8n Data Table. |
| 31 | `31-generator-report-sites-c-d.json` | Event-driven generator logbook PDF report generator for Sites C and D using pointer state in n8n Data Table. |
| 32 | `32-sheet-tab-pdf-exporter-sites-c-d.json` | Reusable sub-workflow that hides trailing blank rows and exports a target Google Sheet tab to PDF on Drive. |
| 13 | `13-delivery-order-auto-generator.json` | Pure-n8n Delivery Order trigger for Customer A calling the shared DO generator core sub-workflow. |
| 16 | `16-delivery-order-auto-generator-customer-b.json` | Pure-n8n Delivery Order trigger for Customer B calling the shared DO generator core sub-workflow. |
| 35 | `35-delivery-order-generator-core.json` | Shared pure-n8n sub-workflow generating bi-monthly attendance and schedule spreadsheets for Customers A and B. |

### Data quality and AI audit

| # | File | What it does |
|---|------|--------------|
| 06 | `06-generator-audit.json` | Audits generator readings and fixes them automatically when the AI and the rule checks agree. |
| 11 | `11-metering-audit-site-a.json` | Multi-agent metering audit for Site A: a checker, a reviewer and a fixer, then a rule-based safety check. |
| 12 | `12-metering-audit-site-b.json` | The same audit for Site B. |

### OCR and utility bills

| # | File | What it does |
|---|------|--------------|
| 07 | `07-utility-bill-pdf-all-sites.json` | Pure-n8n utility bill PDF orchestrator with scheduled sweeper and instant approval webhook for all customers. |
| 09 | `09-utility-bill-report-all-sites.json` | Pure-n8n utility bill OCR ingestion workflow reading uploaded PDFs with Gemini and cleaning up processed uploads. |
| 33 | `33-utility-bill-sheet-generator-all-sites.json` | Sub-workflow generating formatted utility bill calculation sheets, comparison sheets, and transparent signatures. |
| 34 | `34-utility-bill-pdf-finalizer-all-sites.json` | Sub-workflow merging generated sheets and supplier invoices into final PDFs stored on Drive. |
| 10 | `10-gauge-reading-ocr-site-b.json` | Pure-n8n gauge OCR workflow using credentialed Gemini Vision API, sub-workflow batch fetch/audit, and HTML Telegram alerts. |
| 36 | `36-gauge-reading-batch-fetcher-site-b.json` | Pure-n8n sub-workflow reading latest OCR batches and computing per-unit median baselines from Google Sheets. |
| 37 | `37-gauge-reading-autofix-engine-site-b.json` | Pure-n8n 4-stage auto-fix sub-workflow (dedupe, TX swap, shift/typo/imputation, missing slot insert) with audit log. |

### Backup and maintenance

| # | File | What it does |
|---|------|--------------|
| 02 | `02-excel-metering-backup-site-a.json` | Exports daily, weekly and monthly metering data to Excel files on Drive for Site A. |
| 03 | `03-excel-metering-backup-site-b.json` | The same backup for Site B. |
| 14 | `14-database-keep-alive.json` | Pings a staging database on a schedule so it does not pause from inactivity. |
| 17 | `17-telegram-listener-site-a.json` | Listens for Telegram approval/review callbacks for Site A metering. |
| 18 | `18-telegram-listener-site-b.json` | Listens for Telegram approval/review callbacks for Site B metering. |
| 19 | `19-error-handler-site-a.json` | Catches unhandled workflow errors for Site A and sends Telegram alerts. |
| 20 | `20-error-handler-site-b.json` | Catches unhandled workflow errors for Site B and sends Telegram alerts. |
| 22 | `22-telegram-reply-cleanup.json` | Cleans up processed replies across three queues. |
| 23 | `23-telegram-listener-generator-site-a.json` | Routes Site A generator replies to the audit queue. |
| 24 | `24-telegram-listener-daily-summary.json` | Unified workflow monitoring and daily status summary reporting across active workflows and listeners to Telegram. |
| 38 | `38-workflow-monitoring-error-retry.json` | Monitoring sub-workflow and webhook endpoint for retrying failed workflow executions. |
| 39 | `39-google-api-quota-counter.json` | Tracks Google API usage counts across OCR and automation workflows using an n8n Data Table. |

### Using a workflow

1. Check the file number against your existing installation. Update the matching workflow or import it once. Keep it inactive during setup.
2. Read the sticky notes and reconnect each node to its own n8n credentials. Use a private secret store for inline keys and shared secrets. Match webhook paths and authentication settings with the calling scripts. For 04 and 25, configure the Telegram webhook secret on both sides.
3. Search the JSON and embedded code for `YOUR_`. Map each numbered Drive, sheet, chat and workflow ID to the corresponding resource. Use the same value for repeated references to that resource. Unnumbered tokens and secrets are specific to each integration.
4. Test with a private chat and sample documents. Review `force_recreate` in the manual test for 16 before running it. Enable schedules and webhooks only after checking the outputs.

### Telegram monitoring

Use a dedicated bot credential and set `YOUR_CHAT_01_ID` to the monitoring group. Keep site approval chats separate. Configure **Error workflow** in n8n after import and replace `YOUR_WORKFLOW_NN_ID` inside the handler filters and summary with the new local workflow IDs.

| Error workflow | Source workflows |
|---|---|
| 19 (Site A) | 01, 02, 06, 11, 17, 21, 23 |
| 20 (Site B and shared services) | 03, 05, 07, 08, 09, 10, 12, 13, 14, 15, 16, 18, 22 |

The shared monitoring filter excludes PA, RDO, backups and audits. Site error handling can still apply to excluded workflows. Listeners 17, 18 and 23 record heartbeats for the daily summary. Test an automatic failure in a sandbox and verify that the group receives one alert.

| n8n Data Table | Used by | Purpose |
|---|---|---|
| `YOUR_TABLE_01_ID` | 06, 22, 23 | Generator replies for Site A |
| `YOUR_TABLE_02_ID` | 11, 17, 22 | Metering replies for Site A |
| `YOUR_TABLE_03_ID` | 12, 18, 22 | Metering replies for Site B |
| `YOUR_TABLE_04_ID` | 17, 18, 23, 24 | Listener heartbeats |
| `YOUR_TABLE_05_ID` | 30, 31, 32 | Guestbook & generator PDF report row pointers (Sites C-D) |
| `YOUR_TABLE_06_ID` | 07, 33, 34 | Utility bill approval tokens |
| `YOUR_TABLE_07_ID` | 39 | Google API quota counter state |

Create reply queues with numeric `updateId` and `replyToMessageId`, boolean `isProcessed`, and string fields `chatId`, `text`, `callbackQueryId` and `senderName`. Heartbeats use strings `workflow_id` and `workflow_name` and a date field `observed_at`.

---

## Google Apps Script modules

Scripts in [`apps-script/`](apps-script/) run inside Google Sheets, Forms, Gmail, and Drive. Every script has a standardized header title and `YOUR_*` placeholders for credentials and IDs.

| Folder | Scripts | Purpose |
|--------|---------|---------|
| `01-master-metering/` | `master_metering_suite.js`, `master_response_met_suite.js`, `master_response_met_webapp_site_b.js`, `telemetry_excel_multitemplate_backup.js`, `telemetry_excel_manual_backup_site_a.js`, `anomaly_detection.js`, `fast_backup_engine.js`, `genset_audit_engine.js` | Master metering audit v19.2 (3-AI bridge), zero-touch metadata audit v8.5, Site B WebApp v8.4, generator audit engine, and Excel backup triggers. |
| `02-report-generators/` | `pln_auto_report_v16_engine.js`, `baseline_pdf_generator.js`, `fix_letter_number_helper.js`, `pln_billing_report_builder.js`, `pln_single_page_pdf_exporter.js`, `xlsx_multi_sheet_exporter.js`, `import_rekap_genset_2025.js` | Utility billing auto-report v16.7, pointer-based incremental PDF generator, and letter-number / XLSX / rekap import helpers. |
| `03-data-deduplication/` | `duplicate_processor.js`, `master_response_dedup_checker.js`, `multi_sheet_dedup_checker.js` | Single-sheet and multi-sheet duplicate row detection, highlighting, and removal. |
| `04-schedule-operations/` | `attendance_and_schedule_report_engine.js`, `technician_schedule_matrix.js`, `schedule_color_code_converter.js`, `cell_background_color_helper.js` | Bi-monthly attendance & schedule report engine v5.2, central schedule matrix v5.5, and color-to-shift custom functions. |
| `05-gmail-automation/` | `email_sorting_engine.js` | Rule-based Gmail auto-labeling and archiving engine. |
| `06-form-webhooks/` | `site_visit_report_dispatcher.js`, `cleaning_report_webhook.js`, `telemetry_resend_hours_helper.js`, `pln_form_submit.js`, `telemetry_form_submit.js`, `pa_ocr_audit_webapp.js` | Form submit webhook dispatchers to n8n, PA OCR audit WebApp (`doGet`/`doPost`), and evening-hour resend helper. |
| `07-drive-maintenance/` | `auto_delete_images_except.js` | Drive image cleanup with excluded folder protection. |
| `08-finance-automation/` | `rdo_finance_webapp.js` | Operating-fund (RDO) web app: Telegram receipt intake, AI draft review, payment-proof matching and monthly PDF reports with n8n. |

Notable behaviors:

- **Anomaly detection:** rolling 3-sample Z-score (mean ± 2.5σ) with a minimum change threshold.
- **Energy data checks:** total kWh must equal peak plus off-peak within 0.02, and values are checked against electrical limits (power factor, frequency, voltage).
- **Data protection:** metadata columns are never changed by automatic fixes.

---

## Standalone Python service

[`standalone-backend/`](standalone-backend/) is an optional FastAPI service for servers and Docker. It fills Excel templates (`openpyxl`), converts them to PDF (headless LibreOffice) and merges PDFs (`pypdf`) in about 3–6 seconds per report, which avoids the 6-minute Apps Script limit. It ships with a `Dockerfile`, `docker-compose.yml`, a `systemd` unit and an NGINX config.

---

## AWS EC2 and NGINX setup

Lab setup used to host the optional service.

| Item | Value |
|------|-------|
| Provider / region | AWS, Asia Pacific (Jakarta) `ap-southeast-3` |
| Instance | `t3.micro`, Ubuntu Server 26.04.1 LTS |
| Network | `YOUR_VPC_ID`, `YOUR_SUBNET_ID`, public IP `YOUR_PUBLIC_IP` |
| Security group | `YOUR_SECURITY_GROUP_ID` |

| Port | Protocol | Source | Purpose |
|------|----------|--------|---------|
| 22 | TCP (SSH) | `0.0.0.0/0` | Remote administration (EC2 Instance Connect) |
| 80 | TCP (HTTP) | `0.0.0.0/0` | Public access to NGINX |

> For production, restrict SSH to known IP addresses. The host firewall (UFW) is inactive; filtering is done by the AWS security group.

```bash
sudo apt update && sudo apt install nginx -y
sudo systemctl enable --now nginx
sudo systemctl status nginx
sudo ss -tulnp | grep :80
sudo ufw status
```

Verified: `nginx.service` is enabled and running, NGINX listens on `0.0.0.0:80` and `[::]:80`, UFW is inactive, and the public test page loads.


---

## Cloud database mini project

[`projects/mini-project-1-rds-mysql/`](projects/mini-project-1-rds-mysql/) contains a sanitized Amazon RDS MySQL lab project. It documents database creation, application access control, automated backups, restore verification, and resource cleanup. The project includes a reusable [`schema.sql`](projects/mini-project-1-rds-mysql/schema.sql) and a backup runbook.

All AWS identifiers, endpoints, IP addresses, usernames, passwords, and snapshot names are placeholders. Fill them in privately during setup and keep credentials in AWS Secrets Manager or another secret store.

---

## Repository structure

```text
telemetry-workflow-automation/
├── .github/workflows/ci.yml   # CI: runs the tests
├── n8n-workflows/             # 39 sanitized n8n workflows
├── apps-script/               # Google Apps Script modules (01-08)
├── standalone-backend/        # FastAPI service, Docker, NGINX and systemd files
├── src/                       # Core algorithms used by the tests
├── tests/                     # Automated tests (node --test)
├── package.json
└── README.md
```

---

## Getting started

**1. n8n workflows**
Import the files you need from `n8n-workflows/` and follow [Using a workflow](#using-a-workflow).

**2. Apps Script**
In the target spreadsheet, open **Extensions → Apps Script**, add the module you need (for example `master_metering_suite.js`), and update the IDs at the top of the file (`SOURCE_ID`, `TARGET_ID`, `MASTER_ID`, `ALL_PDFS_FOLDER_ID`). Do not mix old standalone modules with the suites.

**3. Python service (optional)**

```bash
cd standalone-backend

# Option A: Docker
docker compose up -d --build

# Option B: local
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

---

## Testing

```bash
npm test
```

The tests cover anomaly bounds, OCR character correction, schedule matrix logic, and that every file in `n8n-workflows/` is valid JSON with well-formed nodes and connections. The test list reads the folder, so new workflows are picked up automatically.

---

## Security

- Keep configured exports private. Review Code nodes, HTTP URLs, headers and sticky notes before committing templates.
- Workflows are exported without credentials, run history or test data.
- Rotate any secret that was ever stored in a workflow or script before sharing it elsewhere.
- Re-create credentials in your own n8n instance after importing.

## License

See [LICENSE](LICENSE).
