/**
 * Bicutan Auto Exchange — Carwash & Detailing
 * Interactive Estimator, Online Booking Engine & Staff Portal
 */
(function () {
  "use strict";

  const CONFIG = window.BAE_CONFIG;
  let DATA = window.BAE_PRICING;
  const LOCAL_STORAGE_KEY = "bae_bookings_v1";
  const LOCAL_FEEDBACK_KEY = "bae_feedbacks_v1";
  const LOCAL_PRICING_KEY = "bae_custom_pricing_v1";

  // Application State
  const state = {
    vehicleSizeId: "small",
    detailingTier: "small",
    cart: [], // { id, category, name, detail, price, sizeDependent, serviceKey, panelQty }
    panelQuantities: {
      "paint-correction": 0,
      "panel-buffing": 0
    },
    selectedTimeSlot: CONFIG.hours.slots[2] || "09:30 AM",
    slotAvailability: { date: "", maxPerSlot: 3, counts: {} },
    serviceLocation: "In-Shop",
    homeWashType: "Standard (Water & Power)",
    apiAvailable: false,
    lanFeedbackUrl: null,
    adminUnlocked: false,
    activeAdminTab: "bookings",
    pendingAdminTab: null,
    adminBookings: [],
    feedbacks: [],
    lastConfirmedBooking: null
  };

  // =========================================================================
  // Helpers
  // =========================================================================
  function formatPeso(amount) {
    return `${CONFIG.currency}${Number(amount || 0).toLocaleString("en-PH")}`;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getActiveVehicle() {
    return DATA.vehicleSizes.find((v) => v.id === state.vehicleSizeId) || DATA.vehicleSizes[0];
  }

  function showToast(message) {
    const toast = document.getElementById("toast");
    toast.textContent = message;
    toast.classList.add("show");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => toast.classList.remove("show"), 2800);
  }

  function todayIsoDate() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function generateRefCode() {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `BAE-${yy}${mm}-${rand}`;
  }

  function getStatusClass(status) {
    const map = {
      Pending: "status-pending",
      Confirmed: "status-confirmed",
      "In Bay": "status-in-bay",
      Ready: "status-ready",
      Completed: "status-completed",
      Cancelled: "status-cancelled"
    };
    return map[status] || "status-pending";
  }

  // =========================================================================
  // Storage / API Layer (Works with Node Server OR Offline LocalStorage)
  // =========================================================================
  function readLocalBookings() {
    try {
      const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
      return raw ? JSON.parse(raw) : [];
    } catch {
      return [];
    }
  }

  function writeLocalBookings(list) {
    try {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(list));
    } catch {
      // Ignore quota issues
    }
  }

  async function detectApi() {
    if (window.location.protocol === "file:") {
      state.apiAvailable = false;
      return;
    }
    try {
      const res = await fetch("/api/health", { cache: "no-store" });
      state.apiAvailable = res.ok;
      if (res.ok) {
        const info = await res.json();
        state.lanFeedbackUrl = info.lanFeedbackUrl || null;
      }
    } catch {
      state.apiAvailable = false;
    }
  }

  function readLocalFeedbacks() {
    try {
      const raw = localStorage.getItem(LOCAL_FEEDBACK_KEY);
      if (raw) return JSON.parse(raw);
    } catch {
      // ignore
    }
    return [
      {
        id: "FB-1001",
        customerName: "Paolo Mendoza",
        rating: 5,
        services: ["Full Detailing Package", "Back to Zero"],
        vehicleType: "Midsize SUV",
        comment: "My Fortuner came out spotless! The interior looks brand new again and the ceramic coating gloss is incredible.",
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
      }
    ];
  }

  function writeLocalFeedbacks(list) {
    try {
      localStorage.setItem(LOCAL_FEEDBACK_KEY, JSON.stringify(list));
    } catch {
      // ignore
    }
  }

  async function loadLivePricing() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/pricing", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          if (d && d.pricing && Array.isArray(d.pricing.vehicleSizes)) {
            DATA = d.pricing;
            window.BAE_PRICING = d.pricing;
            return;
          }
        }
      } catch {
        // fallback below
      }
    }
    try {
      const localRaw = localStorage.getItem(LOCAL_PRICING_KEY);
      if (localRaw) {
        const parsed = JSON.parse(localRaw);
        if (parsed && Array.isArray(parsed.vehicleSizes)) {
          DATA = parsed;
          window.BAE_PRICING = parsed;
        }
      }
    } catch {
      // keep default DATA
    }
  }

  function updateHeroStartingRates() {
    const carEl = document.getElementById("heroCarWashRate");
    const motoEl = document.getElementById("heroMotoWashRate");
    const quickCar = document.getElementById("quickCarWashPrice");
    const quickWax = document.getElementById("quickHandWaxPrice");
    const quickDetail = document.getElementById("quickFullDetailPrice");
    const quickMoto = document.getElementById("quickMotoPrice");

    if (DATA.vehicleSizes.length) {
      const minCar = Math.min(...DATA.vehicleSizes.map((v) => Number(v.express.carWash || 0)));
      const minWax = Math.min(...DATA.vehicleSizes.map((v) => Number(v.express.handWax || 0)));
      if (carEl) carEl.textContent = formatPeso(minCar);
      if (quickCar) quickCar.textContent = `From ${formatPeso(minCar)}`;
      if (quickWax) quickWax.textContent = `From ${formatPeso(minWax)}`;
    }
    if (DATA.detailingPackages.length && quickDetail) {
      const full = DATA.detailingPackages[0];
      const minFull = Math.min(Number(full.prices.small || 0), Number(full.prices.medium || 0), Number(full.prices.large || 0));
      quickDetail.textContent = `From ${formatPeso(minFull)}`;
    }
    if (DATA.motorcycleRates.length) {
      const minMoto = Math.min(...DATA.motorcycleRates.map((m) => Number(m.washPrice || 0)));
      if (motoEl) motoEl.textContent = formatPeso(minMoto);
      if (quickMoto) quickMoto.textContent = `From ${formatPeso(minMoto)}`;
    }
  }

  async function fetchAllFeedbacks() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/feedbacks", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          return Array.isArray(data.feedbacks) ? data.feedbacks : [];
        }
      } catch {
        // fallback below
      }
    }
    return readLocalFeedbacks();
  }

  async function deleteFeedbackRecord(id) {
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/feedbacks/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (res.ok) return true;
      } catch {
        // fallback
      }
    }
    const next = readLocalFeedbacks().filter((f) => f.id !== id);
    writeLocalFeedbacks(next);
    return true;
  }

  async function fetchAllBookings() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/bookings", { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          return Array.isArray(data.bookings) ? data.bookings : [];
        }
      } catch {
        // Fallback below
      }
    }
    return readLocalBookings();
  }

  async function createBookingRecord(payload) {
    if (state.apiAvailable) {
      const res = await fetch("/api/bookings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok) return data.booking;
      if (res.status === 400 || res.status === 409) {
        const err = new Error(data.error || "Unable to complete booking.");
        err.status = res.status;
        throw err;
      }
    }
    const booking = {
      ...payload,
      id: payload.refCode || generateRefCode(),
      refCode: payload.refCode || generateRefCode(),
      status: payload.status || "Pending",
      paymentStatus: "Unpaid",
      paymentMethod: "",
      createdAt: new Date().toISOString()
    };
    const existing = readLocalBookings();
    existing.unshift(booking);
    writeLocalBookings(existing);
    return booking;
  }

  function parseSlotMinutes(slotStr) {
    const m = String(slotStr || "").trim().match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
    if (!m) return null;
    let h = Number(m[1]);
    const mins = Number(m[2]);
    const meridiem = m[3].toUpperCase();
    if (meridiem === "PM" && h !== 12) h += 12;
    if (meridiem === "AM" && h === 12) h = 0;
    return h * 60 + mins;
  }

  function isSlotPassed(dateStr, slotStr) {
    if (!dateStr) return false;
    const today = todayIsoDate();
    if (dateStr < today) return true;
    if (dateStr > today) return false;
    const slotMins = parseSlotMinutes(slotStr);
    if (slotMins === null) return false;
    const now = new Date();
    const nowMins = now.getHours() * 60 + now.getMinutes();
    return nowMins >= slotMins - 10;
  }

  async function fetchSlotAvailability(dateStr) {
    const targetDate = dateStr || document.getElementById("bookingDate")?.value || todayIsoDate();
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/bookings/availability?date=${encodeURIComponent(targetDate)}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          state.slotAvailability = {
            date: targetDate,
            maxPerSlot: Number(data.maxPerSlot || 3),
            counts: data.counts || {}
          };
          return state.slotAvailability;
        }
      } catch {
        // Fallback to local calculation below
      }
    }
    const counts = {};
    readLocalBookings().forEach((b) => {
      if (b.date !== targetDate || b.status === "Cancelled") return;
      counts[b.timeSlot] = (counts[b.timeSlot] || 0) + 1;
    });
    state.slotAvailability = { date: targetDate, maxPerSlot: 3, counts };
    return state.slotAvailability;
  }

  async function updateBookingStatus(refCode, newStatus) {
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(refCode)}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ status: newStatus })
        });
        if (res.ok) return true;
      } catch {
        // Fallback
      }
    }
    const list = readLocalBookings();
    const item = list.find((b) => b.refCode === refCode);
    if (item) {
      item.status = newStatus;
      writeLocalBookings(list);
      return true;
    }
    return false;
  }

  async function deleteBookingRecord(refCode) {
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(refCode)}`, {
          method: "DELETE"
        });
        if (res.ok) return true;
      } catch {
        // Fallback
      }
    }
    const list = readLocalBookings().filter((b) => b.refCode !== refCode);
    writeLocalBookings(list);
    return true;
  }

  async function lookupBooking(query) {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/bookings/lookup?q=${encodeURIComponent(q)}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          return data.bookings || [];
        }
      } catch {
        // Fallback
      }
    }
    const list = readLocalBookings();
    return list.filter(
      (b) =>
        (b.refCode || "").toLowerCase().includes(q) ||
        (b.customerPhone || "").replace(/\s+/g, "").toLowerCase().includes(q.replace(/\s+/g, ""))
    );
  }

  // =========================================================================
  // Cart Management & Duplicate / Inclusion Prevention Rules
  // =========================================================================
  const INCLUSION_RULES = {
    "detailing-full-detailing": {
      label: "Included in Full Detailing",
      covers: [
        "detailing-exterior-detailing",
        "detailing-interior-detailing",
        "express-carWash",
        "express-handWax",
        "express-engineWash",
        "express-waxDualAction",
        "back-to-zero",
        "labor-handwax-labor"
      ]
    },
    "detailing-exterior-detailing": {
      label: "Included in Exterior Detailing",
      covers: [
        "express-carWash",
        "express-handWax",
        "express-waxDualAction",
        "labor-handwax-labor"
      ]
    },
    "detailing-interior-detailing": {
      label: "Free w/ Interior Detailing",
      covers: ["back-to-zero"]
    },
    "express-handWax": {
      label: "Free w/ Hand Wax",
      covers: ["express-carWash", "labor-handwax-labor"]
    }
  };

  // Selecting one item in a group replaces any other item in the same group
  const EXCLUSIVE_GROUPS = [
    ["express-handWax", "express-waxDualAction", "labor-handwax-labor"],
    ["express-armorAll", "labor-armor-all-labor"],
    [
      "moto-wash-moto-under-350-wash",
      "moto-wax-moto-under-350-wash",
      "moto-wash-moto-400-above-wash",
      "moto-wax-moto-400-above-wash"
    ]
  ];

  function isMotoItem(item) {
    return Boolean(item && (item.category === "Motorcycle" || String(item.id || "").startsWith("moto-")));
  }

  function hasMotoInCart() {
    return state.cart.some(isMotoItem);
  }

  function hasCarInCart() {
    return state.cart.some((i) => !isMotoItem(i));
  }

  function resetPanelQuantities() {
    state.panelQuantities["paint-correction"] = 0;
    state.panelQuantities["panel-buffing"] = 0;
  }

  function isInCart(itemId) {
    return state.cart.some((i) => i.id === itemId);
  }

  function getInclusionReason(itemId) {
    for (const cartItem of state.cart) {
      const rule = INCLUSION_RULES[cartItem.id];
      if (rule && rule.covers.includes(itemId)) {
        return rule.label;
      }
    }
    return null;
  }

  function removeCoveredItemsFor(parentId) {
    const rule = INCLUSION_RULES[parentId];
    if (!rule) return [];
    const removedNames = [];
    state.cart = state.cart.filter((existing) => {
      if (rule.covers.includes(existing.id)) {
        removedNames.push(existing.name);
        return false;
      }
      return true;
    });
    return removedNames;
  }

  function toggleCartItem(item) {
    const idx = state.cart.findIndex((i) => i.id === item.id);
    if (idx >= 0) {
      state.cart.splice(idx, 1);
      showToast(`Removed ${item.name}`);
      renderAllDynamicSections();
      return;
    }

    // Prevent adding an item already included in a selected package
    const includedReason = getInclusionReason(item.id);
    if (includedReason) {
      showToast(`${item.name} is already ${includedReason.toLowerCase()}.`);
      return;
    }

    // Enforce 1 vehicle per booking: cannot mix Car/4-Wheel services with Motorcycle Wash
    const addingMoto = isMotoItem(item);
    let vehicleSwitchedMsg = null;
    if (addingMoto && hasCarInCart()) {
      state.cart = state.cart.filter(isMotoItem);
      resetPanelQuantities();
      vehicleSwitchedMsg = "1 vehicle per booking — switched to Motorcycle (cleared car services).";
    } else if (!addingMoto && hasMotoInCart()) {
      state.cart = state.cart.filter((i) => !isMotoItem(i));
      vehicleSwitchedMsg = "1 vehicle per booking — switched to Car services (removed Motorcycle Wash).";
    }

    // Sync booking vehicle dropdown with Car vs Motorcycle mode
    const vehicleSelect = document.getElementById("bookingVehicleSize");
    if (vehicleSelect) {
      vehicleSelect.value = addingMoto ? "motorcycle" : state.vehicleSizeId;
    }

    // Smart upgrade: Exterior Detailing + Interior Detailing -> Full Detailing Package (saves ₱500 + Free Engine Detailing!)
    const isCombiningExtAndInt =
      (item.id === "detailing-exterior-detailing" && isInCart("detailing-interior-detailing")) ||
      (item.id === "detailing-interior-detailing" && isInCart("detailing-exterior-detailing"));

    if (isCombiningExtAndInt) {
      const fullPkg = DATA.detailingPackages.find((p) => p.id === "full-detailing");
      const tier = state.detailingTier;
      removeCoveredItemsFor("detailing-full-detailing");
      state.cart.push({
        id: "detailing-full-detailing",
        category: "Detailing Package",
        name: fullPkg.name,
        detail: `${tier.toUpperCase()} Size Tier`,
        price: fullPkg.prices[tier],
        sizeDependent: "detailing",
        pkgId: "full-detailing"
      });
      showToast("Upgraded to Full Detailing Package — you save ₱500 + FREE Engine Detailing!");
      renderAllDynamicSections();
      return;
    }

    // Remove mutually exclusive alternatives (e.g., Wash vs Wash+Wax, Hand Wax vs Dual Action Wax)
    const replacedNames = [];
    for (const group of EXCLUSIVE_GROUPS) {
      if (group.includes(item.id)) {
        state.cart = state.cart.filter((existing) => {
          if (existing.id !== item.id && group.includes(existing.id)) {
            replacedNames.push(existing.name);
            return false;
          }
          return true;
        });
      }
    }

    // Remove smaller services already covered by this newly added package
    const coveredRemoved = removeCoveredItemsFor(item.id);
    state.cart.push(item);

    if (vehicleSwitchedMsg) {
      showToast(vehicleSwitchedMsg);
    } else if (coveredRemoved.length) {
      showToast(`Added ${item.name} — removed included duplicate (${coveredRemoved.join(", ")})`);
    } else if (replacedNames.length) {
      showToast(`Switched from ${replacedNames.join(", ")} to ${item.name} (${formatPeso(item.price)})`);
    } else {
      showToast(`Added ${item.name} (${formatPeso(item.price)})`);
    }
    renderAllDynamicSections();
  }

  function syncDetailingPricesWithTier() {
    const tier = state.detailingTier;
    state.cart.forEach((item) => {
      if (item.sizeDependent === "detailing" && item.pkgId) {
        const pkg = DATA.detailingPackages.find((p) => p.id === item.pkgId);
        if (pkg) {
          item.price = pkg.prices[tier];
          item.detail = `${tier.toUpperCase()} Size Tier`;
        }
      }
    });
  }

  function updatePanelAddon(addonId, delta) {
    const addon = DATA.perPanelAddons.find((a) => a.id === addonId);
    if (!addon) return;
    const nextQty = Math.max(0, Math.min(20, (state.panelQuantities[addonId] || 0) + delta));
    state.panelQuantities[addonId] = nextQty;

    // Adding a car panel add-on clears any motorcycle service (1 vehicle per booking)
    if (nextQty > 0 && hasMotoInCart()) {
      state.cart = state.cart.filter((i) => !isMotoItem(i));
      const vehicleSelect = document.getElementById("bookingVehicleSize");
      if (vehicleSelect) vehicleSelect.value = state.vehicleSizeId;
      showToast("1 vehicle per booking — switched to Car services (removed Motorcycle Wash).");
    }

    const cartId = `panel-${addonId}`;
    const existingIdx = state.cart.findIndex((i) => i.id === cartId);
    if (nextQty === 0) {
      if (existingIdx >= 0) state.cart.splice(existingIdx, 1);
    } else {
      const updated = {
        id: cartId,
        category: "Add-on",
        name: `${addon.name} (${nextQty} ${nextQty === 1 ? "panel" : "panels"})`,
        detail: `${formatPeso(addon.price)} per panel`,
        price: addon.price * nextQty,
        sizeDependent: false
      };
      if (existingIdx >= 0) state.cart[existingIdx] = updated;
      else state.cart.push(updated);
    }
    renderAllDynamicSections();
  }

  function syncCartPricesWithVehicleSize() {
    const vehicle = getActiveVehicle();
    state.cart.forEach((item) => {
      if (item.sizeDependent === "express") {
        item.price = vehicle.express[item.serviceKey];
        item.detail = `${vehicle.name} (${vehicle.code})`;
      } else if (item.sizeDependent === "backToZero") {
        item.price = vehicle.backToZero;
        item.detail = `${vehicle.name} (${vehicle.code})`;
      } else if (item.sizeDependent === "labor") {
        item.price = vehicle.labor[item.serviceKey];
        item.detail = `${vehicle.name} (${vehicle.code})`;
      }
    });
    syncDetailingPricesWithTier();
  }

  function getCartTotal() {
    return state.cart.reduce((sum, item) => sum + Number(item.price || 0), 0);
  }

  // =========================================================================
  // Rendering Functions
  // =========================================================================
  function applyBusinessConfig() {
    document.getElementById("heroHoursText").textContent = `${CONFIG.hours.daily} • ${CONFIG.locationShort}`;
    document.getElementById("contactAddress").textContent = CONFIG.address;
    document.getElementById("contactHours").textContent = CONFIG.hours.daily;
    document.getElementById("contactPhone").textContent = CONFIG.phoneDisplay;
    const emailEl = document.getElementById("contactEmail");
    if (emailEl) emailEl.textContent = CONFIG.email;
    const fbNameEl = document.getElementById("contactFbName");
    if (fbNameEl && CONFIG.facebookName) fbNameEl.textContent = `Facebook: ${CONFIG.facebookName}`;
    document.getElementById("callLink").href = `tel:${CONFIG.phoneRaw}`;
    const emailLink = document.getElementById("emailLink");
    if (emailLink) emailLink.href = `mailto:${CONFIG.email}`;
    document.getElementById("fbLink").href = CONFIG.facebookUrl;
    const dirLink = document.getElementById("directionsLink");
    if (dirLink && CONFIG.mapExternalUrl) dirLink.href = CONFIG.mapExternalUrl;
    document.getElementById("currentYear").textContent = String(new Date().getFullYear());

    const mapIframe = document.getElementById("googleMapIframe");
    mapIframe.src = `https://maps.google.com/maps?q=${encodeURIComponent(CONFIG.mapQuery)}&t=&z=16&ie=UTF8&iwloc=&output=embed`;
  }

  const VEHICLE_SIZE_IMAGES = {
    small: "assets/vehicles/cars/small.png",
    medium: "assets/vehicles/cars/medium.png",
    largeA: "assets/vehicles/cars/large-a.png",
    largeB: "assets/vehicles/cars/large-b.png",
    xlarge: "assets/vehicles/cars/xl.png",
    xxlarge: "assets/vehicles/cars/2xl.png",
    van: "assets/vehicles/cars/van.png"
  };

  function renderVehicleTabs() {
    const container = document.getElementById("vehicleTabs");
    const vehicle = getActiveVehicle();
    document.getElementById("selectedVehicleExamples").textContent = `Common models: ${vehicle.examples}`;
    document.getElementById("laborActiveSizeLabel").textContent = vehicle.name;

    container.innerHTML = DATA.vehicleSizes
      .map((v) => {
        const imgSrc = VEHICLE_SIZE_IMAGES[v.id] || "";
        return `
        <button type="button"
          class="vehicle-tab ${v.id === state.vehicleSizeId ? "active" : ""}"
          data-vehicle-id="${v.id}"
          role="tab"
          aria-selected="${v.id === state.vehicleSizeId}">
          ${
            imgSrc
              ? `<div class="vehicle-tab-img-wrap">
                   <img src="${imgSrc}" alt="${escapeHtml(v.name)} reference" class="vehicle-tab-img" loading="lazy" />
                 </div>`
              : ""
          }
          <span class="vehicle-tab-code">${escapeHtml(v.code)}</span>
          <span class="vehicle-tab-name">${escapeHtml(v.name)}</span>
        </button>`;
      })
      .join("");

    // Sync select dropdown in booking form
    const select = document.getElementById("bookingVehicleSize");
    if (!select.options.length) {
      select.innerHTML = DATA.vehicleSizes
        .map((v) => `<option value="${v.id}">${escapeHtml(v.name)} (${escapeHtml(v.code)})</option>`)
        .join("");
      select.innerHTML += `<option value="motorcycle">Motorcycle / Big Bike</option>`;
    }
    if (select.value !== "motorcycle") {
      select.value = state.vehicleSizeId;
    }
  }

  function renderExpressServices() {
    const grid = document.getElementById("expressServicesGrid");
    const vehicle = getActiveVehicle();

    grid.innerHTML = DATA.expressServices
      .map((svc) => {
        const price = vehicle.express[svc.key];
        const cartId = `express-${svc.key}`;
        const added = isInCart(cartId);
        const includedReason = !added ? getInclusionReason(cartId) : null;
        return `
          <article class="service-card ${added ? "selected" : ""} ${includedReason ? "included-muted" : ""}">
            <div>
              <div class="service-card-top">
                <span class="service-badge">${escapeHtml(svc.badge)}</span>
                <span class="service-duration">${escapeHtml(svc.duration)}</span>
              </div>
              <h3 class="service-name">${escapeHtml(svc.name)}</h3>
              <p class="service-desc">${escapeHtml(svc.description)}</p>
            </div>
            <div class="service-footer">
              <div class="price-tag">
                ${includedReason ? `<span style="color: var(--tone-green); font-size:1.35rem;">FREE / INCLUDED</span>` : formatPeso(price)}
                <span class="price-unit">${includedReason ? escapeHtml(includedReason) : `${escapeHtml(vehicle.shortName)} rate`}</span>
              </div>
              <button type="button"
                class="btn btn-sm ${added ? "btn-added" : includedReason ? "btn-included" : "btn-outline"}"
                ${includedReason ? "disabled" : ""}
                data-action="toggle-express"
                data-key="${svc.key}">
                ${added ? "✓ Added" : includedReason ? "✓ Included" : "+ Add"}
              </button>
            </div>
          </article>`;
      })
      .join("");
  }

  function renderDetailingPackages() {
    const grid = document.getElementById("detailingPackagesGrid");

    document.querySelectorAll("#detailingTierSwitcher .tier-btn").forEach((btn) => {
      const isActive = btn.dataset.tier === state.detailingTier;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-selected", String(isActive));
    });

    grid.innerHTML = DATA.detailingPackages
      .map((pkg) => {
        const price = pkg.prices[state.detailingTier];
        const cartId = `detailing-${pkg.id}`;
        const added = isInCart(cartId);
        const includedReason = !added ? getInclusionReason(cartId) : null;
        return `
          <article class="package-card ${pkg.featured ? "featured" : ""} ${includedReason ? "included-muted" : ""}">
            <div>
              <span class="package-badge">${escapeHtml(pkg.badge)}</span>
              <h3 class="package-title">${escapeHtml(pkg.name)}</h3>
              <p style="font-size: 0.82rem; color: var(--text-muted);">${escapeHtml(pkg.subtitle)}</p>
              <div class="package-price">${formatPeso(price)}</div>
              <div class="package-tier-note">
                ${state.detailingTier.toUpperCase()} tier • Est. ${escapeHtml(pkg.duration)}
              </div>
              <ul class="package-list">
                ${pkg.inclusions.map((inc) => `<li>${escapeHtml(inc)}</li>`).join("")}
              </ul>
            </div>
            <button type="button"
              class="btn ${added ? "btn-added" : includedReason ? "btn-included" : pkg.featured ? "btn-primary" : "btn-outline"}"
              style="width: 100%;"
              ${includedReason ? "disabled" : ""}
              data-action="toggle-detailing"
              data-pkg-id="${pkg.id}">
              ${added ? "✓ Added to Booking" : includedReason ? `✓ ${escapeHtml(includedReason)}` : `Select ${pkg.name.split(" ")[0]} Package`}
            </button>
          </article>`;
      })
      .join("");
  }

  function renderDetailingAddons() {
    const row = document.getElementById("detailingAddonsRow");
    const vehicle = getActiveVehicle();
    const btzCartId = "back-to-zero";
    const btzAdded = isInCart(btzCartId);
    const btzIncluded = !btzAdded ? getInclusionReason(btzCartId) : null;

    const panelCards = DATA.perPanelAddons
      .map((addon) => {
        const qty = state.panelQuantities[addon.id] || 0;
        return `
          <div class="addon-box">
            <div>
              <span class="service-badge">Per Panel Rate</span>
              <h4 style="margin-top: 10px;">${escapeHtml(addon.name)}</h4>
              <p class="service-desc" style="margin-top: 6px;">${escapeHtml(addon.description)}</p>
            </div>
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 12px; border-top: 1px solid var(--border-subtle);">
              <div class="price-tag">
                ${formatPeso(addon.price)}
                <span class="price-unit">${escapeHtml(addon.unit)}</span>
              </div>
              <div class="stepper" aria-label="${escapeHtml(addon.name)} panel count">
                <button type="button" data-action="panel-dec" data-addon-id="${addon.id}" aria-label="Decrease panels">−</button>
                <span>${qty}</span>
                <button type="button" data-action="panel-inc" data-addon-id="${addon.id}" aria-label="Increase panels">+</button>
              </div>
            </div>
          </div>`;
      })
      .join("");

    const btzChipsHtml = DATA.vehicleSizes
      .map((v) => `<span class="btz-chip">${escapeHtml(v.code)}: <strong>${formatPeso(v.backToZero)}</strong></span>`)
      .join("");

    const btzCard = `
      <div class="addon-box ${btzIncluded ? "included-muted" : ""}">
        <div>
          <span class="service-badge">Cabin Sanitation</span>
          <h4 style="margin-top: 10px;">Back to Zero (Bac to Zero)</h4>
          <p class="service-desc" style="margin-top: 6px;">
            Antibacterial misting that eliminates bacteria, smoke smell, and musty cabin odors.
          </p>
          <div class="btz-chips">${btzChipsHtml}</div>
        </div>
        <div style="display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 12px; border-top: 1px solid var(--border-subtle);">
          <div class="price-tag">
            ${btzIncluded ? `<span style="color: var(--tone-green); font-size:1.35rem;">FREE / INCLUDED</span>` : formatPeso(vehicle.backToZero)}
            <span class="price-unit">${btzIncluded ? escapeHtml(btzIncluded) : `${escapeHtml(vehicle.shortName)} rate`}</span>
          </div>
          <button type="button"
            class="btn btn-sm ${btzAdded ? "btn-added" : btzIncluded ? "btn-included" : "btn-outline"}"
            ${btzIncluded ? "disabled" : ""}
            data-action="toggle-btz">
            ${btzAdded ? "✓ Added" : btzIncluded ? "✓ Included" : "+ Add Back to Zero"}
          </button>
        </div>
      </div>`;

    row.innerHTML = panelCards + btzCard;
  }

  function renderMotoAndLabor() {
    const motoContainer = document.getElementById("motoList");
    motoContainer.innerHTML = DATA.motorcycleRates
      .map((m) => {
        const washId = `moto-wash-${m.id}`;
        const waxId = `moto-wax-${m.id}`;
        const washAdded = isInCart(washId);
        const waxAdded = isInCart(waxId);
        return `
          <div class="moto-item">
            <div class="moto-head">
              <span class="moto-title">${escapeHtml(m.category)}</span>
              <span class="service-badge">Motorcycle</span>
            </div>
            <p style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(m.examples)}</p>
            <div class="moto-actions">
              <button type="button"
                class="btn btn-sm ${washAdded ? "btn-added" : "btn-outline"}"
                data-action="toggle-moto"
                data-moto-id="${m.id}"
                data-variant="wash">
                ${washAdded ? "✓" : "+"} Wash • ${formatPeso(m.washPrice)}
              </button>
              <button type="button"
                class="btn btn-sm ${waxAdded ? "btn-added" : "btn-primary"}"
                data-action="toggle-moto"
                data-moto-id="${m.id}"
                data-variant="wax">
                ${waxAdded ? "✓" : "+"} With Wax • ${formatPeso(m.withWaxPrice)}
              </button>
            </div>
          </div>`;
      })
      .join("");

    const laborContainer = document.getElementById("laborList");
    const vehicle = getActiveVehicle();
    const buildLaborSummary = (key) =>
      DATA.vehicleSizes
        .map((v) => `${v.code}-${formatPeso(v.labor[key])}`)
        .join(" • ");

    laborContainer.innerHTML = DATA.laborServices
      .map((svc) => {
        const price = svc.flatPrice ?? vehicle.labor[svc.key];
        const cartId = `labor-${svc.id}`;
        const added = isInCart(cartId);
        const includedReason = !added ? getInclusionReason(cartId) : null;
        return `
          <div class="labor-item ${includedReason ? "included-muted" : ""}">
            <div>
              <div style="font-weight: 700; font-size: 0.94rem;">${escapeHtml(svc.name)}</div>
              <div style="font-size: 0.8rem; color: var(--text-muted);">${escapeHtml(svc.description)}</div>
              ${svc.key ? `<div class="labor-rates-inline">${buildLaborSummary(svc.key)}</div>` : `<div class="labor-rates-inline">Flat labor charge across all vehicle sizes</div>`}
            </div>
            <div style="text-align: right; flex-shrink: 0;">
              <div style="font-family: var(--font-display); font-size: 1.45rem; font-weight: 800; font-style: italic; margin-bottom: 6px;">
                ${includedReason ? `<span style="color: var(--tone-green); font-size:1rem;">COVERED</span>` : formatPeso(price)}
              </div>
              <button type="button"
                class="btn btn-sm ${added ? "btn-added" : includedReason ? "btn-included" : "btn-outline"}"
                ${includedReason ? "disabled" : ""}
                data-action="toggle-labor"
                data-labor-id="${svc.id}">
                ${added ? "✓ Added" : includedReason ? "✓ Included" : "+ Add"}
              </button>
            </div>
          </div>`;
      })
      .join("");
  }

  function renderFullPriceMatrix() {
    const table = document.getElementById("fullPriceMatrixTable");
    const headers = DATA.expressServices.map((s) => `<th>${escapeHtml(s.name)}</th>`).join("");
    const rows = DATA.vehicleSizes
      .map((v) => {
        const cells = DATA.expressServices
          .map((s) => `<td class="price-cell">${formatPeso(v.express[s.key])}</td>`)
          .join("");
        return `
          <tr class="${v.id === state.vehicleSizeId ? "active-row" : ""}" data-select-vehicle="${v.id}" style="cursor: pointer;">
            <td>
              <strong style="color: var(--text-primary);">${escapeHtml(v.name)}</strong>
              <div style="font-size: 0.74rem; color: var(--text-muted);">${escapeHtml(v.examples)}</div>
            </td>
            ${cells}
          </tr>`;
      })
      .join("");

    table.innerHTML = `
      <thead>
        <tr>
          <th>Vehicle Size / Category</th>
          ${headers}
        </tr>
      </thead>
      <tbody>${rows}</tbody>`;
  }

  function renderTimeSlots() {
    const grid = document.getElementById("timeSlotsGrid");
    const dateVal = document.getElementById("bookingDate")?.value || todayIsoDate();
    const maxPerSlot = Number(state.slotAvailability.maxPerSlot || 3);
    const counts = state.slotAvailability.date === dateVal ? state.slotAvailability.counts || {} : {};

    const slotStates = CONFIG.hours.slots.map((slot) => {
      const passed = isSlotPassed(dateVal, slot);
      const booked = Number(counts[slot] || 0);
      const remaining = Math.max(0, maxPerSlot - booked);
      const full = remaining === 0;
      const disabled = passed || full;
      return { slot, passed, booked, remaining, full, disabled };
    });

    // Auto-pick first available slot if current selection is passed or full
    const currentState = slotStates.find((s) => s.slot === state.selectedTimeSlot);
    if (!currentState || currentState.disabled) {
      const firstOpen = slotStates.find((s) => !s.disabled);
      state.selectedTimeSlot = firstOpen ? firstOpen.slot : "";
    }

    grid.innerHTML = slotStates
      .map((s) => {
        const metaText = s.passed
          ? "Passed"
          : s.full
          ? "FULL"
          : `${s.remaining} ${s.remaining === 1 ? "slot" : "slots"}`;
        return `
        <button type="button"
          class="slot-btn ${s.slot === state.selectedTimeSlot && !s.disabled ? "active" : ""} ${s.disabled ? "disabled" : ""} ${s.full && !s.passed ? "full" : ""}"
          data-slot="${escapeHtml(s.slot)}"
          ${s.disabled ? "disabled aria-disabled=\"true\"" : ""}>
          <span>${escapeHtml(s.slot)}</span>
          <span class="slot-meta">${metaText}</span>
        </button>`;
      })
      .join("");
    document.getElementById("selectedTimeSlot").value = state.selectedTimeSlot;
  }

  function renderCartSummary() {
    const vehicle = getActiveVehicle();
    const total = getCartTotal();
    const count = state.cart.length;

    const motoMode = hasMotoInCart() || document.getElementById("bookingVehicleSize")?.value === "motorcycle";
    document.getElementById("navCartCount").textContent = String(count);
    document.getElementById("navCartTotal").textContent = formatPeso(total);
    document.getElementById("summaryTotalPrice").textContent = formatPeso(total);
    document.getElementById("summaryVehicleLabel").textContent = motoMode
      ? "Vehicle: Motorcycle / Big Bike • 1 vehicle per booking"
      : `Vehicle: ${vehicle.name} (${vehicle.code}) • 1 vehicle per booking`;

    const stickyBar = document.getElementById("mobileStickyBook");
    if (stickyBar) {
      const showBar = count > 0;
      stickyBar.classList.toggle("visible", showBar);
      document.body.classList.toggle("has-sticky-bar", showBar);
      document.getElementById("mobileStickyCount").textContent = `${count} ${count === 1 ? "service" : "services"} selected`;
      document.getElementById("mobileStickyTotal").textContent = formatPeso(total);
    }

    const itemsWrap = document.getElementById("summaryItems");
    if (!count) {
      itemsWrap.innerHTML = `
        <div class="summary-empty">
          <p style="font-weight: 700; color: var(--text-primary); margin-bottom: 6px;">No services selected yet.</p>
          <p style="max-width: 320px; line-height: 1.6; text-wrap: balance;">
            Pick any <strong>Carwash</strong>, <strong>Detailing Package</strong>, or <strong>Motorcycle Wash</strong> above, or submit a general appointment directly.
          </p>
        </div>`;
      return;
    }

    itemsWrap.innerHTML = state.cart
      .map(
        (item) => `
        <div class="summary-item">
          <div>
            <div class="summary-item-name">${escapeHtml(item.name)}</div>
            <div class="summary-item-meta">${escapeHtml(item.category)} • ${escapeHtml(item.detail)}</div>
          </div>
          <div class="summary-item-right">
            <strong>${formatPeso(item.price)}</strong>
            <button type="button" class="remove-item-btn" data-remove-cart="${escapeHtml(item.id)}" aria-label="Remove ${escapeHtml(item.name)}">&times;</button>
          </div>
        </div>`
      )
      .join("");
  }

  function renderAllDynamicSections() {
    renderVehicleTabs();
    renderExpressServices();
    renderDetailingPackages();
    renderDetailingAddons();
    renderMotoAndLabor();
    renderFullPriceMatrix();
    renderCartSummary();
  }

  // =========================================================================
  // Modals & Receipt
  // =========================================================================
  function openModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.add("open");
  }

  function closeModal(id) {
    const el = document.getElementById(id);
    if (el) el.classList.remove("open");
  }

  function showBookingReceipt(booking) {
    state.lastConfirmedBooking = booking;
    document.getElementById("receiptCode").textContent = booking.refCode;

    const isHome = booking.serviceLocation === "Home Service";
    const servicesHtml = (booking.services || []).length
      ? booking.services
          .map(
            (s) =>
              `<div style="display:flex; justify-content:space-between; padding:6px 0; border-bottom:1px solid var(--border-subtle);">
                <span>${escapeHtml(s.name)} <small style="color:var(--text-muted);">(${escapeHtml(s.detail || s.category || "")})</small></span>
                <strong>${formatPeso(s.price)}</strong>
              </div>`
          )
          .join("")
      : `<div style="color:var(--text-muted);">${isHome ? "General Home Service Assessment (Services to be confirmed on-site)" : "General Bay Reservation (Services to be confirmed on-site)"}</div>`;

    document.getElementById("receiptBody").innerHTML = `
      <div style="display:grid; grid-template-columns:1fr 1fr; gap:10px; margin-bottom:14px; background:var(--bg-secondary); padding:14px; border-radius:10px;">
        <div><small style="color:var(--text-muted);">Customer</small><br/><strong>${escapeHtml(booking.customerName)}</strong></div>
        <div><small style="color:var(--text-muted);">Mobile</small><br/><strong>${escapeHtml(booking.customerPhone)}</strong></div>
        <div><small style="color:var(--text-muted);">Schedule</small><br/><strong>${escapeHtml(booking.date)} @ ${escapeHtml(booking.timeSlot)}</strong></div>
        <div><small style="color:var(--text-muted);">Vehicle</small><br/><strong>${escapeHtml(booking.vehicleSizeLabel)}${booking.vehicleModel ? " • " + escapeHtml(booking.vehicleModel) : ""}</strong></div>
        <div style="grid-column:1 / -1;">
          <small style="color:var(--text-muted);">Service Location</small><br/>
          ${
            isHome
              ? `<div style="display:flex; flex-wrap:wrap; gap:6px; margin-top:4px;">
                   <span class="home-service-badge">Home Service</span>
                   ${booking.homeWashType === "Waterless Car Wash" ? `<span class="waterless-badge">Waterless Car Wash</span>` : ""}
                 </div>
                 <div style="font-size:0.86rem; font-weight:600; margin-top:4px;">${escapeHtml(booking.serviceAddress || "")}</div>
                 ${booking.serviceLandmark ? `<div style="font-size:0.78rem; color:var(--text-muted); margin-top:2px;">Landmark: ${escapeHtml(booking.serviceLandmark)}</div>` : ""}`
              : `<strong>In-Shop Bay — SM City Bicutan Bldg. A</strong>`
          }
        </div>
      </div>
      <div style="margin-bottom:12px;">
        <div style="font-weight:700; margin-bottom:6px;">Selected Services</div>
        ${servicesHtml}
      </div>
      <div style="display:flex; justify-content:space-between; align-items:baseline; font-size:1.15rem; padding-top:8px;">
        <strong>Estimated Total</strong>
        <strong style="color:#e11d48; font-size:1.5rem; font-family:var(--font-display); font-style:italic;">${formatPeso(booking.estimatedTotal)}</strong>
      </div>
      ${
        isHome
          ? `<div style="margin-top:8px; font-size:0.78rem; color:var(--text-muted);">${
              booking.homeWashType === "Waterless Car Wash"
                ? "Note: Waterless Car Wash selected (no water/power needed). Final Waterless rate & location-based transport fee will be confirmed upon booking."
                : "Note: Location-based transport fee (if applicable) will be confirmed upon booking. Water source & electrical outlet required on-site."
            }</div>`
          : ""
      }
      ${booking.notes ? `<div style="margin-top:10px; font-size:0.84rem; color: var(--text-secondary);"><strong>Notes:</strong> ${escapeHtml(booking.notes)}</div>` : ""}
    `;
    openModal("receiptModal");
  }

  function buildShareableBookingText(b) {
    const isHome = b.serviceLocation === "Home Service";
    const isWaterless = isHome && b.homeWashType === "Waterless Car Wash";
    const svcLines = (b.services || []).map((s) => `• ${s.name} - ${formatPeso(s.price)}`).join("\n") || "• General Service Assessment";
    return [
      `🚗 BICUTAN AUTO EXCHANGE — BOOKING CONFIRMATION`,
      `Ref Code: ${b.refCode}`,
      `Service Mode: ${isHome ? (isWaterless ? "Home Service (Waterless Car Wash)" : "Home Service (Water & Power Available)") : "In-Shop Bay (SM City Bicutan Bldg. A)"}`,
      isHome && b.serviceAddress ? `Home Address: ${b.serviceAddress}` : "",
      isHome && b.serviceLandmark ? `Landmark: ${b.serviceLandmark}` : "",
      `Name: ${b.customerName}`,
      `Mobile: ${b.customerPhone}`,
      `Vehicle: ${b.vehicleSizeLabel}${b.vehicleModel ? ` (${b.vehicleModel})` : ""}`,
      `Schedule: ${b.date} at ${b.timeSlot}`,
      !isHome ? `Visit Type: ${b.visitType || "Wait at Lounge"}` : "",
      `Services:\n${svcLines}`,
      `Estimated Total: ${formatPeso(b.estimatedTotal)}${isHome ? (isWaterless ? " (Waterless rate & transport fee confirmed upon booking)" : " (+ transport fee depending on location)") : ""}`,
      b.notes ? `Notes: ${b.notes}` : ""
    ]
      .filter(Boolean)
      .join("\n");
  }

  // =========================================================================
  // Live Customer Reviews & Owner QR Code Presenter
  // =========================================================================
  function renderStarsText(rating) {
    const r = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
    return "★".repeat(r) + "☆".repeat(5 - r);
  }

  function computeStats(list) {
    const count = list.length;
    const breakdown = { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 };
    let sum = 0;
    list.forEach((f) => {
      const r = Math.min(5, Math.max(1, Math.round(Number(f.rating) || 5)));
      breakdown[r] += 1;
      sum += r;
    });
    return {
      count,
      average: count ? (sum / count).toFixed(1) : "5.0",
      breakdown
    };
  }

  async function loadAndRenderReviews() {
    state.feedbacks = await fetchAllFeedbacks();
    renderPublicReviews();
    if (state.adminUnlocked) {
      renderAdminFeedbacks();
    }
  }

  function renderPublicReviews() {
    const summaryEl = document.getElementById("reviewsSummaryCard");
    const gridEl = document.getElementById("reviewsGrid");
    if (!summaryEl || !gridEl) return;

    const list = state.feedbacks;
    const stats = computeStats(list);

    const barsHtml = [5, 4, 3, 2, 1]
      .map((star) => {
        const cnt = stats.breakdown[star] || 0;
        const pct = stats.count ? Math.round((cnt / stats.count) * 100) : 0;
        return `
          <div class="rating-bar-row">
            <span>${star} ★</span>
            <div class="rating-bar-track"><div class="rating-bar-fill" style="width:${pct}%;"></div></div>
            <span style="text-align:right;">${cnt}</span>
          </div>`;
      })
      .join("");

    summaryEl.innerHTML = `
      <div class="rating-big-score">${escapeHtml(stats.average)}</div>
      <div class="stars-row" style="margin: 8px 0 4px;">${renderStarsText(Math.round(Number(stats.average)))}</div>
      <div style="font-size: 0.84rem; color: var(--text-muted);">
        Based on <strong>${stats.count}</strong> customer ${stats.count === 1 ? "review" : "reviews"}
      </div>
      <div class="rating-bars">${barsHtml}</div>
      <a href="feedback.html" class="btn btn-primary btn-sm" style="width: 100%;">Write a Review</a>
    `;

    if (!list.length) {
      gridEl.innerHTML = `<div class="review-card" style="grid-column:1/-1; text-align:center; color:var(--text-muted);">No reviews yet. Be the first to rate Bicutan Auto Exchange!</div>`;
      return;
    }

    gridEl.innerHTML = list
      .slice(0, 6)
      .map((fb) => {
        const dateLabel = fb.createdAt ? new Date(fb.createdAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "";
        const tags = (fb.services || [])
          .map((s) => `<span class="review-tag">${escapeHtml(s)}</span>`)
          .join("");
        return `
          <article class="review-card">
            <div>
              <div class="review-card-top">
                <div>
                  <strong>${escapeHtml(fb.customerName || "Verified Customer")}</strong>
                  <div style="font-size: 0.76rem; color: var(--text-muted); display: flex; flex-wrap: wrap; align-items: center; gap: 6px; margin-top: 2px;">
                    <span>${fb.vehicleType ? escapeHtml(fb.vehicleType) + " • " : ""}${escapeHtml(dateLabel)}</span>
                    ${fb.serviceLocation === "Home Service" ? `<span class="home-service-badge">Home Service</span>` : ""}
                  </div>
                </div>
                <div class="stars-row" style="font-size: 1rem;">${renderStarsText(fb.rating)}</div>
              </div>
              <p style="font-size: 0.88rem; color: var(--text-secondary); margin-top: 10px; line-height: 1.55;">
                ${fb.comment ? `"${escapeHtml(fb.comment)}"` : "Rated " + fb.rating + " out of 5 stars."}
              </p>
            </div>
            <div class="review-tags">${tags}</div>
          </article>`;
      })
      .join("");
  }

  function getDefaultFeedbackUrl() {
    if (window.location.protocol === "file:") {
      return "https://bicutanautoexchange.ph/feedback.html";
    }
    const isLocalhost = ["localhost", "127.0.0.1"].includes(window.location.hostname);
    if (isLocalhost && state.lanFeedbackUrl) {
      return state.lanFeedbackUrl;
    }
    return `${window.location.origin}/feedback.html`;
  }

  function renderOwnerQrCodes(customUrl) {
    const input = document.getElementById("qrTargetUrlInput");
    const url = (customUrl || (input && input.value.trim()) || getDefaultFeedbackUrl()).trim();
    if (input && !input.value.trim()) {
      input.value = url;
    }

    const ownerCanvas = document.getElementById("ownerQrCanvas");
    const fsCanvas = document.getElementById("fullscreenQrCanvas");
    const fsLabel = document.getElementById("fullscreenQrUrlLabel");

    if (window.BAE_QR && ownerCanvas) {
      try {
        window.BAE_QR.renderToCanvas(ownerCanvas, url, 240);
        if (fsCanvas) window.BAE_QR.renderToCanvas(fsCanvas, url, 290);
        if (fsLabel) fsLabel.textContent = url;
      } catch (err) {
        showToast(err.message || "Could not generate QR code");
      }
    }
  }

  function switchAdminTab(tabName) {
    state.activeAdminTab = tabName;
    document.querySelectorAll("#adminTabs .admin-tab-btn").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.adminTab === tabName);
    });
    document.getElementById("adminTabBookings").style.display = tabName === "bookings" ? "block" : "none";
    document.getElementById("adminTabFeedbacks").style.display = tabName === "feedbacks" ? "block" : "none";
    document.getElementById("adminTabQr").style.display = tabName === "qr" ? "block" : "none";

    if (tabName === "feedbacks") renderAdminFeedbacks();
    if (tabName === "qr") renderOwnerQrCodes();
  }

  function renderAdminFeedbacks() {
    const kpiWrap = document.getElementById("adminFeedbackKpis");
    const tbody = document.getElementById("adminFeedbacksBody");
    const starFilter = document.getElementById("adminFeedbackStarFilter").value;
    const all = state.feedbacks;
    const stats = computeStats(all);
    const fiveStarCount = stats.breakdown[5] || 0;

    kpiWrap.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-amber);">${stats.average} ★</div>
        <div class="kpi-label">Average Rating</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val">${stats.count}</div>
        <div class="kpi-label">Total Reviews</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-green);">${fiveStarCount}</div>
        <div class="kpi-label">5-Star Ratings</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-rose);">${stats.count ? Math.round((fiveStarCount / stats.count) * 100) : 0}%</div>
        <div class="kpi-label">5-Star Satisfaction</div>
      </div>`;

    const filtered = all.filter((f) => starFilter === "all" || Number(f.rating) === Number(starFilter));
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:28px; color:var(--text-muted);">No feedback records match this rating filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((f) => {
        const dt = f.createdAt ? new Date(f.createdAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "";
        const tags = (f.services || []).map((s) => `<span class="review-tag">${escapeHtml(s)}</span>`).join(" ");
        return `
          <tr>
            <td>
              <div style="color:#fbbf24; font-size:0.95rem;">${renderStarsText(f.rating)}</div>
              <div style="font-size:0.76rem; color:var(--text-muted);">${escapeHtml(dt)}</div>
            </td>
            <td>
              <strong>${escapeHtml(f.customerName || "Verified Customer")}</strong>
              <div style="font-size:0.76rem; color:var(--text-muted);">${escapeHtml(f.vehicleType || "—")}</div>
            </td>
            <td style="max-width:220px;"><div class="review-tags">${tags}</div></td>
            <td style="max-width:260px; color:var(--text-secondary);">${escapeHtml(f.comment || "—")}</td>
            <td>
              <button type="button" class="btn btn-ghost btn-sm" style="color:#fb7185;" data-admin-delete-fb="${escapeHtml(f.id)}">Delete</button>
            </td>
          </tr>`;
      })
      .join("");
  }

  // =========================================================================
  // Admin / Staff Dashboard
  // =========================================================================
  async function loadAdminDashboard() {
    const badge = document.getElementById("storageModeBadge");
    badge.textContent = state.apiAvailable ? "Live Server Database" : "Local Browser Storage";
    badge.className = `status-badge ${state.apiAvailable ? "status-completed" : "status-pending"}`;

    state.adminBookings = await fetchAllBookings();
    state.feedbacks = await fetchAllFeedbacks();
    renderAdminTable();
    renderAdminFeedbacks();
    renderPublicReviews();
    if (state.activeAdminTab === "qr") {
      renderOwnerQrCodes();
    }
  }

  function renderAdminTable() {
    const search = (document.getElementById("adminSearch").value || "").trim().toLowerCase();
    const statusFilter = document.getElementById("adminStatusFilter").value;
    const all = state.adminBookings;

    // KPIs
    const activeQueue = all.filter((b) => ["Pending", "Confirmed", "In Bay", "Ready"].includes(b.status)).length;
    const completed = all.filter((b) => b.status === "Completed").length;
    const totalRevenue = all
      .filter((b) => b.status !== "Cancelled")
      .reduce((sum, b) => sum + Number(b.estimatedTotal || 0), 0);

    document.getElementById("adminKpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-val">${all.length}</div>
        <div class="kpi-label">Total Bookings</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-rose);">${activeQueue}</div>
        <div class="kpi-label">Active Queue</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-green);">${completed}</div>
        <div class="kpi-label">Completed Jobs</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-blue);">${formatPeso(totalRevenue)}</div>
        <div class="kpi-label">Est. Active &amp; Done Revenue</div>
      </div>`;

    const filtered = all.filter((b) => {
      if (statusFilter !== "all" && b.status !== statusFilter) return false;
      if (!search) return true;
      const hay = `${b.refCode} ${b.customerName} ${b.customerPhone} ${b.vehicleModel} ${b.vehicleSizeLabel}`.toLowerCase();
      return hay.includes(search);
    });

    const tbody = document.getElementById("adminBookingsBody");
    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:var(--text-muted);">No bookings match your current filter.</td></tr>`;
      return;
    }

    const statuses = ["Pending", "Confirmed", "In Bay", "Ready", "Completed", "Cancelled"];

    tbody.innerHTML = filtered
      .map((b) => {
        const servicesText =
          (b.services || []).map((s) => `${escapeHtml(s.name)}`).join(", ") || "General Assessment";
        return `
          <tr>
            <td>
              <strong style="color: var(--tone-rose);">${escapeHtml(b.refCode)}</strong>
              <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(b.date)} • ${escapeHtml(b.timeSlot)}</div>
            </td>
            <td>
              <strong>${escapeHtml(b.customerName)}</strong>
              <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(b.customerPhone || "Walk-in")}</div>
              <div style="font-size:0.78rem; color: var(--text-secondary);">${escapeHtml(b.vehicleSizeLabel)} ${b.vehicleModel ? "• " + escapeHtml(b.vehicleModel) : ""}</div>
            </td>
            <td style="max-width:240px;">
              <div>${servicesText}</div>
              ${b.notes ? `<div style="font-size:0.75rem; color:#fcd34d; margin-top:3px;">Note: ${escapeHtml(b.notes)}</div>` : ""}
            </td>
            <td><strong>${formatPeso(b.estimatedTotal)}</strong></td>
            <td>
              <select class="form-select" style="padding:6px 8px; font-size:0.78rem; min-width:125px;" data-admin-status="${escapeHtml(b.refCode)}">
                ${statuses.map((st) => `<option value="${st}" ${b.status === st ? "selected" : ""}>${st}</option>`).join("")}
              </select>
            </td>
            <td>
              <button type="button" class="btn btn-ghost btn-sm" style="color:#fb7185;" data-admin-delete="${escapeHtml(b.refCode)}">Delete</button>
            </td>
          </tr>`;
      })
      .join("");
  }

  // =========================================================================
  // Event Binding
  // =========================================================================
  function bindEvents() {
    // Mobile nav toggle
    const mobileToggle = document.getElementById("mobileToggle");
    const navLinks = document.getElementById("navLinks");
    mobileToggle.addEventListener("click", () => navLinks.classList.toggle("open"));
    navLinks.querySelectorAll("a").forEach((a) => {
      a.addEventListener("click", () => navLinks.classList.remove("open"));
    });

    // FAQ Accordion toggle
    const faqList = document.getElementById("faqList");
    if (faqList) {
      faqList.addEventListener("click", (e) => {
        const qBtn = e.target.closest(".faq-question");
        if (!qBtn) return;
        const item = qBtn.closest(".faq-item");
        const wasOpen = item.classList.contains("open");
        faqList.querySelectorAll(".faq-item").forEach((el) => el.classList.remove("open"));
        if (!wasOpen) item.classList.add("open");
      });
    }

    // Vehicle size tabs
    document.getElementById("vehicleTabs").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-vehicle-id]");
      if (!btn) return;
      state.vehicleSizeId = btn.dataset.vehicleId;
      const v = getActiveVehicle();
      state.detailingTier = v.detailingTier;
      const vehicleSelect = document.getElementById("bookingVehicleSize");
      if (vehicleSelect && vehicleSelect.value === "motorcycle" && !hasMotoInCart()) {
        vehicleSelect.value = state.vehicleSizeId;
      }
      syncCartPricesWithVehicleSize();
      renderAllDynamicSections();
    });

    // Clicking a row in full price matrix selects that vehicle size
    document.getElementById("fullPriceMatrixTable").addEventListener("click", (e) => {
      const tr = e.target.closest("tr[data-select-vehicle]");
      if (!tr) return;
      state.vehicleSizeId = tr.dataset.selectVehicle;
      state.detailingTier = getActiveVehicle().detailingTier;
      syncCartPricesWithVehicleSize();
      renderAllDynamicSections();
      showToast(`Switched estimator to ${getActiveVehicle().name}`);
    });

    // Booking form vehicle dropdown sync (1 vehicle per booking: Car vs Motorcycle)
    document.getElementById("bookingVehicleSize").addEventListener("change", (e) => {
      const val = e.target.value;
      if (val === "motorcycle") {
        if (hasCarInCart()) {
          state.cart = state.cart.filter(isMotoItem);
          resetPanelQuantities();
          showToast("1 vehicle per booking — cleared car services for Motorcycle booking.");
        }
        renderAllDynamicSections();
      } else {
        if (hasMotoInCart()) {
          state.cart = state.cart.filter((i) => !isMotoItem(i));
          showToast("1 vehicle per booking — removed Motorcycle Wash for Car booking.");
        }
        state.vehicleSizeId = val;
        state.detailingTier = getActiveVehicle().detailingTier;
        syncCartPricesWithVehicleSize();
        renderAllDynamicSections();
      }
    });

    // Express service add/remove
    document.getElementById("expressServicesGrid").addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="toggle-express"]');
      if (!btn) return;
      const key = btn.dataset.key;
      const svc = DATA.expressServices.find((s) => s.key === key);
      const vehicle = getActiveVehicle();
      toggleCartItem({
        id: `express-${key}`,
        category: "Express Service",
        name: svc.name,
        detail: `${vehicle.name} (${vehicle.code})`,
        price: vehicle.express[key],
        sizeDependent: "express",
        serviceKey: key
      });
    });

    // Detailing tier switcher
    document.getElementById("detailingTierSwitcher").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-tier]");
      if (!btn) return;
      state.detailingTier = btn.dataset.tier;
      syncDetailingPricesWithTier();
      renderDetailingPackages();
      renderCartSummary();
    });

    // Detailing package toggle
    document.getElementById("detailingPackagesGrid").addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="toggle-detailing"]');
      if (!btn || btn.disabled) return;
      const pkg = DATA.detailingPackages.find((p) => p.id === btn.dataset.pkgId);
      const tier = state.detailingTier;
      toggleCartItem({
        id: `detailing-${pkg.id}`,
        category: "Detailing Package",
        name: pkg.name,
        detail: `${tier.toUpperCase()} Size Tier`,
        price: pkg.prices[tier],
        sizeDependent: "detailing",
        pkgId: pkg.id
      });
    });

    // Per-panel steppers & Back to Zero
    document.getElementById("detailingAddonsRow").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-action]");
      if (!btn) return;
      const action = btn.dataset.action;
      if (action === "panel-inc") updatePanelAddon(btn.dataset.addonId, 1);
      if (action === "panel-dec") updatePanelAddon(btn.dataset.addonId, -1);
      if (action === "toggle-btz") {
        const vehicle = getActiveVehicle();
        toggleCartItem({
          id: "back-to-zero",
          category: "Sanitation",
          name: "Back to Zero (Bac to Zero)",
          detail: `${vehicle.name} (${vehicle.code})`,
          price: vehicle.backToZero,
          sizeDependent: "backToZero"
        });
      }
    });

    // Motorcycle buttons
    document.getElementById("motoList").addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="toggle-moto"]');
      if (!btn) return;
      const m = DATA.motorcycleRates.find((x) => x.id === btn.dataset.motoId);
      const isWax = btn.dataset.variant === "wax";
      toggleCartItem({
        id: `moto-${btn.dataset.variant}-${m.id}`,
        category: "Motorcycle",
        name: `Motorcycle Wash (${m.category})${isWax ? " + Wax" : ""}`,
        detail: isWax ? "Includes Gloss Wax" : "Standard Wash",
        price: isWax ? m.withWaxPrice : m.washPrice,
        sizeDependent: false
      });
    });

    // Labor buttons
    document.getElementById("laborList").addEventListener("click", (e) => {
      const btn = e.target.closest('[data-action="toggle-labor"]');
      if (!btn) return;
      const svc = DATA.laborServices.find((x) => x.id === btn.dataset.laborId);
      const vehicle = getActiveVehicle();
      const price = svc.flatPrice ?? vehicle.labor[svc.key];
      toggleCartItem({
        id: `labor-${svc.id}`,
        category: "Labor Service",
        name: svc.name,
        detail: svc.flatPrice ? "Flat Labor Charge" : `${vehicle.name} (${vehicle.code})`,
        price,
        sizeDependent: svc.flatPrice ? false : "labor",
        serviceKey: svc.key || null
      });
    });

    // Remove item from summary cart
    document.getElementById("summaryItems").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-remove-cart]");
      if (!btn) return;
      const id = btn.dataset.removeCart;
      if (id.startsWith("panel-")) {
        const addonId = id.replace("panel-", "");
        state.panelQuantities[addonId] = 0;
      }
      state.cart = state.cart.filter((i) => i.id !== id);
      renderAllDynamicSections();
    });

    // Clear Cart
    document.getElementById("clearCartBtn").addEventListener("click", () => {
      state.cart = [];
      state.panelQuantities["paint-correction"] = 0;
      state.panelQuantities["panel-buffing"] = 0;
      renderAllDynamicSections();
      showToast("Estimate cleared");
    });

    // Service Location Mode Toggle (In-Shop vs Home Service)
    function setServiceLocationMode(mode) {
      const next = mode === "Home Service" ? "Home Service" : "In-Shop";
      state.serviceLocation = next;
      const hidden = document.getElementById("serviceLocationInput");
      if (hidden) hidden.value = next;

      document.querySelectorAll("#serviceModeToggle [data-service-mode]").forEach((btn) => {
        const isActive = btn.dataset.serviceMode === next;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-checked", String(isActive));
      });

      const isHome = next === "Home Service";
      const homeFields = document.getElementById("homeServiceFields");
      const visitGroup = document.getElementById("visitTypeGroup");
      const homePropGroup = document.getElementById("homePropertyGroup");
      const payNote = document.getElementById("summaryPaymentNote");
      const submitNote = document.getElementById("bookingSubmitNote");

      if (homeFields) homeFields.style.display = isHome ? "flex" : "none";
      if (visitGroup) visitGroup.style.display = isHome ? "none" : "flex";
      if (homePropGroup) homePropGroup.style.display = isHome ? "flex" : "none";
      if (payNote) {
        payNote.textContent = isHome
          ? "Transport fee depends on location (confirmed upon booking)"
          : "Pay at the shop after inspection";
      }
      if (submitNote) {
        submitNote.textContent = isHome
          ? "No online prepayment required. Our team will confirm your Home Service schedule and any location-based transport fee via SMS or call."
          : "No online prepayment required. Detailing prices may adjust upon on-site inspection. We'll ping you via SMS once your vehicle is ready for pickup.";
      }
    }

    function setHomeWashType(washType) {
      const next = washType === "Waterless Car Wash" ? "Waterless Car Wash" : "Standard (Water & Power)";
      state.homeWashType = next;
      const hidden = document.getElementById("homeWashTypeInput");
      if (hidden) hidden.value = next;

      document.querySelectorAll("#homeWashToggle [data-home-wash]").forEach((btn) => {
        const isActive = btn.dataset.homeWash === next;
        btn.classList.toggle("active", isActive);
        btn.setAttribute("aria-checked", String(isActive));
      });

      const noticeEl = document.getElementById("homeServiceNoticeText");
      if (noticeEl) {
        noticeEl.innerHTML =
          next === "Waterless Car Wash"
            ? `<strong>Waterless Car Wash</strong> — No water or electrical outlet needed (ideal for condo/office parking) • Final Waterless rate &amp; transport fee confirmed upon booking.`
            : `<strong>Parañaque, Bicutan, Taguig &amp; South Metro</strong> • All services eligible • Requires <strong>water source &amp; power outlet</strong> (or pick Waterless Wash) • Transport fee confirmed upon booking.`;
      }
      const payNote = document.getElementById("summaryPaymentNote");
      if (payNote && state.serviceLocation === "Home Service") {
        payNote.textContent =
          next === "Waterless Car Wash"
            ? "Waterless rate & transport fee confirmed upon booking"
            : "Transport fee depends on location (confirmed upon booking)";
      }
    }

    const homeWashToggle = document.getElementById("homeWashToggle");
    if (homeWashToggle) {
      homeWashToggle.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-home-wash]");
        if (!btn) return;
        setHomeWashType(btn.dataset.homeWash);
      });
    }

    const serviceModeToggle = document.getElementById("serviceModeToggle");
    if (serviceModeToggle) {
      serviceModeToggle.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-service-mode]");
        if (!btn) return;
        setServiceLocationMode(btn.dataset.serviceMode);
        if (btn.dataset.serviceMode === "Home Service") setHomeWashType(state.homeWashType);
      });
    }

    // Preferred Date change -> reload live time slot availability
    document.getElementById("bookingDate").addEventListener("change", async (e) => {
      await fetchSlotAvailability(e.target.value);
      renderTimeSlots();
    });

    // Time slot buttons
    document.getElementById("timeSlotsGrid").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-slot]");
      if (!btn || btn.disabled) return;
      state.selectedTimeSlot = btn.dataset.slot;
      renderTimeSlots();
    });

    // Booking Form Submission
    document.getElementById("bookingForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("customerName").value.trim();
      const phone = document.getElementById("customerPhone").value.trim();
      const date = document.getElementById("bookingDate").value;
      const timeSlot = document.getElementById("selectedTimeSlot").value;
      const vehicleSelect = document.getElementById("bookingVehicleSize");
      const vehicleSizeLabel = vehicleSelect.options[vehicleSelect.selectedIndex]?.text || getActiveVehicle().name;
      const vehicleModel = document.getElementById("vehicleModel").value.trim();
      const serviceLocation = state.serviceLocation === "Home Service" ? "Home Service" : "In-Shop";
      const serviceAddress = serviceLocation === "Home Service" ? (document.getElementById("serviceAddress")?.value.trim() || "") : "";
      const serviceLandmark = serviceLocation === "Home Service" ? (document.getElementById("serviceLandmark")?.value.trim() || "") : "";
      const homeWashType = serviceLocation === "Home Service" ? state.homeWashType : "";
      const visitType =
        serviceLocation === "Home Service"
          ? (document.getElementById("homePropertyType")?.value || "Home Service Dispatch")
          : document.getElementById("visitType").value;
      const notes = document.getElementById("bookingNotes").value.trim();

      if (!name || !phone || !date) {
        showToast("Please fill in your Name, Mobile Number, and Preferred Date.");
        return;
      }

      if (!timeSlot) {
        showToast("No available time slots left for this date. Please select another date.");
        document.getElementById("bookingDate")?.focus();
        return;
      }

      if (serviceLocation === "Home Service" && !serviceAddress) {
        showToast("Please enter your complete Home Service address.");
        document.getElementById("serviceAddress")?.focus();
        return;
      }

      const submitBtn = document.getElementById("submitBookingBtn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Confirming...";

      const payload = {
        refCode: generateRefCode(),
        customerName: name,
        customerPhone: phone,
        vehicleSizeId: vehicleSelect.value,
        vehicleSizeLabel,
        vehicleModel,
        date,
        timeSlot,
        serviceLocation,
        serviceAddress,
        serviceLandmark,
        homeWashType,
        visitType,
        notes,
        services: state.cart.map((c) => ({
          name: c.name,
          category: c.category,
          detail: c.detail,
          price: c.price
        })),
        estimatedTotal: getCartTotal(),
        status: "Pending"
      };

      let saved;
      try {
        saved = await createBookingRecord(payload);
      } catch (err) {
        submitBtn.disabled = false;
        submitBtn.textContent = "Confirm Booking";
        showToast(err.message || "Could not confirm booking. Please choose another time slot.");
        await fetchSlotAvailability(date);
        renderTimeSlots();
        return;
      }

      submitBtn.disabled = false;
      submitBtn.textContent = "Confirm Booking";

      showBookingReceipt(saved);

      // Reset form AND all selected services / panel counters back to clean state
      state.cart = [];
      state.panelQuantities["paint-correction"] = 0;
      state.panelQuantities["panel-buffing"] = 0;
      state.selectedTimeSlot = CONFIG.hours.slots[2] || "09:30 AM";

      document.getElementById("bookingForm").reset();
      document.getElementById("bookingDate").value = todayIsoDate();
      document.getElementById("bookingVehicleSize").value = state.vehicleSizeId;
      setHomeWashType("Standard (Water & Power)");
      setServiceLocationMode("In-Shop");

      await fetchSlotAvailability(todayIsoDate());
      renderTimeSlots();
      renderAllDynamicSections();
    });

    // Tracker Lookup
    document.getElementById("trackerBtn").addEventListener("click", async () => {
      const q = document.getElementById("trackerInput").value.trim();
      const resultEl = document.getElementById("trackerResult");
      if (!q) {
        resultEl.innerHTML = `<div class="tracker-result" style="color: var(--tone-rose);">Enter a Booking Code (e.g. BAE-...) or your mobile number.</div>`;
        return;
      }
      const matches = await lookupBooking(q);
      if (!matches.length) {
        resultEl.innerHTML = `<div class="tracker-result" style="color:var(--text-muted);">No booking found matching "<strong>${escapeHtml(q)}</strong>".</div>`;
        return;
      }
      resultEl.innerHTML = matches
        .slice(0, 3)
        .map(
          (b) => `
          <div class="tracker-result">
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
              <strong>${escapeHtml(b.refCode)}</strong>
              <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                ${b.serviceLocation === "Home Service" ? `<span class="home-service-badge">Home Service</span>` : ""}
                ${b.homeWashType === "Waterless Car Wash" ? `<span class="waterless-badge">Waterless</span>` : ""}
                <span class="status-badge ${getStatusClass(b.status)}">${escapeHtml(b.status)}</span>
              </div>
            </div>
            <div style="color:var(--text-muted); margin-top:4px;">
              ${escapeHtml(b.customerName)} • ${escapeHtml(b.date)} @ ${escapeHtml(b.timeSlot)}
            </div>
            <div style="margin-top:4px;">
              ${escapeHtml(b.vehicleSizeLabel)} • <strong>${formatPeso(b.estimatedTotal)}</strong>
            </div>
            ${
              b.serviceLocation === "Home Service" && b.serviceAddress
                ? `<div style="font-size:0.76rem; color:var(--text-muted); margin-top:4px;">Address: ${escapeHtml(b.serviceAddress)}</div>`
                : ""
            }
          </div>`
        )
        .join("");
    });

    // Receipt Buttons
    document.getElementById("copyBookingMsgBtn").addEventListener("click", async () => {
      if (!state.lastConfirmedBooking) return;
      const text = buildShareableBookingText(state.lastConfirmedBooking);
      try {
        await navigator.clipboard.writeText(text);
        showToast("Booking details copied! Ready to paste in Messenger / Viber.");
      } catch {
        showToast("Copy failed—please take a screenshot of your booking code.");
      }
    });

    document.getElementById("printReceiptBtn").addEventListener("click", () => window.print());

    // Poster Lightbox triggers
    document.getElementById("openPostersBtn").addEventListener("click", () => openModal("postersModal"));
    document.getElementById("openPostersHeroBtn").addEventListener("click", () => openModal("postersModal"));

    // Interactive Before & After Sliders (delegated so dynamically uploaded items work automatically!)
    document.addEventListener("input", (e) => {
      const range = e.target.closest(".ba-range");
      if (!range) return;
      const box = range.closest("[data-ba-compare]");
      if (box) box.style.setProperty("--ba-pos", `${range.value}%`);
    });

    // Gallery Category Filters + Paginated Carousel Arrows (Before & After + Fresh Out of Our Bays)
    const filterBar = document.getElementById("galleryFilterBar");
    const baGrid = document.getElementById("baGrid");
    const baPrevBtn = document.getElementById("baPrevBtn");
    const baNextBtn = document.getElementById("baNextBtn");
    const baDots = document.getElementById("baDots");
    const baPageInfo = document.getElementById("baPageInfo");

    const showcaseGrid = document.getElementById("showcaseGrid");
    const showcasePrevBtn = document.getElementById("showcasePrevBtn");
    const showcaseNextBtn = document.getElementById("showcaseNextBtn");
    const showcaseDots = document.getElementById("showcaseDots");
    const showcasePageInfo = document.getElementById("showcasePageInfo");

    let currentCat = "all";
    let baPage = 0;
    let showcasePage = 0;

    const getPerPage = () => {
      if (window.innerWidth <= 720) return 1;
      if (window.innerWidth <= 1120) return 2;
      return 3;
    };

    function updateFilterCounts() {
      if (!filterBar || !baGrid) return;
      const cards = Array.from(baGrid.querySelectorAll(".ba-card"));
      const counts = {
        all: cards.length,
        exterior: cards.filter((c) => c.dataset.baCat === "exterior").length,
        engine: cards.filter((c) => c.dataset.baCat === "engine").length,
        "interior-wheels": cards.filter((c) => c.dataset.baCat === "interior-wheels").length
      };
      const labels = {
        all: `All Results (${counts.all})`,
        exterior: `Exterior & Paint Gloss (${counts.exterior})`,
        engine: `Engine & Under-Hood (${counts.engine})`,
        "interior-wheels": `Interior, Wheels & Moto (${counts["interior-wheels"]})`
      };
      filterBar.querySelectorAll("[data-ba-filter]").forEach((btn) => {
        const key = btn.dataset.baFilter;
        if (labels[key]) btn.textContent = labels[key];
      });
    }

    function renderBaCarousel() {
      if (!baGrid) return;
      const allCards = Array.from(baGrid.querySelectorAll(".ba-card"));
      const matching = allCards.filter((c) => currentCat === "all" || c.dataset.baCat === currentCat);
      const perPage = getPerPage();
      const totalPages = Math.max(1, Math.ceil(matching.length / perPage));
      if (baPage >= totalPages) baPage = totalPages - 1;
      if (baPage < 0) baPage = 0;

      const start = baPage * perPage;
      const end = start + perPage;

      allCards.forEach((c) => (c.style.display = "none"));
      matching.slice(start, end).forEach((c) => (c.style.display = "flex"));

      if (baPrevBtn) baPrevBtn.disabled = totalPages <= 1;
      if (baNextBtn) baNextBtn.disabled = totalPages <= 1;

      if (baDots) {
        baDots.innerHTML = Array.from({ length: totalPages })
          .map(
            (_, i) =>
              `<button type="button" class="ba-dot ${i === baPage ? "active" : ""}" data-ba-page="${i}" aria-label="Go to page ${i + 1}"></button>`
          )
          .join("");
      }
      if (baPageInfo) baPageInfo.textContent = `Page ${baPage + 1} of ${totalPages}`;
    }

    function renderShowcaseCarousel() {
      if (!showcaseGrid) return;
      const cards = Array.from(showcaseGrid.querySelectorAll(".gallery-photo-card"));
      const perPage = getPerPage();
      const totalPages = Math.max(1, Math.ceil(cards.length / perPage));
      if (showcasePage >= totalPages) showcasePage = totalPages - 1;
      if (showcasePage < 0) showcasePage = 0;

      const start = showcasePage * perPage;
      const end = start + perPage;

      cards.forEach((c, idx) => {
        c.style.display = idx >= start && idx < end ? "block" : "none";
      });

      if (showcasePrevBtn) showcasePrevBtn.disabled = totalPages <= 1;
      if (showcaseNextBtn) showcaseNextBtn.disabled = totalPages <= 1;

      if (showcaseDots) {
        showcaseDots.innerHTML = Array.from({ length: totalPages })
          .map(
            (_, i) =>
              `<button type="button" class="ba-dot ${i === showcasePage ? "active" : ""}" data-sc-page="${i}" aria-label="Go to gallery page ${i + 1}"></button>`
          )
          .join("");
      }
      if (showcasePageInfo) showcasePageInfo.textContent = `Page ${showcasePage + 1} of ${totalPages}`;
    }

    // Expose live loader for init()
    state.renderLiveGallery = function (galleryData) {
      if (galleryData && Array.isArray(galleryData.beforeAfter) && baGrid) {
        baGrid.innerHTML = galleryData.beforeAfter
          .map(
            (item) => `
            <article class="ba-card" data-ba-cat="${escapeHtml(item.category || "exterior")}">
              <div class="ba-compare" data-ba-compare>
                <img src="${escapeHtml(item.afterSrc)}" alt="${escapeHtml(item.title)} after" class="ba-img" loading="lazy" />
                <div class="ba-before-wrap">
                  <img src="${escapeHtml(item.beforeSrc)}" alt="${escapeHtml(item.title)} before" class="ba-img" loading="lazy" />
                </div>
                <span class="ba-badge before">Before</span>
                <span class="ba-badge after">After</span>
                <div class="ba-divider"></div>
                <div class="ba-handle" aria-hidden="true">◀▶</div>
                <input type="range" min="0" max="100" value="50" class="ba-range" aria-label="Compare ${escapeHtml(item.title)} before and after" />
              </div>
              <div class="ba-caption">
                <div>
                  <h3>${escapeHtml(item.title)}</h3>
                  <p>${escapeHtml(item.description || "")}</p>
                </div>
                <span class="service-badge">${escapeHtml(item.badge || "Result")}</span>
              </div>
            </article>`
          )
          .join("");
        baPage = 0;
        updateFilterCounts();
        renderBaCarousel();
      }

      if (galleryData && Array.isArray(galleryData.showcase) && showcaseGrid) {
        showcaseGrid.innerHTML = galleryData.showcase
          .map(
            (item) => `
            <button type="button" class="gallery-photo-card" data-lightbox-src="${escapeHtml(item.src)}" data-lightbox-title="${escapeHtml(item.title)} — ${escapeHtml(item.tag || "")}">
              <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.title)}" loading="lazy" />
              <div class="gallery-photo-overlay">
                <span class="showcase-tag">${escapeHtml(item.tag || "SM City Bicutan Bay")}</span>
                <div class="gallery-photo-title">${escapeHtml(item.title)}</div>
                <div class="gallery-photo-sub">Click to view full photo</div>
              </div>
            </button>`
          )
          .join("");
        showcasePage = 0;
        renderShowcaseCarousel();
      }
    };

    if (baPrevBtn) {
      baPrevBtn.addEventListener("click", () => {
        const allCards = Array.from(baGrid.querySelectorAll(".ba-card"));
        const matching = allCards.filter((c) => currentCat === "all" || c.dataset.baCat === currentCat);
        const totalPages = Math.max(1, Math.ceil(matching.length / getPerPage()));
        baPage = (baPage - 1 + totalPages) % totalPages;
        renderBaCarousel();
      });
    }
    if (baNextBtn) {
      baNextBtn.addEventListener("click", () => {
        const allCards = Array.from(baGrid.querySelectorAll(".ba-card"));
        const matching = allCards.filter((c) => currentCat === "all" || c.dataset.baCat === currentCat);
        const totalPages = Math.max(1, Math.ceil(matching.length / getPerPage()));
        baPage = (baPage + 1) % totalPages;
        renderBaCarousel();
      });
    }
    if (baDots) {
      baDots.addEventListener("click", (e) => {
        const dot = e.target.closest("[data-ba-page]");
        if (!dot) return;
        baPage = Number(dot.dataset.baPage);
        renderBaCarousel();
      });
    }
    if (filterBar) {
      filterBar.addEventListener("click", (e) => {
        const btn = e.target.closest("[data-ba-filter]");
        if (!btn) return;
        currentCat = btn.dataset.baFilter;
        baPage = 0;
        filterBar.querySelectorAll(".gallery-filter-btn").forEach((b) => {
          b.classList.toggle("active", b === btn);
        });
        renderBaCarousel();
      });
    }

    if (showcasePrevBtn) {
      showcasePrevBtn.addEventListener("click", () => {
        const totalPages = Math.max(1, Math.ceil(showcaseGrid.querySelectorAll(".gallery-photo-card").length / getPerPage()));
        showcasePage = (showcasePage - 1 + totalPages) % totalPages;
        renderShowcaseCarousel();
      });
    }
    if (showcaseNextBtn) {
      showcaseNextBtn.addEventListener("click", () => {
        const totalPages = Math.max(1, Math.ceil(showcaseGrid.querySelectorAll(".gallery-photo-card").length / getPerPage()));
        showcasePage = (showcasePage + 1) % totalPages;
        renderShowcaseCarousel();
      });
    }
    if (showcaseDots) {
      showcaseDots.addEventListener("click", (e) => {
        const dot = e.target.closest("[data-sc-page]");
        if (!dot) return;
        showcasePage = Number(dot.dataset.scPage);
        renderShowcaseCarousel();
      });
    }

    window.addEventListener("resize", () => {
      renderBaCarousel();
      renderShowcaseCarousel();
    });
    updateFilterCounts();
    renderBaCarousel();
    renderShowcaseCarousel();

    // Real Shop Gallery Lightbox
    document.addEventListener("click", (e) => {
      const card = e.target.closest("[data-lightbox-src]");
      if (!card) return;
      const imgEl = document.getElementById("lightboxImg");
      imgEl.src = card.dataset.lightboxSrc;
      imgEl.style.background = card.dataset.lightboxBg || "#000";
      document.getElementById("lightboxTitle").textContent = card.dataset.lightboxTitle || "Shop Gallery Photo";
      openModal("photoLightboxModal");
    });

    // Global Modal Close Handlers
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => closeModal(btn.dataset.closeModal));
    });
    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.classList.remove("open");
      });
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.querySelectorAll(".modal-backdrop.open").forEach((m) => m.classList.remove("open"));
      }
    });
  }

  // =========================================================================
  // Active Navbar Scroll-Spy
  // =========================================================================
  function initNavScrollSpy() {
    const sections = [
      { id: "services", navHref: "#services", subHref: "#services" },
      { id: "detailing", navHref: "#services", subHref: "#detailing" },
      { id: "motorcycle", navHref: "#services", subHref: "#motorcycle" },
      { id: "labor", navHref: "#services", subHref: "#labor" },
      { id: "pricelist", navHref: "#pricelist", subHref: null },
      { id: "booking", navHref: null, subHref: null },
      { id: "gallery", navHref: "#gallery", subHref: null },
      { id: "about", navHref: "#about", subHref: null },
      { id: "reviews", navHref: "#reviews", subHref: null },
      { id: "faqs", navHref: "#faqs", subHref: null },
      { id: "location", navHref: "#location", subHref: null }
    ];

    const topLinks = Array.from(document.querySelectorAll("#navLinks > li > a"));
    const subLinks = Array.from(document.querySelectorAll("#navLinks .nav-dropdown-menu a"));

    function updateActiveNav() {
      const scrollY = window.scrollY;
      const offset = 130;
      let activeEntry = null;

      // If near the very bottom of the page, highlight Contact (#location)
      const nearBottom = window.innerHeight + scrollY >= document.documentElement.scrollHeight - 40;
      if (nearBottom) {
        activeEntry = sections[sections.length - 1];
      } else {
        for (const sec of sections) {
          const el = document.getElementById(sec.id);
          if (!el) continue;
          const top = el.offsetTop - offset;
          const bottom = top + el.offsetHeight;
          if (scrollY >= top && scrollY < bottom) {
            activeEntry = sec;
            break;
          }
        }
      }

      topLinks.forEach((link) => {
        link.classList.toggle("active", Boolean(activeEntry && link.getAttribute("href") === activeEntry.navHref));
      });
      subLinks.forEach((link) => {
        link.classList.toggle("active", Boolean(activeEntry && link.getAttribute("href") === activeEntry.subHref));
      });
    }

    let ticking = false;
    window.addEventListener(
      "scroll",
      () => {
        if (!ticking) {
          window.requestAnimationFrame(() => {
            updateActiveNav();
            ticking = false;
          });
          ticking = true;
        }
      },
      { passive: true }
    );
    window.addEventListener("hashchange", updateActiveNav);
    updateActiveNav();
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  async function init() {
    applyBusinessConfig();
    const dateInput = document.getElementById("bookingDate");
    dateInput.min = todayIsoDate();
    dateInput.value = todayIsoDate();

    renderTimeSlots();
    renderAllDynamicSections();
    bindEvents();
    initNavScrollSpy();

    await detectApi();
    await loadLivePricing();
    await fetchSlotAvailability(dateInput.value);
    renderTimeSlots();
    updateHeroStartingRates();
    renderAllDynamicSections();
    await loadAndRenderReviews();

    if (state.apiAvailable && state.renderLiveGallery) {
      try {
        const gRes = await fetch("/api/gallery", { cache: "no-store" });
        if (gRes.ok) {
          state.renderLiveGallery(await gRes.json());
        }
      } catch {
        // Keep built-in static gallery
      }
    }

    // Redirect legacy #admin or #qr hashes to the dedicated Admin Portal
    if (window.location.hash === "#admin") {
      window.location.href = "admin.html";
    } else if (window.location.hash === "#qr") {
      window.location.href = "admin.html#qr";
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
