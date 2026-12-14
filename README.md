# Telemetry Workflow Automation

![n8n](https://img.shields.io/badge/n8n-workflows-EA4B71) ![Apps Script](https://img.shields.io/badge/Google-Apps%20Script-4285F4) ![FastAPI](https://img.shields.io/badge/Python-FastAPI-009688) ![AWS](https://img.shields.io/badge/AWS-EC2-FF9900) ![NGINX](https://img.shields.io/badge/NGINX-reverse%20proxy-009639)

Automation for field telemetry and maintenance operations: collecting meter readings, checking data quality with AI, generating periodic reports, extracting data from utility bills with OCR, and backing up spreadsheets. The repository also documents the AWS EC2 and NGINX setup used to host an optional Python service.

**Author:** Pramadhita Arfiamanda
**Repository:** [pandamanaaja/telemetry-workflow-automation](https://github.com/pandamanaaja/telemetry-workflow-automation)

> All company-specific names, credentials, document IDs, chat IDs, URLs and server identifiers are replaced with generic labels or `YOUR_*` placeholders. Sites are called Site A–D and customers Customer A/B.

---

## Contents

1. [How it works](#how-it-works)
2. [n8n workflows](#n8n-workflows)
3. [Google Apps Script modules](#google-apps-script-modules)
4. [Standalone Python service](#standalone-python-service)
5. [AWS EC2 and NGINX setup](#aws-ec2-and-nginx-setup)
6. [Repository structure](#repository-structure)
7. [Getting started](#getting-started)
8. [Testing](#testing)
9. [Security](#security)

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

The 20 workflows live in [`n8n-workflows/`](n8n-workflows/). They are exports of the production workflows, with credentials removed, and every workflow is **inactive** until you enable it.

### Reporting

| # | File | What it does |
|---|------|--------------|
| 01 | `01-master-metering-builder.json` | Builds the monthly master metering spreadsheet from a template (Site A). Works out the number of weeks (4 or 5) and the template to use. |
| 15 | `15-master-metering-builder-site-b.json` | Builds the monthly master metering spreadsheet from a template (Site B). |
| 04 | `04-daily-operations-report.json` | Builds the daily operations report, runs an AI audit and asks for approval in Telegram. |
| 05 | `05-cleaning-report-sites-c-d.json` | Generates cleaning reports for Sites C and D from form submissions. |
| 08 | `08-routine-visit-report-sites-c-d.json` | Generates routine site visit reports as PDF through the Google Docs API. |
| 13 | `13-delivery-order-auto-generator.json` | Generates delivery orders automatically for Customer A. |
| 16 | `16-delivery-order-auto-generator-customer-b.json` | Generates delivery orders automatically for Customer B. |

### Data quality and AI audit

| # | File | What it does |
|---|------|--------------|
| 06 | `06-generator-audit.json` | Audits generator readings and fixes them automatically when the AI and the rule checks agree. |
| 11 | `11-metering-audit-site-a.json` | Multi-agent metering audit for Site A: a checker, a reviewer and a fixer, then a rule-based safety check. |
| 12 | `12-metering-audit-site-b.json` | The same audit for Site B. |

### OCR and utility bills

| # | File | What it does |
|---|------|--------------|
| 07 | `07-utility-bill-pdf-all-sites.json` | Merges bill documents (comparison sheet, calculation and supplier invoice) into one PDF per customer. |
| 09 | `09-utility-bill-report-all-sites.json` | Reads utility bills with Gemini OCR and fills a report sheet. Still in development. |
| 10 | `10-gauge-reading-ocr-site-b.json` | Reads gauge values from photos (OCR), checks them and sends the audit result to Telegram. |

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

### Using a workflow

1. In n8n, choose **Import from file** and select the JSON file.
2. Connect your own credentials (Google Drive, Docs and Sheets, Gemini, Telegram).
3. Replace every `YOUR_*` placeholder, such as the Apps Script URL, the secret, the spreadsheet and folder IDs, and the Telegram chat ID.
4. Run it once manually, then activate it.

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

## Repository structure

```text
telemetry-workflow-automation/
├── .github/workflows/ci.yml   # CI: runs the tests
├── n8n-workflows/             # 14 sanitized n8n workflows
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

- No real credentials, tokens, chat IDs, spreadsheet or folder IDs, deployment URLs, e-mail addresses or phone numbers are stored in this repository.
- Workflows are exported without credentials, run history or test data.
- Rotate any secret that was ever stored in a workflow or script before sharing it elsewhere.
- Re-create credentials in your own n8n instance after importing.

## License

See [LICENSE](LICENSE).
