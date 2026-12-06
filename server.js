/**
 * Bicutan Auto Exchange — Carwash & Detailing
 * Zero-Dependency Production Web Server, Booking API & QR Feedback API
 *
 * Run with: node server.js
 */
const http = require("http");
const https = require("https");
const crypto = require("crypto");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { URL } = require("url");

function stripEnvQuotes(val) {
  return String(val || "").trim().replace(/^["']+|["']+$/g, "").trim();
}

function normalizeSupabaseOrigin(rawUrl) {
  const cleaned = stripEnvQuotes(rawUrl);
  if (!cleaned) return "";
  try {
    return new URL(cleaned).origin;
  } catch {
    return cleaned.replace(/\/rest\/v1.*$/i, "").replace(/\/+$/, "");
  }
}

const PORT = Number(process.env.PORT) || 3000;
const OWNER_PIN = stripEnvQuotes(process.env.OWNER_PIN || "842906");
const SEED_SAMPLE_DATA = stripEnvQuotes(process.env.SEED_SAMPLE_DATA ?? "true").toLowerCase() !== "false";
const SUPABASE_URL = normalizeSupabaseOrigin(process.env.SUPABASE_URL);
const SUPABASE_SERVICE_ROLE_KEY = stripEnvQuotes(process.env.SUPABASE_SERVICE_ROLE_KEY);
const SUPABASE_TABLE = stripEnvQuotes(process.env.SUPABASE_TABLE || "bae_store")
  .replace(/^\/+|\/+$/g, "")
  .replace(/^public\./i, "") || "bae_store";
const SUPABASE_STORAGE_BUCKET = stripEnvQuotes(process.env.SUPABASE_STORAGE_BUCKET || "bae-gallery")
  .replace(/^\/+|\/+$/g, "") || "bae-gallery";
const SUPABASE_ENABLED = Boolean(SUPABASE_URL && SUPABASE_SERVICE_ROLE_KEY);
let supabaseConnected = false;
const supabaseSyncQueues = new Map();

const ACTIVE_SESSIONS = new Map(); // token -> { role, adminId, adminName, createdAt }
const LOGIN_ATTEMPTS = new Map(); // ip -> { count, blockedUntil }
const PUBLIC_DIR = path.join(__dirname, "public");
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, "data");
const BOOKINGS_FILE = path.join(DATA_DIR, "bookings.json");
const FEEDBACKS_FILE = path.join(DATA_DIR, "feedbacks.json");
const PRICING_FILE = path.join(DATA_DIR, "pricing.json");
const SMS_CONFIG_FILE = path.join(DATA_DIR, "sms-config.json");
const SHOP_SETTINGS_FILE = path.join(DATA_DIR, "shop-settings.json");
const STAFF_FILE = path.join(DATA_DIR, "staff.json");
const GALLERY_FILE = path.join(DATA_DIR, "gallery.json");
const UPLOADS_DIR = process.env.DATA_DIR
  ? path.join(DATA_DIR, "uploads")
  : path.join(PUBLIC_DIR, "assets", "gallery", "uploads");

const STORE_KEY_BY_FILE = new Map([
  [BOOKINGS_FILE, "bookings"],
  [FEEDBACKS_FILE, "feedbacks"],
  [PRICING_FILE, "pricing"],
  [SMS_CONFIG_FILE, "sms_config"],
  [SHOP_SETTINGS_FILE, "shop_settings"],
  [STAFF_FILE, "staff"],
  [GALLERY_FILE, "gallery"]
]);

const FILE_BY_STORE_KEY = {
  bookings: BOOKINGS_FILE,
  feedbacks: FEEDBACKS_FILE,
  pricing: PRICING_FILE,
  sms_config: SMS_CONFIG_FILE,
  shop_settings: SHOP_SETTINGS_FILE,
  staff: STAFF_FILE,
  gallery: GALLERY_FILE
};

function queueSupabaseOp(key, fn) {
  if (!SUPABASE_ENABLED || !key) return;
  const prev = supabaseSyncQueues.get(key) || Promise.resolve();
  const next = prev
    .catch(() => {})
    .then(fn)
    .catch((err) => {
      console.error(`[Supabase sync warning] key="${key}": ${err.message}`);
    });
  supabaseSyncQueues.set(key, next);
}

function syncFileToSupabase(filePath, data) {
  const key = STORE_KEY_BY_FILE.get(filePath);
  if (!SUPABASE_ENABLED || !key) return;
  queueSupabaseOp(key, async () => {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${encodeURIComponent(SUPABASE_TABLE)}?on_conflict=key`, {
      method: "POST",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "resolution=merge-duplicates,return=minimal"
      },
      body: JSON.stringify([{ key, data, updated_at: new Date().toISOString() }])
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${msg.slice(0, 160)}`);
    }
    supabaseConnected = true;
  });
}

function deleteFileFromSupabase(filePath) {
  const key = STORE_KEY_BY_FILE.get(filePath);
  if (!SUPABASE_ENABLED || !key) return;
  queueSupabaseOp(key, async () => {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/${encodeURIComponent(SUPABASE_TABLE)}?key=eq.${encodeURIComponent(key)}`,
      {
        method: "DELETE",
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
        }
      }
    );
    if (!res.ok) {
      const msg = await res.text().catch(() => "");
      throw new Error(`HTTP ${res.status} ${msg.slice(0, 160)}`);
    }
  });
}

async function hydrateFromSupabase() {
  if (!SUPABASE_ENABLED) return;
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  try {
    const res = await fetch(`${SUPABASE_URL}/rest/v1/${encodeURIComponent(SUPABASE_TABLE)}?select=key,data`, {
      method: "GET",
      headers: {
        apikey: SUPABASE_SERVICE_ROLE_KEY,
        Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
      }
    });
    if (!res.ok) {
      const msg = await res.text().catch(() => "");
      console.error(`[Supabase boot warning] Could not read "${SUPABASE_TABLE}" (HTTP ${res.status}): ${msg.slice(0, 180)}`);
      return;
    }
    const rows = await res.json();
    supabaseConnected = true;
    if (Array.isArray(rows)) {
      for (const row of rows) {
        const targetFile = FILE_BY_STORE_KEY[row && row.key];
        if (targetFile && row.data !== undefined && row.data !== null) {
          fs.writeFileSync(targetFile, JSON.stringify(row.data, null, 2), "utf8");
        }
      }
      console.log(`   Supabase Cloud DB: Connected (${rows.length} store keys hydrated)`);
    }
  } catch (err) {
    console.error(`[Supabase boot warning] Falling back to local JSON: ${err.message}`);
  }
}

const MIME_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "application/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function getLocalLanIp() {
  const interfaces = os.networkInterfaces();
  for (const name of Object.keys(interfaces)) {
    for (const iface of interfaces[name] || []) {
      if (iface.family === "IPv4" && !iface.internal) {
        return iface.address;
      }
    }
  }
  return null;
}

function ensureDataStore() {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(BOOKINGS_FILE)) {
    const isoDateOffset = (days) => {
      const d = new Date(Date.now() + days * 86400000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const today = isoDateOffset(0);
    const yesterday = isoDateOffset(-1);
    const twoDaysAgo = isoDateOffset(-2);
    const tomorrow = isoDateOffset(1);
    const nowIso = new Date().toISOString();

    const sampleBookings = [
      {
        id: "BAE-2612-2001",
        refCode: "BAE-2612-2001",
        customerName: "Miguel Soriano",
        customerPhone: "0917 512 4401",
        vehicleSizeId: "small",
        vehicleSizeLabel: "Small Hatchback (S)",
        vehicleModel: "Toyota Wigo • NCM 4812",
        date: today,
        timeSlot: "09:00 AM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Wait at Lounge",
        notes: "Customer waiting inside SM City Bicutan while cabin fogging finishes.",
        services: [
          { name: "Car Wash", category: "Express Service", detail: "Small Hatchback (S)", price: 150 },
          { name: "Back to Zero", category: "Sanitation", detail: "Small Hatchback (S)", price: 500 }
        ],
        estimatedTotal: 650,
        status: "In Bay",
        assignedCrew: "Jayson Mendoza",
        assignedCrewId: "STF-102",
        handledBy: "Elena Cruz",
        handledById: "ADM-101",
        paymentStatus: "Unpaid",
        paymentMethod: "",
        paidAt: null,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2002",
        refCode: "BAE-2612-2002",
        customerName: "Andrea Lim",
        customerPhone: "0918 774 3910",
        vehicleSizeId: "medium",
        vehicleSizeLabel: "Medium Subcompact Sedan (M)",
        vehicleModel: "Honda City • DAF 9023",
        date: today,
        timeSlot: "10:00 AM",
        serviceLocation: "Home Service",
        serviceAddress: "Azure Urban Resort Residences, West Service Rd, Bicutan, Parañaque",
        serviceLandmark: "Maui Tower Basement 2 Parking — no faucet or outlet",
        homeWashType: "Waterless Car Wash",
        visitType: "Home Service — Condo Parking",
        notes: "Includes PHP 150 condo waterless home service transport fee.",
        services: [
          { name: "Car Wash", category: "Express Service", detail: "Medium Subcompact Sedan (M)", price: 200 }
        ],
        estimatedTotal: 350,
        priceAdjusted: true,
        status: "Confirmed",
        paymentStatus: "Unpaid",
        paymentMethod: "",
        paidAt: null,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2003",
        refCode: "BAE-2612-2003",
        customerName: "Kenji Tanaka",
        customerPhone: "0917 889 1204",
        vehicleSizeId: "xlarge",
        vehicleSizeLabel: "X Large Midsize SUV (XL)",
        vehicleModel: "Toyota Fortuner • NGA 6618",
        date: today,
        timeSlot: "09:00 AM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Drop-off & Pick up Later",
        notes: "Heavy watermarks on front windshield and side mirrors.",
        services: [
          { name: "Hand Wax (Free Wash)", category: "Express Service", detail: "X Large Midsize SUV (XL)", price: 700 },
          { name: "Glass Acid Rain Removal", category: "Express Service", detail: "X Large Midsize SUV (XL)", price: 1000 }
        ],
        estimatedTotal: 1700,
        status: "Ready",
        assignedCrew: "Marco Reyes",
        assignedCrewId: "STF-101",
        handledBy: "Elena Cruz",
        handledById: "ADM-101",
        smsNotified: true,
        smsNotifiedAt: nowIso,
        paymentStatus: "Unpaid",
        paymentMethod: "",
        paidAt: null,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2004",
        refCode: "BAE-2612-2004",
        customerName: "Ramon Bautista",
        customerPhone: "0920 441 8832",
        vehicleSizeId: "xxlarge",
        vehicleSizeLabel: "2X Large Fullsized SUV / Pickup (2XL)",
        vehicleModel: "Ford Ranger • NEN 3340",
        date: today,
        timeSlot: "08:00 AM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Drop-off & Pick up Later",
        notes: "Added PHP 501 for heavy mud underchassis and truck bed tar removal.",
        services: [
          { name: "Full Detailing Package", category: "Detailing Package", detail: "LARGE Size Tier", price: 13999 }
        ],
        estimatedTotal: 14500,
        priceAdjusted: true,
        status: "In Bay",
        assignedCrew: "Marco Reyes",
        assignedCrewId: "STF-101",
        handledBy: "Owner / Admin",
        handledById: "owner",
        paymentStatus: "Paid",
        paymentMethod: "GCash",
        paidAt: nowIso,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2005",
        refCode: "BAE-2612-2005",
        customerName: "Jericho Navarro",
        customerPhone: "0995 301 7749",
        vehicleSizeId: "motorcycle",
        vehicleSizeLabel: "Motorcycle / Big Bike",
        vehicleModel: "Yamaha NMAX 155 • 482 XQK",
        date: today,
        timeSlot: "08:30 AM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Walk-In",
        notes: "Counter walk-in scooter wash with gloss wax.",
        services: [
          { name: "Motorcycle Wash (350cc Below) + Wax", category: "Motorcycle", detail: "350cc Below", price: 130 }
        ],
        estimatedTotal: 130,
        status: "Completed",
        assignedCrew: "Carlo Bautista",
        assignedCrewId: "STF-103",
        handledBy: "Elena Cruz",
        handledById: "ADM-101",
        paymentStatus: "Paid",
        paymentMethod: "Cash",
        paidAt: nowIso,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2006",
        refCode: "BAE-2612-2006",
        customerName: "Patricia Gomez",
        customerPhone: "0917 603 5521",
        vehicleSizeId: "largeB",
        vehicleSizeLabel: "Large - B Compact SUV (L-B)",
        vehicleModel: "Mitsubishi Xpander • NDO 5190",
        date: today,
        timeSlot: "02:00 PM",
        serviceLocation: "Home Service",
        serviceAddress: "14 Finland St., Better Living Subdivision, Brgy. Don Bosco, Parañaque",
        serviceLandmark: "Covered garage near Gate 3 with faucet & power outlet",
        homeWashType: "Standard (Water & Power)",
        visitType: "Home Service — House / Carport",
        notes: "Pet hair and coffee stain on second-row fabric seats. Transport fee to be confirmed.",
        services: [
          { name: "Interior Detailing", category: "Detailing Package", detail: "MEDIUM Size Tier", price: 4500 }
        ],
        estimatedTotal: 4500,
        status: "Pending",
        paymentStatus: "Unpaid",
        paymentMethod: "",
        paidAt: null,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2007",
        refCode: "BAE-2612-2007",
        customerName: "Derrick Chua",
        customerPhone: "0917 229 8810",
        vehicleSizeId: "motorcycle",
        vehicleSizeLabel: "Motorcycle / Big Bike",
        vehicleModel: "Kawasaki Ninja 400 • 918 MRL",
        date: twoDaysAgo,
        timeSlot: "09:00 AM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Wait at Lounge",
        notes: "Chain-safe wash and fairing gloss wax.",
        services: [
          { name: "Big Bike Wash (400cc Above) + Wax", category: "Motorcycle", detail: "400cc Above", price: 150 }
        ],
        estimatedTotal: 150,
        status: "Completed",
        assignedCrew: "Carlo Bautista",
        assignedCrewId: "STF-103",
        handledBy: "Paolo Diaz",
        handledById: "ADM-102",
        paymentStatus: "Paid",
        paymentMethod: "GCash",
        paidAt: nowIso,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2008",
        refCode: "BAE-2612-2008",
        customerName: "Camille Villanueva",
        customerPhone: "0919 845 6620",
        vehicleSizeId: "largeA",
        vehicleSizeLabel: "Large - A Subcompact SUV (L-A)",
        vehicleModel: "Honda HR-V • NFP 2045",
        date: yesterday,
        timeSlot: "11:00 AM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Drop-off & Pick up Later",
        notes: "Hood, front bumper, and left fender swirl correction + headlight clarity.",
        services: [
          { name: "Paint Correction (3 Panels)", category: "Per Panel", detail: "3 Panels × ₱500", price: 1500 },
          { name: "Headlight Restoration", category: "Express Service", detail: "Large - A Subcompact SUV (L-A)", price: 1200 }
        ],
        estimatedTotal: 2700,
        status: "Completed",
        assignedCrew: "Marco Reyes",
        assignedCrewId: "STF-101",
        handledBy: "Elena Cruz",
        handledById: "ADM-101",
        paymentStatus: "Paid",
        paymentMethod: "Cash",
        paidAt: nowIso,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2009",
        refCode: "BAE-2612-2009",
        customerName: "Eduardo Ramos",
        customerPhone: "0917 990 1473",
        vehicleSizeId: "van",
        vehicleSizeLabel: "Vans (10 Seaters Above) (VAN)",
        vehicleModel: "Toyota HiAce Grandia • NBV 7781",
        date: tomorrow,
        timeSlot: "08:30 AM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Drop-off & Pick up Later",
        notes: "Spilled milk odor in rear cabin — full carpet pull-down and drying requested.",
        services: [
          { name: "Carpet Pull-Down", category: "Detailing Package", detail: "LARGE Size Tier", price: 8550 },
          { name: "Engine Wash w/ Degreaser", category: "Express Service", detail: "Vans (10 Seaters Above) (VAN)", price: 1300 }
        ],
        estimatedTotal: 9850,
        status: "Confirmed",
        paymentStatus: "Unpaid",
        paymentMethod: "",
        paidAt: null,
        createdAt: nowIso
      },
      {
        id: "BAE-2612-2010",
        refCode: "BAE-2612-2010",
        customerName: "Lorenzo Aquino",
        customerPhone: "0927 418 5509",
        vehicleSizeId: "medium",
        vehicleSizeLabel: "Medium Subcompact Sedan (M)",
        vehicleModel: "Toyota Vios • NCA 1194",
        date: today,
        timeSlot: "04:00 PM",
        serviceLocation: "In-Shop",
        serviceAddress: "",
        serviceLandmark: "",
        homeWashType: "",
        visitType: "Wait at Lounge",
        notes: "Customer rescheduled to next weekend due to heavy rain.",
        services: [
          { name: "Seat Cover Removal Labor", category: "Labor", detail: "Medium Subcompact Sedan (M)", price: 150 },
          { name: "Seat Cover Install Labor", category: "Labor", detail: "Medium Subcompact Sedan (M)", price: 200 },
          { name: "Handwax Labor", category: "Labor", detail: "Medium Subcompact Sedan (M)", price: 150 }
        ],
        estimatedTotal: 500,
        status: "Cancelled",
        paymentStatus: "Unpaid",
        paymentMethod: "",
        paidAt: null,
        createdAt: nowIso
      }
    ];
    const initialBookings = SEED_SAMPLE_DATA ? sampleBookings : [];
    fs.writeFileSync(BOOKINGS_FILE, JSON.stringify(initialBookings, null, 2), "utf8");
    syncFileToSupabase(BOOKINGS_FILE, initialBookings);
  }

  if (!fs.existsSync(FEEDBACKS_FILE)) {
    const sampleFeedbacks = [
      {
        id: "FB-1001",
        customerName: "Paolo Mendoza",
        rating: 5,
        services: ["Full Detailing Package", "Back to Zero"],
        vehicleType: "Midsize SUV",
        comment: "My Fortuner came out spotless! The interior looks brand new again and the ceramic coating gloss is incredible. Totally worth it!",
        createdAt: new Date(Date.now() - 86400000 * 3).toISOString()
      },
      {
        id: "FB-1002",
        customerName: "Jennica Cruz",
        rating: 5,
        services: ["Hand Wax (Free Wash)", "Glass Acid Rain Removal"],
        vehicleType: "Subcompact Sedan",
        comment: "Removed every acid rain watermark on my Vios windshield. Friendly staff and fast, thorough work.",
        createdAt: new Date(Date.now() - 86400000 * 2).toISOString()
      },
      {
        id: "FB-1003",
        customerName: "Carlo Villanueva",
        rating: 5,
        services: ["Motorcycle Wash (350cc Below) + Wax"],
        vehicleType: "Motorcycle",
        comment: "Only ₱130 for a wash with wax on my NMAX! Very careful with the fairings and cleaned the underside thoroughly.",
        createdAt: new Date(Date.now() - 86400000).toISOString()
      }
    ];
    const initialFeedbacks = SEED_SAMPLE_DATA ? sampleFeedbacks : [];
    fs.writeFileSync(FEEDBACKS_FILE, JSON.stringify(initialFeedbacks, null, 2), "utf8");
    syncFileToSupabase(FEEDBACKS_FILE, initialFeedbacks);
  }
}

function readJsonArray(filePath) {
  ensureDataStore();
  try {
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeJsonArray(filePath, list) {
  ensureDataStore();
  fs.writeFileSync(filePath, JSON.stringify(list, null, 2), "utf8");
  syncFileToSupabase(filePath, list);
}

function computeFeedbackStats(list) {
  const count = list.length;
  const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
  let sum = 0;
  for (const item of list) {
    const r = Math.min(5, Math.max(1, Math.round(Number(item.rating) || 5)));
    breakdown[r] += 1;
    sum += r;
  }
  return {
    count,
    average: count ? Number((sum / count).toFixed(1)) : 0,
    breakdown
  };
}

function readStaffStore() {
  ensureDataStore();
  if (!fs.existsSync(STAFF_FILE)) {
    const isoDateOffset = (days) => {
      const d = new Date(Date.now() + days * 86400000);
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    };
    const today = isoDateOffset(0);
    const yesterday = isoDateOffset(-1);
    const nowIso = new Date().toISOString();

    const seed = {
      admins: [
        {
          id: "ADM-101",
          name: "Elena Cruz",
          title: "Counter Admin & Cashier",
          phone: "0917 903 5512",
          accessCode: "2044",
          status: "Active",
          createdAt: nowIso
        },
        {
          id: "ADM-102",
          name: "Paolo Diaz",
          title: "Operations Supervisor",
          phone: "0917 518 2209",
          accessCode: "2055",
          status: "Active",
          createdAt: nowIso
        }
      ],
      members: [
        {
          id: "STF-101",
          name: "Marco Reyes",
          role: "Lead Detailer",
          phone: "0917 440 8121",
          payType: "Per Week",
          rate: 4500,
          status: "Active",
          createdAt: nowIso
        },
        {
          id: "STF-102",
          name: "Jayson Mendoza",
          role: "Senior Carwash Technician",
          phone: "0918 612 3094",
          payType: "Per Day",
          rate: 650,
          status: "Active",
          createdAt: nowIso
        },
        {
          id: "STF-103",
          name: "Carlo Bautista",
          role: "Carwash & Moto Specialist",
          phone: "0995 218 7743",
          payType: "Per Day",
          rate: 600,
          status: "Active",
          createdAt: nowIso
        },
        {
          id: "STF-104",
          name: "Rico Santos",
          role: "Carwash & Home Service Crew",
          phone: "0926 301 4418",
          payType: "Per Day",
          rate: 600,
          status: "Active",
          createdAt: nowIso
        }
      ],
      payouts: [
        {
          id: "PAY-3001",
          staffId: "STF-101",
          staffName: "Marco Reyes",
          staffRole: "Lead Detailer",
          payType: "Per Week",
          rate: 4500,
          unitsWorked: 1,
          bonus: 500,
          deductions: 0,
          netPay: 5000,
          periodLabel: "Weekly Payroll (Full Week)",
          date: yesterday,
          paymentStatus: "Paid",
          paymentMethod: "GCash",
          notes: "Includes PHP 500 ceramic detailing bonus.",
          createdAt: nowIso
        },
        {
          id: "PAY-3002",
          staffId: "STF-102",
          staffName: "Jayson Mendoza",
          staffRole: "Senior Carwash Technician",
          payType: "Per Day",
          rate: 650,
          unitsWorked: 1,
          bonus: 100,
          deductions: 0,
          netPay: 750,
          periodLabel: `Daily Shift (${today})`,
          date: today,
          paymentStatus: "Paid",
          paymentMethod: "Cash",
          notes: "Full shift + Home Service assist incentive.",
          createdAt: nowIso
        },
        {
          id: "PAY-3003",
          staffId: "STF-103",
          staffName: "Carlo Bautista",
          staffRole: "Carwash & Moto Specialist",
          payType: "Per Day",
          rate: 600,
          unitsWorked: 1,
          bonus: 0,
          deductions: 200,
          netPay: 400,
          periodLabel: `Daily Shift (${today})`,
          date: today,
          paymentStatus: "Unpaid",
          paymentMethod: "",
          notes: "Less PHP 200 morning cash advance.",
          createdAt: nowIso
        }
      ]
    };
    const initialStaff = SEED_SAMPLE_DATA ? seed : { admins: [], members: [], payouts: [] };
    fs.writeFileSync(STAFF_FILE, JSON.stringify(initialStaff, null, 2), "utf8");
    syncFileToSupabase(STAFF_FILE, initialStaff);
    return initialStaff;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(STAFF_FILE, "utf8"));
    return {
      admins: Array.isArray(parsed.admins) ? parsed.admins : [],
      members: Array.isArray(parsed.members) ? parsed.members : [],
      payouts: Array.isArray(parsed.payouts) ? parsed.payouts : []
    };
  } catch {
    return { admins: [], members: [], payouts: [] };
  }
}

function writeStaffStore(store) {
  ensureDataStore();
  const payload = {
    admins: Array.isArray(store.admins) ? store.admins : [],
    members: Array.isArray(store.members) ? store.members : [],
    payouts: Array.isArray(store.payouts) ? store.payouts : []
  };
  fs.writeFileSync(STAFF_FILE, JSON.stringify(payload, null, 2), "utf8");
  syncFileToSupabase(STAFF_FILE, payload);
}

function readShopSettings() {
  ensureDataStore();
  const defaults = { maxBookingsPerSlot: 3 };
  if (!fs.existsSync(SHOP_SETTINGS_FILE)) return defaults;
  try {
    const parsed = JSON.parse(fs.readFileSync(SHOP_SETTINGS_FILE, "utf8"));
    const max = Math.min(10, Math.max(1, Math.round(Number(parsed.maxBookingsPerSlot) || 3)));
    return { maxBookingsPerSlot: max };
  } catch {
    return defaults;
  }
}

function writeShopSettings(settings) {
  ensureDataStore();
  const max = Math.min(10, Math.max(1, Math.round(Number(settings.maxBookingsPerSlot) || 3)));
  const clean = { maxBookingsPerSlot: max };
  fs.writeFileSync(SHOP_SETTINGS_FILE, JSON.stringify(clean, null, 2), "utf8");
  syncFileToSupabase(SHOP_SETTINGS_FILE, clean);
  return clean;
}

function readSmsConfig() {
  ensureDataStore();
  const defaults = {
    enabled: false,
    provider: "semaphore",
    apiKey: "",
    senderName: "BicutanAuto",
    autoSendOnReady: true,
    messageTemplate:
      "Hi {name}! Your vehicle ({vehicle}) is READY FOR PICKUP at Bicutan Auto Exchange (SM City Bicutan Bldg. A). Ref: {refCode}. Thank you!"
  };
  if (!fs.existsSync(SMS_CONFIG_FILE)) return defaults;
  try {
    const merged = { ...defaults, ...JSON.parse(fs.readFileSync(SMS_CONFIG_FILE, "utf8")) };
    merged.messageTemplate = String(merged.messageTemplate || defaults.messageTemplate)
      .replace(/\s*\|\s*Total:\s*\{total\}/gi, "")
      .replace(/\{total\}/g, "");
    return merged;
  } catch {
    return defaults;
  }
}

function writeSmsConfig(cfg) {
  ensureDataStore();
  fs.writeFileSync(SMS_CONFIG_FILE, JSON.stringify(cfg, null, 2), "utf8");
  syncFileToSupabase(SMS_CONFIG_FILE, cfg);
}

function normalizePhPhone(raw) {
  const digits = String(raw || "").replace(/\D/g, "");
  if (!digits) return "";
  if (digits.startsWith("09") && digits.length === 11) return "63" + digits.slice(1);
  if (digits.startsWith("9") && digits.length === 10) return "63" + digits;
  if (digits.startsWith("639") && digits.length === 12) return digits;
  return digits;
}

function formatSmsMessage(template, booking) {
  const vehicle = booking.vehicleModel
    ? `${booking.vehicleSizeLabel} - ${booking.vehicleModel}`
    : booking.vehicleSizeLabel || "your vehicle";
  const total = `PHP ${Number(booking.estimatedTotal || 0).toLocaleString("en-PH")}`;
  return String(template || "")
    .replace(/\{name\}/g, booking.customerName || "Valued Customer")
    .replace(/\{vehicle\}/g, vehicle)
    .replace(/\{refCode\}/g, booking.refCode || "")
    .replace(/\{total\}/g, total);
}

function sendViaSemaphore(apiKey, senderName, number, message) {
  return new Promise((resolve, reject) => {
    const params = new URLSearchParams({
      apikey: apiKey,
      number,
      message,
      ...(senderName ? { sendername: senderName } : {})
    });
    const postData = params.toString();
    const req = https.request(
      {
        hostname: "api.semaphore.co",
        path: "/api/v4/messages",
        method: "POST",
        headers: {
          "Content-Type": "application/x-www-form-urlencoded",
          "Content-Length": Buffer.byteLength(postData)
        },
        timeout: 10000
      },
      (res) => {
        let data = "";
        res.on("data", (c) => (data += c));
        res.on("end", () => {
          if (res.statusCode >= 200 && res.statusCode < 300) {
            resolve({ sent: true, provider: "semaphore", raw: data });
          } else {
            reject(new Error(`Semaphore HTTP ${res.statusCode}: ${data.slice(0, 180)}`));
          }
        });
      }
    );
    req.on("error", reject);
    req.on("timeout", () => {
      req.destroy(new Error("SMS gateway timeout"));
    });
    req.write(postData);
    req.end();
  });
}

function timingSafeEqualStr(a, b) {
  const bufA = Buffer.from(String(a || ""), "utf8");
  const bufB = Buffer.from(String(b || ""), "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function revokeAdminSessions(adminId) {
  if (!adminId) return;
  for (const [tok, sess] of ACTIVE_SESSIONS.entries()) {
    if (sess.adminId === adminId) ACTIVE_SESSIONS.delete(tok);
  }
}

function listActiveAdminSessions() {
  const now = Date.now();
  const list = [];
  for (const [tok, sess] of ACTIVE_SESSIONS.entries()) {
    if (now - sess.createdAt > 24 * 60 * 60 * 1000) {
      ACTIVE_SESSIONS.delete(tok);
      continue;
    }
    if (sess.role === "admin") {
      list.push({
        adminId: sess.adminId || "",
        adminName: sess.adminName || "Admin",
        adminTitle: sess.adminTitle || "Admin",
        loginAt: new Date(sess.createdAt).toISOString(),
        lastSeenAt: new Date(sess.lastSeenAt || sess.createdAt).toISOString()
      });
    }
  }
  return list;
}

function getSessionFromReq(req) {
  const auth = String(req.headers.authorization || "");
  const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
  if (!token) return null;
  const session = ACTIVE_SESSIONS.get(token);
  if (!session) return null;
  // 24-hour session expiry
  if (Date.now() - session.createdAt > 24 * 60 * 60 * 1000) {
    ACTIVE_SESSIONS.delete(token);
    return null;
  }
  session.lastSeenAt = Date.now();
  return session;
}

function requireAuth(req, res, requiredRole = "staff") {
  const session = getSessionFromReq(req);
  if (!session) {
    sendJson(res, 401, { error: "Unauthorized. Please sign in to the Admin Portal." });
    return null;
  }
  if (requiredRole === "owner" && session.role !== "owner") {
    sendJson(res, 403, { error: "Owner / Admin access required." });
    return null;
  }
  return session;
}

function sendJson(res, statusCode, data) {
  const payload = JSON.stringify(data);
  res.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store"
  });
  res.end(payload);
}

function getDefaultGalleryData() {
  return {
    beforeAfter: [
      { id: "ba-1", category: "exterior", badge: "Exterior", title: "Paint Correction & Mirror Hood Gloss", description: "Removed etched bird droppings and haze for crystal-clear sky reflection.", beforeSrc: "assets/gallery/hood-before.jpg", afterSrc: "assets/gallery/hood-after.jpg" },
      { id: "ba-2", category: "exterior", badge: "Exterior", title: "Asphalt & Lower-Panel Decontamination", description: "Safely dissolved stubborn road tar and mud splatter into deep gloss.", beforeSrc: "assets/gallery/asphalt-before.jpg", afterSrc: "assets/gallery/asphalt-after.jpg" },
      { id: "ba-3", category: "exterior", badge: "Ceramic", title: "Exterior Detailing & Gloss Polish", description: "Eliminated dullness and light scuffs along doors and quarter panels.", beforeSrc: "assets/gallery/sidebody-before.jpg", afterSrc: "assets/gallery/sidebody-after.jpg" },
      { id: "ba-4", category: "engine", badge: "Engine Bay", title: "Under-Hood Panel Deep Degreasing", description: "Stripped years of dark soot and oil stains back to factory silver.", beforeSrc: "assets/gallery/underhood-before.jpg", afterSrc: "assets/gallery/underhood-after.jpg" },
      { id: "ba-5", category: "interior-wheels", badge: "Wheels", title: "Wheel Well, Rim & Tire Detailing", description: "Flushed caked mud from fender arches, cleaned alloys, and dressed tires.", beforeSrc: "assets/gallery/wheelwell-before.jpg", afterSrc: "assets/gallery/wheelwell-after.jpg" },
      { id: "ba-6", category: "engine", badge: "Engine Bay", title: "Toyota VVT-i Engine Bay Detailing", description: "Full degreasing, safe rinse, and satin protective plastic dressing.", beforeSrc: "assets/gallery/vvti-before.jpg", afterSrc: "assets/gallery/vvti-after.jpg" },
      { id: "ba-7", category: "engine", badge: "Engine Bay", title: "Hyundai DOHC Engine Bay Wash", description: "Careful electrical-safe degreasing and showroom-ready bay finish.", beforeSrc: "assets/gallery/hyundai-before.jpg", afterSrc: "assets/gallery/hyundai-after.jpg" },
      { id: "ba-8", category: "engine", badge: "Engine Bay", title: "SUV DVVT Engine Bay Detailing", description: "Deep degrease removing heavy dust film with rich satin trim dressing.", beforeSrc: "assets/gallery/dvvt-before.jpg", afterSrc: "assets/gallery/dvvt-after.jpg" },
      { id: "ba-9", category: "engine", badge: "Bay Care", title: "Engine Wash w/ Degreaser", description: "Removed built-up dust and grease, finished with protective dressing.", beforeSrc: "assets/gallery/engine-before.jpg", afterSrc: "assets/gallery/engine-after.jpg" },
      { id: "ba-10", category: "interior-wheels", badge: "Interior", title: "Interior Detailing & Stain Extraction", description: "Deep fabric scrub lifting heavy grime and sweat stains from door panels.", beforeSrc: "assets/gallery/interior-before.jpg", afterSrc: "assets/gallery/interior-after.jpg" },
      { id: "ba-11", category: "exterior", badge: "Exterior", title: "Exterior Wash & Sap Removal", description: "Eliminated stubborn tree sap, droppings, and dull film to restore gloss.", beforeSrc: "assets/gallery/exterior-before.jpg", afterSrc: "assets/gallery/exterior-after.jpg" },
      { id: "ba-12", category: "interior-wheels", badge: "Motorcycle", title: "Motorcycle Wash + Gloss Wax", description: "Careful fairing wash, visor clarity, and high-gloss wax finish (350cc Below).", beforeSrc: "assets/gallery/moto-before.jpg", afterSrc: "assets/gallery/moto-after.jpg" }
    ],
    showcase: [
      { id: "sc-1", tag: "SM City Bicutan Bay", title: "Nissan 370Z Coupe", src: "assets/gallery/showcase-370z.jpg" },
      { id: "sc-2", tag: "Mirror-Depth Reflection", title: "Black Toyota Vios", src: "assets/gallery/showcase-vios.jpg" },
      { id: "sc-3", tag: "Open Parking • Bldg. A", title: "Mitsubishi Mirage G4", src: "assets/gallery/showcase-mirage.jpg" }
    ]
  };
}

function readGalleryData() {
  ensureDataStore();
  if (!fs.existsSync(GALLERY_FILE)) {
    const initial = getDefaultGalleryData();
    fs.writeFileSync(GALLERY_FILE, JSON.stringify(initial, null, 2), "utf8");
    return initial;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(GALLERY_FILE, "utf8"));
    return {
      beforeAfter: Array.isArray(parsed.beforeAfter) ? parsed.beforeAfter : [],
      showcase: Array.isArray(parsed.showcase) ? parsed.showcase : []
    };
  } catch {
    return getDefaultGalleryData();
  }
}

function writeGalleryData(data) {
  ensureDataStore();
  fs.writeFileSync(GALLERY_FILE, JSON.stringify(data, null, 2), "utf8");
  syncFileToSupabase(GALLERY_FILE, data);
}

async function saveBase64Image(dataUrl, prefix) {
  const match = String(dataUrl || "").match(/^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/i);
  if (!match) {
    throw new Error("Invalid image format. Please upload JPG, PNG, or WebP.");
  }
  const ext = match[1].toLowerCase() === "jpeg" ? "jpg" : match[1].toLowerCase();
  const buffer = Buffer.from(match[2], "base64");
  if (buffer.length > 8 * 1024 * 1024) {
    throw new Error("Image file is too large (max 8MB).");
  }
  const filename = `${prefix}-${Date.now()}-${Math.floor(1000 + Math.random() * 9000)}.${ext}`;

  if (SUPABASE_ENABLED && SUPABASE_STORAGE_BUCKET) {
    try {
      const contentType = ext === "jpg" ? "image/jpeg" : `image/${ext}`;
      const uploadRes = await fetch(
        `${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(SUPABASE_STORAGE_BUCKET)}/${encodeURIComponent(filename)}`,
        {
          method: "POST",
          headers: {
            apikey: SUPABASE_SERVICE_ROLE_KEY,
            Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`,
            "Content-Type": contentType,
            "x-upsert": "true"
          },
          body: buffer
        }
      );
      if (uploadRes.ok) {
        return `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(SUPABASE_STORAGE_BUCKET)}/${encodeURIComponent(filename)}`;
      }
      const errText = await uploadRes.text().catch(() => "");
      console.error(`[Supabase Storage warning] Bucket "${SUPABASE_STORAGE_BUCKET}" upload HTTP ${uploadRes.status}: ${errText.slice(0, 140)}`);
    } catch (err) {
      console.error(`[Supabase Storage warning] Falling back to local uploads: ${err.message}`);
    }
  }

  if (!fs.existsSync(UPLOADS_DIR)) {
    fs.mkdirSync(UPLOADS_DIR, { recursive: true });
  }
  fs.writeFileSync(path.join(UPLOADS_DIR, filename), buffer);
  return `assets/gallery/uploads/${filename}`;
}

function tryDeleteUploadedFile(relPath) {
  const str = String(relPath || "");
  if (!str) return;
  if (SUPABASE_ENABLED && SUPABASE_STORAGE_BUCKET) {
    const publicPrefix = `${SUPABASE_URL}/storage/v1/object/public/${encodeURIComponent(SUPABASE_STORAGE_BUCKET)}/`;
    if (str.startsWith(publicPrefix)) {
      const objectName = decodeURIComponent(str.slice(publicPrefix.length));
      fetch(`${SUPABASE_URL}/storage/v1/object/${encodeURIComponent(SUPABASE_STORAGE_BUCKET)}/${encodeURIComponent(objectName)}`, {
        method: "DELETE",
        headers: {
          apikey: SUPABASE_SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SUPABASE_SERVICE_ROLE_KEY}`
        }
      }).catch(() => {});
      return;
    }
  }
  if (!str.startsWith("assets/gallery/uploads/")) return;
  const filename = path.basename(str);
  const full = path.join(UPLOADS_DIR, filename);
  if (full.startsWith(UPLOADS_DIR) && fs.existsSync(full)) {
    try {
      fs.unlinkSync(full);
    } catch {
      // ignore cleanup errors
    }
  }
}

function parseBody(req, maxBytes = 1e6) {
  return new Promise((resolve, reject) => {
    let body = "";
    req.on("data", (chunk) => {
      body += chunk.toString("utf8");
      if (body.length > maxBytes) {
        reject(new Error("Payload too large"));
        req.destroy();
      }
    });
    req.on("end", () => {
      try {
        resolve(body ? JSON.parse(body) : {});
      } catch {
        reject(new Error("Invalid JSON"));
      }
    });
    req.on("error", reject);
  });
}

function serveStaticFile(res, urlPath) {
  // Friendly route aliases (with or without trailing slash)
  const cleanPath = urlPath.length > 1 ? urlPath.replace(/\/+$/, "") : urlPath;
  let normalizedUrl = cleanPath;
  if (cleanPath === "/feedback") normalizedUrl = "/feedback.html";
  if (cleanPath === "/admin") normalizedUrl = "/admin.html";

  // Serve gallery uploads from UPLOADS_DIR (supports custom DATA_DIR persistent disks)
  if (normalizedUrl.startsWith("/assets/gallery/uploads/")) {
    const uploadName = path.basename(normalizedUrl);
    const uploadPath = path.join(UPLOADS_DIR, uploadName);
    if (uploadPath.startsWith(UPLOADS_DIR) && fs.existsSync(uploadPath) && !fs.statSync(uploadPath).isDirectory()) {
      const ext = path.extname(uploadPath).toLowerCase();
      res.writeHead(200, { "Content-Type": MIME_TYPES[ext] || "application/octet-stream" });
      fs.createReadStream(uploadPath).pipe(res);
      return;
    }
  }

  const safePath = path.normalize(normalizedUrl === "/" ? "/index.html" : normalizedUrl).replace(/^(\.\.[/\\])+/, "");
  let filePath = path.join(PUBLIC_DIR, safePath);

  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403, { "Content-Type": "text/plain" });
    res.end("Forbidden");
    return;
  }

  if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) {
    filePath = path.join(filePath, "index.html");
  }

  if (!fs.existsSync(filePath)) {
    res.writeHead(404, { "Content-Type": "text/plain" });
    res.end("Not Found");
    return;
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || "application/octet-stream";

  res.writeHead(200, { "Content-Type": contentType });
  fs.createReadStream(filePath).pipe(res);
}

const server = http.createServer(async (req, res) => {
  const parsedUrl = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  const pathname = parsedUrl.pathname;

  // Health & Network Info (for Owner QR Code LAN link & storage status)
  if (req.method === "GET" && pathname === "/api/health") {
    const lanIp = getLocalLanIp();
    return sendJson(res, 200, {
      ok: true,
      service: "Bicutan Auto Exchange Booking & Feedback API",
      port: PORT,
      storageMode: SUPABASE_ENABLED && supabaseConnected ? "supabase" : "local-json",
      supabaseConfigured: SUPABASE_ENABLED,
      seedSampleData: SEED_SAMPLE_DATA,
      lanFeedbackUrl: lanIp ? `http://${lanIp}:${PORT}/feedback.html` : null
    });
  }

  // ==================== OWNER BACKUP, RESTORE & CLEAN START API ====================
  if (req.method === "GET" && pathname === "/api/backup") {
    if (!requireAuth(req, res, "owner")) return;
    ensureDataStore();
    let pricing = null;
    if (fs.existsSync(PRICING_FILE)) {
      try {
        pricing = JSON.parse(fs.readFileSync(PRICING_FILE, "utf8"));
      } catch {}
    }
    return sendJson(res, 200, {
      app: "Bicutan Auto Exchange",
      version: "1.0",
      exportedAt: new Date().toISOString(),
      storageMode: SUPABASE_ENABLED && supabaseConnected ? "supabase" : "local-json",
      data: {
        bookings: readJsonArray(BOOKINGS_FILE),
        feedbacks: readJsonArray(FEEDBACKS_FILE),
        staff: readStaffStore(),
        pricing,
        shopSettings: readShopSettings(),
        gallery: readGalleryData()
      }
    });
  }

  if (req.method === "POST" && pathname === "/api/backup/restore") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req, 12 * 1024 * 1024);
      const snap = body && body.data ? body.data : body;
      if (!snap || typeof snap !== "object") {
        return sendJson(res, 400, { error: "Invalid backup JSON payload." });
      }
      const restored = [];
      if (Array.isArray(snap.bookings)) {
        writeJsonArray(BOOKINGS_FILE, snap.bookings);
        restored.push(`bookings (${snap.bookings.length})`);
      }
      if (Array.isArray(snap.feedbacks)) {
        writeJsonArray(FEEDBACKS_FILE, snap.feedbacks);
        restored.push(`feedbacks (${snap.feedbacks.length})`);
      }
      if (snap.staff && typeof snap.staff === "object") {
        writeStaffStore(snap.staff);
        for (const [tok, sess] of ACTIVE_SESSIONS.entries()) {
          if (sess.role === "admin") ACTIVE_SESSIONS.delete(tok);
        }
        restored.push("staff & admins");
      }
      if (snap.pricing && typeof snap.pricing === "object" && Array.isArray(snap.pricing.vehicleSizes)) {
        fs.writeFileSync(PRICING_FILE, JSON.stringify(snap.pricing, null, 2), "utf8");
        syncFileToSupabase(PRICING_FILE, snap.pricing);
        restored.push("pricing");
      }
      if (snap.shopSettings && typeof snap.shopSettings === "object") {
        writeShopSettings(snap.shopSettings);
        restored.push("shopSettings");
      }
      if (snap.gallery && typeof snap.gallery === "object") {
        writeGalleryData(snap.gallery);
        restored.push("gallery");
      }
      if (!restored.length) {
        return sendJson(res, 400, { error: "Backup file does not contain any recognized shop data." });
      }
      return sendJson(res, 200, { ok: true, restored });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/admin/clear-demo") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req);
      const clearRoster = Boolean(body && body.clearRoster);
      writeJsonArray(BOOKINGS_FILE, []);
      writeJsonArray(FEEDBACKS_FILE, []);
      const staff = readStaffStore();
      if (clearRoster) {
        writeStaffStore({ admins: [], members: [], payouts: [] });
        for (const [tok, sess] of ACTIVE_SESSIONS.entries()) {
          if (sess.role === "admin") ACTIVE_SESSIONS.delete(tok);
        }
      } else {
        writeStaffStore({ admins: staff.admins, members: staff.members, payouts: [] });
      }
      return sendJson(res, 200, { ok: true, clearedRoster: clearRoster });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // ==================== PORTAL AUTHENTICATION API ====================
  if (req.method === "POST" && pathname === "/api/auth/login") {
    try {
      const clientIp = String(req.headers["x-forwarded-for"] || req.socket.remoteAddress || "unknown").split(",")[0].trim();
      const attempt = LOGIN_ATTEMPTS.get(clientIp) || { count: 0, blockedUntil: 0 };
      if (attempt.blockedUntil > Date.now()) {
        const secs = Math.ceil((attempt.blockedUntil - Date.now()) / 1000);
        return sendJson(res, 429, { error: `Too many failed attempts. Try again in ${secs}s.` });
      }

      const body = await parseBody(req);
      const role = body.role === "admin" ? "admin" : "owner";
      const pin = String(body.pin || "").trim();

      let valid = false;
      let grantedRole = role;
      let adminId = null;
      let adminName = "Owner";
      let adminTitle = "Owner / Full Access";

      if (role === "owner" && timingSafeEqualStr(pin, OWNER_PIN)) {
        valid = true;
        grantedRole = "owner";
      } else if (role === "admin") {
        // Only Active Dashboard Admins created by the Owner can sign in (Crew have NO dashboard access)
        const store = readStaffStore();
        const matchedAdmin = (store.admins || []).find(
          (a) => a.status !== "Inactive" && a.accessCode && timingSafeEqualStr(pin, String(a.accessCode).trim())
        );
        if (matchedAdmin) {
          valid = true;
          grantedRole = "admin";
          adminId = matchedAdmin.id;
          adminName = matchedAdmin.name;
          adminTitle = matchedAdmin.title || "Admin";
        } else if (timingSafeEqualStr(pin, OWNER_PIN)) {
          valid = true;
          grantedRole = "admin";
          adminId = null;
          adminName = "Owner (Admin Mode)";
          adminTitle = "Admin";
        }
      }

      if (!valid) {
        attempt.count += 1;
        if (attempt.count >= 5) {
          attempt.blockedUntil = Date.now() + 60 * 1000;
          attempt.count = 0;
        }
        LOGIN_ATTEMPTS.set(clientIp, attempt);
        return sendJson(res, 401, { error: "Invalid PIN / Admin Code for the selected role." });
      }

      LOGIN_ATTEMPTS.delete(clientIp);
      const token = crypto.randomBytes(24).toString("hex");
      const nowMs = Date.now();
      ACTIVE_SESSIONS.set(token, {
        role: grantedRole,
        adminId,
        adminName,
        adminTitle,
        createdAt: nowMs,
        lastSeenAt: nowMs
      });
      return sendJson(res, 200, { ok: true, role: grantedRole, adminId, adminName, adminTitle, token });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/auth/me") {
    const session = getSessionFromReq(req);
    if (!session) return sendJson(res, 401, { authenticated: false });
    return sendJson(res, 200, {
      authenticated: true,
      role: session.role,
      adminId: session.adminId || null,
      adminName: session.adminName || (session.role === "owner" ? "Owner" : "Admin"),
      adminTitle: session.adminTitle || ""
    });
  }

  if (req.method === "POST" && pathname === "/api/auth/logout") {
    const auth = String(req.headers.authorization || "");
    const token = auth.startsWith("Bearer ") ? auth.slice(7).trim() : "";
    if (token) ACTIVE_SESSIONS.delete(token);
    return sendJson(res, 200, { ok: true });
  }

  // ==================== BOOKINGS API ====================
  if (req.method === "GET" && pathname === "/api/bookings") {
    if (!requireAuth(req, res, "staff")) return;
    return sendJson(res, 200, { bookings: readJsonArray(BOOKINGS_FILE) });
  }

  if (req.method === "GET" && pathname === "/api/settings") {
    return sendJson(res, 200, { settings: readShopSettings() });
  }

  if (req.method === "PUT" && pathname === "/api/settings") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req);
      const saved = writeShopSettings(body || {});
      return sendJson(res, 200, { settings: saved });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "GET" && pathname === "/api/bookings/availability") {
    const date = String(parsedUrl.searchParams.get("date") || "").trim();
    const { maxBookingsPerSlot } = readShopSettings();
    const bookings = readJsonArray(BOOKINGS_FILE);
    const counts = {};
    bookings.forEach((b) => {
      if (date && b.date !== date) return;
      if (b.status === "Cancelled") return;
      const slot = String(b.timeSlot || "").trim();
      if (!slot) return;
      counts[slot] = (counts[slot] || 0) + 1;
    });
    return sendJson(res, 200, { date, maxPerSlot: maxBookingsPerSlot, counts });
  }

  if (req.method === "GET" && pathname === "/api/bookings/lookup") {
    const q = (parsedUrl.searchParams.get("q") || "").trim().toLowerCase();
    if (!q) return sendJson(res, 200, { bookings: [] });
    const qCompact = q.replace(/\s+/g, "");
    const matches = readJsonArray(BOOKINGS_FILE).filter(
      (b) =>
        (b.refCode || "").toLowerCase().includes(q) ||
        (b.customerPhone || "").replace(/\s+/g, "").toLowerCase().includes(qCompact)
    );
    return sendJson(res, 200, { bookings: matches });
  }

  if (req.method === "POST" && pathname === "/api/bookings") {
    try {
      const body = await parseBody(req);
      if (!body.customerName || !body.date) {
        return sendJson(res, 400, { error: "customerName and date are required" });
      }
      const serviceLocation = body.serviceLocation === "Home Service" ? "Home Service" : "In-Shop";
      const serviceAddress = serviceLocation === "Home Service" ? String(body.serviceAddress || "").trim() : "";
      const serviceLandmark = serviceLocation === "Home Service" ? String(body.serviceLandmark || "").trim() : "";
      const homeWashType =
        serviceLocation === "Home Service"
          ? body.homeWashType === "Waterless Car Wash"
            ? "Waterless Car Wash"
            : "Standard (Water & Power)"
          : "";
      if (serviceLocation === "Home Service" && !serviceAddress) {
        return sendJson(res, 400, { error: "Home service address is required" });
      }

      const bookings = readJsonArray(BOOKINGS_FILE);
      const session = getSessionFromReq(req);
      const isStaffEntry = Boolean(session);
      const slot = String(body.timeSlot || "09:30 AM");

      // Prevent customer online double-booking past bay capacity (staff walk-ins can override)
      if (!isStaffEntry) {
        const { maxBookingsPerSlot } = readShopSettings();
        const slotCount = bookings.filter(
          (b) => b.date === String(body.date) && b.timeSlot === slot && b.status !== "Cancelled"
        ).length;
        if (slotCount >= maxBookingsPerSlot) {
          return sendJson(res, 409, {
            error: `The ${slot} time slot is already full for ${body.date}. Please choose another available slot.`
          });
        }
      }

      const validMethods = ["Cash", "GCash"];
      const paymentStatus = isStaffEntry && body.paymentStatus === "Paid" ? "Paid" : "Unpaid";
      const paymentMethod =
        paymentStatus === "Paid" && validMethods.includes(String(body.paymentMethod || ""))
          ? String(body.paymentMethod)
          : "";

      const refCode =
        body.refCode ||
        `BAE-${String(new Date().getFullYear()).slice(-2)}${String(new Date().getMonth() + 1).padStart(2, "0")}-${Math.floor(1000 + Math.random() * 9000)}`;

      const newBooking = {
        id: refCode,
        refCode,
        customerName: String(body.customerName).trim(),
        customerPhone: String(body.customerPhone || "").trim(),
        vehicleSizeId: String(body.vehicleSizeId || "small"),
        vehicleSizeLabel: String(body.vehicleSizeLabel || "Small Hatchback"),
        vehicleModel: String(body.vehicleModel || "").trim(),
        date: String(body.date),
        timeSlot: slot,
        serviceLocation,
        serviceAddress,
        serviceLandmark,
        homeWashType,
        visitType: String(body.visitType || (serviceLocation === "Home Service" ? "Home Service Dispatch" : "Wait at Lounge")),
        notes: String(body.notes || "").trim(),
        services: Array.isArray(body.services) ? body.services : [],
        estimatedTotal: Number(body.estimatedTotal || 0),
        status: String(body.status || "Pending"),
        assignedCrew: isStaffEntry ? String(body.assignedCrew || "").trim() : "",
        assignedCrewId: isStaffEntry ? String(body.assignedCrewId || "").trim() : "",
        handledBy: isStaffEntry ? session.adminName || "Owner" : "",
        handledById: isStaffEntry ? session.adminId || "owner" : "",
        handledAt: isStaffEntry ? new Date().toISOString() : null,
        paymentStatus,
        paymentMethod,
        paidAt: paymentStatus === "Paid" ? new Date().toISOString() : null,
        createdAt: new Date().toISOString()
      };

      bookings.unshift(newBooking);
      writeJsonArray(BOOKINGS_FILE, bookings);
      return sendJson(res, 201, { booking: newBooking });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "PATCH" && pathname.startsWith("/api/bookings/")) {
    const session = requireAuth(req, res, "admin");
    if (!session) return;
    const refCode = decodeURIComponent(pathname.replace("/api/bookings/", ""));
    try {
      const body = await parseBody(req);
      const bookings = readJsonArray(BOOKINGS_FILE);
      const target = bookings.find((b) => b.refCode === refCode);
      if (!target) {
        return sendJson(res, 404, { error: "Booking not found" });
      }
      const prevStatus = target.status;
      const actorName = session.adminName || (session.role === "owner" ? "Owner" : "Admin");
      const actorId = session.adminId || (session.role === "owner" ? "owner" : "");
      target.handledBy = actorName;
      target.handledById = actorId;
      target.handledAt = new Date().toISOString();
      if (body.assignedCrew !== undefined) {
        target.assignedCrew = String(body.assignedCrew || "").trim();
        target.assignedCrewId = String(body.assignedCrewId || "").trim();
      }
      if (!Array.isArray(target.handledLog)) target.handledLog = [];
      const actions = [];
      if (body.status && body.status !== prevStatus) actions.push(`Status → ${body.status}`);
      if (body.assignedCrew !== undefined) actions.push(target.assignedCrew ? `Assigned Crew: ${target.assignedCrew}` : "Unassigned Crew");
      if (body.paymentStatus !== undefined) actions.push(body.paymentStatus === "Paid" ? `Paid (${body.paymentMethod || "Cash"})` : "Marked Unpaid");
      if (body.estimatedTotal !== undefined) actions.push(`Adjusted ₱${Math.round(Number(body.estimatedTotal))}`);
      if (body.smsNotified) actions.push("SMS Sent");
      if (actions.length) {
        target.handledLog.unshift({ by: actorName, adminId: actorId, action: actions.join(", "), at: target.handledAt });
        target.handledLog = target.handledLog.slice(0, 8);
      }
      if (body.status) target.status = String(body.status);
      if (body.notes !== undefined) target.notes = String(body.notes);
      if (body.estimatedTotal !== undefined && Number.isFinite(Number(body.estimatedTotal)) && Number(body.estimatedTotal) >= 0) {
        target.estimatedTotal = Math.round(Number(body.estimatedTotal));
        target.priceAdjusted = true;
      }
      if (body.smsNotified !== undefined) {
        target.smsNotified = Boolean(body.smsNotified);
        if (target.smsNotified) target.smsNotifiedAt = new Date().toISOString();
      }
      if (body.paymentStatus !== undefined) {
        const nextPay = body.paymentStatus === "Paid" ? "Paid" : "Unpaid";
        target.paymentStatus = nextPay;
        if (nextPay === "Paid") {
          const validMethods = ["Cash", "GCash"];
          target.paymentMethod = validMethods.includes(String(body.paymentMethod || ""))
            ? String(body.paymentMethod)
            : target.paymentMethod || "Cash";
          if (!target.paidAt) target.paidAt = new Date().toISOString();
        } else {
          target.paymentMethod = "";
          target.paidAt = null;
        }
      } else if (body.paymentMethod !== undefined && target.paymentStatus === "Paid") {
        const validMethods = ["Cash", "GCash"];
        if (validMethods.includes(String(body.paymentMethod))) {
          target.paymentMethod = String(body.paymentMethod);
        }
      }

      let smsResult = null;
      const becameReady = target.status === "Ready" && prevStatus !== "Ready";
      if (becameReady) {
        const smsCfg = readSmsConfig();
        const phone = normalizePhPhone(target.customerPhone);
        const msg = formatSmsMessage(smsCfg.messageTemplate, target);
        if (smsCfg.enabled && smsCfg.autoSendOnReady && smsCfg.apiKey && phone) {
          try {
            smsResult = await sendViaSemaphore(smsCfg.apiKey, smsCfg.senderName, phone, msg);
            target.smsNotified = true;
            target.smsNotifiedAt = new Date().toISOString();
          } catch (smsErr) {
            smsResult = { sent: false, error: smsErr.message, fallbackMessage: msg, phone };
          }
        } else {
          smsResult = { sent: false, mode: "manual", fallbackMessage: msg, phone };
        }
      }

      writeJsonArray(BOOKINGS_FILE, bookings);
      return sendJson(res, 200, { booking: target, smsResult });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  // ==================== ACTIVE CREW NAMES (FOR ADMIN BOOKING ASSIGNMENT — NO PAYROLL DATA) ====================
  if (req.method === "GET" && pathname === "/api/crew/active") {
    if (!requireAuth(req, res, "admin")) return;
    const store = readStaffStore();
    const crew = (store.members || [])
      .filter((m) => m.status !== "Inactive")
      .map((m) => ({ id: m.id, name: m.name, role: m.role }));
    return sendJson(res, 200, { crew });
  }

  // ==================== ADMIN ACCOUNTS & CREW PAYROLL API (OWNER ONLY) ====================
  if (req.method === "GET" && pathname === "/api/staff") {
    if (!requireAuth(req, res, "owner")) return;
    const store = readStaffStore();
    return sendJson(res, 200, { ...store, activeSessions: listActiveAdminSessions() });
  }

  if (req.method === "POST" && pathname === "/api/admins") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req);
      const name = String(body.name || "").trim();
      const title = String(body.title || "Admin").trim();
      const accessCode = String(body.accessCode || "").trim();
      if (!name || !accessCode) {
        return sendJson(res, 400, { error: "Admin name and login code are required." });
      }
      if (accessCode.length < 4 || accessCode.length > 12) {
        return sendJson(res, 400, { error: "Admin Login Code must be 4 to 12 characters." });
      }
      if (timingSafeEqualStr(accessCode, OWNER_PIN)) {
        return sendJson(res, 400, { error: "Admin Code cannot be the same as the Owner PIN." });
      }
      const store = readStaffStore();
      if (store.admins.some((a) => a.accessCode && String(a.accessCode).trim() === accessCode)) {
        return sendJson(res, 409, { error: "That Admin Login Code is already assigned to another admin." });
      }
      const admin = {
        id: `ADM-${Date.now().toString().slice(-5)}-${Math.floor(10 + Math.random() * 89)}`,
        name,
        title,
        phone: String(body.phone || "").trim(),
        accessCode,
        status: body.status === "Inactive" ? "Inactive" : "Active",
        createdAt: new Date().toISOString()
      };
      store.admins.unshift(admin);
      writeStaffStore(store);
      return sendJson(res, 201, { admin, store: { ...store, activeSessions: listActiveAdminSessions() } });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "PATCH" && pathname.startsWith("/api/admins/")) {
    if (!requireAuth(req, res, "owner")) return;
    const id = decodeURIComponent(pathname.replace("/api/admins/", ""));
    try {
      const body = await parseBody(req);
      const store = readStaffStore();
      const target = store.admins.find((a) => a.id === id);
      if (!target) return sendJson(res, 404, { error: "Admin account not found." });
      if (body.accessCode !== undefined) {
        const nextCode = String(body.accessCode || "").trim();
        if (!nextCode || nextCode.length < 4 || nextCode.length > 12) {
          return sendJson(res, 400, { error: "Admin Login Code must be 4 to 12 characters." });
        }
        if (timingSafeEqualStr(nextCode, OWNER_PIN)) {
          return sendJson(res, 400, { error: "Admin Code cannot be the same as the Owner PIN." });
        }
        if (store.admins.some((a) => a.id !== id && a.accessCode && String(a.accessCode).trim() === nextCode)) {
          return sendJson(res, 409, { error: "That Admin Login Code is already assigned to another admin." });
        }
        if (nextCode !== String(target.accessCode || "")) {
          target.accessCode = nextCode;
          revokeAdminSessions(id);
        }
      }
      if (body.name !== undefined && String(body.name).trim()) target.name = String(body.name).trim();
      if (body.title !== undefined && String(body.title).trim()) target.title = String(body.title).trim();
      if (body.phone !== undefined) target.phone = String(body.phone).trim();
      if (body.status !== undefined) {
        target.status = body.status === "Inactive" ? "Inactive" : "Active";
        if (target.status === "Inactive") revokeAdminSessions(id);
      }
      writeStaffStore(store);
      return sendJson(res, 200, { admin: target, store: { ...store, activeSessions: listActiveAdminSessions() } });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/admins/")) {
    if (!requireAuth(req, res, "owner")) return;
    const id = decodeURIComponent(pathname.replace("/api/admins/", ""));
    const store = readStaffStore();
    const before = store.admins.length;
    store.admins = store.admins.filter((a) => a.id !== id);
    if (store.admins.length === before) return sendJson(res, 404, { error: "Admin account not found." });
    revokeAdminSessions(id);
    writeStaffStore(store);
    return sendJson(res, 200, { deleted: true, id, store: { ...store, activeSessions: listActiveAdminSessions() } });
  }

  if (req.method === "POST" && pathname === "/api/staff") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req);
      const name = String(body.name || "").trim();
      const role = String(body.role || "").trim();
      const payType = body.payType === "Per Week" ? "Per Week" : "Per Day";
      const rate = Math.max(0, Math.round(Number(body.rate || 0)));
      if (!name || !role) {
        return sendJson(res, 400, { error: "Crew name and role are required." });
      }
      const store = readStaffStore();
      const member = {
        id: `STF-${Date.now().toString().slice(-5)}-${Math.floor(10 + Math.random() * 89)}`,
        name,
        role,
        phone: String(body.phone || "").trim(),
        payType,
        rate,
        status: body.status === "Inactive" ? "Inactive" : "Active",
        createdAt: new Date().toISOString()
      };
      store.members.unshift(member);
      writeStaffStore(store);
      return sendJson(res, 201, { member, store: { ...store, activeSessions: listActiveAdminSessions() } });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "PATCH" && pathname.startsWith("/api/staff/")) {
    if (!requireAuth(req, res, "owner")) return;
    const id = decodeURIComponent(pathname.replace("/api/staff/", ""));
    try {
      const body = await parseBody(req);
      const store = readStaffStore();
      const target = store.members.find((m) => m.id === id);
      if (!target) return sendJson(res, 404, { error: "Crew member not found." });
      if (body.name !== undefined && String(body.name).trim()) target.name = String(body.name).trim();
      if (body.role !== undefined && String(body.role).trim()) target.role = String(body.role).trim();
      if (body.phone !== undefined) target.phone = String(body.phone).trim();
      if (body.payType !== undefined) target.payType = body.payType === "Per Week" ? "Per Week" : "Per Day";
      if (body.rate !== undefined && Number.isFinite(Number(body.rate))) {
        target.rate = Math.max(0, Math.round(Number(body.rate)));
      }
      if (body.status !== undefined) target.status = body.status === "Inactive" ? "Inactive" : "Active";
      writeStaffStore(store);
      return sendJson(res, 200, { member: target, store: { ...store, activeSessions: listActiveAdminSessions() } });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/staff/")) {
    if (!requireAuth(req, res, "owner")) return;
    const id = decodeURIComponent(pathname.replace("/api/staff/", ""));
    const store = readStaffStore();
    const before = store.members.length;
    store.members = store.members.filter((m) => m.id !== id);
    if (store.members.length === before) return sendJson(res, 404, { error: "Crew member not found." });
    writeStaffStore(store);
    return sendJson(res, 200, { deleted: true, id, store: { ...store, activeSessions: listActiveAdminSessions() } });
  }

  if (req.method === "POST" && pathname === "/api/payroll") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req);
      const store = readStaffStore();
      const staff = store.members.find((m) => m.id === String(body.staffId || ""));
      const staffName = String(body.staffName || staff?.name || "").trim();
      if (!staffName) return sendJson(res, 400, { error: "Please select a staff member." });

      const payType = body.payType === "Per Week" ? "Per Week" : "Per Day";
      const rate = Math.max(0, Math.round(Number(body.rate ?? staff?.rate ?? 0)));
      const unitsWorked = Math.max(0, Number(body.unitsWorked ?? 1));
      const bonus = Math.max(0, Math.round(Number(body.bonus || 0)));
      const deductions = Math.max(0, Math.round(Number(body.deductions || 0)));
      const netPay = Math.max(0, Math.round(rate * unitsWorked + bonus - deductions));
      const paymentStatus = body.paymentStatus === "Paid" ? "Paid" : "Unpaid";
      const validMethods = ["Cash", "GCash"];
      const paymentMethod =
        paymentStatus === "Paid" && validMethods.includes(String(body.paymentMethod || ""))
          ? String(body.paymentMethod)
          : paymentStatus === "Paid"
            ? "Cash"
            : "";

      const payout = {
        id: `PAY-${Date.now().toString().slice(-6)}-${Math.floor(10 + Math.random() * 89)}`,
        staffId: staff ? staff.id : String(body.staffId || ""),
        staffName,
        staffRole: String(body.staffRole || staff?.role || "").trim(),
        payType,
        rate,
        unitsWorked,
        bonus,
        deductions,
        netPay,
        periodLabel: String(body.periodLabel || "").trim() || `${payType} (${body.date || new Date().toISOString().slice(0, 10)})`,
        date: String(body.date || new Date().toISOString().slice(0, 10)),
        paymentStatus,
        paymentMethod,
        notes: String(body.notes || "").trim(),
        createdAt: new Date().toISOString()
      };

      store.payouts.unshift(payout);
      writeStaffStore(store);
      return sendJson(res, 201, { payout, store });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "PATCH" && pathname.startsWith("/api/payroll/")) {
    if (!requireAuth(req, res, "owner")) return;
    const id = decodeURIComponent(pathname.replace("/api/payroll/", ""));
    try {
      const body = await parseBody(req);
      const store = readStaffStore();
      const target = store.payouts.find((p) => p.id === id);
      if (!target) return sendJson(res, 404, { error: "Payroll entry not found." });
      if (body.paymentStatus !== undefined) {
        const nextStatus = body.paymentStatus === "Paid" ? "Paid" : "Unpaid";
        target.paymentStatus = nextStatus;
        if (nextStatus === "Paid") {
          const validMethods = ["Cash", "GCash"];
          target.paymentMethod = validMethods.includes(String(body.paymentMethod || ""))
            ? String(body.paymentMethod)
            : target.paymentMethod || "Cash";
        } else {
          target.paymentMethod = "";
        }
      }
      writeStaffStore(store);
      return sendJson(res, 200, { payout: target, store });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/payroll/")) {
    if (!requireAuth(req, res, "owner")) return;
    const id = decodeURIComponent(pathname.replace("/api/payroll/", ""));
    const store = readStaffStore();
    const before = store.payouts.length;
    store.payouts = store.payouts.filter((p) => p.id !== id);
    if (store.payouts.length === before) return sendJson(res, 404, { error: "Payroll entry not found." });
    writeStaffStore(store);
    return sendJson(res, 200, { deleted: true, id, store });
  }

  // ==================== SMS NOTIFICATIONS API ====================
  if (req.method === "GET" && pathname === "/api/sms/config") {
    if (!requireAuth(req, res, "staff")) return;
    const cfg = readSmsConfig();
    return sendJson(res, 200, {
      config: {
        ...cfg,
        hasApiKey: Boolean(cfg.apiKey),
        apiKey: cfg.apiKey ? "••••••••" + cfg.apiKey.slice(-4) : ""
      }
    });
  }

  if (req.method === "PUT" && pathname === "/api/sms/config") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req);
      const current = readSmsConfig();
      const next = {
        enabled: body.enabled !== undefined ? Boolean(body.enabled) : current.enabled,
        provider: String(body.provider || current.provider || "semaphore"),
        apiKey:
          body.apiKey && !String(body.apiKey).startsWith("••••")
            ? String(body.apiKey).trim()
            : body.clearApiKey
              ? ""
              : current.apiKey,
        senderName: body.senderName !== undefined ? String(body.senderName).trim() : current.senderName,
        autoSendOnReady: body.autoSendOnReady !== undefined ? Boolean(body.autoSendOnReady) : current.autoSendOnReady,
        messageTemplate: body.messageTemplate ? String(body.messageTemplate).trim() : current.messageTemplate
      };
      writeSmsConfig(next);
      return sendJson(res, 200, {
        ok: true,
        config: {
          ...next,
          hasApiKey: Boolean(next.apiKey),
          apiKey: next.apiKey ? "••••••••" + next.apiKey.slice(-4) : ""
        }
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/sms/send") {
    if (!requireAuth(req, res, "staff")) return;
    try {
      const body = await parseBody(req);
      const refCode = String(body.refCode || "").trim();
      const bookings = readJsonArray(BOOKINGS_FILE);
      const target = bookings.find((b) => b.refCode === refCode);
      if (!target) return sendJson(res, 404, { error: "Booking not found" });

      const smsCfg = readSmsConfig();
      const phone = normalizePhPhone(body.phone || target.customerPhone);
      const message = String(body.message || formatSmsMessage(smsCfg.messageTemplate, target)).trim();

      if (!phone) {
        return sendJson(res, 400, { error: "Customer has no valid mobile number." });
      }

      if (smsCfg.enabled && smsCfg.apiKey) {
        const result = await sendViaSemaphore(smsCfg.apiKey, smsCfg.senderName, phone, message);
        target.smsNotified = true;
        target.smsNotifiedAt = new Date().toISOString();
        writeJsonArray(BOOKINGS_FILE, bookings);
        return sendJson(res, 200, { ok: true, mode: "gateway", result, booking: target, phone, message });
      }

      return sendJson(res, 200, {
        ok: true,
        mode: "manual",
        phone,
        message,
        booking: target
      });
    } catch (err) {
      return sendJson(res, 502, { error: err.message });
    }
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/bookings/")) {
    if (!requireAuth(req, res, "owner")) return;
    const refCode = decodeURIComponent(pathname.replace("/api/bookings/", ""));
    const bookings = readJsonArray(BOOKINGS_FILE);
    const next = bookings.filter((b) => b.refCode !== refCode);
    if (next.length === bookings.length) {
      return sendJson(res, 404, { error: "Booking not found" });
    }
    writeJsonArray(BOOKINGS_FILE, next);
    return sendJson(res, 200, { deleted: true, refCode });
  }

  // ==================== FEEDBACKS API ====================
  if (req.method === "GET" && pathname === "/api/feedbacks") {
    const feedbacks = readJsonArray(FEEDBACKS_FILE);
    return sendJson(res, 200, {
      feedbacks,
      stats: computeFeedbackStats(feedbacks)
    });
  }

  if (req.method === "POST" && pathname === "/api/feedbacks") {
    try {
      const body = await parseBody(req);
      const rating = Math.round(Number(body.rating));
      if (!rating || rating < 1 || rating > 5) {
        return sendJson(res, 400, { error: "Rating must be between 1 and 5 stars." });
      }
      const services = Array.isArray(body.services)
        ? body.services.map((s) => String(s).trim()).filter(Boolean)
        : [];
      if (!services.length) {
        return sendJson(res, 400, { error: "Please select at least one service availed." });
      }

      const newFeedback = {
        id: `FB-${Date.now().toString().slice(-6)}-${Math.floor(100 + Math.random() * 900)}`,
        customerName: String(body.customerName || "Verified Customer").trim() || "Verified Customer",
        rating,
        serviceLocation: body.serviceLocation === "Home Service" ? "Home Service" : "In-Shop",
        services,
        vehicleType: String(body.vehicleType || "").trim(),
        comment: String(body.comment || "").trim(),
        createdAt: new Date().toISOString()
      };

      const feedbacks = readJsonArray(FEEDBACKS_FILE);
      feedbacks.unshift(newFeedback);
      writeJsonArray(FEEDBACKS_FILE, feedbacks);
      return sendJson(res, 201, {
        feedback: newFeedback,
        stats: computeFeedbackStats(feedbacks)
      });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/feedbacks/")) {
    if (!requireAuth(req, res, "owner")) return;
    const id = decodeURIComponent(pathname.replace("/api/feedbacks/", ""));
    const feedbacks = readJsonArray(FEEDBACKS_FILE);
    const next = feedbacks.filter((f) => f.id !== id);
    if (next.length === feedbacks.length) {
      return sendJson(res, 404, { error: "Feedback not found" });
    }
    writeJsonArray(FEEDBACKS_FILE, next);
    return sendJson(res, 200, { deleted: true, id, stats: computeFeedbackStats(next) });
  }

  // ==================== LIVE PRICING API ====================
  if (req.method === "GET" && pathname === "/api/pricing") {
    ensureDataStore();
    if (!fs.existsSync(PRICING_FILE)) {
      return sendJson(res, 200, { pricing: null, customized: false });
    }
    try {
      const saved = JSON.parse(fs.readFileSync(PRICING_FILE, "utf8"));
      return sendJson(res, 200, { pricing: saved, customized: true });
    } catch {
      return sendJson(res, 200, { pricing: null, customized: false });
    }
  }

  if (req.method === "PUT" && pathname === "/api/pricing") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req);
      const pricing = body && body.pricing ? body.pricing : body;
      if (!pricing || !Array.isArray(pricing.vehicleSizes) || !Array.isArray(pricing.detailingPackages)) {
        return sendJson(res, 400, { error: "Invalid pricing payload." });
      }
      ensureDataStore();
      pricing.updatedAt = new Date().toISOString();
      fs.writeFileSync(PRICING_FILE, JSON.stringify(pricing, null, 2), "utf8");
      syncFileToSupabase(PRICING_FILE, pricing);
      return sendJson(res, 200, { ok: true, pricing });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "DELETE" && pathname === "/api/pricing") {
    if (!requireAuth(req, res, "owner")) return;
    ensureDataStore();
    if (fs.existsSync(PRICING_FILE)) {
      fs.unlinkSync(PRICING_FILE);
    }
    deleteFileFromSupabase(PRICING_FILE);
    return sendJson(res, 200, { ok: true, reset: true });
  }

  // ==================== GALLERY & PHOTO UPLOADS API ====================
  if (req.method === "GET" && pathname === "/api/gallery") {
    return sendJson(res, 200, readGalleryData());
  }

  if (req.method === "POST" && pathname === "/api/gallery/before-after") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req, 18 * 1024 * 1024);
      const title = String(body.title || "").trim();
      const description = String(body.description || "").trim();
      const category = ["exterior", "engine", "interior-wheels"].includes(body.category)
        ? body.category
        : "exterior";
      const badge = String(body.badge || "Result").trim();
      if (!title || !body.beforeImageData || !body.afterImageData) {
        return sendJson(res, 400, { error: "Title, Before photo, and After photo are required." });
      }
      const beforeSrc = await saveBase64Image(body.beforeImageData, "ba-before");
      const afterSrc = await saveBase64Image(body.afterImageData, "ba-after");
      const item = {
        id: `ba-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        category,
        badge,
        title,
        description: description || "Real customer vehicle transformation at Bicutan Auto Exchange.",
        beforeSrc,
        afterSrc,
        createdAt: new Date().toISOString()
      };
      const gallery = readGalleryData();
      gallery.beforeAfter.unshift(item);
      writeGalleryData(gallery);
      return sendJson(res, 201, { ok: true, item, gallery });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "POST" && pathname === "/api/gallery/showcase") {
    if (!requireAuth(req, res, "owner")) return;
    try {
      const body = await parseBody(req, 12 * 1024 * 1024);
      const title = String(body.title || "").trim();
      const tag = String(body.tag || "SM City Bicutan Bay").trim();
      if (!title || !body.imageData) {
        return sendJson(res, 400, { error: "Vehicle title and result photo are required." });
      }
      const src = await saveBase64Image(body.imageData, "showcase");
      const item = {
        id: `sc-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`,
        tag,
        title,
        src,
        createdAt: new Date().toISOString()
      };
      const gallery = readGalleryData();
      gallery.showcase.unshift(item);
      writeGalleryData(gallery);
      return sendJson(res, 201, { ok: true, item, gallery });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === "DELETE" && pathname.startsWith("/api/gallery/")) {
    if (!requireAuth(req, res, "owner")) return;
    const parts = pathname.replace("/api/gallery/", "").split("/");
    const type = parts[0];
    const id = decodeURIComponent(parts[1] || "");
    const gallery = readGalleryData();

    if (type === "before-after") {
      const target = gallery.beforeAfter.find((x) => x.id === id);
      if (!target) return sendJson(res, 404, { error: "Before & After item not found." });
      tryDeleteUploadedFile(target.beforeSrc);
      tryDeleteUploadedFile(target.afterSrc);
      gallery.beforeAfter = gallery.beforeAfter.filter((x) => x.id !== id);
      writeGalleryData(gallery);
      return sendJson(res, 200, { deleted: true, id, gallery });
    }

    if (type === "showcase") {
      const target = gallery.showcase.find((x) => x.id === id);
      if (!target) return sendJson(res, 404, { error: "Showcase photo not found." });
      tryDeleteUploadedFile(target.src);
      gallery.showcase = gallery.showcase.filter((x) => x.id !== id);
      writeGalleryData(gallery);
      return sendJson(res, 200, { deleted: true, id, gallery });
    }

    return sendJson(res, 400, { error: "Invalid gallery type." });
  }

  // Serve Static Website Files
  serveStaticFile(res, pathname);
});

async function startServer() {
  await hydrateFromSupabase();
  ensureDataStore();
  readStaffStore();

  server.listen(PORT, () => {
    const lanIp = getLocalLanIp();
    console.log(`\n🚗 Bicutan Auto Exchange — Carwash & Detailing Website`);
    console.log(`   Local URL:     http://localhost:${PORT}`);
    console.log(`   Feedback Page: http://localhost:${PORT}/feedback.html`);
    if (lanIp) {
      console.log(`   Shop Wi-Fi QR: http://${lanIp}:${PORT}/feedback.html`);
    }
    console.log(`   Storage Mode:  ${SUPABASE_ENABLED && supabaseConnected ? "Supabase Cloud DB" : `Local JSON (${DATA_DIR})`}`);
    console.log(`   Sample Seed:   ${SEED_SAMPLE_DATA ? "Enabled (Demo Mode)" : "Disabled (Clean Production Mode)"}`);
    console.log(`   Admin Portal:  http://localhost:${PORT}/admin (Secured via OWNER_PIN & Owner-managed Admin codes)\n`);
  });
}

startServer();
