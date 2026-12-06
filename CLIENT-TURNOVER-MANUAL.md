# Bicutan Auto Exchange — Carwash and Detailing
## Official System Turnover & User Manual (Plain-English Guide)

**Prepared for:** Bicutan Auto Exchange Management & Counter Team  
**Location:** Open Parking Space, SM City Bicutan Bldg. A, Parañaque  
**Operating Hours:** Open Daily, 8:00 AM – 6:00 PM  

---

## Welcome to Your New Shop System

This manual explains **everything your website and management portal can do** in simple, everyday terms — no technical background needed. You can share **Part 1, Part 2, and Part 3** with your counter Admins, and keep **Part 4 and the Account Handover Sheet** strictly for the Business Owner.

### What Your System Includes (3 Connected Pages)

| Page | Who Uses It | Web Address | What It Does |
| :--- | :--- | :--- | :--- |
| **1. Customer Website** | Your Customers | `https://<your-website-link>/` | Lets customers check prices, view real before-and-after results, book In-Shop or Home Service appointments, and track their vehicle status live. |
| **2. Customer Feedback Page** | Your Customers (via QR Code) | `https://<your-website-link>/feedback` | Lets finished customers rate your service (1–5 stars) and post reviews straight to your website. |
| **3. Owner & Admin Portal** | Owner & Counter Admins Only | `https://<your-website-link>/admin` | Your private digital front desk for managing bookings, walk-ins, Cash/GCash payments, bay crew assignments, receipts, analytics, pricing, photos, SMS alerts, and crew payroll. |

---

## Account & Credentials Handover Sheet (Owner Confidential)

> **Important:** Fill in the blanks below during handover and keep this page in a **safe, private place**. Never post your Owner PIN or cloud passwords publicly.

| Item | Account / Link / Credential | Who Should Know |
| :--- | :--- | :--- |
| **Live Customer Website Link** | `___________________________________________` | Public (share on Facebook, tarpaulins, flyers) |
| **Customer Feedback QR Link** | `___________________________________________/feedback` | Public (display as QR code at counter) |
| **Owner & Admin Portal Link** | `___________________________________________/admin` | Owner & Admins Only |
| **Owner Master PIN** | `_____________________` | **Owner Only** |
| **Dedicated Shop Gmail** | `___________________________________________` | **Owner Only** |
| **Website Hosting (Render)** | Sign in via Dedicated Shop Gmail | **Owner Only** |
| **Cloud Database (Supabase)** | Sign in via Dedicated Shop Gmail | **Owner Only** |
| **Source Code Vault (GitHub)** | `baexcarwashdetailingservices-ux` | **Owner Only** |
| **Facebook Page Connected** | Bicutan Auto Exchange Carwash and Detailing | Public |

---

## Part 1: What Your Customers Can Do on the Website

Your public website works on phones, tablets, and computers (with both **Dark Mode** and **Light Mode**).

### 1. Instant Price Estimator & Official Rate Card
- Customers choose their vehicle category first:
  - **Cars** — with clear visual car examples for every size: **Small Hatchback (S)**, **Medium Subcompact Sedan (M)**, **Large-A Subcompact SUV (L-A)**, **Large-B Compact SUV (L-B)**, **X Large Midsize SUV (XL)**, **2X Large Fullsized SUV / Pickup (2XL)**, and **Vans (10 Seaters Above)**.
  - **Motorcycles** — with visual bike guides for **350cc Below** and **400cc Above**.
- Customers can tap any services they want (Car Wash, Hand Wax, Glass Acid Rain Removal, Engine Wash, Exterior/Interior/Full Detailing, Ceramic Coating, Headlight Restoration, Paint Correction, Carpet Pull-Down, Back to Zero, or Labor Rates) and immediately see their exact estimated total.
- **Smart Bundle Protection (Automatic):**
  - The system allows **1 vehicle per booking** so totals stay accurate.
  - If a customer selects **both Exterior Detailing and Interior Detailing**, the system automatically upgrades them to the discounted **Full Detailing Package**.
  - Services already included inside a package are automatically marked **Included** so customers are never double-charged.

### 2. Online Appointment Booking (In-Shop & Home Service)
Customers can book directly on the website and choose between two service modes:
- **In-Shop Bay (SM City Bicutan Bldg. A):** Customer picks whether they will *Wait at Lounge* or *Drop-off & Pick up Later*.
- **Home Service (Parañaque, Bicutan, Taguig & nearby South Metro Manila):**
  - Customer enters their address, landmark, and parking type (House Garage, Condo Parking, Office, etc.).
  - Customer picks between **Standard Wash (Water & Power Available)** or **Waterless Car Wash (No Water/Power Needed — ideal for condos)**.
  - The form reminds customers that the transport fee depends on location and will be confirmed upon booking.
- **Smart Time Slot Protection:** Past time slots for today and slots that have already reached your bay limit are automatically blocked so your shop is never overbooked.
- Once booked, the customer immediately gets a unique **Booking Reference Code** (example: `BAE-2612-2001`).

### 3. Live Booking Status Tracker
- Customers can type their **Booking Reference Code** or **Mobile Number** into the **Track My Booking** section on the website to see their live progress (`Pending`, `Confirmed`, `In Bay`, `Ready`, or `Completed`) without needing to call repeatedly.

### 4. Real Shop Gallery & Verified Customer Reviews
- Displays your real **Before & After** transformations, **Fresh Out of Our Bays** photos, and live customer star ratings submitted through your counter QR code.

---

## Part 2: Who Can Log In & What They Can See (Security Rules)

Your Management Portal (`/admin`) uses a strict three-level structure to protect your business earnings and payroll privacy:

| Feature / Section | Owner (Master PIN) | Dashboard Admin (Personal Code) | Bay Crew (Carwash / Detailers) |
| :--- | :---: | :---: | :---: |
| **Log in to `/admin` Portal** | Yes | Yes | **No Login Access** |
| **View Overview & Live Bay Queue** | Yes | Yes | No |
| **Manage Bookings & Statuses** | Yes | Yes | No |
| **Add Walk-In Customers** | Yes | Yes | No |
| **Assign Bay Crew to Vehicles** | Yes | Yes | No |
| **Record Cash / GCash Payments & Adjust ₱** | Yes | Yes | No |
| **Print Customer Receipts & Send SMS Pings** | Yes | Yes | No |
| **View Business Analytics & Export CSV** | Yes | Yes | No |
| **View Customer Feedbacks & Print QR Standee** | Yes | Yes | No |
| **Delete Bookings or Customer Feedbacks** | **Yes** | No | No |
| **Manage Dashboard Admin Accounts & Codes** | **Yes** | No | No |
| **View & Manage Bay Crew Salaries / Payroll** | **Yes** | **Hidden / Blocked** | No |
| **Edit Official Service Prices** | **Yes** | View Only | No |
| **Upload / Delete Gallery Photos** | **Yes** | View Only | No |
| **Edit SMS Gateway & Database Backups** | **Yes** | View Only | No |

> **Why this setup works well:** Every booking automatically records **two names**: (1) which **Admin** handled the booking on the computer/tablet, and (2) which **Bay Crew** worker washed or detailed the vehicle. Bay Crew do not need accounts or passwords.

---

## Part 3: Daily Operations Guide (For Owner & Counter Admins)

### Signing In
1. Open `https://<your-website-link>/admin` on your counter tablet, laptop, or phone.
2. Choose **Owner** (for the business owner) or **Admin** (for counter staff).
3. Enter your **Owner PIN** or personal **Admin Login Code** and tap **Unlock Management Portal**.
   - *Security Note:* After multiple wrong PIN attempts, the login screen automatically locks temporarily to stop guessing.

### Top Bar Controls (Always Visible)
- **Storage Badge (Green):** Shows **`Supabase Cloud DB`** — this confirms all bookings and updates are being saved permanently to your online cloud storage.
- **Live Alerts: On / Muted:** The portal checks for new online bookings every 25 seconds. When a new online customer books, you will hear a chime, see a red number badge on **Bookings & Queue**, and see a top notification banner.
- **Sun/Moon Button:** Switch between Dark Mode and Light Mode.
- **Refresh:** Reload the latest bookings and stats immediately.
- **+ Add Walk-In:** Quick shortcut to record a walk-in customer.

### 1. Overview Tab
Your daily snapshot at a glance:
- **Top Numbers (KPIs):** Active Bay Queue count, Scheduled Today, Today's Paid Sales, Total Collected, and Average Customer Rating.
- **Sales Breakdown:** Paid Cash vs. Paid GCash vs. Unpaid Balance, plus In-Shop vs. Home Service count.
- **2 Quick Charts:** Payment Collection Split and 7-Day Revenue Trend.
- **Active Bay Queue Table:** Quickly assign Bay Crew, mark bookings paid, print receipts, change status, or send pickup SMS right from the home screen.

### 2. Bookings & Queue Tab (Main Daily Workspace)
Everything you need to manage appointments from arrival to release:
- **Search & Filters:** Find any booking by Customer Name, Reference Code, Plate Number, Phone, Date, Status, Service Mode (*In-Shop / Home Service / Waterless*), or Payment Status (*Paid Cash / Paid GCash / Unpaid*).
- **Assigning a Bay Crew Worker:** Click the **`Crew: Unassigned`** dropdown under the customer's vehicle and choose which detailer/washer is handling that car.
- **Updating Service Progress:** Change the status dropdown as the car moves through your shop:
  1. `Pending` — Newly booked online, waiting for confirmation.
  2. `Confirmed` — Slot approved / scheduled.
  3. `In Bay` — Vehicle is currently being washed or detailed.
  4. `Ready` — Work is finished! *(Changing a booking to **Ready** automatically triggers your Pickup SMS alert or opens the 1-tap SMS window.)*
  5. `Completed` — Vehicle has been released to the customer.
  6. `Cancelled` — Customer cancelled or rescheduled.
- **Adjusting Price (`Adjust ₱`):** Use this if you need to add a Home Service transport fee, extra muddy/heavy-stain fee, or a custom discount. You can also write a short reason note.
- **Recording Payment (`Mark Paid` / `Edit Pay`):**
  - Tap **Mark Paid**, choose **Cash** or **GCash**, and save.
  - The badge turns green (`✓ PAID • CASH` or `✓ PAID • GCASH`) and updates today's sales immediately.
- **Printing a Receipt (`Receipt`):** Tap **Receipt** beside `SMS Ping` to open a clean printable **Customer Receipt / Job Order** formatted for both standard A4 printers and 80mm thermal receipt printers.
- **Notifying the Customer (`SMS Ping`):** Opens the ready-for-pickup SMS popup with the customer's number and message already filled in.
- **Exporting to Excel (`Export CSV`):** Downloads a spreadsheet of your filtered bookings (including Assigned Crew and Managed By Admin) for accounting.

### 3. Walk-In Entry Tab
Use this whenever a customer drives straight into your bay or books through phone/Messenger:
1. Choose **In-Shop Bay** or **Home Service** (and Standard vs. Waterless if Home Service).
2. Enter customer name, phone, date, time slot, vehicle size, and plate/model.
3. Tick the services requested — use the **`− 0 +` panel counter** for multi-panel Paint Correction or Panel Buffing. *(Bundle discounts apply automatically!)*
4. Optionally select the **Assigned Bay Crew** and mark payment right away (**Unpaid**, **Paid — Cash**, or **Paid — GCash**).
5. Click **Save Walk-In Booking**.

### 4. Setting Bay Capacity (`Max / Slot`)
- Inside **Bookings & Queue**, the Owner can choose how many vehicles are allowed per time slot (**1 to 10 vehicles**). Once a time slot reaches that limit, online customers will see that slot marked **Full** and must pick another time.

---

## Part 4: Owner-Only Management Guides

The features below are protected so **only the Owner** can view or change them.

### 1. Crew & Payroll Tab (Admins + Bay Crew Salaries)
This tab has three clean sections:
- **Section A — Dashboard Admin Accounts:**
  - Click **+ Add Admin Account** to create a login for a trusted cashier or supervisor.
  - Set their **Name**, **Title/Role**, **Phone**, and a personal **Admin Login Code** (for example: `2044`).
  - You can see who is currently **`● Online Now`** and how many bookings each Admin has handled.
  - **Instant Access Revoke:** If an Admin resigns or forgets their code, click **Edit**, change their code or switch Status to **Inactive**, and click Save — their dashboard session is cut off **immediately**.
- **Section B — Bay Crew Roster (No Dashboard Login):**
  - Click **+ Add Crew Member** to add your washers and detailers.
  - Choose whether they are paid **Per Day (Daily Rate)** or **Per Week (Weekly Rate)** and enter their rate in Pesos.
  - The table tracks how many vehicles each crew member was assigned to, plus their total paid and unpaid salary.
- **Section C — Recording & Tracking Crew Payouts:**
  - Click **`+ Pay`** beside any Bay Crew member to log a daily or weekly payout.
  - Enter days/weeks worked, optional **Bonus / Tips**, optional **Cash Advance / Deductions**, and mark whether it is **Paid (Cash / GCash)** or **Unpaid (Pending)**.
  - Filter payout records by **All**, **Daily Only**, **Weekly Only**, **Paid**, or **Unpaid** — or toggle an unpaid payout to Paid in one click once handed over.

### 2. Analytics & Reports Tab
Visual charts that automatically update from your real bookings:
- Filter by **All Time**, **Today**, **Last 7 Days**, or **Last 30 Days**.
- View **Daily Revenue Trend**, **Cash vs. GCash vs. Unpaid Split**, **Top-Earning Services** (switch between Revenue and Booking Count), **Vehicle Size & Home Service Mix**, and **Booking Status Pipeline**.
- Click **Print Report** for meetings or **Export CSV** for spreadsheets.

### 3. Pricing & Rates Tab
- Every official service rate on the customer website can be edited right here — no coding needed.
- Change any price, then click **Save All Price Changes** — the live customer website updates instantly.
- Click **Reset to Original Poster Prices** anytime if you want to revert to your original official price list.

### 4. Gallery & Photos Tab
- Keep your website fresh by uploading new real photos straight from your phone or computer:
  - **Before & After Transformations:** Upload a Before photo + After photo, add a title and category (*Exterior*, *Engine*, or *Interior & Wheels*), and click **Publish**.
  - **Fresh Out of Our Bays:** Upload a finished result photo with the car title and click **Publish**.
- Click **Delete** on any item to remove it from the public website.

### 5. Customer Feedbacks & Feedback QR Code Tabs
- **Customer Feedbacks:** Read all star ratings and comments from customers. Only the Owner can delete spam or inappropriate reviews.
- **Feedback QR Code:** Displays your shop's scannable QR code linked straight to `/feedback`.
  - Click **Fullscreen QR Display** to show it directly on a counter tablet.
  - Click **Print Counter QR Standee** to print a clean sign for your cashier counter or waiting lounge.

### 6. SMS Alerts & Shop Database Backup Tools
- **SMS Ready-for-Pickup Alerts:**
  - **Free Mode (Default — ₱0/month):** When you mark a booking **Ready** or click **SMS Ping**, a popup opens with a 1-tap button that launches your counter phone's normal SMS app with the customer's number and message already typed in.
  - **Automatic Cloud SMS (Optional — Semaphore PH):** If you ever buy SMS credits at [semaphore.co](https://semaphore.co), paste your Semaphore API Key and Sender Name here, check **Enable Automatic Cloud SMS Gateway**, and click **Save SMS Settings**. Your shop will then text customers automatically the second a car is marked **Ready**.
- **Shop Database Backup & Launch Tools (Bottom of SMS Alerts Tab):**
  - **Download Full Backup (.json):** Saves a complete backup file of your bookings, reviews, payroll, admin accounts, prices, and gallery onto your computer or phone. *(Good habit: download a copy once a week!)*
  - **Restore Backup (.json):** Reloads a previous backup file if you ever need to recover records.
  - **Clear Demo Bookings & Start Fresh:** Wipes sample/test bookings, reviews, and payout logs while keeping your real prices, gallery photos, Admin accounts, and Crew roster intact.

---

## Part 5: Owner's First-Day Launch Checklist

Before taking your first live customer, complete these 6 quick steps:

1. **Log in as Owner** at `https://<your-website-link>/admin` using your Owner Master PIN.
2. **Verify Cloud Storage:** Confirm the green badge at the top-right says **`Supabase Cloud DB`**.
3. **Add Your Team:** Go to **Crew & Payroll** → add your **Dashboard Admins** (give each their own secret login code) and add your **Bay Crew** (with their daily/weekly pay rates).
4. **Check Your Prices & Bay Limit:** Review **Pricing & Rates**, then set your preferred **Max / Slot** capacity inside **Bookings & Queue**.
5. **Print Your Counter QR Code:** Open **Feedback QR Code** → click **Print Counter QR Standee** and place it at your cashier desk.
6. **Do One Test Booking:** Open your public website on your phone, place one test booking, verify it appears in `/admin`, test the **Receipt** button, and then delete the test booking.

---

## Part 6: Understanding Your Cloud Setup & Maintenance (Plain English)

Your system runs on two reliable cloud services owned under your dedicated shop Gmail:

- **Render (Your Website Host — like renting the shop space online):** Keeps your website and Admin Portal accessible 24/7 from any phone or computer.
- **Supabase (Your Online Filing Cabinet):** Permanently stores all bookings, customer reviews, crew payroll, admin accounts, custom prices, and uploaded gallery photos so nothing is lost when the server restarts.

### Important Notes About Free Cloud Plans (₱0/month)
If you are staying on the free plans of Render and Supabase:
1. **Short Wake-Up Delay on Render Free:** If nobody visits your website for 15 minutes, Render temporarily puts the server to "sleep" to save power. The next visitor may wait **30–50 seconds** for the first page load, after which the site runs fast again.
   - *Optional Upgrade:* Upgrading Render to the **Starter Plan** (around \$7/month, ~₱400/month) eliminates the wake-up delay completely so the website loads instantly 24/7.
2. **Keeping Supabase Free Active:** Supabase Free pauses a database if there is **zero activity for 7 straight days**. Since your shop opens daily, simply opening `/admin` or receiving a booking at least once a week keeps it active forever!
3. **Optional Custom Domain:** Right now your link ends in `.onrender.com`. Whenever you are ready, you can purchase a custom domain (such as `bicutanautoexchange.com`, roughly ₱600–₱800/year) and connect it directly inside Render's **Settings → Custom Domains**.

### How to Change Your Owner Master PIN Anytime
1. Sign in to **Render** (`render.com`) using your Dedicated Shop Gmail.
2. Click your web service (`Bicutan Auto Exchange`).
3. Open **Environment** on the left menu.
4. Find **`OWNER_PIN`**, click Edit, type your new secret PIN, and click **Save Changes**.
5. Wait ~1 minute for Render to restart — your new Owner PIN is immediately active!

---

## Part 7: Quick Troubleshooting & FAQ

**Q: The website took ~30 seconds to open this morning. Is it broken?**  
**A:** No — that is normal on Render's Free plan when the site has had no visitors overnight. Once it wakes up, it loads fast for everyone.

**Q: One of our Admins forgot their login code, or an Admin resigned. What do I do?**  
**A:** Log in as **Owner** → open **Crew & Payroll** → under **Dashboard Admin Accounts**, click **Edit** beside their name. Either assign a new code or switch their Status to **Inactive** and save. Their access is revoked immediately.

**Q: Can our Bay Crew see other workers' salaries or our daily sales?**  
**A:** No. Bay Crew have zero login access to `/admin`. Even Counter Admins are completely blocked from seeing the **Crew & Payroll** tab.

**Q: A customer says their preferred time slot is unavailable, even though we have room.**  
**A:** Open **Bookings & Queue** as **Owner** and increase **Max / Slot** (for example from `3` to `4` vehicles per time slot), or enter them directly through **Walk-In Entry**.

**Q: A Home Service customer booked online — how do I add their transport fee to the total?**  
**A:** Find their booking in **Bookings & Queue**, click **`Adjust ₱`**, enter the updated total including the location transport fee, add a short note (e.g., *"Includes PHP 150 Home Service transport fee"*), and click Save.

**Q: How do I keep an offline copy of our shop records?**  
**A:** Log in as **Owner** → go to **SMS Alerts** → scroll to the bottom panel (**Shop Database Backup & Launch Tools**) → click **Download Full Backup (.json)**.

**Q: What if we want new features or design changes in the future?**  
**A:** Your developer remains added as a Collaborator on your private GitHub repository (`baexcarwashdetailingservices-ux`). Any future improvements can be updated safely without losing any of your saved bookings, reviews, or payroll records in Supabase.

---

*Thank you for choosing this custom-built digital operations system for **Bicutan Auto Exchange — Carwash and Detailing**!*
