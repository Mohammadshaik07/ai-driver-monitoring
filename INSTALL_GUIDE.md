# AI Driver Monitoring — Complete Installation Guide

Welcome! This guide explains how to install and run **AI Driver Monitoring** on a new PC (Windows 10/11 recommended; macOS/Linux steps also included).

---

## 1. Prerequisites

Install these two tools before starting:

1. **Python 3.10 or 3.11** (64-bit)
   - Download from https://www.python.org/downloads/ (check **"Add Python to PATH"** during install)
   - *Or* **Anaconda / Miniconda** (recommended on Windows): https://docs.conda.io/en/latest/miniconda.html
2. **Node.js 18+ (LTS)** (includes `npm`)
   - Download from https://nodejs.org/
3. **Webcam** (built-in laptop camera or USB webcam) for live monitoring.

---

## 2. Extract the Project

Extract `driver-monitoring-system.zip` to a simple path without spaces if possible, for example:
- Windows: `D:\driver-monitoring-system` (or `C:\driver-monitoring-system`)
- macOS / Linux: `~/driver-monitoring-system`

---

## 3. Install Backend Dependencies (Python)

Open a terminal / Command Prompt inside the extracted `driver-monitoring-system` folder.

### Option A: Using Conda (Recommended on Windows)
```cmd
conda create -n dms python=3.11 -y
conda activate dms
pip install -r backend\requirements.txt
```

### Option B: Using Python `venv`
**Windows (Command Prompt):**
```cmd
python -m venv venv
venv\Scripts\activate
pip install -r backend\requirements.txt
```

**macOS / Linux:**
```bash
python3 -m venv venv
source venv/bin/activate
pip install -r backend/requirements.txt
```

---

## 4. Install Frontend Dependencies (React + Vite)

In the terminal, go into the `frontend` folder and install npm packages:
```cmd
cd frontend
npm install
cd ..
```

---

## 5. Configure Environment & Email OTP (`.env`)

1. Copy `.env.example` to `.env`:
   - **Windows:**
     ```cmd
     copy .env.example .env
     ```
   - **macOS / Linux:**
     ```bash
     cp .env.example .env
     ```
2. **Configure Real Email OTP (Required for Registration, Login 2FA, and Forgot Password):**
   - **Easy way (Windows):** Double-click `setup_email_otp.bat` and enter:
     1. Your Gmail address
     2. A **16-character Google App Password** (generate at https://myaccount.google.com/apppasswords — requires Google **2-Step Verification** ON)
   - **Manual way:** Open `.env` in a text editor and set:
     ```env
     SMTP_HOST=smtp.gmail.com
     SMTP_PORT=587
     SMTP_USER=yourgmail@gmail.com
     SMTP_PASSWORD=your16charapppassword
     SMTP_FROM_EMAIL=yourgmail@gmail.com
     ```
   > **Security note:** Never share your `.env` file or commit it to GitHub.

---

## 6. Run the Application

### Option A: One-Click Launcher (Windows)
Double-click **`start.bat`** inside the project folder. (It opens both the backend and frontend servers.)

### Option B: Manual Start (Any OS)
Open **two terminal windows** in the project root folder:

**Terminal 1 — Backend (FastAPI on port 8000):**
```cmd
set PYTHONPATH=backend
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```
*(macOS/Linux: `PYTHONPATH=backend python3 -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000`)*

**Terminal 2 — Frontend (React + Vite on port 5173):**
```cmd
cd frontend
npm run dev
```

*(Whenever you edit `.env`, close and restart the Backend terminal so it reloads the new values.)*

---

## 7. Open in Browser & Default Demo Accounts

Open **`http://localhost:5173`** in Chrome or Edge.

On first startup, the database (`dms.db`) is created automatically with two demo accounts (no OTP required for `.local` demo accounts):
- **Driver Demo:** `driver@dms.local` / `Driver@123`
- **Admin Demo:** `admin@dms.local` / `Admin@123`

For real email addresses (`@gmail.com`, etc.):
- **Register:** Sends a 6-digit OTP to your email to verify & activate the account.
- **Sign In:** Sends a 6-digit OTP for Two-Step Email Verification.
- **Forgot Password:** Sends a 6-digit OTP to verify identity, set a new password, and access the account.

---

## 8. Common Troubleshooting

| Issue | Fix |
|---|---|
| `Email delivery is not configured yet` (HTTP 503) | Fill in `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM_EMAIL` in `.env` and restart the Backend server. |
| Gmail SMTP Authentication Failed | Make sure you are using a **16-character Google App Password**, not your regular Gmail password. |
| `python` or `npm` not recognized | Install Python / Node.js and make sure **Add to PATH** is checked, then reopen Command Prompt. |
| Camera not opening | Allow camera permissions in your browser and ensure no other app (Zoom/Teams) is using the webcam. |
| Port 8000 or 5173 already in use | Close older backend/frontend terminal windows and restart. |
