# Bicutan Auto Exchange — Carwash and Detailing

Complete, zero-dependency Node.js web application for **Bicutan Auto Exchange — Carwash and Detailing** (SM City Bicutan Bldg. A, Parañaque).

---

## Included Features

### Customer Website (`/`)
- **Instant Vehicle Price Estimator & Official Rate Matrix**: Cars (`Small` to `Van`) with visual vehicle references, Motorcycles (`350cc Below` & `400cc Above`), Express Care, Detailing Packages, Ceramic Coating, and Labor Rates.
- **Smart Bundle Logic**: Auto-detects included services and upgrades `Exterior + Interior Detailing` into the discounted `Full Detailing Package`.
- **Online Appointment Booking**:
  - Supports **In-Shop Bay** and **Home Service** (`Standard Wash` with water/power & `Waterless Car Wash` for condos/no water or outlet).
  - Real-time slot availability (`Max / Slot` bay capacity configurable by Owner).
- **Live Booking Status Tracker**: Customers check real-time status (`Pending` → `Confirmed` → `In Bay` → `Ready` → `Completed`) using their reference code or phone number.
- **Before & After Gallery + Customer Reviews**: Dynamically synced with the Owner Portal.
- **QR Customer Feedback Page (`/feedback`)**: Star ratings, service tags, In-Shop vs Home Service tag, and printable counter QR standee.

### Owner & Admin Management Portal (`/admin`)
- **Strict Role-Based Access**:
  - **Owner (`OWNER_PIN`)**: Full access — Live Pricing Editor, Analytics & Reports, **Dashboard Admin Account Management**, **Bay Crew Roster & Daily/Weekly Salary Payroll**, Gallery Photo Manager, SMS Settings, and Database Backup/Restore.
  - **Dashboard Admins (Owner-Set Personal Login Codes)**: Manage bookings, Walk-In Entry, Cash/GCash payments, Bay Crew assignments, SMS Pickup Pings, and Printable Receipts — **blocked** from Crew Payroll, Pricing Editor, Admin Accounts, and Deleting Bookings.
  - **Bay Crew**: Tracked for daily/weekly salary payouts and assigned per vehicle via dropdown — **no dashboard login access**.
- **Cash & GCash Payment Tracking + Printable Receipts**: 1-click `Mark Paid`, price adjustment, and thermal/A4 printable Customer Receipt & Job Order.
- **Live Business Analytics**: Interactive zero-dependency SVG charts (Daily Revenue Trend, Cash vs GCash Split, Top Services, Vehicle Size & Home Service Mix, Status Pipeline) + CSV Export & Print Report.
- **Live New-Booking Alerts**: Background auto-refresh with chime notification, unread sidebar badge, and top alert banner.
- **SMS Ready-for-Pickup Notifications**: Works out of the box via counter phone SMS app, or fully automated with a Semaphore PH API key.
- **Owner Backup & Launch Tools**: 1-click Full JSON Backup Download, Backup Restore, and **Clear Demo Data (Start Fresh)** button.

---

## 1. Running Locally (Shop PC / Laptop)

Requires **Node.js 18+** (zero `npm install` packages needed).

- **Windows Double-Click**: Double-click `start-website.bat` to start the server and open `http://localhost:3000`.
- **Command Line**:
  ```bash
  node server.js
  ```
- **Local URLs**:
  - Customer Website: `http://localhost:3000`
  - QR Feedback Page: `http://localhost:3000/feedback`
  - Owner & Admin Portal: `http://localhost:3000/admin`

---

## 2. Client Cloud Deployment Guide (Render + Supabase Free Tier)

> **Important for Client Handoff:** Create the Supabase and Render accounts using the **client's own dedicated shop Gmail account** so the business owns its database and hosting independently.

### Step A — Set Up Permanent Database on Supabase (Free)
1. Sign up at [supabase.com](https://supabase.com) using the client's dedicated shop Gmail and click **New Project** (Region: `Singapore`).
2. Open **SQL Editor → New Query**, paste the entire contents of [`supabase-schema.sql`](./supabase-schema.sql), and click **Run**.
   - This creates the private `public.bae_store` table (Row Level Security enabled) and the `bae-gallery` Storage bucket for uploaded photos.
3. Go to **Project Settings → API** and copy:
   - **Project URL** (`SUPABASE_URL`)
   - **`service_role` secret key** (`SUPABASE_SERVICE_ROLE_KEY`) — *never share this publicly or commit it to Git*.

### Step B — Deploy Web Service on Render (Free or Starter)
1. Sign up at [render.com](https://render.com) and click **New → Web Service**, then connect this GitHub repository.
2. Configure the service:
   - **Region**: Singapore
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
3. Open **Environment** and add these variables (see [`.env.example`](./.env.example)):
   | Variable | Recommended Value |
   | --- | --- |
   | `OWNER_PIN` | Your private 6-digit Owner Master PIN |
   | `SEED_SAMPLE_DATA` | `false` *(for a clean live shop; use `true` only for demos)* |
   | `SUPABASE_URL` | Your Supabase Project URL |
   | `SUPABASE_SERVICE_ROLE_KEY` | Your Supabase `service_role` secret key |
   | `SUPABASE_TABLE` | `bae_store` |
   | `SUPABASE_STORAGE_BUCKET` | `bae-gallery` |
4. Deploy! Once live, log in to `/admin` as **Owner** and verify the top-right status badge shows **`Supabase Cloud DB`**.

*(Note: If deploying on a paid Render Persistent Disk or VPS without Supabase, omit the Supabase variables and set `DATA_DIR=/var/data` instead.)*

---

## 3. First-Time Owner Setup Checklist

1. Log in to `/admin` using **Owner** and your `OWNER_PIN`.
2. Go to **Crew & Payroll**:
   - Add your real **Dashboard Admins** and assign each their personal login code.
   - Add your **Bay Crew** members with their Daily or Weekly salary rates.
3. Go to **Pricing & Rates** to confirm or adjust official service rates (changes sync live to the customer website).
4. Go to **SMS Alerts**:
   - Optionally connect a **Semaphore PH** API key for automatic Ready-for-Pickup texts.
   - If you previously tested in demo mode, click **Clear Demo Bookings & Start Fresh** before opening day.
5. Go to **Feedback QR Code** and print the counter standee for customers.

---

## 4. Customizing Shop Contact Info & Branding

- **Phone, Email, Address, Hours & Facebook Page**: Edit [`public/js/config.js`](./public/js/config.js) (and update the static fallback link in [`public/index.html`](./public/index.html) if needed).
- **Default Official Rate Card**: Edit [`public/js/pricing-data.js`](./public/js/pricing-data.js) or edit live inside **Owner Portal → Pricing & Rates**.
