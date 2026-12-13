# 🚀 Enterprise Telemetry Automation &amp; AWS EC2 Cloud Infrastructure

`⚙️ n8n Workflows` `📜 Google Apps Script` `🐍 Python FastAPI` `☁️ AWS EC2 (ap-southeast-3)` `🐧 Ubuntu 26.04.1 LTS` `🌐 NGINX`

Production-tested, enterprise-grade workflow automation for **industrial transmitter telemetry ingestion**, **field maintenance report generation**, **large-scale anomaly detection**, **multimodal utility billing OCR**, and **automated multi-customer data retention pipelines**—paired with documented **AWS EC2 cloud server provisioning**, **Security Group perimeter configuration**, and **NGINX web server / reverse-proxy deployment**.

**Author:** Pramadhita Arfiamanda  
**Repository:** [pandamanaaja/telemetry-workflow-automation](https://www.google.com/url?sa=E&amp;q=https%3A%2F%2Fgithub.com%2Fpandamanaaja%2Ftelemetry-workflow-automation)  
**Cloud Lab Reference:** Cloud Engineer Bootcamp — Digital Skola (December 10, 2026)

---

## 🏗 System Architecture

```
flowchart TD
    subgraph Ingestion["1. Ingestion Layer"]
        A1["Google Forms: Status &amp; Photos"] --&gt;|Trigger onFormSubmit| B1["GAS Webhook Dispatcher"]
        A2["Daily Operations Data"] --&gt;|Scheduled Trigger| B2["GAS Batch Exporter"]
        A3["PLN Billing Invoices"] --&gt;|Multi-PDF Upload| B3["GAS Multi-Customer Router"]
    end

    subgraph Processing["2. Orchestration &amp; Vision (n8n Engine)"]
        B1 --&gt;|REST Webhook with Lock ID| C1["n8n Webhook Trigger"]
        C1 --&gt; C2["Anti-Limit Image Resizer"]
        C2 --&gt; C3{"Dual-Engine OCR"}
        C3 --&gt;|Primary| C4["Engine 2: Coordinate Cell Matrix"]
        C3 --&gt;|Fallback| C5["Engine 1: Token Heuristic Parser"]
        C4 --&gt; C6["Accuracy Scorer &amp; Metric Resolver"]
        C5 --&gt; C6
        B3 --&gt;|Gemini Vision OCR| C7["11-Field Billing Extractor"]
        C7 --&gt;|In-Process pdf-lib / CloudConvert| C8["Multi-Sheet Merged Executive Package"]
    end

    subgraph CloudInfra["3. Cloud Infrastructure &amp; Standalone Microservice (AWS EC2 / VPS)"]
        E0["Public Internet / Admin"] --&gt;|HTTP :80 &amp; SSH :22| E1["AWS Security Group (launch-wizard-1 / YOUR_SECURITY_GROUP_ID)"]
        E1 --&gt; E2["AWS EC2 t3.micro (Ubuntu 26.04.1 LTS / ap-southeast-3)"]
        E2 --&gt; E3["NGINX Web Server &amp; Reverse Proxy (LISTEN :80 / UFW inactive)"]
        C7 -.-&gt;|Direct REST API| S1["FastAPI Python Microservice (systemd / Docker)"]
        E3 -.-&gt;|Reverse Proxy / Host| S1
        S1 --&gt; S2["openpyxl Calculation Engine"]
        S2 --&gt; S3["LibreOffice Headless PDF Converter"]
        S3 --&gt; S4["pypdf Multi-Document Merger"]
    end

    subgraph Output["4. Storage &amp; Distribution Layer"]
        C6 --&gt;|Append/Update| D1[("Master Telemetry Sheets")]
        C1 --&gt;|Docs API batchUpdate| D2["Google Docs PDF Generator"]
        D2 --&gt;|PDF Blob| D3["Google Drive Archive"]
        B2 --&gt;|Values-Only Export| D4["Standalone XLSX Multi-Folder"]
        D1 --&gt;|Statistical Z-Score Scan| D5["In-Memory Retention &amp; Backup Engine"]
        C8 --&gt;|Customer Routing| D6["Dedicated Customer Drive Folders"]
        C8 --&gt;|Duplication| D7["Master All-PDFs Archive"]
        S4 -.-&gt;|Upload via Service Account| D6
    end

```

---

## 💎 Key Components &amp; Engineering Highlights

### 1\. 📡 Industrial Telemetry OCR Pipeline (`n8n-workflows/01-industrial-telemetry-ocr.json`)

* **Dual-Engine OCR with Dynamic Fallback**: Uses primary coordinate-based relative box mapping (`Static Cell Matrix`) for standardized telemetry display panels, and triggers fallback token scanning if the primary score falls below 88% or confidence is low.
* **Domain-Specific Ambiguity Correction**: Context-aware character disambiguation (`O/Q/D → 0`, `I/l → 1`, `S → 5`, `B → 8`) inside numeric metric fields while preserving textual unit labels, plus physical bounds clamping (e.g., `DPA1` 0.3–1.2A, `DPA2` 3.5–5.0A, `FPA1–8` 7.0–10.8A).
* **Concurrency Guard &amp; Auto-Cleanup**: Batches image downloads (1–3 images per cycle) with adaptive sleep intervals and purges temporary raw images from Drive after sheet insertion.

### 2\. 📑 Dynamic Document &amp; PDF Report Generator (`n8n-workflows/02-site-visit-report-autocrat.json`)

* Replaces legacy Autocrat add-ons with a native **Google Docs API `batchUpdate`** engine.
* **Smart Adaptive Image Layout**: Dynamically resizes uploaded site documentation photos (`magnitude: PT`) to prevent clipped table cells in exported PDFs.

### 3\. ⚡ Multi-Customer PLN Billing Pipeline (`GAS v16.5`, `n8n v16 pdf-lib`, &amp; `Gemini OCR`)

* **PLN Auto Report Engine (`apps-script/02-report-generators/pln_auto_report_v16_engine.js`)**: Scans previous month meter stands across Google Sheets and Excel (`.xlsx`/`.xls`) files, enforces multi-tier meter chain continuity, prevents `onEdit` approval deadlocks, auto-cleans triggers under Google's 20-trigger quota, and places PNG technician signatures (`D36`, 102x65px).
* **Zero-Dependency Local `pdf-lib` Merger (`n8n-workflows/07-pln-finalize-pdf-local-pdflib.json`)**: Atomically merges up to 4 PDFs (`TN` portrait, `PERBANDINGAN` landscape, `CALCULATION`, and supplier invoice) with single-page slicing.
* **Sequential Gemini Multimodal OCR (`n8n-workflows/05-pln-gemini-ocr-sheet-builder.json`)**: Extracts 11 utility billing fields (`LWBP`, `WBP`, `kVArh`, tariff power, period, payable amount).

### 4\. 🐍 Standalone Python Backend Microservice (`standalone-backend/`)

* High-performance **Python FastAPI** microservice built for VPS or Docker deployments, executing `openpyxl` template synthesis, headless LibreOffice PDF conversions, and `pypdf` merges in **3–6 seconds** per report (eliminating Google Apps Script's 6-minute execution limit).
* Includes production `Dockerfile`, `docker-compose.yml`, `systemd` daemon unit (`systemd/pln-report.service`), and NGINX reverse-proxy configuration (`nginx/pln-api.conf`).

### 5\. 🔍 Data Processing, 3-AI Metering Audit &amp; Anomaly Scanner (`apps-script/`)

* **Tariff-Aware Master Metering Suite v19.0 &amp; 3-AI Bridge (`master_metering_suite.js` &amp; `10-master-metering-3ai-audit-autofix.json`)**: Combines PLN triplet reconciliation (`KWH = WBP + LWBP` within `&lt;= 0.02`, 18:00–22:00 WBP vs 22:00–18:00 LWBP) with a zero-token 180-column pre-processor (median, MAD, `[p5, p95]`) and an n8n 3-AI Agent pipeline (*Data Checker → Supervisor QA Gatekeeper → Anchor-Preserving Data Fixer → Deterministic Code Guardrail*).
* **Master Response MET Suite v8.5 (`master_response_met_suite.js`)**: Audits 168 telemetry columns with Zero-Touch Metadata Protection (`Timestamp`, `Nama Teknisi`, `Jam Metering`), Zero-Variance Protection, PLN electrical standard validation (`cos φ ≥ 0.85`, `50 Hz ± 1`, 220V/380V), and 1-click archive tab creation.
* **Statistical Outlier Detection (`anomaly_detection.js`) &amp; In-Memory Backup Engine (`fast_backup_engine.js`)**: Rolling window (`N = 3`) Z-Score (`μ ± 2.5σ`, `Δ ≥ 2.0`) and batch `clearContent()` \+ `setValues()` archiving.

### 6\. 📊 High-Speed Multi-Template Excel Backup Engine (`n8n-workflows/08-telemetry-excel-multitemplate-backup.json`)

* Dispatches display-value JSON payloads in `&lt;0.3s` (`responseMode: onReceived`) to avoid 360s Apps Script timeouts on 30MB+ workbooks, routing `DAILY` (28 cols), `WEEKLY` (18 cols), and `MONTHLY` (`4W` 12 cols / `5W` 14 cols) to isolated Drive templates with parallel dual-drive upload.

### 7\. 📅 Bi-Monthly Attendance &amp; Technician Roster Engine (`n8n-workflows/09-attendance-and-schedule-report-automation.json`)

* Dynamically reads the active month/year from `Rumus Warna` (`B1`) and `Draft Jadwal` (`C2:C3`), generating Period 1 (`1–15`), Period 2 (`16–28/29/30/31`), and standalone work schedule workbooks while protecting master templates via `technician_schedule_matrix.js`.

### 8\. ☁️ AWS EC2 Cloud Provisioning &amp; NGINX Web Server Layer

* **Regional Compute &amp; VPC Topology**: Provisioned an **AWS EC2 `t3.micro`** instance running **Ubuntu Server 26.04.1 LTS** (Free Tier Eligible) in **Asia Pacific (Jakarta)** (`ap-southeast-3`) inside `YOUR_VPC_ID` / `YOUR_SUBNET_ID` with Auto-assign Public IP enabled.
* **Perimeter Security Group &amp; Firewall Clarity**: Configured `launch-wizard-1` (`YOUR_SECURITY_GROUP_ID`) to allow **TCP Port 22 (SSH)** and **TCP Port 80 (HTTP)** from `0.0.0.0/0`. Verified host-level UFW is `inactive` (`sudo ufw status`), keeping ingress filtering centralized in the AWS Security Group (with production hardening recommending restricted SSH source IPs).
* **NGINX Deployment &amp; Socket Verification**: Accessed via **EC2 Instance Connect** (`ubuntu@YOUR_PRIVATE_HOSTNAME:~$`), installed NGINX via `apt`, enabled boot persistence (`sudo systemctl enable --now nginx`), and verified dual-stack listening on `0.0.0.0:80` and `[::]:80` (`sudo ss -tulnp | grep :80`).

---

## 📦 Live n8n Workflow Exports (`n8n-workflows/live-export/`)

Sanitized exports of 15 production workflows. Credentials, tokens, chat IDs, document IDs and deployment URLs are replaced with placeholders (`YOUR_...`), and all workflows are exported as **inactive**. Site and customer codes are generalized (Site A–D, Customer A/B). After importing, re-attach your own credentials and replace the placeholders.

| # | File | Purpose |
|---|------|---------|
| 11 | `11-master-metering-builder-site-a.json` | Builds the master metering spreadsheet for Site A |
| 12 | `12-excel-metering-backup-site-a.json` | Excel metering backup for Site A |
| 13 | `13-master-metering-builder-site-b.json` | Builds the master metering spreadsheet for Site B |
| 14 | `14-daily-operations-report-site-a.json` | Daily operations report with AI audit and Telegram approval |
| 15 | `15-cleaning-report-sites-c-d.json` | Cleaning report generator for Sites C and D |
| 16 | `16-generator-audit-site-a.json` | Generator data audit with AI auto-fix |
| 17 | `17-utility-bill-pdf-all-sites.json` | Utility bill PDF finalization for all sites |
| 18 | `18-routine-visit-report-sites-c-d.json` | Routine site visit report for Sites C and D |
| 19 | `19-utility-bill-report-all-sites.json` | Utility bill report for all sites (in development) |
| 20 | `20-pressure-gauge-ocr-site-b.json` | Gauge reading OCR and audit for Site B |
| 21 | `21-metering-audit-site-a.json` | Multi-agent metering audit for Site A |
| 22 | `22-metering-audit-site-b.json` | Multi-agent metering audit for Site B |
| 23 | `23-excel-metering-backup-site-b.json` | Excel metering backup for Site B |
| 24 | `24-delivery-order-auto-generator-a.json` | Delivery order auto-generation for Customer A |
| 25 | `25-delivery-order-auto-generator-b.json` | Delivery order auto-generation for Customer B |

## ☁️ AWS EC2 Infrastructure Specifications

### 1\. Compute &amp; Network Configuration

| Component                  | Configuration Details                            |
| -------------------------- | ------------------------------------------------ |
| **Cloud Provider**         | Amazon Web Services (AWS)                        |
| **Region**                 | Asia Pacific (Jakarta) — `ap-southeast-3`        |
| **Instance Type**          | `t3.micro`                                       |
| **Operating System (AMI)** | Ubuntu Server 26.04.1 LTS (Free Tier Eligible)   |
| **VPC ID**                 | `YOUR_VPC_ID`                                    |
| **Subnet ID**              | `YOUR_SUBNET_ID`                                 |
| **Private IPv4**           | `YOUR_PRIVATE_IP`                                |
| **Public IPv4**            | `YOUR_PUBLIC_IP` (Auto-assign Public IP: Enable) |
| **Security Group**         | `launch-wizard-1` (`YOUR_SECURITY_GROUP_ID`)     |

### 2\. Security Group Inbound Rules

| Port   | Protocol   | Source      | Purpose                                                    |
| ------ | ---------- | ----------- | ---------------------------------------------------------- |
| **22** | TCP (SSH)  | `0.0.0.0/0` | Remote administration via EC2 Instance Connect             |
| **80** | TCP (HTTP) | `0.0.0.0/0` | Public HTTP access to the NGINX web server / reverse proxy |

---

## 📁 Repository Structure

```
telemetry-workflow-automation/
├── .github/workflows/ci.yml                   # Automated GitHub Actions test runner
├── n8n-workflows/                             # Production n8n automation workflows (01–10)
├── apps-script/                               # Google Apps Script enterprise modules
│   ├── 01-master-metering/                    # Master metering, anomaly detection, &amp; Excel backup
│   ├── 02-report-generators/                  # PLN auto report engines &amp; PDF/XLSX exporters
│   ├── 03-data-deduplication/                 # Composite-key deduplication &amp; normalization
│   ├── 04-schedule-operations/                # Roster matrix &amp; dual-report attendance engine
│   ├── 05-gmail-automation/                   # Multi-criteria email routing engine
│   ├── 06-form-webhooks/                      # Form submission dispatchers
│   └── 07-drive-maintenance/                  # Server-side image cleanup
├── standalone-backend/                        # Standalone Python FastAPI microservice (VPS / Docker)
│   ├── Dockerfile &amp; docker-compose.yml        # Containerized LibreOffice + FastAPI runtime
│   ├── main.py &amp; report_engine.py             # REST endpoint, openpyxl, &amp; pypdf pipeline
│   ├── nginx/pln-api.conf                     # NGINX reverse-proxy configuration
│   └── systemd/pln-report.service             # Linux systemd background daemon service
├── src/                                       # Core algorithm modules for Node.js test runner
├── tests/                                     # Automated test suites (node --test)
├── package.json                               # Node.js test suite configuration
└── README.md                                  # Architecture &amp; implementation guide

```

---

## 🛠 Getting Started

### 1\. Deploying n8n Workflows &amp; Google Apps Script

1. Import the desired JSON workflow from `n8n-workflows/` in your **n8n** console, configure OAuth2 credentials (Google Drive, Docs, Sheets, Gemini API), and replace `YOUR_*` placeholders (`YOUR_OCR_SPACE_API_KEY`, `YOUR_TELEMETRY_SPREADSHEET_ID`, `YOUR_PLN_MASTER_SPREADSHEET_ID`, webhook secrets).
2. In your target Google Spreadsheet (**Extensions → Apps Script**), deploy `master_response_met_suite.js` (or `master_metering_suite.js`) and `pln_auto_report_v16_engine.js` without mixing legacy standalone modules, then update `SOURCE_ID`, `TARGET_ID`, `MASTER_ID`, and `ALL_PDFS_FOLDER_ID`.

### 2\. Provisioning &amp; Verifying AWS EC2 + NGINX (Web Server / Reverse Proxy)

1. Launch an **AWS EC2 `t3.micro`** instance (Ubuntu Server 26.04.1 LTS) in `ap-southeast-3` with Security Group inbound rules for **TCP 22** and **TCP 80**.
2. Connect via **EC2 Instance Connect** (`ubuntu@YOUR_PRIVATE_HOSTNAME:~$`), then install and enable NGINX:

```
sudo apt update &amp;&amp; sudo apt install nginx -y
sudo systemctl enable --now nginx
sudo systemctl status nginx
sudo ss -tulnp | grep :80
sudo ufw status

```

### 3\. Running the Standalone Python Microservice (Optional)

```
cd standalone-backend

# Option A: Run via Docker
docker compose up -d --build

# Option B: Run locally on Linux VPS / EC2
python3 -m venv venv
source venv/bin/activate
pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000

```

---

## 🧪 Verification &amp; Automated Testing

### 1\. Telemetry &amp; Workflow CI Tests

```
npm test

```

Validates rolling Z-score anomaly bounds, OCR character-level heuristic disambiguation, schedule matrix transposition, and JSON schema/node integrity across all n8n workflows.

### 2\. AWS EC2 &amp; NGINX Verification Results

| Check                | Command / Endpoint            | Observed Result                                                         |
| -------------------- | ----------------------------- | ----------------------------------------------------------------------- |
| **Systemd Service**  | `sudo systemctl status nginx` | `nginx.service` is `enabled` and `active (running)`                     |
| **Socket Binding**   | \`sudo ss -tulnp \\           | grep :80\`                                                              |
| **Host Firewall**    | `sudo ufw status`             | `Status: inactive` (ingress governed by AWS Security Group)             |
| **Public HTTP Test** | `http://YOUR_PUBLIC_IP`       | Browser rendered: `NGINX Cloud Server - Tugas Network Basics Berhasil!` |

---

## 🔒 Security &amp; Data Sanitization

All company-specific identifiers, internal server domains, OAuth credentials, API keys, customer/employee data, AWS resource IDs (VPC, Subnet, Security Group), private hostnames, and IPv4 addresses have been sanitized with generic placeholders (`YOUR_*`) for safe public portfolio demonstration.
