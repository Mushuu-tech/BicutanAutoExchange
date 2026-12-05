# Bicutan Auto Exchange — Carwash and Detailing Website

A complete, working business website with an **Instant Vehicle Price Estimator**, **Full Official Price Matrix**, **Online Appointment Booking System**, **Live Booking Status Tracker**, and a PIN-protected **Staff Booking & Queue Portal**.

## How to Run Locally

### Option 1: Double-Click Launcher (Windows)
Double-click `start-website.bat` — this starts the live booking server and opens `http://localhost:3000` in your browser.

### Option 2: Command Line
```bash
node server.js
```
Then open:
- **Customer Website**: `http://localhost:3000`
- **Customer QR Feedback Page**: `http://localhost:3000/feedback`
- **Dedicated Owner & Staff Admin Portal**: `http://localhost:3000/admin` *(Set `OWNER_PIN` and `STAFF_PIN` in your hosting environment variables)*

*(You can also open `public/index.html` directly without a server — it automatically falls back to browser `localStorage`.)*

## How to Customize Shop Details & Prices
1. **Phone, Address, Hours, Facebook & Staff PIN**: Edit `public/js/config.js`.
2. **Service Prices & Packages**: Edit `public/js/pricing-data.js`.
3. **Saved Bookings Database**: Stored automatically in `data/bookings.json` when running `server.js`.

## Ready to Deploy Online
- **Render / Railway / Fly.io**: Deploy this repo directly with start command `node server.js` (gives you the full live booking database).
- **Netlify / Vercel / GitHub Pages**: Publish the `public/` folder for an instant static site (with Messenger/Viber copy-to-send booking receipts).
