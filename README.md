# GymDesk — Private Multi-Owner Gym Register & WhatsApp Reminders

GymDesk is a private, mobile-friendly, installable PWA for gym owners to replace manual register books. New owners must verify their email via OTP and be approved by the **Super Admin** (you) before accessing the app.

## Tech Stack
- **Frontend:** React + Vite + Tailwind CSS (PWA)
- **Backend:** Node.js + Express + `helmet` + `express-rate-limit` + `bcryptjs` + `nodemailer` + `node-cron`
- **Database:** SQLite (`better-sqlite3`, stored in `server/data/gymdesk.db`)

---

## Step-by-Step Setup on a Windows Laptop

### 1. Prerequisites
- Install **Node.js (v20 or v22 LTS)** from https://nodejs.org/

### 2. Install Dependencies
Open **PowerShell** in the `GYM` folder:
```powershell
cd server
npm install
cd ..\client
npm install
```

### 3. Configure `server/.env`
Edit [server/.env](file:///c:/Users/hp/OneDrive/Desktop/GYM/server/.env):

#### A. Super Admin Account (You)
```env
SUPER_ADMIN_EMAIL=your-email@gmail.com
SUPER_ADMIN_PASSWORD=YourStrongPassword123
APP_BASE_URL=http://localhost:5000
JWT_SECRET=change-this-to-a-long-random-secret
```

#### B. SMTP Email (Gmail with App Password)
1. Enable **2-Step Verification** on your Google Account (https://myaccount.google.com/security).
2. Search for **App Passwords** in your Google Account, create one named `GymDesk`, and copy the 16-character password.
3. Add it to `server/.env`:
   ```env
   SMTP_HOST=smtp.gmail.com
   SMTP_PORT=587
   SMTP_SECURE=false
   SMTP_USER=your-email@gmail.com
   SMTP_PASS=your-16-char-app-password
   FROM_EMAIL=GymDesk <your-email@gmail.com>
   ```
   *(If `SMTP_USER`/`SMTP_PASS` are left blank in local dev, emails & OTPs are printed to the server terminal so you can still test.)*

#### C. WhatsApp Business Cloud API (Optional — for Automatic Sending)
1. Create a Meta Developer app at https://developers.facebook.com/ → **Business** → add **WhatsApp**.
2. Copy your **Phone Number ID** and **Access Token** into `server/.env`:
   ```env
   WHATSAPP_API_TOKEN=your_meta_cloud_api_token
   WHATSAPP_PHONE_NUMBER_ID=your_phone_number_id
   WHATSAPP_API_VERSION=v21.0
   ```
   *(Or leave blank and use the built-in **Click-to-Send (`wa.me`)** mode in Settings.)*

### 4. Build & Run
```powershell
cd client
npm run build
cd ..\server
npm start
```
Open **http://localhost:5000** in Chrome or Edge.

---

## Seeded Test Accounts
- **Super Admin:** `superadmin@gymdesk.local` / `SuperAdmin@123` (or whatever you set in `server/.env`)
- **Sample Approved Owner:** `owner@ironpulse.in` / `Owner@123` (seeded with 5 sample members)

---

## Running Tests
```powershell
cd server
npm test
```
Tests verify:
- **(a)** 10-digit phone validation rejects invalid numbers (registration & members)
- **(b)** Pending users cannot log in
- **(c)** Login fails without the correct 6-digit email OTP
- **(d)** OTP 5-minute expiry and 3-attempt limit (15-minute lock)
- **(e)** Super Admin approval sends the `"you are now registered"` email
- **(f)** Multi-owner data isolation & Super Admin blocked from member data
- **(g)** Date calculations & reminder job (combined owner message, and **no** message to owner when nobody is expiring)
