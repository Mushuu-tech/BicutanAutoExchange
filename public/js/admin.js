/**
 * Bicutan Auto Exchange — Dedicated Owner / Admin / Staff Portal Controller
 */
(function () {
  "use strict";

  const CONFIG = window.BAE_CONFIG;
  const DEFAULT_PRICING = JSON.parse(JSON.stringify(window.BAE_PRICING));
  let DATA = JSON.parse(JSON.stringify(window.BAE_PRICING));
  const LOCAL_BOOKINGS_KEY = "bae_bookings_v1";
  const LOCAL_FEEDBACK_KEY = "bae_feedbacks_v1";
  const LOCAL_PRICING_KEY = "bae_custom_pricing_v1";
  const LOCAL_STAFF_KEY = "bae_staff_payroll_v1";
  const SESSION_ROLE_KEY = "bae_portal_role";
  const SESSION_TOKEN_KEY = "bae_portal_token";

  const VIEW_TITLES = {
    overview: "Operations Overview",
    bookings: "Bookings & Bay Queue",
    walkin: "Walk-In Customer Entry",
    analytics: "Analytics & Sales Reports",
    staff: "Crew, Payroll & Admin Access",
    feedbacks: "Customer Feedbacks",
    qr: "Feedback QR Code",
    prices: "Pricing & Rates Management",
    gallery: "Gallery & Photo Manager",
    sms: "SMS Client Notifications"
  };

  const DEFAULT_SMS_TEMPLATE =
    "Hi {name}! Your vehicle ({vehicle}) is READY FOR PICKUP at Bicutan Auto Exchange (SM City Bicutan Bldg. A). Ref: {refCode}. Thank you!";

  const state = {
    selectedLoginRole: "owner",
    authenticatedRole: null, // "owner" | "admin"
    authenticatedName: "",
    authenticatedAdminId: null,
    authToken: null,
    activeView: "overview",
    apiAvailable: false,
    lanFeedbackUrl: null,
    bookings: [],
    feedbacks: [],
    adminAccounts: [],
    staffMembers: [],
    activeCrewList: [],
    staffPayouts: [],
    activeAdminSessions: [],
    gallery: { beforeAfter: [], showcase: [] },
    walkinSelectedIds: new Set(),
    walkinPanelQty: {},
    walkinVehicleSizeId: "small",
    smsConfig: {
      enabled: false,
      hasApiKey: false,
      apiKey: "",
      senderName: "BicutanAuto",
      autoSendOnReady: true,
      messageTemplate: DEFAULT_SMS_TEMPLATE
    },
    activeSmsRef: null,
    activePriceRef: null,
    activePaymentRef: null,
    shopSettings: { maxBookingsPerSlot: 3 },
    knownBookingRefs: new Set(),
    pollerInitialized: false,
    pollTimerId: null,
    unreadBookingCount: 0,
    alertSoundEnabled: localStorage.getItem("bae_alert_sound") !== "off",
    analyticsRange: "all",
    analyticsServiceSort: "revenue"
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

  function todayIsoDate() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  }

  function generateRefCode() {
    const now = new Date();
    const yy = String(now.getFullYear()).slice(-2);
    const mm = String(now.getMonth() + 1).padStart(2, "0");
    return `BAE-${yy}${mm}-${Math.floor(1000 + Math.random() * 9000)}`;
  }

  function renderStarsText(rating) {
    const r = Math.min(5, Math.max(1, Math.round(Number(rating) || 5)));
    return "★".repeat(r) + "☆".repeat(5 - r);
  }

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.add("show");
    clearTimeout(showToast._t);
    showToast._t = setTimeout(() => el.classList.remove("show"), 2600);
  }

  function isOwner() {
    return state.authenticatedRole === "owner";
  }

  function authHeaders(extra = {}) {
    return state.authToken
      ? { ...extra, Authorization: `Bearer ${state.authToken}` }
      : { ...extra };
  }

  // =========================================================================
  // API + LocalStorage Layer
  // =========================================================================
  function readLocal(key, fallback = []) {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  }

  function writeLocal(key, data) {
    try {
      localStorage.setItem(key, JSON.stringify(data));
    } catch {
      // ignore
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
        state.storageMode = info.storageMode || "local-json";
      }
    } catch {
      state.apiAvailable = false;
    }
  }

  async function fetchBookings() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/bookings", { cache: "no-store", headers: authHeaders() });
        if (res.ok) {
          const d = await res.json();
          return Array.isArray(d.bookings) ? d.bookings : [];
        }
      } catch {
        // fallback
      }
    }
    return readLocal(LOCAL_BOOKINGS_KEY, []);
  }

  async function fetchFeedbacks() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/feedbacks", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          return Array.isArray(d.feedbacks) ? d.feedbacks : [];
        }
      } catch {
        // fallback
      }
    }
    return readLocal(LOCAL_FEEDBACK_KEY, []);
  }

  async function createWalkinBooking(payload) {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/bookings", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        if (res.ok) return (await res.json()).booking;
      } catch {
        // fallback
      }
    }
    const booking = { ...payload, id: payload.refCode, createdAt: new Date().toISOString() };
    const list = readLocal(LOCAL_BOOKINGS_KEY, []);
    list.unshift(booking);
    writeLocal(LOCAL_BOOKINGS_KEY, list);
    return booking;
  }

  async function patchBookingRecord(refCode, updates) {
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(refCode)}`, {
          method: "PATCH",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(updates)
        });
        if (res.ok) return await res.json();
      } catch {
        // fallback
      }
    }
    const list = readLocal(LOCAL_BOOKINGS_KEY, []);
    const found = list.find((b) => b.refCode === refCode);
    if (found) {
      Object.assign(found, updates);
      writeLocal(LOCAL_BOOKINGS_KEY, list);
      return { booking: found, smsResult: null };
    }
    return null;
  }

  async function fetchGalleryData() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/gallery", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          state.gallery = {
            beforeAfter: Array.isArray(d.beforeAfter) ? d.beforeAfter : [],
            showcase: Array.isArray(d.showcase) ? d.showcase : []
          };
          return;
        }
      } catch {
        // fallback below
      }
    }
  }

  function compressImageFileToDataUrl(file, maxDim = 1400, quality = 0.85) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error("Could not read image file."));
      reader.onload = () => {
        const img = new Image();
        img.onerror = () => reject(new Error("Invalid image file."));
        img.onload = () => {
          let { width, height } = img;
          if (width > maxDim || height > maxDim) {
            const ratio = Math.min(maxDim / width, maxDim / height);
            width = Math.round(width * ratio);
            height = Math.round(height * ratio);
          }
          const canvas = document.createElement("canvas");
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, 0, 0, width, height);
          resolve(canvas.toDataURL("image/jpeg", quality));
        };
        img.src = reader.result;
      };
      reader.readAsDataURL(file);
    });
  }

  async function fetchSmsConfig() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/sms/config", { cache: "no-store", headers: authHeaders() });
        if (res.ok) {
          const d = await res.json();
          if (d && d.config) {
            state.smsConfig = d.config;
            return;
          }
        }
      } catch {
        // fallback
      }
    }
  }

  async function saveSmsConfig(payload) {
    if (state.apiAvailable) {
      const res = await fetch("/api/sms/config", {
        method: "PUT",
        headers: authHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify(payload)
      });
      if (res.ok) {
        const d = await res.json();
        if (d && d.config) state.smsConfig = d.config;
        return true;
      }
      throw new Error("Could not save SMS settings.");
    }
    state.smsConfig = { ...state.smsConfig, ...payload };
    return true;
  }

  function normalizePhPhone(raw) {
    const digits = String(raw || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.startsWith("09") && digits.length === 11) return "+63" + digits.slice(1);
    if (digits.startsWith("639") && digits.length === 12) return "+" + digits;
    return digits;
  }

  function buildPickupSmsText(booking, customTemplate) {
    const tpl = customTemplate || state.smsConfig.messageTemplate || DEFAULT_SMS_TEMPLATE;
    const vehicle = booking.vehicleModel
      ? `${booking.vehicleSizeLabel} - ${booking.vehicleModel}`
      : booking.vehicleSizeLabel || "your vehicle";
    const total = `PHP ${Number(booking.estimatedTotal || 0).toLocaleString("en-PH")}`;
    return tpl
      .replace(/\{name\}/g, booking.customerName || "Valued Customer")
      .replace(/\{vehicle\}/g, vehicle)
      .replace(/\{refCode\}/g, booking.refCode || "")
      .replace(/\{total\}/g, total);
  }

  async function deleteBooking(refCode) {
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/bookings/${encodeURIComponent(refCode)}`, {
          method: "DELETE",
          headers: authHeaders()
        });
        if (res.ok) return true;
      } catch {
        // fallback
      }
    }
    writeLocal(
      LOCAL_BOOKINGS_KEY,
      readLocal(LOCAL_BOOKINGS_KEY, []).filter((b) => b.refCode !== refCode)
    );
    return true;
  }

  async function fetchLivePricing() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/pricing", { cache: "no-store" });
        if (res.ok) {
          const d = await res.json();
          if (d && d.pricing && Array.isArray(d.pricing.vehicleSizes)) {
            DATA = d.pricing;
            return;
          }
          DATA = JSON.parse(JSON.stringify(DEFAULT_PRICING));
          return;
        }
      } catch {
        // fallback below
      }
    }
    const localPricing = readLocal(LOCAL_PRICING_KEY, null);
    DATA =
      localPricing && Array.isArray(localPricing.vehicleSizes)
        ? localPricing
        : JSON.parse(JSON.stringify(DEFAULT_PRICING));
  }

  async function persistLivePricing(nextPricing) {
    writeLocal(LOCAL_PRICING_KEY, nextPricing);
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/pricing", {
          method: "PUT",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ pricing: nextPricing })
        });
        if (res.ok) {
          const d = await res.json();
          DATA = d.pricing || nextPricing;
          return true;
        }
      } catch {
        // fallback saved locally
      }
    }
    DATA = nextPricing;
    return true;
  }

  async function resetLivePricingToDefault() {
    try {
      localStorage.removeItem(LOCAL_PRICING_KEY);
    } catch {
      // ignore
    }
    if (state.apiAvailable) {
      try {
        await fetch("/api/pricing", { method: "DELETE", headers: authHeaders() });
      } catch {
        // ignore
      }
    }
    DATA = JSON.parse(JSON.stringify(DEFAULT_PRICING));
  }

  async function deleteFeedback(id) {
    if (state.apiAvailable) {
      try {
        const res = await fetch(`/api/feedbacks/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: authHeaders()
        });
        if (res.ok) return true;
      } catch {
        // fallback
      }
    }
    writeLocal(
      LOCAL_FEEDBACK_KEY,
      readLocal(LOCAL_FEEDBACK_KEY, []).filter((f) => f.id !== id)
    );
    return true;
  }

  // =========================================================================
  // Auth & Navigation
  // =========================================================================
  function enterDashboard(role, token, userMeta) {
    state.authenticatedRole = role;
    state.authenticatedName = (userMeta && userMeta.adminName) || (role === "owner" ? "Owner" : "Admin");
    state.authenticatedAdminId = (userMeta && userMeta.adminId) || null;
    if (token) {
      state.authToken = token;
      sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    }
    sessionStorage.setItem(SESSION_ROLE_KEY, role);

    document.getElementById("loginScreen").style.display = "none";
    document.getElementById("dashboardShell").style.display = "grid";
    document.getElementById("activeRoleText").textContent =
      role === "owner"
        ? "Owner (Full Access)"
        : `${state.authenticatedName} (Admin)`;

    // Toggle owner-only delete columns & owner-only navigation visibility
    document.querySelectorAll(".owner-only-col, .owner-only-nav").forEach((el) => {
      el.style.display = isOwner() ? "" : "none";
    });

    document.getElementById("topbarDate").textContent = new Date().toLocaleDateString("en-PH", {
      weekday: "long",
      year: "numeric",
      month: "long",
      day: "numeric"
    });

    const capWrap = document.getElementById("slotCapacityWrap");
    if (capWrap) capWrap.style.display = isOwner() ? "inline-flex" : "none";
    updateAlertSoundButton();

    renderPriceReference();
    refreshAllData().then(() => {
      startLiveBookingPoller();
    });

    // Respect URL hash like #qr or #bookings
    const hashView = window.location.hash.replace("#", "");
    if (VIEW_TITLES[hashView]) {
      switchView(hashView);
    } else {
      switchView("overview");
    }
  }

  async function logout() {
    stopLiveBookingPoller();
    if (state.authToken && state.apiAvailable) {
      try {
        await fetch("/api/auth/logout", { method: "POST", headers: authHeaders() });
      } catch {
        // ignore
      }
    }
    state.authenticatedRole = null;
    state.authToken = null;
    state.pollerInitialized = false;
    state.knownBookingRefs.clear();
    state.unreadBookingCount = 0;
    updateUnreadBadge();
    const banner = document.getElementById("liveBookingBanner");
    if (banner) banner.style.display = "none";
    sessionStorage.removeItem(SESSION_ROLE_KEY);
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    document.getElementById("dashboardShell").style.display = "none";
    document.getElementById("loginScreen").style.display = "flex";
    document.getElementById("portalPinInput").value = "";
    document.getElementById("loginError").textContent = "";
    closeMobileSidebar();
  }

  function switchView(viewName) {
    if (!VIEW_TITLES[viewName]) return;
    if (viewName === "staff" && !isOwner()) {
      viewName = "overview";
    }
    state.activeView = viewName;
    document.getElementById("topbarTitle").textContent = VIEW_TITLES[viewName];

    document.querySelectorAll("#sidebarNav .sidebar-link").forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    document.querySelectorAll(".admin-view").forEach((sec) => {
      sec.classList.toggle("active", sec.id === `view-${viewName}`);
    });

    if (viewName === "bookings") {
      state.unreadBookingCount = 0;
      updateUnreadBadge();
    }
    if (viewName === "qr") {
      renderQrCodes();
    }
    closeMobileSidebar();
  }

  function updateAlertSoundButton() {
    const btn = document.getElementById("alertSoundToggleBtn");
    if (!btn) return;
    btn.textContent = state.alertSoundEnabled ? "Live Alerts: On" : "Live Alerts: Muted";
  }

  function updateUnreadBadge() {
    const badge = document.getElementById("newBookingsBadge");
    if (!badge) return;
    if (state.unreadBookingCount > 0) {
      badge.textContent = String(state.unreadBookingCount);
      badge.style.display = "inline-flex";
    } else {
      badge.style.display = "none";
    }
  }

  function playBookingAlertChime() {
    if (!state.alertSoundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const now = ctx.currentTime;
      [880, 1174.66].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);
        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.14, now + idx * 0.14 + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.14 + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.26);
      });
      setTimeout(() => ctx.close().catch(() => {}), 700);
    } catch {
      // Ignore Web Audio autoplay blocks
    }
  }

  function showLiveBookingBanner(newItems) {
    const banner = document.getElementById("liveBookingBanner");
    const textEl = document.getElementById("liveBookingBannerText");
    if (!banner || !textEl || !newItems.length) return;
    const latest = newItems[0];
    const modeTag = latest.serviceLocation === "Home Service" ? "Home Service Booking" : "Online Booking";
    if (newItems.length === 1) {
      textEl.textContent = `New ${modeTag}: ${latest.refCode} — ${latest.customerName} (${latest.date} @ ${latest.timeSlot})`;
    } else {
      textEl.textContent = `${newItems.length} new bookings arrived! Latest: ${latest.refCode} — ${latest.customerName}`;
    }
    banner.style.display = "flex";
  }

  async function fetchShopSettings() {
    if (!state.apiAvailable) return state.shopSettings;
    try {
      const res = await fetch("/api/settings", { cache: "no-store" });
      if (res.ok) {
        const data = await res.json();
        if (data && data.settings) {
          state.shopSettings = data.settings;
          const sel = document.getElementById("slotCapacitySelect");
          if (sel) sel.value = String(state.shopSettings.maxBookingsPerSlot || 3);
        }
      }
    } catch {
      // ignore
    }
    return state.shopSettings;
  }

  async function saveShopSettings(maxBookingsPerSlot) {
    if (!state.apiAvailable || !isOwner()) return;
    const res = await fetch("/api/settings", {
      method: "PUT",
      headers: authHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ maxBookingsPerSlot: Number(maxBookingsPerSlot) })
    });
    if (res.ok) {
      const data = await res.json();
      state.shopSettings = data.settings;
      showToast(`Bay capacity updated to max ${state.shopSettings.maxBookingsPerSlot} vehicles per time slot.`);
    }
  }

  function startLiveBookingPoller() {
    stopLiveBookingPoller();
    state.pollTimerId = setInterval(async () => {
      if (!state.authenticatedRole || !state.apiAvailable) return;
      try {
        const latestList = await fetchBookings();
        const incoming = latestList.filter((b) => b.refCode && !state.knownBookingRefs.has(b.refCode));
        latestList.forEach((b) => {
          if (b.refCode) state.knownBookingRefs.add(b.refCode);
        });
        if (incoming.length && state.pollerInitialized) {
          state.bookings = latestList;
          renderOverview();
          renderBookingsTable();
          renderAnalyticsView();
          if (state.activeView !== "bookings") {
            state.unreadBookingCount += incoming.length;
            updateUnreadBadge();
          }
          showLiveBookingBanner(incoming);
          playBookingAlertChime();
          showToast(`New booking received: ${incoming[0].refCode} (${incoming[0].customerName})`);
        }
      } catch {
        // Ignore transient network hiccups during background poll
      }
    }, 25000);
  }

  function stopLiveBookingPoller() {
    if (state.pollTimerId) {
      clearInterval(state.pollTimerId);
      state.pollTimerId = null;
    }
  }

  function openMobileSidebar() {
    document.getElementById("adminSidebar").classList.add("open");
    document.getElementById("sidebarBackdrop").classList.add("open");
  }

  function closeMobileSidebar() {
    document.getElementById("adminSidebar").classList.remove("open");
    document.getElementById("sidebarBackdrop").classList.remove("open");
  }

  // =========================================================================
  // Data Refresh & Rendering
  // =========================================================================
  async function refreshAllData() {
    await detectApi();
    const badge = document.getElementById("storageModeBadge");
    if (!state.apiAvailable) {
      badge.textContent = "Local Browser Storage";
      badge.className = "status-badge status-pending";
    } else if (state.storageMode === "supabase") {
      badge.textContent = "Supabase Cloud DB";
      badge.className = "status-badge status-completed";
    } else {
      badge.textContent = "Live Server Database";
      badge.className = "status-badge status-completed";
    }
    const detailBadge = document.getElementById("ownerStorageModeDetail");
    if (detailBadge) {
      detailBadge.textContent =
        state.storageMode === "supabase"
          ? "Active Storage: Supabase Cloud Database"
          : state.apiAvailable
            ? "Active Storage: Local Server JSON"
            : "Active Storage: Browser LocalStorage";
    }

    const [bookings, feedbacks] = await Promise.all([
      fetchBookings(),
      fetchFeedbacks(),
      fetchLivePricing(),
      fetchGalleryData(),
      fetchSmsConfig(),
      fetchShopSettings(),
      fetchActiveCrewList(),
      fetchStaffStore()
    ]);
    state.bookings = bookings;
    state.feedbacks = feedbacks;
    bookings.forEach((b) => {
      if (b.refCode) state.knownBookingRefs.add(b.refCode);
    });
    state.pollerInitialized = true;

    populateWalkinCrewSelect();
    renderOverview();
    renderBookingsTable();
    renderAnalyticsView();
    renderStaffPayrollView();
    renderWalkinSection();
    renderFeedbacksView();
    renderPriceReference();
    renderGalleryManagerView();
    renderSmsSettingsView();
    if (state.activeView === "qr") renderQrCodes();
  }

  function computeFeedbackStats(list) {
    const count = list.length;
    let sum = 0;
    let fiveStar = 0;
    const serviceCounts = {};
    list.forEach((f) => {
      const r = Math.min(5, Math.max(1, Math.round(Number(f.rating) || 5)));
      sum += r;
      if (r === 5) fiveStar++;
      (f.services || []).forEach((s) => {
        serviceCounts[s] = (serviceCounts[s] || 0) + 1;
      });
    });
    return {
      count,
      average: count ? (sum / count).toFixed(1) : "0.0",
      fiveStar,
      serviceCounts
    };
  }

  function renderCrewSelectHtml(booking) {
    const crew = state.activeCrewList || [];
    const currentId = booking.assignedCrewId || "";
    const currentName = booking.assignedCrew || "";
    const hasCurrent = crew.some((c) => c.id === currentId || (currentName && c.name === currentName));
    const options = [
      `<option value="">Crew: Unassigned</option>`,
      ...crew.map((c) => {
        const selected = currentId ? c.id === currentId : currentName && c.name === currentName;
        return `<option value="${escapeHtml(c.id)}" data-crew-name="${escapeHtml(c.name)}" ${selected ? "selected" : ""}>Crew: ${escapeHtml(c.name)}</option>`;
      }),
      !hasCurrent && currentName
        ? `<option value="${escapeHtml(currentId || currentName)}" data-crew-name="${escapeHtml(currentName)}" selected>Crew: ${escapeHtml(currentName)}</option>`
        : ""
    ].join("");
    return `<select class="crew-assign-select" data-assign-crew-ref="${escapeHtml(booking.refCode)}" aria-label="Assign Crew">${options}</select>`;
  }

  function populateWalkinCrewSelect() {
    const sel = document.getElementById("walkinAssignedCrew");
    if (!sel) return;
    const prev = sel.value;
    const crew = state.activeCrewList || [];
    sel.innerHTML =
      `<option value="">Unassigned</option>` +
      crew.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)} (${escapeHtml(c.role)})</option>`).join("");
    if (prev && crew.some((c) => c.id === prev)) sel.value = prev;
  }

  function renderOverview() {
    const today = todayIsoDate();
    const bookings = state.bookings;
    const validBookings = bookings.filter((b) => b.status !== "Cancelled");
    const activeQueue = bookings.filter((b) => ["Pending", "Confirmed", "In Bay", "Ready"].includes(b.status));
    const todayBookings = validBookings.filter((b) => b.date === today);

    const paidBookings = validBookings.filter((b) => b.paymentStatus === "Paid");
    const unpaidBookings = validBookings.filter((b) => b.paymentStatus !== "Paid");
    const todayPaidSales = paidBookings
      .filter((b) => b.date === today || (b.paidAt && String(b.paidAt).slice(0, 10) === today))
      .reduce((sum, b) => sum + Number(b.estimatedTotal || 0), 0);
    const totalCollected = paidBookings.reduce((sum, b) => sum + Number(b.estimatedTotal || 0), 0);
    const totalUnpaid = unpaidBookings.reduce((sum, b) => sum + Number(b.estimatedTotal || 0), 0);

    const cashTotal = paidBookings
      .filter((b) => (b.paymentMethod || "Cash") === "Cash")
      .reduce((sum, b) => sum + Number(b.estimatedTotal || 0), 0);
    const gcashTotal = paidBookings
      .filter((b) => b.paymentMethod === "GCash")
      .reduce((sum, b) => sum + Number(b.estimatedTotal || 0), 0);

    const homeCount = validBookings.filter((b) => b.serviceLocation === "Home Service").length;
    const shopCount = validBookings.length - homeCount;
    const fbStats = computeFeedbackStats(state.feedbacks);

    document.getElementById("overviewKpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-rose);">${activeQueue.length}</div>
        <div class="kpi-label">Active Bay Queue</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val">${todayBookings.length}</div>
        <div class="kpi-label">Scheduled Today</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-green);">${formatPeso(todayPaidSales)}</div>
        <div class="kpi-label">Today's Paid Sales</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-blue);">${formatPeso(totalCollected)}</div>
        <div class="kpi-label">Total Collected (${paidBookings.length} paid)</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-amber);">${fbStats.average} ★</div>
        <div class="kpi-label">Avg Rating (${fbStats.count} reviews)</div>
      </div>`;

    const breakdownWrap = document.getElementById("overviewSalesBreakdown");
    if (breakdownWrap) {
      breakdownWrap.innerHTML = `
        <div class="sales-mini-card">
          <span class="sales-mini-label">Cash Collected</span>
          <span class="sales-mini-val" style="color: var(--tone-green);">${formatPeso(cashTotal)}</span>
          <span class="sales-mini-sub">Counter &amp; cash payments</span>
        </div>
        <div class="sales-mini-card">
          <span class="sales-mini-label">GCash Collected</span>
          <span class="sales-mini-val" style="color: var(--tone-blue);">${formatPeso(gcashTotal)}</span>
          <span class="sales-mini-sub">Cashless GCash payments</span>
        </div>
        <div class="sales-mini-card">
          <span class="sales-mini-label">Unpaid Balance</span>
          <span class="sales-mini-val" style="color: var(--tone-amber);">${formatPeso(totalUnpaid)}</span>
          <span class="sales-mini-sub">${unpaidBookings.length} active unpaid ${unpaidBookings.length === 1 ? "job" : "jobs"}</span>
        </div>
        <div class="sales-mini-card">
          <span class="sales-mini-label">In-Shop vs Home</span>
          <span class="sales-mini-val">${shopCount} / ${homeCount}</span>
          <span class="sales-mini-sub">${shopCount} In-Shop • ${homeCount} Home Service</span>
        </div>`;
    }

    // Overview 2 Mini Graphs
    renderPaymentDonutChart("overviewPaymentDonut", validBookings);
    renderTopServicesChart("overviewTopServicesChart", validBookings, "count", 5);

    const queueBody = document.getElementById("overviewQueueBody");
    const statuses = ["Pending", "Confirmed", "In Bay", "Ready", "Completed", "Cancelled"];

    if (!activeQueue.length) {
      queueBody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:26px; color:var(--text-muted);">No vehicles currently in the active queue.</td></tr>`;
    } else {
      queueBody.innerHTML = activeQueue
        .slice(0, 6)
        .map((b) => {
          const isPaid = b.paymentStatus === "Paid";
          return `
          <tr>
            <td>
              <strong style="color: var(--tone-rose);">${escapeHtml(b.refCode)}</strong>
              <div style="font-size:0.76rem; color:var(--text-muted);">${escapeHtml(b.date)} • ${escapeHtml(b.timeSlot)}</div>
              ${
                b.serviceLocation === "Home Service"
                  ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">
                       <span class="home-service-badge">Home Service</span>
                       ${b.homeWashType === "Waterless Car Wash" ? `<span class="waterless-badge">Waterless</span>` : ""}
                     </div>`
                  : ""
              }
            </td>
            <td>
              <strong>${escapeHtml(b.customerName)}</strong>
              <div style="font-size:0.76rem; color: var(--text-secondary);">${escapeHtml(b.vehicleSizeLabel)}${b.vehicleModel ? " • " + escapeHtml(b.vehicleModel) : ""}</div>
              ${b.serviceLocation === "Home Service" && b.serviceAddress ? `<div style="font-size:0.74rem; color:var(--tone-blue); margin-top:3px;">Address: ${escapeHtml(b.serviceAddress)}</div>` : ""}
              <div class="crew-assign-row">
                ${renderCrewSelectHtml(b)}
                ${b.handledBy ? `<span class="handled-by-tag" style="margin-top:0;">Admin: ${escapeHtml(b.handledBy)}</span>` : ""}
              </div>
            </td>
            <td>
              <div class="price-cell-admin">
                <div class="price-pay-row">
                  <strong>${formatPeso(b.estimatedTotal)}</strong>
                  <button type="button" class="mini-action-btn" data-adjust-price="${escapeHtml(b.refCode)}">Adjust ₱</button>
                </div>
                <div class="price-pay-row">
                  <span class="pay-pill ${isPaid ? "paid" : "unpaid"}">
                    ${isPaid ? `✓ Paid${b.paymentMethod ? " • " + escapeHtml(b.paymentMethod) : ""}` : "Unpaid"}
                  </span>
                  <button type="button" class="mini-action-btn ${isPaid ? "" : "pay-cta"}" data-record-pay="${escapeHtml(b.refCode)}">${isPaid ? "Edit Pay" : "Mark Paid"}</button>
                </div>
              </div>
            </td>
            <td>
              <div class="status-cell-stack">
                <select class="form-select" data-status-ref="${escapeHtml(b.refCode)}">
                  ${statuses.map((st) => `<option value="${st}" ${b.status === st ? "selected" : ""}>${st}</option>`).join("")}
                </select>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="mini-action-btn ${b.smsNotified ? "sms-sent" : ""}" style="flex:1;" data-sms-ping="${escapeHtml(b.refCode)}">
                    ${b.smsNotified ? "✓ SMS" : "SMS Ping"}
                  </button>
                  <button type="button" class="mini-action-btn" data-print-receipt="${escapeHtml(b.refCode)}" title="Print Customer Receipt / Job Order">
                    Receipt
                  </button>
                </div>
              </div>
            </td>
          </tr>`;
        })
        .join("");
    }

    const fbList = document.getElementById("overviewFeedbackList");
    if (!state.feedbacks.length) {
      fbList.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; text-align:center; padding:20px;">No customer feedbacks submitted yet.</div>`;
    } else {
      fbList.innerHTML = state.feedbacks
        .slice(0, 4)
        .map(
          (f) => `
          <div style="background:var(--bg-secondary); border:1px solid var(--border-subtle); border-radius:12px; padding:14px;">
              <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; margin-bottom:6px; flex-wrap:wrap;">
                <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
                  <strong>${escapeHtml(f.customerName || "Verified Customer")}</strong>
                  ${f.serviceLocation === "Home Service" ? `<span class="home-service-badge">Home Service</span>` : ""}
                </div>
                <span style="color:#fbbf24; font-size:0.9rem;">${renderStarsText(f.rating)}</span>
              </div>
            <p style="font-size:0.84rem; color:var(--text-secondary); margin-bottom:8px;">
              ${f.comment ? `"${escapeHtml(f.comment)}"` : `Rated ${f.rating} out of 5 stars.`}
            </p>
            <div class="review-tags">
              ${(f.services || []).map((s) => `<span class="review-tag">${escapeHtml(s)}</span>`).join("")}
            </div>
          </div>`
        )
        .join("");
    }
  }

  function getFilteredBookings() {
    const search = (document.getElementById("bookingSearch").value || "").trim().toLowerCase();
    const dateVal = document.getElementById("bookingDateFilter").value;
    const statusVal = document.getElementById("bookingStatusFilter").value;
    const locationVal = document.getElementById("bookingLocationFilter")?.value || "all";
    const payVal = document.getElementById("bookingPaymentFilter")?.value || "all";

    return state.bookings.filter((b) => {
      if (statusVal !== "all" && b.status !== statusVal) return false;
      const bLoc = b.serviceLocation === "Home Service" ? "Home Service" : "In-Shop";
      if (locationVal !== "all" && bLoc !== locationVal) return false;
      const bPay = b.paymentStatus === "Paid" ? "Paid" : "Unpaid";
      if (payVal !== "all" && bPay !== payVal) return false;
      if (dateVal && b.date !== dateVal) return false;
      if (!search) return true;
      const hay = `${b.refCode} ${b.customerName} ${b.customerPhone} ${b.vehicleModel} ${b.vehicleSizeLabel} ${b.serviceAddress || ""} ${bLoc} ${bPay} ${b.paymentMethod || ""}`.toLowerCase();
      return hay.includes(search);
    });
  }

  function renderBookingsTable() {
    const filtered = getFilteredBookings();
    const tbody = document.getElementById("bookingsTableBody");
    const statuses = ["Pending", "Confirmed", "In Bay", "Ready", "Completed", "Cancelled"];

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="6" style="text-align:center; padding:32px; color:var(--text-muted);">No bookings match the current filters.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((b) => {
        const isHome = b.serviceLocation === "Home Service";
        const servicesText =
          (b.services || []).map((s) => escapeHtml(s.name)).join(", ") || "General Assessment";
        return `
          <tr>
            <td>
              <strong style="color: var(--tone-rose);">${escapeHtml(b.refCode)}</strong>
              <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(b.date)} • ${escapeHtml(b.timeSlot)}</div>
              <div style="font-size:0.72rem; color:var(--text-muted);">${escapeHtml(b.visitType || "")}</div>
              ${
                isHome
                  ? `<div style="display:flex; flex-wrap:wrap; gap:4px; margin-top:4px;">
                       <span class="home-service-badge">Home Service</span>
                       ${b.homeWashType === "Waterless Car Wash" ? `<span class="waterless-badge">Waterless</span>` : ""}
                     </div>`
                  : ""
              }
            </td>
            <td>
              <strong>${escapeHtml(b.customerName)}</strong>
              <div style="font-size:0.78rem; color:var(--text-muted);">${escapeHtml(b.customerPhone || "Walk-In")}</div>
              <div style="font-size:0.78rem; color: var(--text-secondary);">${escapeHtml(b.vehicleSizeLabel)}${b.vehicleModel ? " • " + escapeHtml(b.vehicleModel) : ""}</div>
              ${isHome && b.serviceAddress ? `<div style="font-size:0.75rem; color:var(--tone-blue); margin-top:4px;">Address: ${escapeHtml(b.serviceAddress)}${b.serviceLandmark ? ` (${escapeHtml(b.serviceLandmark)})` : ""}</div>` : ""}
              <div class="crew-assign-row">
                ${renderCrewSelectHtml(b)}
                ${b.handledBy ? `<span class="handled-by-tag" style="margin-top:0;">Admin: ${escapeHtml(b.handledBy)}</span>` : ""}
              </div>
            </td>
            <td style="max-width:250px;">
              <div>${servicesText}</div>
              ${b.notes ? `<div style="font-size:0.75rem; color:var(--tone-amber); margin-top:4px;">Note: ${escapeHtml(b.notes)}</div>` : ""}
            </td>
            <td>
              <div class="price-cell-admin">
                <div class="price-pay-row">
                  <div style="display:flex; flex-direction:column;">
                    <strong>${formatPeso(b.estimatedTotal)}</strong>
                    ${b.priceAdjusted ? `<span style="font-size:0.68rem; color:var(--tone-amber);">Adjusted</span>` : ""}
                  </div>
                  <button type="button" class="mini-action-btn" data-adjust-price="${escapeHtml(b.refCode)}">Adjust ₱</button>
                </div>
                <div class="price-pay-row">
                  <span class="pay-pill ${b.paymentStatus === "Paid" ? "paid" : "unpaid"}">
                    ${b.paymentStatus === "Paid" ? `✓ Paid${b.paymentMethod ? " • " + escapeHtml(b.paymentMethod) : ""}` : "Unpaid"}
                  </span>
                  <button type="button" class="mini-action-btn ${b.paymentStatus === "Paid" ? "" : "pay-cta"}" data-record-pay="${escapeHtml(b.refCode)}">${b.paymentStatus === "Paid" ? "Edit Pay" : "Mark Paid"}</button>
                </div>
              </div>
            </td>
            <td>
              <div class="status-cell-stack">
                <select class="form-select" data-status-ref="${escapeHtml(b.refCode)}">
                  ${statuses.map((st) => `<option value="${st}" ${b.status === st ? "selected" : ""}>${st}</option>`).join("")}
                </select>
                <div style="display:flex; gap:6px;">
                  <button type="button" class="mini-action-btn ${b.smsNotified ? "sms-sent" : ""}" style="flex:1;" data-sms-ping="${escapeHtml(b.refCode)}">
                    ${b.smsNotified ? "✓ SMS" : "SMS Ping"}
                  </button>
                  <button type="button" class="mini-action-btn" data-print-receipt="${escapeHtml(b.refCode)}" title="Print Customer Receipt / Job Order">
                    Receipt
                  </button>
                </div>
              </div>
            </td>
            <td class="owner-only-col" style="${isOwner() ? "" : "display:none;"}">
              <button type="button" class="btn btn-ghost btn-sm" style="color:#fb7185;" data-delete-booking="${escapeHtml(b.refCode)}">Delete</button>
            </td>
          </tr>`;
      })
      .join("");
  }

  // =========================================================================
  // Business Analytics & Live SVG Charts Engine (Zero Dependencies)
  // =========================================================================
  function formatCompactPeso(amount) {
    const n = Number(amount || 0);
    if (n >= 1000) return `₱${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1)}k`;
    return `₱${Math.round(n)}`;
  }

  function formatShortDate(iso) {
    if (!iso) return "";
    const parts = String(iso).split("-");
    if (parts.length !== 3) return iso;
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString("en-PH", { month: "short", day: "numeric" });
  }

  function getAnalyticsBookings() {
    const range = state.analyticsRange || "all";
    const today = todayIsoDate();
    if (range === "all") return state.bookings;
    if (range === "today") return state.bookings.filter((b) => b.date === today);
    const days = range === "7d" ? 7 : 30;
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const cutoffIso = `${cutoff.getFullYear()}-${String(cutoff.getMonth() + 1).padStart(2, "0")}-${String(cutoff.getDate()).padStart(2, "0")}`;
    return state.bookings.filter((b) => (b.date || "") >= cutoffIso);
  }

  function renderPaymentDonutChart(containerId, validBookings) {
    const el = document.getElementById(containerId);
    if (!el) return;

    const buckets = [
      { key: "Cash", label: "Cash", color: "#10b981", amount: 0, count: 0 },
      { key: "GCash", label: "GCash", color: "#3b82f6", amount: 0, count: 0 },
      { key: "Unpaid", label: "Unpaid Balance", color: "#64748b", amount: 0, count: 0 }
    ];
    const byKey = Object.fromEntries(buckets.map((b) => [b.key, b]));

    validBookings.forEach((b) => {
      const amt = Number(b.estimatedTotal || 0);
      if (b.paymentStatus === "Paid") {
        const m = byKey[b.paymentMethod] ? b.paymentMethod : "Cash";
        byKey[m].amount += amt;
        byKey[m].count += 1;
      } else {
        byKey.Unpaid.amount += amt;
        byKey.Unpaid.count += 1;
      }
    });

    const grandTotal = buckets.reduce((s, x) => s + x.amount, 0);
    const paidTotal = buckets.filter((x) => x.key !== "Unpaid").reduce((s, x) => s + x.amount, 0);

    if (!grandTotal) {
      el.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; text-align:center; padding:26px;">No revenue data in this range yet.</div>`;
      return;
    }

    const r = 62;
    const circ = 2 * Math.PI * r;
    let offset = 0;
    const segments = buckets
      .filter((b) => b.amount > 0)
      .map((b) => {
        const frac = b.amount / grandTotal;
        const dash = Math.max(2, frac * circ);
        const seg = `<circle cx="82" cy="82" r="${r}" fill="none" stroke="${b.color}" stroke-width="20"
          stroke-dasharray="${dash.toFixed(2)} ${circ.toFixed(2)}"
          stroke-dashoffset="${(-offset).toFixed(2)}" />`;
        offset += dash;
        return seg;
      })
      .join("");

    const legendHtml = buckets
      .map((b) => {
        const pct = grandTotal ? Math.round((b.amount / grandTotal) * 100) : 0;
        return `
          <div class="donut-legend-row">
            <div class="donut-legend-left">
              <i class="legend-dot" style="background:${b.color};"></i>
              <span>${escapeHtml(b.label)} (${b.count})</span>
            </div>
            <div class="donut-legend-right">
              <span>${formatPeso(b.amount)}</span>
              <span class="donut-legend-pct">${pct}%</span>
            </div>
          </div>`;
      })
      .join("");

    el.innerHTML = `
      <div class="donut-chart-layout">
        <div class="donut-svg-wrap">
          <svg viewBox="0 0 164 164" aria-label="Payment collection chart">
            <circle cx="82" cy="82" r="${r}" fill="none" stroke="var(--bg-secondary)" stroke-width="20" />
            ${segments}
          </svg>
          <div class="donut-center">
            <div class="donut-center-val">${formatCompactPeso(paidTotal)}</div>
            <div class="donut-center-sub">Paid Total</div>
          </div>
        </div>
        <div class="donut-legend-list">${legendHtml}</div>
      </div>`;
  }

  function renderTopServicesChart(containerId, validBookings, sortBy = "revenue", limit = 7) {
    const el = document.getElementById(containerId);
    if (!el) return;

    const map = {};
    validBookings.forEach((b) => {
      (b.services || []).forEach((s) => {
        const name = String(s.name || "Other Service").replace(/\s*\(\d+\s*Panels?\)/i, "").trim();
        if (!map[name]) map[name] = { name, count: 0, revenue: 0 };
        map[name].count += 1;
        map[name].revenue += Number(s.price || 0);
      });
    });

    const sorted = Object.values(map)
      .sort((a, b) => (sortBy === "count" ? b.count - a.count || b.revenue - a.revenue : b.revenue - a.revenue || b.count - a.count))
      .slice(0, limit);

    if (!sorted.length) {
      el.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; text-align:center; padding:26px;">No service records in this range yet.</div>`;
      return;
    }

    const maxVal = Math.max(1, ...sorted.map((x) => (sortBy === "count" ? x.count : x.revenue)));
    el.innerHTML = `
      <div class="hbar-list">
        ${sorted
          .map((item) => {
            const val = sortBy === "count" ? item.count : item.revenue;
            const pct = Math.max(8, Math.round((val / maxVal) * 100));
            const labelRight =
              sortBy === "count"
                ? `${item.count} ${item.count === 1 ? "job" : "jobs"} • ${formatPeso(item.revenue)}`
                : `${formatPeso(item.revenue)} (${item.count})`;
            return `
              <div class="hbar-item">
                <div class="hbar-top">
                  <span class="hbar-label">${escapeHtml(item.name)}</span>
                  <span class="hbar-val">${labelRight}</span>
                </div>
                <div class="hbar-track">
                  <div class="hbar-fill" style="width:${pct}%;"></div>
                </div>
              </div>`;
          })
          .join("")}
      </div>`;
  }

  function renderRevenueTrendChart(containerId, validBookings) {
    const el = document.getElementById(containerId);
    if (!el) return;

    const byDate = {};
    validBookings.forEach((b) => {
      const d = b.date || todayIsoDate();
      if (!byDate[d]) byDate[d] = { date: d, paid: 0, unpaid: 0, count: 0 };
      byDate[d].count += 1;
      if (b.paymentStatus === "Paid") byDate[d].paid += Number(b.estimatedTotal || 0);
      else byDate[d].unpaid += Number(b.estimatedTotal || 0);
    });

    const dates = Object.values(byDate)
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-7);

    if (!dates.length) {
      el.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; text-align:center; padding:32px;">No booking dates found in this range.</div>`;
      return;
    }

    const maxAmount = Math.max(500, ...dates.map((d) => Math.max(d.paid, d.unpaid)));
    el.innerHTML = `
      <div class="vbar-chart" style="grid-template-columns: repeat(${dates.length}, minmax(0, 1fr));">
        ${dates
          .map((d) => {
            const paidPct = d.paid > 0 ? Math.max(6, Math.round((d.paid / maxAmount) * 100)) : 2;
            const unpaidPct = d.unpaid > 0 ? Math.max(6, Math.round((d.unpaid / maxAmount) * 100)) : 2;
            const totalDay = d.paid + d.unpaid;
            return `
              <div class="vbar-col" title="${escapeHtml(d.date)}: Paid ${formatPeso(d.paid)} | Unpaid ${formatPeso(d.unpaid)} (${d.count} bookings)">
                <span class="vbar-top-val">${formatCompactPeso(totalDay)}</span>
                <div class="vbar-bars-pair">
                  <div class="vbar-bar paid" style="height:${paidPct}%; opacity:${d.paid > 0 ? 1 : 0.2};"></div>
                  <div class="vbar-bar unpaid" style="height:${unpaidPct}%; opacity:${d.unpaid > 0 ? 1 : 0.2};"></div>
                </div>
                <span class="vbar-date">${escapeHtml(formatShortDate(d.date))}</span>
              </div>`;
          })
          .join("")}
      </div>`;
  }

  function renderVehicleMixChart(containerId, validBookings) {
    const el = document.getElementById(containerId);
    if (!el) return;

    const total = validBookings.length;
    if (!total) {
      el.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; text-align:center; padding:26px;">No vehicle data in this range yet.</div>`;
      return;
    }

    const inShop = validBookings.filter((b) => b.serviceLocation !== "Home Service").length;
    const homeStd = validBookings.filter((b) => b.serviceLocation === "Home Service" && b.homeWashType !== "Waterless Car Wash").length;
    const homeWl = validBookings.filter((b) => b.serviceLocation === "Home Service" && b.homeWashType === "Waterless Car Wash").length;

    const sizeMap = {};
    validBookings.forEach((b) => {
      const lbl = String(b.vehicleSizeLabel || "Other").replace(/\s*\([^)]+\)\s*$/, "").trim();
      sizeMap[lbl] = (sizeMap[lbl] || 0) + 1;
    });
    const sizes = Object.entries(sizeMap).sort((a, b) => b[1] - a[1]);
    const maxSize = Math.max(1, ...sizes.map((s) => s[1]));

    const modeSegs = [
      { label: "In-Shop Bay", count: inShop, color: "#e11d48" },
      { label: "Home (Standard)", count: homeStd, color: "#64748b" },
      { label: "Home (Waterless)", count: homeWl, color: "#10b981" }
    ];

    el.innerHTML = `
      <div style="margin-bottom: 16px;">
        <div style="font-size: 0.74rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); margin-bottom: 8px;">
          Service Mode Split
        </div>
        <div class="stacked-bar-track">
          ${modeSegs
            .filter((s) => s.count > 0)
            .map((s) => `<div class="stacked-bar-seg" style="width:${((s.count / total) * 100).toFixed(1)}%; background:${s.color};" title="${s.label}: ${s.count}"></div>`)
            .join("")}
        </div>
        <div class="chart-legend-inline" style="flex-wrap: wrap;">
          ${modeSegs
            .map((s) => `<span><i class="legend-dot" style="background:${s.color};"></i>${s.label}: <strong>${s.count}</strong></span>`)
            .join("")}
        </div>
      </div>

      <div style="font-size: 0.74rem; font-weight: 700; text-transform: uppercase; letter-spacing: 0.08em; color: var(--text-muted); margin-bottom: 8px;">
        Bookings by Vehicle Size
      </div>
      <div class="hbar-list">
        ${sizes
          .map(([label, cnt]) => {
            const pct = Math.max(10, Math.round((cnt / maxSize) * 100));
            return `
              <div class="hbar-item">
                <div class="hbar-top">
                  <span class="hbar-label">${escapeHtml(label)}</span>
                  <span class="hbar-val">${cnt} (${Math.round((cnt / total) * 100)}%)</span>
                </div>
                <div class="hbar-track">
                  <div class="hbar-fill blue" style="width:${pct}%;"></div>
                </div>
              </div>`;
          })
          .join("")}
      </div>`;
  }

  function renderStatusFunnel(containerId, allRangeBookings) {
    const el = document.getElementById(containerId);
    if (!el) return;
    const total = allRangeBookings.length;
    if (!total) {
      el.innerHTML = `<div style="color:var(--text-muted); font-size:0.86rem; text-align:center; padding:18px;">No bookings in this range.</div>`;
      return;
    }

    const stages = [
      { key: "Pending", color: "#d97706" },
      { key: "Confirmed", color: "#3b82f6" },
      { key: "In Bay", color: "#e11d48" },
      { key: "Ready", color: "#6366f1" },
      { key: "Completed", color: "#10b981" },
      { key: "Cancelled", color: "#475569" }
    ];

    const counts = stages.map((st) => ({
      ...st,
      count: allRangeBookings.filter((b) => b.status === st.key).length
    }));

    el.innerHTML = `
      <div class="stacked-bar-track" style="height: 14px;">
        ${counts
          .filter((c) => c.count > 0)
          .map((c) => `<div class="stacked-bar-seg" style="width:${((c.count / total) * 100).toFixed(1)}%; background:${c.color};" title="${c.key}: ${c.count}"></div>`)
          .join("")}
      </div>
      <div class="status-funnel-legend">
        ${counts
          .map(
            (c) => `
            <div class="status-funnel-pill">
              <span style="display:inline-flex; align-items:center; gap:7px; color:var(--text-secondary); font-weight:600;">
                <i class="legend-dot" style="background:${c.color};"></i>${c.key}
              </span>
              <strong>${c.count} <small style="color:var(--text-muted); font-weight:600;">(${Math.round((c.count / total) * 100)}%)</small></strong>
            </div>`
          )
          .join("")}
      </div>`;
  }

  function renderAnalyticsView() {
    const rangeBookings = getAnalyticsBookings();
    const valid = rangeBookings.filter((b) => b.status !== "Cancelled");
    const paid = valid.filter((b) => b.paymentStatus === "Paid");
    const paidTotal = paid.reduce((s, b) => s + Number(b.estimatedTotal || 0), 0);
    const grossTotal = valid.reduce((s, b) => s + Number(b.estimatedTotal || 0), 0);
    const avgTicket = valid.length ? Math.round(grossTotal / valid.length) : 0;
    const homeCount = valid.filter((b) => b.serviceLocation === "Home Service").length;
    const homePct = valid.length ? Math.round((homeCount / valid.length) * 100) : 0;

    const kpisEl = document.getElementById("analyticsKpis");
    if (kpisEl) {
      kpisEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-val" style="color: var(--tone-green);">${formatPeso(paidTotal)}</div>
          <div class="kpi-label">Collected Revenue (${paid.length} paid)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val" style="color: var(--tone-blue);">${valid.length}</div>
          <div class="kpi-label">Active / Completed Bookings</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val" style="color: var(--tone-amber);">${formatPeso(avgTicket)}</div>
          <div class="kpi-label">Average Ticket Value</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val" style="color: var(--tone-rose);">${homePct}%</div>
          <div class="kpi-label">Home Service Share (${homeCount} jobs)</div>
        </div>`;
    }

    renderRevenueTrendChart("analyticsRevenueTrendChart", valid);
    renderPaymentDonutChart("analyticsPaymentDonut", valid);
    renderTopServicesChart("analyticsTopServicesChart", valid, state.analyticsServiceSort, 8);
    renderVehicleMixChart("analyticsVehicleMixChart", valid);
    renderStatusFunnel("analyticsStatusFunnel", rangeBookings);
  }

  function exportAnalyticsSummaryCsv() {
    const valid = getAnalyticsBookings().filter((b) => b.status !== "Cancelled");
    if (!valid.length) {
      showToast("No analytics data to export.");
      return;
    }
    const byDate = {};
    valid.forEach((b) => {
      const d = b.date || todayIsoDate();
      if (!byDate[d]) byDate[d] = { date: d, count: 0, paid: 0, unpaid: 0, cash: 0, digital: 0, home: 0 };
      byDate[d].count += 1;
      if (b.serviceLocation === "Home Service") byDate[d].home += 1;
      const amt = Number(b.estimatedTotal || 0);
      if (b.paymentStatus === "Paid") {
        byDate[d].paid += amt;
        if ((b.paymentMethod || "Cash") === "Cash") byDate[d].cash += amt;
        else byDate[d].digital += amt;
      } else {
        byDate[d].unpaid += amt;
      }
    });
    const rows = Object.values(byDate).sort((a, b) => a.date.localeCompare(b.date));
    const headers = ["Date", "Bookings", "Home Service", "Paid Revenue (PHP)", "Cash (PHP)", "GCash (PHP)", "Unpaid Balance (PHP)"];
    const csv = [
      headers.join(","),
      ...rows.map((r) => [r.date, r.count, r.home, r.paid, r.cash, r.digital, r.unpaid].join(","))
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bicutan-auto-exchange-sales-summary-${todayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Sales summary CSV exported!");
  }

  // =========================================================================
  // Staff Records & Per Day / Per Week Salary Tracker (Owner Only)
  // =========================================================================
  function readLocalStaffStore() {
    try {
      const parsed = JSON.parse(localStorage.getItem(LOCAL_STAFF_KEY) || "null");
      if (parsed && Array.isArray(parsed.members)) return parsed;
    } catch {}
    return { members: [], payouts: [] };
  }

  function writeLocalStaffStore(store) {
    try {
      localStorage.setItem(LOCAL_STAFF_KEY, JSON.stringify(store));
    } catch {}
  }

  async function fetchActiveCrewList() {
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/crew/active", { cache: "no-store", headers: authHeaders() });
        if (res.ok) {
          const data = await res.json();
          state.activeCrewList = Array.isArray(data.crew) ? data.crew : [];
          return;
        }
      } catch {}
    }
    state.activeCrewList = (state.staffMembers || [])
      .filter((m) => m.status !== "Inactive")
      .map((m) => ({ id: m.id, name: m.name, role: m.role }));
  }

  async function fetchStaffStore() {
    if (!isOwner()) {
      state.adminAccounts = [];
      state.staffMembers = [];
      state.staffPayouts = [];
      state.activeAdminSessions = [];
      return;
    }
    if (state.apiAvailable) {
      try {
        const res = await fetch("/api/staff", { cache: "no-store", headers: authHeaders() });
        if (res.ok) {
          const data = await res.json();
          state.adminAccounts = Array.isArray(data.admins) ? data.admins : [];
          state.staffMembers = Array.isArray(data.members) ? data.members : [];
          state.staffPayouts = Array.isArray(data.payouts) ? data.payouts : [];
          state.activeAdminSessions = Array.isArray(data.activeSessions) ? data.activeSessions : [];
          state.activeCrewList = state.staffMembers
            .filter((m) => m.status !== "Inactive")
            .map((m) => ({ id: m.id, name: m.name, role: m.role }));
          writeLocalStaffStore({ admins: state.adminAccounts, members: state.staffMembers, payouts: state.staffPayouts });
          return;
        }
      } catch {}
    }
    const local = readLocalStaffStore();
    state.adminAccounts = local.admins || [];
    state.staffMembers = local.members || [];
    state.staffPayouts = local.payouts || [];
  }

  function updatePayrollPreview() {
    const typeEl = document.getElementById("payScheduleType");
    const rateEl = document.getElementById("payUnitRate");
    const unitsEl = document.getElementById("payUnitsWorked");
    const bonusEl = document.getElementById("payBonusInput");
    const dedEl = document.getElementById("payDeductionsInput");
    const labelEl = document.getElementById("payUnitsLabel");
    const netEl = document.getElementById("payNetPreview");
    const formulaEl = document.getElementById("payFormulaPreview");
    if (!typeEl || !netEl) return;

    const payType = typeEl.value === "Per Week" ? "Per Week" : "Per Day";
    const rate = Math.max(0, Number(rateEl.value || 0));
    const units = Math.max(0, Number(unitsEl.value || 0));
    const bonus = Math.max(0, Number(bonusEl.value || 0));
    const ded = Math.max(0, Number(dedEl.value || 0));
    const net = Math.max(0, Math.round(rate * units + bonus - ded));

    if (labelEl) {
      labelEl.textContent = payType === "Per Week" ? "Weeks Worked *" : "Days Worked *";
    }
    const unitWord = payType === "Per Week" ? (units === 1 ? "week" : "weeks") : (units === 1 ? "day" : "days");
    let formula = `${units} ${unitWord} × ${formatPeso(rate)}`;
    if (bonus > 0) formula += ` + ${formatPeso(bonus)} bonus`;
    if (ded > 0) formula += ` − ${formatPeso(ded)} advance`;
    if (formulaEl) formulaEl.textContent = formula;
    netEl.textContent = formatPeso(net);
  }

  function syncPayrollFormFromSelectedStaff() {
    const sel = document.getElementById("payStaffSelect");
    if (!sel) return;
    const staff = state.staffMembers.find((m) => m.id === sel.value);
    if (!staff) return;
    document.getElementById("payScheduleType").value = staff.payType === "Per Week" ? "Per Week" : "Per Day";
    document.getElementById("payUnitRate").value = Number(staff.rate || 0);
    document.getElementById("payUnitsWorked").value = "1";
    const dateInput = document.getElementById("payDateInput");
    if (dateInput && !dateInput.value) dateInput.value = todayIsoDate();
    updatePayrollPreview();
  }

  function renderStaffPayrollView() {
    if (!isOwner()) return;
    const admins = state.adminAccounts || [];
    const members = state.staffMembers || [];
    const payouts = state.staffPayouts || [];

    const activeMembers = members.filter((m) => m.status !== "Inactive");
    const onlineAdminIds = new Set((state.activeAdminSessions || []).map((s) => s.adminId).filter(Boolean));
    const onlineAdminsCount = admins.filter((a) => a.status !== "Inactive" && onlineAdminIds.has(a.id)).length;
    const paidTotal = payouts
      .filter((p) => p.paymentStatus === "Paid")
      .reduce((s, p) => s + Number(p.netPay || 0), 0);
    const unpaidTotal = payouts
      .filter((p) => p.paymentStatus !== "Paid")
      .reduce((s, p) => s + Number(p.netPay || 0), 0);
    const totalAdvances = payouts.reduce((s, p) => s + Number(p.deductions || 0), 0);

    const kpisEl = document.getElementById("staffKpis");
    if (kpisEl) {
      kpisEl.innerHTML = `
        <div class="kpi-card">
          <div class="kpi-val">${activeMembers.length}</div>
          <div class="kpi-label">Active Bay Crew (${onlineAdminsCount} ${onlineAdminsCount === 1 ? "Admin" : "Admins"} Online)</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val" style="color: var(--tone-green);">${formatPeso(paidTotal)}</div>
          <div class="kpi-label">Total Crew Payroll Paid</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val" style="color: var(--tone-amber);">${formatPeso(unpaidTotal)}</div>
          <div class="kpi-label">Pending / Unpaid Salaries</div>
        </div>
        <div class="kpi-card">
          <div class="kpi-val" style="color: var(--tone-rose);">${formatPeso(totalAdvances)}</div>
          <div class="kpi-label">Total Cash Advances</div>
        </div>`;
    }

    // Dashboard Admin Accounts Table
    const adminsBody = document.getElementById("adminAccountsBody");
    if (adminsBody) {
      if (!admins.length) {
        adminsBody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:22px; color:var(--text-muted);">No additional Admin accounts configured yet. Click "+ Add Admin" to assign a personal Admin login code.</td></tr>`;
      } else {
        adminsBody.innerHTML = admins
          .map((a) => {
            const isOnline = onlineAdminIds.has(a.id);
            const handledCount = state.bookings.filter(
              (b) => b.handledById === a.id || (b.handledBy && b.handledBy === a.name)
            ).length;
            return `
              <tr>
                <td>
                  <strong>${escapeHtml(a.name)}</strong>
                  ${a.phone ? `<div style="font-size:0.72rem; color:var(--text-muted);">${escapeHtml(a.phone)}</div>` : ""}
                  <div class="staff-code-pill">Admin Code: ${escapeHtml(a.accessCode || "—")}</div>
                </td>
                <td style="font-size:0.84rem; color:var(--text-secondary);">${escapeHtml(a.title || "Admin")}</td>
                <td>
                  <div style="display:flex; flex-direction:column; gap:5px; align-items:flex-start;">
                    ${
                      isOnline
                        ? `<span class="staff-online-pill"><span class="pulse-dot" style="width:6px; height:6px;"></span>Online Now</span>`
                        : `<span class="status-badge ${a.status === "Inactive" ? "status-cancelled" : "status-completed"}">${escapeHtml(a.status || "Active")}</span>`
                    }
                    <div style="font-size:0.72rem; color:var(--text-muted); font-weight:600;">${handledCount} ${handledCount === 1 ? "booking" : "bookings"} managed</div>
                  </div>
                </td>
                <td>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="mini-action-btn" data-edit-admin="${escapeHtml(a.id)}">Edit Code</button>
                    <button type="button" class="mini-action-btn" style="color:#fb7185;" data-del-admin="${escapeHtml(a.id)}">Delete</button>
                  </div>
                </td>
              </tr>`;
          })
          .join("");
      }
    }

    // Bay Crew Roster Table (NO Login Codes)
    const payFilter = document.getElementById("staffPayTypeFilter")?.value || "all";
    const filteredMembers = members.filter((m) => payFilter === "all" || m.payType === payFilter);
    const rosterBody = document.getElementById("staffRosterBody");
    if (rosterBody) {
      if (!filteredMembers.length) {
        rosterBody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:24px; color:var(--text-muted);">No crew members found. Click "+ Add Crew Member" to add bay staff.</td></tr>`;
      } else {
        rosterBody.innerHTML = filteredMembers
          .map((m) => {
            const isWeekly = m.payType === "Per Week";
            const assignedCount = state.bookings.filter(
              (b) => b.assignedCrewId === m.id || (b.assignedCrew && b.assignedCrew === m.name)
            ).length;
            return `
              <tr>
                <td>
                  <strong>${escapeHtml(m.name)}</strong>
                  <div style="font-size:0.76rem; color:var(--text-secondary);">${escapeHtml(m.role)}</div>
                  ${m.phone ? `<div style="font-size:0.72rem; color:var(--text-muted);">${escapeHtml(m.phone)}</div>` : ""}
                </td>
                <td>
                  <div style="display:flex; flex-direction:column; gap:4px; align-items:flex-start;">
                    <strong>${formatPeso(m.rate)} <small style="color:var(--text-muted); font-weight:600;">/ ${isWeekly ? "week" : "day"}</small></strong>
                    <span class="pay-type-badge ${isWeekly ? "weekly" : "daily"}">${escapeHtml(m.payType)}</span>
                  </div>
                </td>
                <td>
                  <div style="display:flex; flex-direction:column; gap:5px; align-items:flex-start;">
                    <span class="status-badge ${m.status === "Inactive" ? "status-cancelled" : "status-completed"}">${escapeHtml(m.status || "Active")}</span>
                    <div style="font-size:0.72rem; color:var(--text-muted); font-weight:600;">${assignedCount} ${assignedCount === 1 ? "vehicle" : "vehicles"} assigned</div>
                  </div>
                </td>
                <td>
                  <div style="display:flex; gap:6px; flex-wrap:wrap;">
                    <button type="button" class="mini-action-btn pay-cta" data-quick-pay-staff="${escapeHtml(m.id)}">+ Pay</button>
                    <button type="button" class="mini-action-btn" data-edit-staff="${escapeHtml(m.id)}">Edit</button>
                    <button type="button" class="mini-action-btn" style="color:#fb7185;" data-del-staff="${escapeHtml(m.id)}">Delete</button>
                  </div>
                </td>
              </tr>`;
          })
          .join("");
      }
    }

    // Populate Quick Payout Staff Select
    const staffSelect = document.getElementById("payStaffSelect");
    if (staffSelect) {
      const prevVal = staffSelect.value;
      staffSelect.innerHTML = members.length
        ? members
            .map(
              (m) =>
                `<option value="${escapeHtml(m.id)}">${escapeHtml(m.name)} — ${escapeHtml(m.payType)} (${formatPeso(m.rate)})</option>`
            )
            .join("")
        : `<option value="">Add a staff member first</option>`;
      if (prevVal && members.some((m) => m.id === prevVal)) {
        staffSelect.value = prevVal;
      } else if (members.length) {
        staffSelect.value = members[0].id;
        syncPayrollFormFromSelectedStaff();
      }
      const dateInput = document.getElementById("payDateInput");
      if (dateInput && !dateInput.value) dateInput.value = todayIsoDate();
      updatePayrollPreview();
    }

    // Payroll Ledger Table
    const q = (document.getElementById("payrollSearchInput")?.value || "").trim().toLowerCase();
    const typeF = document.getElementById("payrollTypeFilter")?.value || "all";
    const statusF = document.getElementById("payrollStatusFilter")?.value || "all";

    const filteredPayouts = payouts.filter((p) => {
      if (typeF !== "all" && p.payType !== typeF) return false;
      const pStatus = p.paymentStatus === "Paid" ? "Paid" : "Unpaid";
      if (statusF !== "all" && pStatus !== statusF) return false;
      if (!q) return true;
      return `${p.staffName} ${p.staffRole || ""} ${p.periodLabel || ""} ${p.date || ""} ${p.notes || ""}`.toLowerCase().includes(q);
    });

    const ledgerBody = document.getElementById("payrollLedgerBody");
    if (ledgerBody) {
      if (!filteredPayouts.length) {
        ledgerBody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:26px; color:var(--text-muted);">No salary payout records match the current filters.</td></tr>`;
      } else {
        ledgerBody.innerHTML = filteredPayouts
          .map((p) => {
            const isWeekly = p.payType === "Per Week";
            const isPaid = p.paymentStatus === "Paid";
            const unitWord = isWeekly ? (Number(p.unitsWorked) === 1 ? "week" : "weeks") : (Number(p.unitsWorked) === 1 ? "day" : "days");
            return `
              <tr>
                <td>
                  <strong>${escapeHtml(p.date || "")}</strong>
                  <div style="font-size:0.76rem; color:var(--text-muted);">${escapeHtml(p.periodLabel || "")}</div>
                </td>
                <td>
                  <strong>${escapeHtml(p.staffName)}</strong>
                  <div style="font-size:0.75rem; color:var(--text-secondary);">${escapeHtml(p.staffRole || "")}</div>
                  <span class="pay-type-badge ${isWeekly ? "weekly" : "daily"}" style="margin-top:4px;">${escapeHtml(p.payType)}</span>
                </td>
                <td style="font-size:0.8rem;">
                  <div>${escapeHtml(String(p.unitsWorked))} ${unitWord} × ${formatPeso(p.rate)}</div>
                  ${Number(p.bonus) > 0 ? `<div style="color:var(--tone-green);">+ Bonus: ${formatPeso(p.bonus)}</div>` : ""}
                  ${Number(p.deductions) > 0 ? `<div style="color:var(--tone-rose);">− Cash Advance: ${formatPeso(p.deductions)}</div>` : ""}
                  ${p.notes ? `<div style="font-size:0.74rem; color:var(--text-muted); margin-top:3px;">${escapeHtml(p.notes)}</div>` : ""}
                </td>
                <td>
                  <div class="price-cell-admin">
                    <div class="price-pay-row">
                      <strong>${formatPeso(p.netPay)}</strong>
                      <span class="pay-pill ${isPaid ? "paid" : "unpaid"}">
                        ${isPaid ? `✓ Paid${p.paymentMethod ? " • " + escapeHtml(p.paymentMethod) : ""}` : "Unpaid"}
                      </span>
                    </div>
                    ${
                      !isPaid
                        ? `<div style="display:flex; gap:6px; flex-wrap:wrap;">
                             <button type="button" class="mini-action-btn pay-cta" data-pay-payroll="${escapeHtml(p.id)}" data-pay-via="Cash">Pay Cash</button>
                             <button type="button" class="mini-action-btn" data-pay-payroll="${escapeHtml(p.id)}" data-pay-via="GCash">Pay GCash</button>
                           </div>`
                        : `<button type="button" class="mini-action-btn" data-unpay-payroll="${escapeHtml(p.id)}">Mark Unpaid</button>`
                    }
                  </div>
                </td>
                <td>
                  <button type="button" class="btn btn-ghost btn-sm" style="color:#fb7185;" data-del-payroll="${escapeHtml(p.id)}">Delete</button>
                </td>
              </tr>`;
          })
          .join("");
      }
    }
  }

  function exportPayrollCsv() {
    if (!state.staffPayouts.length) {
      showToast("No payroll records to export.");
      return;
    }
    const headers = ["Date", "Period", "Staff Name", "Role", "Pay Schedule", "Rate (PHP)", "Units Worked", "Bonus (PHP)", "Cash Advance (PHP)", "Net Pay (PHP)", "Status", "Method", "Notes"];
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const csv = [
      headers.map(esc).join(","),
      ...state.staffPayouts.map((p) =>
        [p.date, p.periodLabel, p.staffName, p.staffRole, p.payType, p.rate, p.unitsWorked, p.bonus, p.deductions, p.netPay, p.paymentStatus, p.paymentMethod, p.notes].map(esc).join(",")
      )
    ].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bicutan-auto-exchange-payroll-${todayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Payroll CSV exported!");
  }

  function renderFeedbacksView() {
    const stats = computeFeedbackStats(state.feedbacks);
    const satPct = stats.count ? Math.round((stats.fiveStar / stats.count) * 100) : 0;

    document.getElementById("feedbackKpis").innerHTML = `
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-amber);">${stats.average} ★</div>
        <div class="kpi-label">Average Rating</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val">${stats.count}</div>
        <div class="kpi-label">Total Customer Reviews</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-green);">${stats.fiveStar}</div>
        <div class="kpi-label">5-Star Ratings</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-val" style="color: var(--tone-rose);">${satPct}%</div>
        <div class="kpi-label">5-Star Satisfaction Rate</div>
      </div>`;

    // Most reviewed services breakdown
    const topServices = Object.entries(stats.serviceCounts)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 8);
    const breakdownEl = document.getElementById("serviceBreakdownList");
    breakdownEl.innerHTML = topServices.length
      ? topServices
          .map(
            ([name, count]) => `
            <div class="service-breakdown-item">
              <span>${escapeHtml(name)}</span>
              <strong style="color: var(--tone-rose);">${count}</strong>
            </div>`
          )
          .join("")
      : `<div style="color:var(--text-muted); font-size:0.86rem;">No service feedback data yet.</div>`;

    const starFilter = document.getElementById("feedbackStarFilter").value;
    const filtered = state.feedbacks.filter((f) => starFilter === "all" || Number(f.rating) === Number(starFilter));
    const tbody = document.getElementById("feedbacksTableBody");

    if (!filtered.length) {
      tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; padding:28px; color:var(--text-muted);">No feedback records match this filter.</td></tr>`;
      return;
    }

    tbody.innerHTML = filtered
      .map((f) => {
        const dt = f.createdAt
          ? new Date(f.createdAt).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })
          : "";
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
              ${f.serviceLocation === "Home Service" ? `<span class="home-service-badge" style="margin-top:4px;">Home Service</span>` : `<div style="font-size:0.72rem; color:var(--text-muted); margin-top:2px;">In-Shop Bay</div>`}
            </td>
            <td style="max-width:220px;"><div class="review-tags">${tags}</div></td>
            <td style="max-width:260px; color:var(--text-secondary);">${escapeHtml(f.comment || "—")}</td>
            <td class="owner-only-col" style="${isOwner() ? "" : "display:none;"}">
              <button type="button" class="btn btn-ghost btn-sm" style="color:#fb7185;" data-delete-fb="${escapeHtml(f.id)}">Delete</button>
            </td>
          </tr>`;
      })
      .join("");
  }

  // =========================================================================
  // QR Code Presenter
  // =========================================================================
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

  function renderQrCodes(customUrl) {
    const input = document.getElementById("qrTargetUrlInput");
    const url = (customUrl || (input && input.value.trim()) || getDefaultFeedbackUrl()).trim();
    if (input && !input.value.trim()) input.value = url;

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

  // =========================================================================
  // Owner Live Price Editor & Staff Price Reference View
  // =========================================================================
  function numInputHtml(attrs, val, wide = false) {
    if (!isOwner()) {
      return `<strong>${formatPeso(val)}</strong>`;
    }
    return `<span class="price-input-wrap">₱<input type="number" min="0" step="1" class="price-input${wide ? " wide" : ""}" value="${Number(val || 0)}" ${attrs} /></span>`;
  }

  function renderPriceReference() {
    const editable = isOwner();

    const accessBadge = document.getElementById("pricingAccessBadge");
    const bannerDesc = document.getElementById("pricingBannerDesc");
    const ownerActions = document.getElementById("ownerPriceActions");
    if (accessBadge) {
      accessBadge.textContent = editable ? "Owner Edit Mode" : "Staff Read-Only";
      accessBadge.className = `status-badge ${editable ? "status-completed" : "status-pending"}`;
    }
    if (bannerDesc) {
      bannerDesc.innerHTML = editable
        ? "Edit any rate below and click <strong>Save All Price Changes</strong>. Updates go live immediately on the customer website and booking calculator."
        : "Read-only price reference for cashier & bay staff. Sign in as <strong>Owner / Admin</strong> to modify rates.";
    }
    if (ownerActions) {
      ownerActions.style.display = editable ? "flex" : "none";
    }

    // 1. Express Car Wash Matrix
    const matrix = document.getElementById("adminPriceMatrix");
    const headers = DATA.expressServices.map((s) => `<th>${escapeHtml(s.name)}</th>`).join("");
    const rows = DATA.vehicleSizes
      .map(
        (v) => `
        <tr>
          <td>
            <strong>${escapeHtml(v.name)}</strong>
            <div style="font-size:0.74rem; color:var(--text-muted);">${escapeHtml(v.examples)}</div>
          </td>
          ${DATA.expressServices
            .map(
              (s) =>
                `<td class="price-cell">${numInputHtml(`data-price-type="express" data-vid="${escapeHtml(v.id)}" data-skey="${escapeHtml(s.key)}"`, v.express[s.key])}</td>`
            )
            .join("")}
        </tr>`
      )
      .join("");
    matrix.innerHTML = `<thead><tr><th>Vehicle Size</th>${headers}</tr></thead><tbody>${rows}</tbody>`;

    // 2. Detailing Packages Table
    const detTable = document.getElementById("adminDetailingRefTable");
    detTable.innerHTML = `
      <thead><tr><th>Package</th><th>Small</th><th>Medium</th><th>Large</th></tr></thead>
      <tbody>
        ${DATA.detailingPackages
          .map(
            (p) => `
            <tr>
              <td>
                <strong>${escapeHtml(p.name)}</strong>
                <div style="font-size:0.74rem; color:var(--text-muted);">${escapeHtml(p.subtitle)}</div>
              </td>
              <td>${numInputHtml(`data-price-type="detailing" data-pkg="${escapeHtml(p.id)}" data-tier="small"`, p.prices.small, true)}</td>
              <td>${numInputHtml(`data-price-type="detailing" data-pkg="${escapeHtml(p.id)}" data-tier="medium"`, p.prices.medium, true)}</td>
              <td>${numInputHtml(`data-price-type="detailing" data-pkg="${escapeHtml(p.id)}" data-tier="large"`, p.prices.large, true)}</td>
            </tr>`
          )
          .join("")}
      </tbody>`;

    // 3. Motorcycles & Per-Panel Add-ons
    const miscEl = document.getElementById("adminMiscRefList");
    const motoHtml = DATA.motorcycleRates
      .map(
        (m) => `
        <div class="service-breakdown-item">
          <div>
            <strong>Motorcycle (${escapeHtml(m.category)}) — Wash</strong>
            <div style="font-size:0.74rem; color:var(--text-muted);">${escapeHtml(m.examples)}</div>
          </div>
          ${numInputHtml(`data-price-type="moto" data-mid="${escapeHtml(m.id)}" data-field="washPrice"`, m.washPrice)}
        </div>
        <div class="service-breakdown-item">
          <div>
            <strong>Motorcycle (${escapeHtml(m.category)}) — With Wax</strong>
          </div>
          ${numInputHtml(`data-price-type="moto" data-mid="${escapeHtml(m.id)}" data-field="withWaxPrice"`, m.withWaxPrice)}
        </div>`
      )
      .join("");

    const panelHtml = DATA.perPanelAddons
      .map(
        (a) => `
        <div class="service-breakdown-item">
          <div>
            <strong>${escapeHtml(a.name)}</strong>
            <div style="font-size:0.74rem; color:var(--text-muted);">${escapeHtml(a.unit)}</div>
          </div>
          ${numInputHtml(`data-price-type="panel" data-aid="${escapeHtml(a.id)}"`, a.price)}
        </div>`
      )
      .join("");

    miscEl.innerHTML = motoHtml + panelHtml;

    // 4. Back to Zero Grid
    const btzGrid = document.getElementById("adminBtzGrid");
    if (btzGrid) {
      btzGrid.innerHTML = DATA.vehicleSizes
        .map(
          (v) => `
          <div class="btz-edit-card">
            <div>
              <strong style="font-size:0.86rem;">${escapeHtml(v.code)} — ${escapeHtml(v.shortName)}</strong>
            </div>
            <div>${numInputHtml(`data-price-type="btz" data-vid="${escapeHtml(v.id)}"`, v.backToZero)}</div>
          </div>`
        )
        .join("");
    }

    // 5. Armor All Flat Labor + Labor Matrix
    const armorSvc = DATA.laborServices.find((l) => l.id === "armor-all-labor");
    const armorWrap = document.getElementById("adminArmorAllLaborWrap");
    if (armorWrap && armorSvc) {
      armorWrap.innerHTML = `
        <div style="display:flex; align-items:center; gap:10px; font-size:0.86rem;">
          <span>Armor All Flat Labor:</span>
          ${numInputHtml(`data-price-type="armor-labor"`, armorSvc.flatPrice)}
        </div>`;
    }

    const laborMatrix = document.getElementById("adminLaborMatrix");
    if (laborMatrix) {
      laborMatrix.innerHTML = `
        <thead>
          <tr>
            <th>Vehicle Size</th>
            <th>Handwax Labor</th>
            <th>Seat Cover Removal</th>
            <th>Seat Cover Install</th>
          </tr>
        </thead>
        <tbody>
          ${DATA.vehicleSizes
            .map(
              (v) => `
              <tr>
                <td><strong>${escapeHtml(v.name)} (${escapeHtml(v.code)})</strong></td>
                <td>${numInputHtml(`data-price-type="labor" data-vid="${escapeHtml(v.id)}" data-lkey="handwaxLabor"`, v.labor.handwaxLabor)}</td>
                <td>${numInputHtml(`data-price-type="labor" data-vid="${escapeHtml(v.id)}" data-lkey="seatCoverRemoval"`, v.labor.seatCoverRemoval)}</td>
                <td>${numInputHtml(`data-price-type="labor" data-vid="${escapeHtml(v.id)}" data-lkey="seatCoverInstall"`, v.labor.seatCoverInstall)}</td>
              </tr>`
            )
            .join("")}
        </tbody>`;
    }
  }

  function collectEditedPricing() {
    const next = JSON.parse(JSON.stringify(DATA));
    const parseVal = (el) => {
      const n = Number(el.value);
      if (!Number.isFinite(n) || n < 0) throw new Error("All prices must be valid numbers (0 or higher).");
      return Math.round(n);
    };

    document.querySelectorAll('#view-prices input[data-price-type]').forEach((input) => {
      const type = input.dataset.priceType;
      const val = parseVal(input);

      if (type === "express") {
        const v = next.vehicleSizes.find((x) => x.id === input.dataset.vid);
        if (v) v.express[input.dataset.skey] = val;
      } else if (type === "detailing") {
        const p = next.detailingPackages.find((x) => x.id === input.dataset.pkg);
        if (p) p.prices[input.dataset.tier] = val;
      } else if (type === "moto") {
        const m = next.motorcycleRates.find((x) => x.id === input.dataset.mid);
        if (m) m[input.dataset.field] = val;
      } else if (type === "panel") {
        const a = next.perPanelAddons.find((x) => x.id === input.dataset.aid);
        if (a) a.price = val;
      } else if (type === "btz") {
        const v = next.vehicleSizes.find((x) => x.id === input.dataset.vid);
        if (v) v.backToZero = val;
      } else if (type === "armor-labor") {
        const l = next.laborServices.find((x) => x.id === "armor-all-labor");
        if (l) l.flatPrice = val;
      } else if (type === "labor") {
        const v = next.vehicleSizes.find((x) => x.id === input.dataset.vid);
        if (v) v.labor[input.dataset.lkey] = val;
      }
    });

    return next;
  }

  // =========================================================================
  // Dedicated Walk-In Intake Section (Live-Priced Service Picker)
  // =========================================================================
  const WALKIN_INCLUSION_RULES = {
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

  const WALKIN_EXCLUSIVE_GROUPS = [
    ["express-handWax", "express-waxDualAction", "labor-handwax-labor"],
    ["express-armorAll", "labor-armor-all-labor"],
    [
      "moto-wash-moto-under-350-wash",
      "moto-wax-moto-under-350-wash",
      "moto-wash-moto-400-above-wash",
      "moto-wax-moto-400-above-wash"
    ]
  ];

  function getWalkinInclusionReason(itemId) {
    for (const selectedId of state.walkinSelectedIds) {
      const rule = WALKIN_INCLUSION_RULES[selectedId];
      if (rule && rule.covers.includes(itemId)) {
        return rule.label;
      }
    }
    return null;
  }

  function removeWalkinCoveredItemsFor(parentId, catalogById) {
    const rule = WALKIN_INCLUSION_RULES[parentId];
    if (!rule) return [];
    const removedNames = [];
    rule.covers.forEach((cid) => {
      if (state.walkinSelectedIds.has(cid)) {
        state.walkinSelectedIds.delete(cid);
        removedNames.push(catalogById[cid]?.name || cid);
      }
    });
    return removedNames;
  }

  function toggleWalkinService(itemId) {
    const catalogItems = buildWalkinCatalog().flatMap((g) => g.items);
    const catalogById = Object.fromEntries(catalogItems.map((i) => [i.id, i]));
    const item = catalogById[itemId];
    if (!item) return;

    if (state.walkinSelectedIds.has(itemId)) {
      state.walkinSelectedIds.delete(itemId);
      renderWalkinSection();
      return;
    }

    const includedReason = getWalkinInclusionReason(itemId);
    if (includedReason) {
      showToast(`${item.name} is already ${includedReason.toLowerCase()}.`);
      return;
    }

    // Auto-upgrade Exterior + Interior -> Full Detailing Package (saves ₱500)
    const isExtAndInt =
      (itemId === "detailing-exterior-detailing" && state.walkinSelectedIds.has("detailing-interior-detailing")) ||
      (itemId === "detailing-interior-detailing" && state.walkinSelectedIds.has("detailing-exterior-detailing"));
    if (isExtAndInt) {
      state.walkinSelectedIds.delete("detailing-exterior-detailing");
      state.walkinSelectedIds.delete("detailing-interior-detailing");
      removeWalkinCoveredItemsFor("detailing-full-detailing", catalogById);
      state.walkinSelectedIds.add("detailing-full-detailing");
      showToast("Auto-upgraded to Full Detailing Package (saves ₱500 — Carwash, Engine & Bac to Zero included!).");
      renderWalkinSection();
      return;
    }

    // Replace mutually exclusive options (e.g. Hand Wax vs DA Polisher vs Labor, or Motorcycle tiers)
    for (const group of WALKIN_EXCLUSIVE_GROUPS) {
      if (group.includes(itemId)) {
        group.forEach((otherId) => {
          if (otherId !== itemId) state.walkinSelectedIds.delete(otherId);
        });
      }
    }

    // Remove any previously selected items now covered by this bundle
    const removedCovered = removeWalkinCoveredItemsFor(itemId, catalogById);
    state.walkinSelectedIds.add(itemId);

    if (removedCovered.length) {
      showToast(`${item.name} selected — ${removedCovered.join(", ")} already included!`);
    }
    renderWalkinSection();
  }

  function getWalkinVehicle() {
    return DATA.vehicleSizes.find((v) => v.id === state.walkinVehicleSizeId) || DATA.vehicleSizes[0];
  }

  function buildWalkinCatalog() {
    const isMoto = state.walkinVehicleSizeId === "motorcycle";
    const v = getWalkinVehicle();
    const tier = v.detailingTier || "small";

    const groups = [];
    if (isMoto) {
      const motoItems = [];
      DATA.motorcycleRates.forEach((m) => {
        motoItems.push({ id: `moto-wash-${m.id}`, name: `Motorcycle Wash (${m.category})`, category: "Motorcycle", price: m.washPrice });
        motoItems.push({ id: `moto-wax-${m.id}`, name: `Motorcycle Wash (${m.category}) + Wax`, category: "Motorcycle", price: m.withWaxPrice });
      });
      groups.push({ label: "Motorcycle & Big Bike Wash", items: motoItems });
      return groups;
    }

    groups.push({
      label: `Carwash & Express Care (${v.shortName} Rates)`,
      items: [
        ...DATA.expressServices.map((s) => ({
          id: `express-${s.key}`,
          name: s.name,
          category: "Express Service",
          price: Number(v.express[s.key] || 0)
        })),
        {
          id: "back-to-zero",
          name: "Back to Zero",
          category: "Sanitation",
          price: Number(v.backToZero || 0)
        }
      ]
    });

    groups.push({
      label: `Detailing Packages (${tier.toUpperCase()} Tier)`,
      items: DATA.detailingPackages.map((p) => ({
        id: `detailing-${p.id}`,
        name: p.name,
        category: "Detailing Package",
        price: Number(p.prices[tier] || 0)
      }))
    });

    groups.push({
      label: "Labor & Per-Panel Rates",
      items: [
        ...DATA.laborServices.map((l) => ({
          id: `labor-${l.id}`,
          name: l.name,
          category: "Labor",
          price: Number(l.flatPrice ?? v.labor[l.key] ?? 0)
        })),
        ...DATA.perPanelAddons.map((a) => ({
          id: `panel-${a.id}`,
          baseName: a.name,
          name: `${a.name} (1 Panel)`,
          category: "Per Panel",
          price: Number(a.price || 0),
          isPerPanel: true
        }))
      ]
    });

    return groups;
  }

  function renderWalkinSection() {
    const sizeSelect = document.getElementById("walkinVehicleSize");
    const pickerWrap = document.getElementById("walkinServicePicker");
    const tierBadge = document.getElementById("walkinRateTierLabel");
    if (!sizeSelect || !pickerWrap) return;

    if (!sizeSelect.options.length) {
      sizeSelect.innerHTML =
        DATA.vehicleSizes
          .map((v) => `<option value="${escapeHtml(v.id)}">${escapeHtml(v.name)} (${escapeHtml(v.code)})</option>`)
          .join("") + `<option value="motorcycle">Motorcycle / Big Bike</option>`;
    }
    sizeSelect.value = state.walkinVehicleSizeId;

    const isMoto = state.walkinVehicleSizeId === "motorcycle";
    const activeVeh = getWalkinVehicle();
    if (tierBadge) {
      tierBadge.textContent = isMoto ? "Motorcycle Rates" : `${activeVeh.name} (${activeVeh.code})`;
    }

    const groups = buildWalkinCatalog();
    const allItems = groups.flatMap((g) => g.items);

    // Drop any selected IDs / panel quantities that don't belong to current vehicle mode (e.g., car <-> moto switch)
    const validIds = new Set(allItems.map((i) => i.id));
    Array.from(state.walkinSelectedIds).forEach((id) => {
      if (!validIds.has(id)) state.walkinSelectedIds.delete(id);
    });
    Object.keys(state.walkinPanelQty).forEach((id) => {
      if (!validIds.has(id)) delete state.walkinPanelQty[id];
    });

    pickerWrap.innerHTML = groups
      .map(
        (g) => `
        <div class="walkin-service-group">
          <div class="walkin-service-group-label">${escapeHtml(g.label)}</div>
          <div class="walkin-chips-grid">
            ${g.items
              .map((item) => {
                if (item.isPerPanel) {
                  const qty = Math.max(0, Number(state.walkinPanelQty[item.id] || 0));
                  const linePrice = qty > 0 ? item.price * qty : item.price;
                  return `
                    <div class="walkin-svc-chip walkin-panel-chip ${qty > 0 ? "selected" : ""}">
                      <div class="walkin-panel-info">
                        <span>${qty > 0 ? "✓ " : ""}${escapeHtml(item.baseName)}</span>
                        <small class="walkin-panel-rate">${qty > 0 ? `${formatPeso(linePrice)} (${qty} ${qty === 1 ? "panel" : "panels"})` : `${formatPeso(item.price)} / panel`}</small>
                      </div>
                      <div class="walkin-stepper">
                        <button type="button" class="walkin-step-btn" data-walkin-panel-id="${escapeHtml(item.id)}" data-walkin-panel-delta="-1" aria-label="Decrease ${escapeHtml(item.baseName)} panels">−</button>
                        <span class="walkin-step-qty">${qty}</span>
                        <button type="button" class="walkin-step-btn" data-walkin-panel-id="${escapeHtml(item.id)}" data-walkin-panel-delta="1" aria-label="Increase ${escapeHtml(item.baseName)} panels">+</button>
                      </div>
                    </div>`;
                }
                const selected = state.walkinSelectedIds.has(item.id);
                const includedReason = !selected ? getWalkinInclusionReason(item.id) : null;
                return `
                  <button type="button"
                    class="walkin-svc-chip ${selected ? "selected" : includedReason ? "included" : ""}"
                    data-walkin-svc-id="${escapeHtml(item.id)}"
                    ${includedReason ? `title="${escapeHtml(includedReason)}"` : ""}>
                    <div class="walkin-chip-main">
                      <span>${selected || includedReason ? "✓ " : "+ "}${escapeHtml(item.name)}</span>
                      ${includedReason ? `<small class="walkin-included-note">${escapeHtml(includedReason)}</small>` : ""}
                    </div>
                    <span class="chip-price">${includedReason ? "INCLUDED" : formatPeso(item.price)}</span>
                  </button>`;
              })
              .join("")}
          </div>
        </div>`
      )
      .join("");

    // Update summary & auto-calculated total (regular selections + per-panel quantities)
    const selectedItems = [];
    allItems.forEach((item) => {
      if (item.isPerPanel) {
        const qty = Math.max(0, Number(state.walkinPanelQty[item.id] || 0));
        if (qty > 0) {
          selectedItems.push({
            id: item.id,
            name: `${item.baseName} (${qty} ${qty === 1 ? "Panel" : "Panels"})`,
            category: item.category,
            price: item.price * qty
          });
        }
      } else if (state.walkinSelectedIds.has(item.id)) {
        selectedItems.push(item);
      }
    });

    document.getElementById("walkinSelectedCount").textContent = String(selectedItems.length);
    const listEl = document.getElementById("walkinSelectedList");
    if (!selectedItems.length) {
      listEl.innerHTML = "Tap services on the right to calculate total automatically, or type a custom amount below.";
    } else {
      listEl.innerHTML = selectedItems
        .map(
          (s) =>
            `<div style="display:flex; justify-content:space-between; padding:4px 0; border-bottom:1px solid var(--border-subtle); color:var(--text-primary);">
              <span>${escapeHtml(s.name)}</span>
              <strong>${formatPeso(s.price)}</strong>
            </div>`
        )
        .join("");
    }

    const autoTotal = selectedItems.reduce((sum, s) => sum + Number(s.price || 0), 0);
    document.getElementById("walkinTotal").value = autoTotal;
  }

  // =========================================================================
  // Owner Gallery & Photo Upload Manager View
  // =========================================================================
  function renderGalleryManagerView() {
    const editable = isOwner();
    const badge = document.getElementById("galleryAccessBadge");
    const desc = document.getElementById("galleryBannerDesc");
    const formsWrap = document.getElementById("ownerUploadForms");

    if (badge) {
      badge.textContent = editable ? "Owner Upload Mode" : "Staff Read-Only";
      badge.className = `status-badge ${editable ? "status-completed" : "status-pending"}`;
    }
    if (desc) {
      desc.innerHTML = editable
        ? "Upload new real customer <strong>Before &amp; After</strong> pairs or <strong>Fresh Out of Our Bays</strong> result photos directly from your phone or computer. Published photos appear immediately on the customer website."
        : "Read-only gallery preview. Sign in as <strong>Owner / Admin</strong> to upload or remove shop photos.";
    }
    if (formsWrap) {
      formsWrap.style.display = editable ? "grid" : "none";
    }

    const baItems = state.gallery.beforeAfter || [];
    const scItems = state.gallery.showcase || [];
    const baCountEl = document.getElementById("adminBaCount");
    const scCountEl = document.getElementById("adminScCount");
    if (baCountEl) baCountEl.textContent = String(baItems.length);
    if (scCountEl) scCountEl.textContent = String(scItems.length);

    const baList = document.getElementById("adminBaList");
    if (baList) {
      baList.innerHTML = baItems.length
        ? baItems
            .map(
              (item) => `
              <div class="admin-gallery-item">
                <div class="admin-gallery-thumbs">
                  <img src="${escapeHtml(item.beforeSrc)}" alt="Before" loading="lazy" />
                  <img src="${escapeHtml(item.afterSrc)}" alt="After" loading="lazy" />
                </div>
                <div class="admin-gallery-meta">
                  <div>
                    <strong style="font-size:0.86rem;">${escapeHtml(item.title)}</strong>
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-top:2px;">${escapeHtml(item.category)} • ${escapeHtml(item.badge || "")}</div>
                  </div>
                  ${
                    editable
                      ? `<button type="button" class="btn btn-ghost btn-sm" style="color:#fb7185; padding:4px 8px;" data-del-gallery-type="before-after" data-del-gallery-id="${escapeHtml(item.id)}">Delete</button>`
                      : ""
                  }
                </div>
              </div>`
            )
            .join("")
        : `<div style="color:var(--text-muted); font-size:0.86rem;">No Before &amp; After items published yet.</div>`;
    }

    const scList = document.getElementById("adminScList");
    if (scList) {
      scList.innerHTML = scItems.length
        ? scItems
            .map(
              (item) => `
              <div class="admin-gallery-item">
                <div class="admin-gallery-thumbs single">
                  <img src="${escapeHtml(item.src)}" alt="${escapeHtml(item.title)}" loading="lazy" />
                </div>
                <div class="admin-gallery-meta">
                  <div>
                    <strong style="font-size:0.86rem;">${escapeHtml(item.title)}</strong>
                    <div style="font-size:0.74rem; color:var(--text-muted); margin-top:2px;">${escapeHtml(item.tag || "")}</div>
                  </div>
                  ${
                    editable
                      ? `<button type="button" class="btn btn-ghost btn-sm" style="color:#fb7185; padding:4px 8px;" data-del-gallery-type="showcase" data-del-gallery-id="${escapeHtml(item.id)}">Delete</button>`
                      : ""
                  }
                </div>
              </div>`
            )
            .join("")
        : `<div style="color:var(--text-muted); font-size:0.86rem;">No bay result photos published yet.</div>`;
    }
  }

  // =========================================================================
  // SMS Settings, Pickup Ping Modal & Price Adjust Modal
  // =========================================================================
  function updateSmsPreviewBubble() {
    const tpl = document.getElementById("smsTemplateInput")?.value || state.smsConfig.messageTemplate;
    const bubble = document.getElementById("smsPreviewBubble");
    if (!bubble) return;
    bubble.textContent = buildPickupSmsText(
      {
        customerName: "Mark Santos",
        vehicleSizeLabel: "X Large Midsize SUV",
        vehicleModel: "Toyota Fortuner NGA 4821",
        refCode: "BAE-2612-1042",
        estimatedTotal: 10999
      },
      tpl
    );
  }

  function renderSmsSettingsView() {
    const cfg = state.smsConfig;
    const enabledEl = document.getElementById("smsEnabledToggle");
    const autoEl = document.getElementById("smsAutoReadyToggle");
    const keyEl = document.getElementById("smsApiKeyInput");
    const senderEl = document.getElementById("smsSenderInput");
    const tplEl = document.getElementById("smsTemplateInput");
    const statusBadge = document.getElementById("smsModeStatusBadge");
    const saveWrap = document.getElementById("smsOwnerSaveWrap");

    if (!enabledEl) return;
    enabledEl.checked = Boolean(cfg.enabled);
    autoEl.checked = cfg.autoSendOnReady !== false;
    keyEl.value = cfg.apiKey || "";
    senderEl.value = cfg.senderName || "BicutanAuto";
    tplEl.value = String(cfg.messageTemplate || DEFAULT_SMS_TEMPLATE)
      .replace(/\s*\|\s*Total:\s*\{total\}/gi, "")
      .replace(/\{total\}/g, "");

    const gatewayReady = Boolean(cfg.enabled && cfg.hasApiKey);
    statusBadge.textContent = gatewayReady ? "Auto Cloud SMS Active" : "Phone SMS Mode (1-Tap)";
    statusBadge.className = `status-badge ${gatewayReady ? "status-completed" : "status-confirmed"}`;

    const editable = isOwner();
    [enabledEl, autoEl, keyEl, senderEl, tplEl].forEach((el) => (el.disabled = !editable));
    if (saveWrap) saveWrap.style.display = editable ? "flex" : "none";

    updateSmsPreviewBubble();
  }

  function updatePhoneSmsHref() {
    const phone = normalizePhPhone(document.getElementById("smsModalPhone").value);
    const msg = document.getElementById("smsModalMessage").value;
    const link = document.getElementById("smsOpenPhoneLink");
    if (phone) {
      link.href = `sms:${phone}?body=${encodeURIComponent(msg)}`;
      link.style.opacity = "1";
      link.style.pointerEvents = "auto";
    } else {
      link.href = "#";
      link.style.opacity = "0.5";
      link.style.pointerEvents = "none";
    }
  }

  function openSmsModal(booking) {
    if (!booking) return;
    state.activeSmsRef = booking.refCode;
    document.getElementById("smsModalMeta").textContent = `${booking.refCode} • ${booking.customerName} (${booking.vehicleSizeLabel})`;
    document.getElementById("smsModalPhone").value = booking.customerPhone && booking.customerPhone !== "Walk-In" ? booking.customerPhone : "";
    document.getElementById("smsModalMessage").value = buildPickupSmsText(booking);

    const gwBtn = document.getElementById("smsSendGatewayBtn");
    const hasGateway = Boolean(state.smsConfig.enabled && state.smsConfig.hasApiKey);
    gwBtn.style.display = hasGateway ? "inline-flex" : "none";

    updatePhoneSmsHref();
    document.getElementById("smsNotifyModal").classList.add("open");
  }

  function openPriceAdjustModal(booking) {
    if (!booking) return;
    state.activePriceRef = booking.refCode;
    document.getElementById("priceAdjustMeta").textContent = `${booking.refCode} • ${booking.customerName} — ${booking.vehicleSizeLabel}`;
    document.getElementById("priceAdjustInput").value = Number(booking.estimatedTotal || 0);
    document.getElementById("priceAdjustNote").value = booking.notes || "";
    document.getElementById("priceAdjustModal").classList.add("open");
  }

  // =========================================================================
  // Export Bookings to CSV
  // =========================================================================
  function exportBookingsCsv() {
    const rows = getFilteredBookings();
    if (!rows.length) {
      showToast("No bookings to export.");
      return;
    }
    const headers = ["Ref Code", "Date", "Time Slot", "Service Location", "Home Address", "Customer Name", "Phone", "Vehicle Size", "Model/Plate", "Services", "Estimated Total (PHP)", "Payment Status", "Payment Method", "Status", "Assigned Crew", "Managed By (Admin)", "Notes"];
    const escapeCsv = (val) => `"${String(val ?? "").replace(/"/g, '""')}"`;
    const csvLines = [
      headers.map(escapeCsv).join(","),
      ...rows.map((b) =>
        [
          b.refCode,
          b.date,
          b.timeSlot,
          b.serviceLocation === "Home Service"
            ? b.homeWashType === "Waterless Car Wash"
              ? "Home Service (Waterless)"
              : "Home Service"
            : "In-Shop",
          b.serviceAddress || "",
          b.customerName,
          b.customerPhone,
          b.vehicleSizeLabel,
          b.vehicleModel,
          (b.services || []).map((s) => s.name).join("; "),
          b.estimatedTotal,
          b.paymentStatus === "Paid" ? "Paid" : "Unpaid",
          b.paymentMethod || "",
          b.status,
          b.assignedCrew || "",
          b.handledBy || "",
          b.notes
        ]
          .map(escapeCsv)
          .join(",")
      )
    ];

    const blob = new Blob([csvLines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `bicutan-auto-exchange-bookings-${todayIsoDate()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    showToast("Bookings CSV exported!");
  }

  // =========================================================================
  // Event Binding
  // =========================================================================
  function bindEvents() {
    // Login Role Switch
    document.getElementById("roleToggle").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-role]");
      if (!btn) return;
      state.selectedLoginRole = btn.dataset.role;
      document.querySelectorAll("#roleToggle .role-btn").forEach((b) => {
        b.classList.toggle("active", b.dataset.role === state.selectedLoginRole);
      });
      document.getElementById("pinLabel").textContent =
        state.selectedLoginRole === "owner" ? "Owner PIN" : "Admin Login Code";
      document.getElementById("loginError").textContent = "";
    });

    // Login Submit (Server-Side Verified PIN — Zero Client-Exposed Secrets)
    document.getElementById("loginForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const pin = document.getElementById("portalPinInput").value.trim();
      const err = document.getElementById("loginError");
      const btn = e.target.querySelector('button[type="submit"]');
      err.textContent = "";

      if (!pin) {
        err.textContent = "Please enter your PIN.";
        return;
      }

      btn.disabled = true;
      btn.textContent = "Verifying...";
      try {
        const res = await fetch("/api/auth/login", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ role: state.selectedLoginRole, pin })
        });
        const data = await res.json();
        if (!res.ok || !data.ok) {
          err.textContent = data.error || "Invalid PIN for the selected role.";
          return;
        }
        document.getElementById("portalPinInput").value = "";
        enterDashboard(data.role, data.token, data);
      } catch {
        err.textContent = "Could not connect to server. Please make sure the server is running.";
      } finally {
        btn.disabled = false;
        btn.textContent = "Sign In to Dashboard";
      }
    });

    // Sidebar Navigation
    document.getElementById("sidebarNav").addEventListener("click", (e) => {
      const btn = e.target.closest("[data-view]");
      if (!btn) return;
      switchView(btn.dataset.view);
    });

    document.querySelectorAll("[data-jump-view]").forEach((btn) => {
      btn.addEventListener("click", () => switchView(btn.dataset.jumpView));
    });

    document.getElementById("openSidebarBtn").addEventListener("click", openMobileSidebar);
    document.getElementById("closeSidebarBtn")?.addEventListener("click", closeMobileSidebar);
    document.getElementById("sidebarBackdrop").addEventListener("click", closeMobileSidebar);
    document.getElementById("logoutBtn").addEventListener("click", logout);
    document.getElementById("refreshBtn").addEventListener("click", async () => {
      await refreshAllData();
      showToast("Dashboard refreshed");
    });

    // Dedicated Walk-In Entry Section Navigation & Controls
    const openWalkinSection = () => {
      switchView("walkin");
      renderWalkinSection();
      setTimeout(() => document.getElementById("walkinName")?.focus(), 50);
    };
    document.getElementById("quickWalkinTopBtn").addEventListener("click", openWalkinSection);
    document.getElementById("walkinBookingsBtn").addEventListener("click", openWalkinSection);

    document.getElementById("walkinVehicleSize").addEventListener("change", (e) => {
      state.walkinVehicleSizeId = e.target.value;
      renderWalkinSection();
    });

    const walkinLocEl = document.getElementById("walkinServiceLocation");
    const walkinAddrGroup = document.getElementById("walkinAddressGroup");
    const walkinWashGroup = document.getElementById("walkinWashTypeGroup");
    if (walkinLocEl && walkinAddrGroup) {
      walkinLocEl.addEventListener("change", () => {
        const isHome = walkinLocEl.value === "Home Service";
        walkinAddrGroup.style.display = isHome ? "flex" : "none";
        if (walkinWashGroup) walkinWashGroup.style.display = isHome ? "flex" : "none";
      });
    }

    const walkinPayStatusEl = document.getElementById("walkinPaymentStatus");
    const walkinPayMethodGrp = document.getElementById("walkinPayMethodGroup");
    if (walkinPayStatusEl && walkinPayMethodGrp) {
      walkinPayStatusEl.addEventListener("change", () => {
        walkinPayMethodGrp.style.display = walkinPayStatusEl.value === "Paid" ? "flex" : "none";
      });
    }

    // Topbar Alert Sound Toggle & Live Banner Buttons
    document.getElementById("alertSoundToggleBtn")?.addEventListener("click", () => {
      state.alertSoundEnabled = !state.alertSoundEnabled;
      localStorage.setItem("bae_alert_sound", state.alertSoundEnabled ? "on" : "off");
      updateAlertSoundButton();
      if (state.alertSoundEnabled) {
        playBookingAlertChime();
        showToast("Live booking alert sound enabled.");
      } else {
        showToast("Live booking alert sound muted.");
      }
    });

    document.getElementById("viewLiveBookingBtn")?.addEventListener("click", () => {
      const banner = document.getElementById("liveBookingBanner");
      if (banner) banner.style.display = "none";
      switchView("bookings");
    });

    document.getElementById("dismissLiveBookingBtn")?.addEventListener("click", () => {
      const banner = document.getElementById("liveBookingBanner");
      if (banner) banner.style.display = "none";
    });

    // Analytics Range, Service Sort Toggle, Print & CSV Export
    document.getElementById("analyticsRangeFilter")?.addEventListener("change", (e) => {
      state.analyticsRange = e.target.value;
      renderAnalyticsView();
    });

    document.getElementById("analyticsServiceSort")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-svc-sort]");
      if (!btn) return;
      state.analyticsServiceSort = btn.dataset.svcSort;
      document.querySelectorAll("#analyticsServiceSort [data-svc-sort]").forEach((b) => {
        b.classList.toggle("active", b.dataset.svcSort === state.analyticsServiceSort);
      });
      renderAnalyticsView();
    });

    document.getElementById("exportAnalyticsCsvBtn")?.addEventListener("click", exportAnalyticsSummaryCsv);
    document.getElementById("printAnalyticsBtn")?.addEventListener("click", () => window.print());

    // Admin Accounts & Crew Roster Event Handlers (Owner Only)
    function openAdminAccountModal(admin) {
      document.getElementById("adminEditId").value = admin ? admin.id : "";
      document.getElementById("adminAccountModalTitle").textContent = admin ? "Edit Admin Account" : "Add Admin Account";
      document.getElementById("adminNameInput").value = admin ? admin.name : "";
      document.getElementById("adminTitleInput").value = admin ? admin.title || "" : "Counter Admin";
      document.getElementById("adminPhoneInput").value = admin ? admin.phone || "" : "";
      document.getElementById("adminAccessCodeInput").value = admin ? admin.accessCode || "" : "";
      document.getElementById("adminStatusInput").value = admin && admin.status === "Inactive" ? "Inactive" : "Active";
      document.getElementById("adminAccountModal").classList.add("open");
    }

    function openStaffModal(member) {
      document.getElementById("staffEditId").value = member ? member.id : "";
      document.getElementById("staffModalTitle").textContent = member ? "Edit Crew Member" : "Add Crew Member";
      document.getElementById("staffNameInput").value = member ? member.name : "";
      document.getElementById("staffRoleInput").value = member ? member.role : "";
      document.getElementById("staffPhoneInput").value = member ? member.phone || "" : "";
      document.getElementById("staffPayTypeInput").value = member && member.payType === "Per Week" ? "Per Week" : "Per Day";
      document.getElementById("staffRateInput").value = member ? member.rate : 600;
      document.getElementById("staffStatusInput").value = member && member.status === "Inactive" ? "Inactive" : "Active";
      document.getElementById("staffMemberModal").classList.add("open");
    }

    document.getElementById("openAddAdminBtn")?.addEventListener("click", () => openAdminAccountModal(null));
    document.getElementById("openAddAdminBtn2")?.addEventListener("click", () => openAdminAccountModal(null));
    document.getElementById("openAddStaffBtn")?.addEventListener("click", () => openStaffModal(null));

    document.getElementById("adminAccountForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isOwner()) return;
      const editId = document.getElementById("adminEditId").value.trim();
      const payload = {
        name: document.getElementById("adminNameInput").value.trim(),
        title: document.getElementById("adminTitleInput").value.trim(),
        phone: document.getElementById("adminPhoneInput").value.trim(),
        accessCode: document.getElementById("adminAccessCodeInput").value.trim(),
        status: document.getElementById("adminStatusInput").value === "Inactive" ? "Inactive" : "Active"
      };
      if (!payload.name || !payload.accessCode) return;

      if (state.apiAvailable) {
        const res = await fetch(editId ? `/api/admins/${encodeURIComponent(editId)}` : "/api/admins", {
          method: editId ? "PATCH" : "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || "Could not save admin account.");
          return;
        }
        if (data.store) {
          state.adminAccounts = data.store.admins || [];
          state.activeAdminSessions = data.store.activeSessions || [];
        }
      } else {
        if (editId) {
          const a = state.adminAccounts.find((x) => x.id === editId);
          if (a) Object.assign(a, payload);
        } else {
          state.adminAccounts.unshift({ id: `ADM-${Date.now()}`, ...payload, createdAt: new Date().toISOString() });
        }
        writeLocalStaffStore({ admins: state.adminAccounts, members: state.staffMembers, payouts: state.staffPayouts });
      }
      document.getElementById("adminAccountModal").classList.remove("open");
      renderStaffPayrollView();
      showToast(editId ? `Admin ${payload.name} updated!` : `Admin ${payload.name} added!`);
    });
    document.getElementById("exportPayrollCsvBtn")?.addEventListener("click", exportPayrollCsv);
    document.getElementById("staffPayTypeFilter")?.addEventListener("change", renderStaffPayrollView);
    document.getElementById("payrollSearchInput")?.addEventListener("input", renderStaffPayrollView);
    document.getElementById("payrollTypeFilter")?.addEventListener("change", renderStaffPayrollView);
    document.getElementById("payrollStatusFilter")?.addEventListener("change", renderStaffPayrollView);

    document.getElementById("payStaffSelect")?.addEventListener("change", syncPayrollFormFromSelectedStaff);
    ["payScheduleType", "payUnitRate", "payUnitsWorked", "payBonusInput", "payDeductionsInput"].forEach((id) => {
      document.getElementById(id)?.addEventListener("input", updatePayrollPreview);
      document.getElementById(id)?.addEventListener("change", updatePayrollPreview);
    });
    document.getElementById("payEntryStatus")?.addEventListener("change", (e) => {
      const wrap = document.getElementById("payEntryMethodWrap");
      if (wrap) wrap.style.display = e.target.value === "Paid" ? "flex" : "none";
    });

    document.getElementById("staffMemberForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isOwner()) return;
      const editId = document.getElementById("staffEditId").value.trim();
      const payload = {
        name: document.getElementById("staffNameInput").value.trim(),
        role: document.getElementById("staffRoleInput").value.trim(),
        phone: document.getElementById("staffPhoneInput").value.trim(),
        payType: document.getElementById("staffPayTypeInput").value === "Per Week" ? "Per Week" : "Per Day",
        rate: Math.max(0, Math.round(Number(document.getElementById("staffRateInput").value || 0))),
        status: document.getElementById("staffStatusInput").value === "Inactive" ? "Inactive" : "Active"
      };
      if (!payload.name || !payload.role) return;

      if (state.apiAvailable) {
        const res = await fetch(editId ? `/api/staff/${encodeURIComponent(editId)}` : "/api/staff", {
          method: editId ? "PATCH" : "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(payload)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) {
          showToast(data.error || "Could not save crew member.");
          return;
        }
        if (data.store) {
          state.adminAccounts = data.store.admins || [];
          state.staffMembers = data.store.members || [];
          state.staffPayouts = data.store.payouts || [];
          state.activeAdminSessions = data.store.activeSessions || [];
          state.activeCrewList = state.staffMembers
            .filter((m) => m.status !== "Inactive")
            .map((m) => ({ id: m.id, name: m.name, role: m.role }));
        }
      } else {
        if (editId) {
          const m = state.staffMembers.find((x) => x.id === editId);
          if (m) Object.assign(m, payload);
        } else {
          state.staffMembers.unshift({ id: `STF-${Date.now()}`, ...payload, createdAt: new Date().toISOString() });
        }
        state.activeCrewList = state.staffMembers
          .filter((m) => m.status !== "Inactive")
          .map((m) => ({ id: m.id, name: m.name, role: m.role }));
        writeLocalStaffStore({ admins: state.adminAccounts, members: state.staffMembers, payouts: state.staffPayouts });
      }
      document.getElementById("staffMemberModal").classList.remove("open");
      populateWalkinCrewSelect();
      renderStaffPayrollView();
      renderOverview();
      renderBookingsTable();
      showToast(editId ? `${payload.name} updated!` : `${payload.name} added to crew roster!`);
    });

    document.getElementById("payrollEntryForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isOwner()) return;
      const staffId = document.getElementById("payStaffSelect").value;
      const staff = state.staffMembers.find((m) => m.id === staffId);
      if (!staff) {
        showToast("Please add and select a staff member first.");
        return;
      }
      const payType = document.getElementById("payScheduleType").value === "Per Week" ? "Per Week" : "Per Day";
      const rate = Math.max(0, Math.round(Number(document.getElementById("payUnitRate").value || 0)));
      const unitsWorked = Math.max(0, Number(document.getElementById("payUnitsWorked").value || 0));
      const bonus = Math.max(0, Math.round(Number(document.getElementById("payBonusInput").value || 0)));
      const deductions = Math.max(0, Math.round(Number(document.getElementById("payDeductionsInput").value || 0)));
      const paymentStatus = document.getElementById("payEntryStatus").value === "Paid" ? "Paid" : "Unpaid";
      const paymentMethod = paymentStatus === "Paid" ? document.getElementById("payEntryMethod").value : "";
      const date = document.getElementById("payDateInput").value || todayIsoDate();
      const periodLabel = document.getElementById("payPeriodLabel").value.trim() || `${payType === "Per Week" ? "Weekly Payroll" : "Daily Shift"} (${date})`;
      const notes = document.getElementById("payEntryNotes").value.trim();

      const payload = {
        staffId: staff.id,
        staffName: staff.name,
        staffRole: staff.role,
        payType,
        rate,
        unitsWorked,
        bonus,
        deductions,
        date,
        periodLabel,
        paymentStatus,
        paymentMethod,
        notes
      };

      if (state.apiAvailable) {
        const res = await fetch("/api/payroll", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(payload)
        });
        if (res.ok) {
          const data = await res.json();
          if (data.store) {
            state.staffMembers = data.store.members || [];
            state.staffPayouts = data.store.payouts || [];
          }
        }
      } else {
        const netPay = Math.max(0, Math.round(rate * unitsWorked + bonus - deductions));
        state.staffPayouts.unshift({ id: `PAY-${Date.now()}`, ...payload, netPay, createdAt: new Date().toISOString() });
        writeLocalStaffStore({ members: state.staffMembers, payouts: state.staffPayouts });
      }

      document.getElementById("payBonusInput").value = "0";
      document.getElementById("payDeductionsInput").value = "0";
      document.getElementById("payPeriodLabel").value = "";
      document.getElementById("payEntryNotes").value = "";
      document.getElementById("payUnitsWorked").value = "1";
      renderStaffPayrollView();
      showToast(`Salary payout recorded for ${staff.name}!`);
    });

    // Admin Accounts, Crew Roster & Payroll Ledger delegated actions
    document.getElementById("view-staff")?.addEventListener("click", async (e) => {
      if (!isOwner()) return;
      const editAdminBtn = e.target.closest("[data-edit-admin]");
      if (editAdminBtn) {
        const a = state.adminAccounts.find((x) => x.id === editAdminBtn.dataset.editAdmin);
        if (a) openAdminAccountModal(a);
        return;
      }
      const delAdminBtn = e.target.closest("[data-del-admin]");
      if (delAdminBtn) {
        const id = delAdminBtn.dataset.delAdmin;
        if (!window.confirm("Remove this Admin account and revoke their dashboard access?")) return;
        if (state.apiAvailable) {
          const res = await fetch(`/api/admins/${encodeURIComponent(id)}`, { method: "DELETE", headers: authHeaders() });
          if (res.ok) {
            const data = await res.json();
            if (data.store) {
              state.adminAccounts = data.store.admins || [];
              state.activeAdminSessions = data.store.activeSessions || [];
            }
          }
        } else {
          state.adminAccounts = state.adminAccounts.filter((a) => a.id !== id);
          writeLocalStaffStore({ admins: state.adminAccounts, members: state.staffMembers, payouts: state.staffPayouts });
        }
        renderStaffPayrollView();
        showToast("Admin account removed.");
        return;
      }
      const quickPayBtn = e.target.closest("[data-quick-pay-staff]");
      if (quickPayBtn) {
        const id = quickPayBtn.dataset.quickPayStaff;
        const sel = document.getElementById("payStaffSelect");
        if (sel) {
          sel.value = id;
          syncPayrollFormFromSelectedStaff();
          document.getElementById("payUnitsWorked")?.focus();
        }
        return;
      }
      const editBtn = e.target.closest("[data-edit-staff]");
      if (editBtn) {
        const m = state.staffMembers.find((x) => x.id === editBtn.dataset.editStaff);
        if (m) openStaffModal(m);
        return;
      }
      const delStaffBtn = e.target.closest("[data-del-staff]");
      if (delStaffBtn) {
        const id = delStaffBtn.dataset.delStaff;
        if (!window.confirm("Remove this staff member from the active roster?")) return;
        if (state.apiAvailable) {
          const res = await fetch(`/api/staff/${encodeURIComponent(id)}`, { method: "DELETE", headers: authHeaders() });
          if (res.ok) {
            const data = await res.json();
            if (data.store) {
              state.staffMembers = data.store.members || [];
              state.staffPayouts = data.store.payouts || [];
            }
          }
        } else {
          state.staffMembers = state.staffMembers.filter((m) => m.id !== id);
          writeLocalStaffStore({ members: state.staffMembers, payouts: state.staffPayouts });
        }
        renderStaffPayrollView();
        showToast("Staff member removed.");
        return;
      }
      const payNowBtn = e.target.closest("[data-pay-payroll]");
      if (payNowBtn) {
        const id = payNowBtn.dataset.payPayroll;
        const method = payNowBtn.dataset.payVia === "GCash" ? "GCash" : "Cash";
        if (state.apiAvailable) {
          const res = await fetch(`/api/payroll/${encodeURIComponent(id)}`, {
            method: "PATCH",
            headers: authHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ paymentStatus: "Paid", paymentMethod: method })
          });
          if (res.ok) {
            const data = await res.json();
            if (data.store) state.staffPayouts = data.store.payouts || [];
          }
        } else {
          const p = state.staffPayouts.find((x) => x.id === id);
          if (p) { p.paymentStatus = "Paid"; p.paymentMethod = method; }
          writeLocalStaffStore({ members: state.staffMembers, payouts: state.staffPayouts });
        }
        renderStaffPayrollView();
        showToast(`Salary marked Paid via ${method}!`);
        return;
      }
      const unpayBtn = e.target.closest("[data-unpay-payroll]");
      if (unpayBtn) {
        const id = unpayBtn.dataset.unpayPayroll;
        if (state.apiAvailable) {
          const res = await fetch(`/api/payroll/${encodeURIComponent(id)}`, {
            method: "PATCH",
            headers: authHeaders({ "Content-Type": "application/json" }),
            body: JSON.stringify({ paymentStatus: "Unpaid" })
          });
          if (res.ok) {
            const data = await res.json();
            if (data.store) state.staffPayouts = data.store.payouts || [];
          }
        } else {
          const p = state.staffPayouts.find((x) => x.id === id);
          if (p) { p.paymentStatus = "Unpaid"; p.paymentMethod = ""; }
          writeLocalStaffStore({ members: state.staffMembers, payouts: state.staffPayouts });
        }
        renderStaffPayrollView();
        showToast("Salary marked Unpaid.");
        return;
      }
      const delPayBtn = e.target.closest("[data-del-payroll]");
      if (delPayBtn) {
        const id = delPayBtn.dataset.delPayroll;
        if (!window.confirm("Delete this salary payout record?")) return;
        if (state.apiAvailable) {
          const res = await fetch(`/api/payroll/${encodeURIComponent(id)}`, { method: "DELETE", headers: authHeaders() });
          if (res.ok) {
            const data = await res.json();
            if (data.store) state.staffPayouts = data.store.payouts || [];
          }
        } else {
          state.staffPayouts = state.staffPayouts.filter((x) => x.id !== id);
          writeLocalStaffStore({ members: state.staffMembers, payouts: state.staffPayouts });
        }
        renderStaffPayrollView();
        showToast("Payroll record deleted.");
      }
    });

    // Owner Bay Slot Capacity Selector
    document.getElementById("slotCapacitySelect")?.addEventListener("change", (e) => {
      saveShopSettings(e.target.value);
    });

    // Payment Checkout Modal helpers & handlers
    function setPaymentModalMethod(method) {
      const next = method || "Cash";
      document.getElementById("payModalMethodInput").value = next;
      document.querySelectorAll("#payMethodGrid [data-pay-method]").forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.payMethod === next);
      });
    }

    function openPaymentModal(booking) {
      if (!booking) return;
      state.activePaymentRef = booking.refCode;
      document.getElementById("paymentModalMeta").textContent =
        `${booking.refCode} • ${booking.customerName} • Total: ${formatPeso(booking.estimatedTotal)}`;
      const statusEl = document.getElementById("payModalStatus");
      statusEl.value = booking.paymentStatus === "Paid" ? "Paid" : "Paid";
      setPaymentModalMethod(booking.paymentMethod || "Cash");
      document.getElementById("payModalMethodWrap").style.display = "flex";
      const markCompWrap = document.getElementById("payMarkCompletedWrap");
      const markCompChk = document.getElementById("payMarkCompletedChk");
      if (markCompWrap && markCompChk) {
        const alreadyDone = booking.status === "Completed";
        markCompWrap.style.display = alreadyDone ? "none" : "flex";
        markCompChk.checked = !alreadyDone;
      }
      document.getElementById("paymentModal").classList.add("open");
    }

    document.getElementById("payModalStatus")?.addEventListener("change", (e) => {
      const isPaid = e.target.value === "Paid";
      document.getElementById("payModalMethodWrap").style.display = isPaid ? "flex" : "none";
      const markWrap = document.getElementById("payMarkCompletedWrap");
      if (markWrap) markWrap.style.display = isPaid ? "flex" : "none";
    });

    document.getElementById("payMethodGrid")?.addEventListener("click", (e) => {
      const btn = e.target.closest("[data-pay-method]");
      if (!btn) return;
      setPaymentModalMethod(btn.dataset.payMethod);
    });

    document.getElementById("paymentModalForm")?.addEventListener("submit", async (e) => {
      e.preventDefault();
      const ref = state.activePaymentRef;
      if (!ref) return;
      const paymentStatus = document.getElementById("payModalStatus").value === "Paid" ? "Paid" : "Unpaid";
      const paymentMethod = paymentStatus === "Paid" ? document.getElementById("payModalMethodInput").value : "";
      const alsoComplete =
        paymentStatus === "Paid" &&
        document.getElementById("payMarkCompletedWrap")?.style.display !== "none" &&
        document.getElementById("payMarkCompletedChk")?.checked;

      const patchPayload = { paymentStatus, paymentMethod };
      if (alsoComplete) patchPayload.status = "Completed";

      const res = await patchBookingRecord(ref, patchPayload);
      const item = state.bookings.find((b) => b.refCode === ref);
      if (item) {
        item.paymentStatus = paymentStatus;
        item.paymentMethod = paymentMethod;
        if (paymentStatus === "Paid") item.paidAt = new Date().toISOString();
        if (alsoComplete) item.status = "Completed";
        if (res && res.booking && res.booking.handledBy) {
          item.handledBy = res.booking.handledBy;
          item.handledById = res.booking.handledById;
        }
      }
      document.getElementById("paymentModal").classList.remove("open");
      renderOverview();
      renderBookingsTable();
      renderAnalyticsView();
      renderStaffPayrollView();
      showToast(
        paymentStatus === "Paid"
          ? `${ref} marked Paid (${paymentMethod})${alsoComplete ? " & Completed" : ""}!`
          : `${ref} marked Unpaid.`
      );
    });

    document.getElementById("walkinServicePicker").addEventListener("click", (e) => {
      const stepBtn = e.target.closest("[data-walkin-panel-id]");
      if (stepBtn) {
        const pid = stepBtn.dataset.walkinPanelId;
        const delta = Number(stepBtn.dataset.walkinPanelDelta || 0);
        const cur = Math.max(0, Number(state.walkinPanelQty[pid] || 0));
        const next = Math.min(20, Math.max(0, cur + delta));
        if (next === 0) delete state.walkinPanelQty[pid];
        else state.walkinPanelQty[pid] = next;
        renderWalkinSection();
        return;
      }

      const chip = e.target.closest("[data-walkin-svc-id]");
      if (!chip) return;
      toggleWalkinService(chip.dataset.walkinSvcId);
    });

    document.getElementById("walkinClearServicesBtn").addEventListener("click", () => {
      state.walkinSelectedIds.clear();
      state.walkinPanelQty = {};
      renderWalkinSection();
    });

    document.getElementById("walkinForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const name = document.getElementById("walkinName").value.trim();
      const phone = document.getElementById("walkinPhone").value.trim() || "Walk-In";
      const sizeSelect = document.getElementById("walkinVehicleSize");
      const sizeLabel = sizeSelect.options[sizeSelect.selectedIndex]?.text || "Walk-In Vehicle";
      const vehicleModel = document.getElementById("walkinVehicle").value.trim();
      const status = document.getElementById("walkinStatus").value || "In Bay";
      const serviceLocation = document.getElementById("walkinServiceLocation")?.value === "Home Service" ? "Home Service" : "In-Shop";
      const serviceAddress = serviceLocation === "Home Service" ? (document.getElementById("walkinAddress")?.value.trim() || "") : "";
      const homeWashType = serviceLocation === "Home Service" ? (document.getElementById("walkinHomeWashType")?.value || "Standard (Water & Power)") : "";
      const customSvc = document.getElementById("walkinCustomService").value.trim();
      const notes = document.getElementById("walkinNotes").value.trim();
      const total = Math.round(Number(document.getElementById("walkinTotal").value || 0));

      if (serviceLocation === "Home Service" && !serviceAddress) {
        showToast("Please enter the customer's Home Service address.");
        document.getElementById("walkinAddress")?.focus();
        return;
      }

      const catalogItems = buildWalkinCatalog().flatMap((g) => g.items);
      const selectedServices = [];
      catalogItems.forEach((i) => {
        if (i.isPerPanel) {
          const qty = Math.max(0, Number(state.walkinPanelQty[i.id] || 0));
          if (qty > 0) {
            selectedServices.push({
              name: `${i.baseName} (${qty} ${qty === 1 ? "Panel" : "Panels"})`,
              category: i.category,
              detail: sizeLabel,
              price: i.price * qty
            });
          }
        } else if (state.walkinSelectedIds.has(i.id)) {
          selectedServices.push({ name: i.name, category: i.category, detail: sizeLabel, price: i.price });
        }
      });

      if (customSvc) {
        selectedServices.push({ name: customSvc, category: "Custom Walk-In", detail: sizeLabel, price: 0 });
      }
      if (!selectedServices.length) {
        selectedServices.push({ name: serviceLocation === "Home Service" ? "Home Service" : "Walk-In Service", category: serviceLocation, detail: sizeLabel, price: total });
      }

      const refCode = generateRefCode();
      state.knownBookingRefs.add(refCode);
      const walkinPayStatus = document.getElementById("walkinPaymentStatus")?.value === "Paid" ? "Paid" : "Unpaid";
      const walkinPayMethod = walkinPayStatus === "Paid" ? (document.getElementById("walkinPaymentMethod")?.value || "Cash") : "";
      const submitBtn = document.getElementById("submitWalkinBtn");
      submitBtn.disabled = true;
      submitBtn.textContent = "Adding...";

      const assignedCrewSel = document.getElementById("walkinAssignedCrew");
      const assignedCrewId = assignedCrewSel?.value || "";
      const assignedCrewObj = (state.activeCrewList || []).find((c) => c.id === assignedCrewId);
      const assignedCrew = assignedCrewObj ? assignedCrewObj.name : "";

      await createWalkinBooking({
        refCode,
        customerName: name,
        customerPhone: phone,
        vehicleSizeId: state.walkinVehicleSizeId,
        vehicleSizeLabel: sizeLabel,
        vehicleModel,
        date: todayIsoDate(),
        timeSlot: new Date().toLocaleTimeString("en-US", { hour: "2-digit", minute: "2-digit" }),
        serviceLocation,
        serviceAddress,
        homeWashType,
        visitType: serviceLocation === "Home Service" ? "Home Service Dispatch" : "Walk-In",
        notes: notes || `Logged by ${state.authenticatedName || (isOwner() ? "Owner" : "Admin")}`,
        services: selectedServices,
        estimatedTotal: total,
        status,
        assignedCrew,
        assignedCrewId,
        paymentStatus: walkinPayStatus,
        paymentMethod: walkinPayMethod
      });

      submitBtn.disabled = false;
      submitBtn.textContent = "Add Walk-In to Bay Queue";

      // Reset Walk-In intake form cleanly
      e.target.reset();
      if (walkinAddrGroup) walkinAddrGroup.style.display = "none";
      if (walkinWashGroup) walkinWashGroup.style.display = "none";
      if (walkinPayMethodGrp) walkinPayMethodGrp.style.display = "none";
      state.walkinSelectedIds.clear();
      state.walkinPanelQty = {};
      state.walkinVehicleSizeId = "small";
      renderWalkinSection();

      showToast(`${serviceLocation === "Home Service" ? "Home Service" : "Walk-in"} ${refCode} added (${formatPeso(total)})!`);
      await refreshAllData();
      switchView("bookings");
    });

    // Booking Filters & CSV
    document.getElementById("bookingSearch").addEventListener("input", renderBookingsTable);
    document.getElementById("bookingDateFilter").addEventListener("change", renderBookingsTable);
    document.getElementById("bookingStatusFilter").addEventListener("change", renderBookingsTable);
    document.getElementById("bookingLocationFilter")?.addEventListener("change", renderBookingsTable);
    document.getElementById("bookingPaymentFilter")?.addEventListener("change", renderBookingsTable);
    document.getElementById("clearBookingFiltersBtn").addEventListener("click", () => {
      document.getElementById("bookingSearch").value = "";
      document.getElementById("bookingDateFilter").value = "";
      document.getElementById("bookingStatusFilter").value = "all";
      const locFilter = document.getElementById("bookingLocationFilter");
      if (locFilter) locFilter.value = "all";
      const payFilter = document.getElementById("bookingPaymentFilter");
      if (payFilter) payFilter.value = "all";
      renderBookingsTable();
    });
    document.getElementById("exportCsvBtn").addEventListener("click", exportBookingsCsv);

    // Status & Crew Assignment Changes (works in both Overview & Bookings tables)
    document.addEventListener("change", async (e) => {
      const crewSel = e.target.closest("[data-assign-crew-ref]");
      if (crewSel) {
        const ref = crewSel.dataset.assignCrewRef;
        const crewId = crewSel.value || "";
        const opt = crewSel.options[crewSel.selectedIndex];
        const crewName = crewId ? (opt?.dataset.crewName || opt?.text.replace(/^Crew:\s*/, "") || "") : "";
        const result = await patchBookingRecord(ref, { assignedCrew: crewName, assignedCrewId: crewId });
        const item = state.bookings.find((b) => b.refCode === ref);
        if (item) {
          item.assignedCrew = crewName;
          item.assignedCrewId = crewId;
          if (result && result.booking && result.booking.handledBy) {
            item.handledBy = result.booking.handledBy;
            item.handledById = result.booking.handledById;
          }
        }
        renderOverview();
        renderBookingsTable();
        renderStaffPayrollView();
        showToast(crewName ? `${ref} assigned to ${crewName}` : `${ref} crew unassigned`);
        return;
      }

      const sel = e.target.closest("[data-status-ref]");
      if (!sel) return;
      const ref = sel.dataset.statusRef;
      const nextStatus = sel.value;
      const result = await patchBookingRecord(ref, { status: nextStatus });
      const item = state.bookings.find((b) => b.refCode === ref);
      if (item) {
        item.status = nextStatus;
        if (result && result.booking) {
          if (result.booking.smsNotified) item.smsNotified = true;
          if (result.booking.handledBy) {
            item.handledBy = result.booking.handledBy;
            item.handledById = result.booking.handledById;
          }
        }
      }
      renderOverview();
      renderBookingsTable();
      renderAnalyticsView();
      renderStaffPayrollView();

      if (nextStatus === "Ready" && item) {
        if (result && result.smsResult && result.smsResult.sent) {
          showToast(`${ref} is Ready — Pickup SMS sent automatically!`);
        } else {
          showToast(`${ref} marked Ready for Pickup — ping client via SMS!`);
          openSmsModal(item);
        }
      } else {
        showToast(`${ref} updated to ${nextStatus}`);
      }
    });

    // Global click handlers for SMS Ping, Receipt, Payment & Adjust Price buttons (Overview + Bookings)
    document.addEventListener("click", (e) => {
      const receiptBtn = e.target.closest("[data-print-receipt]");
      if (receiptBtn) {
        const b = state.bookings.find((x) => x.refCode === receiptBtn.dataset.printReceipt);
        if (b) printBookingReceipt(b);
        return;
      }
      const smsBtn = e.target.closest("[data-sms-ping]");
      if (smsBtn) {
        const b = state.bookings.find((x) => x.refCode === smsBtn.dataset.smsPing);
        openSmsModal(b);
        return;
      }
      const payBtn = e.target.closest("[data-record-pay]");
      if (payBtn) {
        const b = state.bookings.find((x) => x.refCode === payBtn.dataset.recordPay);
        openPaymentModal(b);
        return;
      }
      const adjBtn = e.target.closest("[data-adjust-price]");
      if (adjBtn) {
        const b = state.bookings.find((x) => x.refCode === adjBtn.dataset.adjustPrice);
        openPriceAdjustModal(b);
        return;
      }
      const closeBtn = e.target.closest("[data-close-admin-modal]");
      if (closeBtn) {
        const modal = document.getElementById(closeBtn.dataset.closeAdminModal);
        if (modal) modal.classList.remove("open");
      }
    });

    // Price Adjust Modal Submit
    document.getElementById("priceAdjustForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      const ref = state.activePriceRef;
      if (!ref) return;
      const nextTotal = Math.round(Number(document.getElementById("priceAdjustInput").value || 0));
      const nextNote = document.getElementById("priceAdjustNote").value.trim();
      await patchBookingRecord(ref, { estimatedTotal: nextTotal, notes: nextNote });
      const item = state.bookings.find((b) => b.refCode === ref);
      if (item) {
        item.estimatedTotal = nextTotal;
        item.notes = nextNote;
        item.priceAdjusted = true;
      }
      document.getElementById("priceAdjustModal").classList.remove("open");
      renderOverview();
      renderBookingsTable();
      renderAnalyticsView();
      showToast(`${ref} final price adjusted to ${formatPeso(nextTotal)}`);
    });

    // SMS Modal Controls
    document.getElementById("smsModalPhone").addEventListener("input", updatePhoneSmsHref);
    document.getElementById("smsModalMessage").addEventListener("input", updatePhoneSmsHref);

    document.getElementById("smsCopyTextBtn").addEventListener("click", async () => {
      try {
        await navigator.clipboard.writeText(document.getElementById("smsModalMessage").value);
        showToast("SMS pickup message copied!");
      } catch {
        showToast("Copy failed—select and copy the text manually.");
      }
    });

    document.getElementById("smsMarkSentBtn").addEventListener("click", async () => {
      const ref = state.activeSmsRef;
      if (!ref) return;
      await patchBookingRecord(ref, { smsNotified: true });
      const item = state.bookings.find((b) => b.refCode === ref);
      if (item) item.smsNotified = true;
      document.getElementById("smsNotifyModal").classList.remove("open");
      renderOverview();
      renderBookingsTable();
      showToast(`${ref} marked as SMS Notified ✓`);
    });

    document.getElementById("smsSendGatewayBtn").addEventListener("click", async () => {
      const ref = state.activeSmsRef;
      if (!ref) return;
      const btn = document.getElementById("smsSendGatewayBtn");
      btn.disabled = true;
      btn.textContent = "Sending...";
      try {
        const res = await fetch("/api/sms/send", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            refCode: ref,
            phone: document.getElementById("smsModalPhone").value.trim(),
            message: document.getElementById("smsModalMessage").value.trim()
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "SMS gateway error");
        const item = state.bookings.find((b) => b.refCode === ref);
        if (item) item.smsNotified = true;
        document.getElementById("smsNotifyModal").classList.remove("open");
        renderOverview();
        renderBookingsTable();
        showToast("SMS pickup alert sent via Semaphore gateway!");
      } catch (err) {
        showToast(err.message || "Could not send via gateway — use Phone SMS App instead.");
      } finally {
        btn.disabled = false;
        btn.textContent = "Send via SMS Gateway";
      }
    });

    // Gallery Upload Previews, Submit & Delete (Owner)
    const bindFilePreview = (inputId, imgId) => {
      const inp = document.getElementById(inputId);
      const img = document.getElementById(imgId);
      if (!inp || !img) return;
      inp.addEventListener("change", () => {
        const f = inp.files && inp.files[0];
        if (!f) {
          img.style.display = "none";
          return;
        }
        const reader = new FileReader();
        reader.onload = () => {
          img.src = reader.result;
          img.style.display = "block";
        };
        reader.readAsDataURL(f);
      });
    };
    bindFilePreview("baBeforeFile", "baBeforePreview");
    bindFilePreview("baAfterFile", "baAfterPreview");
    bindFilePreview("scPhotoFile", "scPhotoPreview");

    document.getElementById("uploadBaForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isOwner()) return;
      if (!state.apiAvailable) {
        showToast("Please run via node server.js to upload photos.");
        return;
      }
      const beforeFile = document.getElementById("baBeforeFile").files[0];
      const afterFile = document.getElementById("baAfterFile").files[0];
      if (!beforeFile || !afterFile) {
        showToast("Please choose both Before and After photos.");
        return;
      }
      const btn = document.getElementById("publishBaBtn");
      btn.disabled = true;
      btn.textContent = "Uploading...";
      try {
        const [beforeImageData, afterImageData] = await Promise.all([
          compressImageFileToDataUrl(beforeFile),
          compressImageFileToDataUrl(afterFile)
        ]);
        const res = await fetch("/api/gallery/before-after", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            title: document.getElementById("baTitleInput").value.trim(),
            category: document.getElementById("baCategoryInput").value,
            badge: document.getElementById("baBadgeInput").value.trim() || "Result",
            description: document.getElementById("baDescInput").value.trim(),
            beforeImageData,
            afterImageData
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Upload failed");
        state.gallery = data.gallery;
        e.target.reset();
        document.getElementById("baBeforePreview").style.display = "none";
        document.getElementById("baAfterPreview").style.display = "none";
        renderGalleryManagerView();
        showToast("Before & After published to customer website!");
      } catch (err) {
        showToast(err.message || "Could not upload Before & After.");
      } finally {
        btn.disabled = false;
        btn.textContent = "Publish Before & After";
      }
    });

    document.getElementById("uploadShowcaseForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isOwner()) return;
      if (!state.apiAvailable) {
        showToast("Please run via node server.js to upload photos.");
        return;
      }
      const photoFile = document.getElementById("scPhotoFile").files[0];
      if (!photoFile) {
        showToast("Please choose a result photo.");
        return;
      }
      const btn = document.getElementById("publishScBtn");
      btn.disabled = true;
      btn.textContent = "Uploading...";
      try {
        const imageData = await compressImageFileToDataUrl(photoFile);
        const res = await fetch("/api/gallery/showcase", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({
            title: document.getElementById("scTitleInput").value.trim(),
            tag: document.getElementById("scTagInput").value.trim() || "SM City Bicutan Bay",
            imageData
          })
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Upload failed");
        state.gallery = data.gallery;
        e.target.reset();
        document.getElementById("scPhotoPreview").style.display = "none";
        renderGalleryManagerView();
        showToast("Result photo published to Fresh Out of Our Bays!");
      } catch (err) {
        showToast(err.message || "Could not upload result photo.");
      } finally {
        btn.disabled = false;
        btn.textContent = "Publish Result Photo";
      }
    });

    document.getElementById("view-gallery").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-del-gallery-id]");
      if (!btn || !isOwner()) return;
      const type = btn.dataset.delGalleryType;
      const id = btn.dataset.delGalleryId;
      if (!window.confirm("Remove this photo from the customer website gallery?")) return;
      try {
        const res = await fetch(`/api/gallery/${encodeURIComponent(type)}/${encodeURIComponent(id)}`, {
          method: "DELETE",
          headers: authHeaders()
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || "Could not delete item.");
        state.gallery = data.gallery;
        renderGalleryManagerView();
        showToast("Photo removed from gallery.");
      } catch (err) {
        showToast(err.message || "Delete failed.");
      }
    });

    // SMS Settings Form (Owner)
    document.getElementById("smsTemplateInput").addEventListener("input", updateSmsPreviewBubble);
    document.getElementById("smsSettingsForm").addEventListener("submit", async (e) => {
      e.preventDefault();
      if (!isOwner()) return;
      try {
        await saveSmsConfig({
          enabled: document.getElementById("smsEnabledToggle").checked,
          autoSendOnReady: document.getElementById("smsAutoReadyToggle").checked,
          apiKey: document.getElementById("smsApiKeyInput").value.trim(),
          senderName: document.getElementById("smsSenderInput").value.trim(),
          messageTemplate: document.getElementById("smsTemplateInput").value.trim()
        });
        renderSmsSettingsView();
        showToast("SMS settings saved!");
      } catch (err) {
        showToast(err.message || "Failed to save SMS settings.");
      }
    });

    document.getElementById("clearSmsKeyBtn").addEventListener("click", async () => {
      if (!isOwner()) return;
      await saveSmsConfig({ clearApiKey: true, enabled: false });
      renderSmsSettingsView();
      showToast("SMS API key cleared. Switched to Phone SMS Mode.");
    });

    // Delete Booking (Owner only)
    document.getElementById("bookingsTableBody").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-delete-booking]");
      if (!btn || !isOwner()) return;
      const ref = btn.dataset.deleteBooking;
      await deleteBooking(ref);
      state.bookings = state.bookings.filter((b) => b.refCode !== ref);
      renderOverview();
      renderBookingsTable();
      showToast(`Deleted booking ${ref}`);
    });

    // Feedback Filter & Delete (Owner only)
    document.getElementById("feedbackStarFilter").addEventListener("change", renderFeedbacksView);
    document.getElementById("feedbacksTableBody").addEventListener("click", async (e) => {
      const btn = e.target.closest("[data-delete-fb]");
      if (!btn || !isOwner()) return;
      const id = btn.dataset.deleteFb;
      await deleteFeedback(id);
      state.feedbacks = state.feedbacks.filter((f) => f.id !== id);
      renderOverview();
      renderFeedbacksView();
      showToast("Feedback removed");
    });

    // QR Code Presenter Controls
    document.getElementById("updateQrBtn").addEventListener("click", () => {
      const val = document.getElementById("qrTargetUrlInput").value.trim();
      if (!val) {
        showToast("Please enter a valid URL for the QR code.");
        return;
      }
      renderQrCodes(val);
      showToast("QR code updated!");
    });

    document.getElementById("presentQrFullscreenBtn").addEventListener("click", () => {
      renderQrCodes();
      document.getElementById("qrFullscreenOverlay").classList.add("open");
    });

    document.getElementById("closeQrFullscreenBtn").addEventListener("click", () => {
      document.getElementById("qrFullscreenOverlay").classList.remove("open");
    });

    document.getElementById("printQrStandeeBtn").addEventListener("click", () => {
      renderQrCodes();
      document.body.classList.add("printing-qr");
      window.print();
      setTimeout(() => document.body.classList.remove("printing-qr"), 600);
    });

    document.getElementById("downloadQrPngBtn").addEventListener("click", () => {
      renderQrCodes();
      const canvas = document.getElementById("ownerQrCanvas");
      if (!canvas) return;
      const link = document.createElement("a");
      link.download = "bicutan-auto-exchange-feedback-qr.png";
      link.href = canvas.toDataURL("image/png");
      link.click();
      showToast("QR Code PNG downloaded!");
    });

    // Owner Price Editor Save & Reset
    document.getElementById("saveAllPricesBtn").addEventListener("click", async () => {
      if (!isOwner()) return;
      try {
        const updated = collectEditedPricing();
        const btn = document.getElementById("saveAllPricesBtn");
        btn.disabled = true;
        btn.textContent = "Saving...";
        await persistLivePricing(updated);
        btn.disabled = false;
        btn.textContent = "Save All Price Changes";
        renderPriceReference();
        showToast("All prices saved! Customer website is now updated.");
      } catch (err) {
        showToast(err.message || "Could not save price changes.");
      }
    });

    document.getElementById("resetDefaultPricesBtn").addEventListener("click", async () => {
      if (!isOwner()) return;
      if (!window.confirm("Reset all service prices back to the original official poster rates?")) return;
      await resetLivePricingToDefault();
      renderPriceReference();
      showToast("All prices restored to original default rates.");
    });

    // Owner-Only Backup Download, Restore & Clean Start
    document.getElementById("downloadBackupBtn")?.addEventListener("click", async () => {
      if (!isOwner() || !state.apiAvailable) return;
      try {
        const res = await fetch("/api/backup", { cache: "no-store", headers: authHeaders() });
        if (!res.ok) throw new Error("Could not generate backup.");
        const snap = await res.json();
        const blob = new Blob([JSON.stringify(snap, null, 2)], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = `bicutan-auto-exchange-backup-${todayIsoDate()}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        showToast("Full shop database backup downloaded.");
      } catch (err) {
        showToast(err.message || "Backup download failed.");
      }
    });

    document.getElementById("restoreBackupTriggerBtn")?.addEventListener("click", () => {
      if (!isOwner()) return;
      document.getElementById("restoreBackupFileInput")?.click();
    });

    document.getElementById("restoreBackupFileInput")?.addEventListener("change", async (e) => {
      const file = e.target.files && e.target.files[0];
      e.target.value = "";
      if (!file || !isOwner() || !state.apiAvailable) return;
      if (!window.confirm(`Restore shop data from "${file.name}"? This will overwrite existing bookings, feedbacks, payroll, and settings.`)) {
        return;
      }
      try {
        const text = await file.text();
        const parsed = JSON.parse(text);
        const res = await fetch("/api/backup/restore", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify(parsed)
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Restore failed.");
        await refreshAllData();
        showToast(`Backup restored: ${(data.restored || []).join(", ")}`);
      } catch (err) {
        showToast(err.message || "Invalid backup JSON file.");
      }
    });

    document.getElementById("clearDemoDataBtn")?.addEventListener("click", async () => {
      if (!isOwner() || !state.apiAvailable) return;
      if (
        !window.confirm(
          "Clear all bookings, customer feedbacks, and crew payout logs to start fresh for live shop operations?\n\n(Your service pricing, gallery photos, Admin accounts, and Crew roster will be kept.)"
        )
      ) {
        return;
      }
      try {
        const res = await fetch("/api/admin/clear-demo", {
          method: "POST",
          headers: authHeaders({ "Content-Type": "application/json" }),
          body: JSON.stringify({ clearRoster: false })
        });
        if (!res.ok) throw new Error("Failed to clear demo data.");
        await refreshAllData();
        showToast("Demo bookings, feedbacks & payouts cleared. Ready for live operations!");
      } catch (err) {
        showToast(err.message || "Could not clear demo data.");
      }
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
      backdrop.addEventListener("click", (e) => {
        if (e.target === backdrop) backdrop.classList.remove("open");
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        document.getElementById("qrFullscreenOverlay").classList.remove("open");
        document.querySelectorAll(".modal-backdrop.open").forEach((m) => m.classList.remove("open"));
      }
    });
  }

  function printBookingReceipt(b) {
    if (!b) return;
    const win = window.open("", "_blank", "width=460,height=680");
    if (!win) {
      showToast("Please allow pop-ups to print customer receipts.");
      return;
    }
    const isPaid = b.paymentStatus === "Paid";
    const servicesHtml = (b.services || [])
      .map(
        (s) => `
          <tr>
            <td style="padding:5px 0; border-bottom:1px dashed #d4d4d8;">
              <div style="font-weight:600;">${escapeHtml(s.name)}</div>
              ${s.detail ? `<div style="font-size:11px; color:#52525b;">${escapeHtml(s.detail)}</div>` : ""}
            </td>
            <td style="padding:5px 0; text-align:right; white-space:nowrap; border-bottom:1px dashed #d4d4d8; font-weight:600;">
              ${formatPeso(s.price)}
            </td>
          </tr>`
      )
      .join("");
    const locationLine =
      b.serviceLocation === "Home Service"
        ? `Home Service${b.homeWashType ? ` (${b.homeWashType})` : ""}`
        : "In-Shop Bay — SM City Bicutan Bldg. A";

    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <title>Receipt ${escapeHtml(b.refCode)} — Bicutan Auto Exchange</title>
  <style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body { font-family: 'Segoe UI', Arial, sans-serif; color: #111827; background: #fff; padding: 18px; max-width: 380px; margin: 0 auto; font-size: 12.5px; line-height: 1.45; }
    .head { text-align: center; border-bottom: 2px solid #111827; padding-bottom: 10px; margin-bottom: 10px; }
    .brand { font-size: 18px; font-weight: 800; letter-spacing: 0.04em; text-transform: uppercase; }
    .sub { font-size: 11px; color: #dc2626; font-weight: 700; letter-spacing: 0.12em; text-transform: uppercase; margin-top: 2px; }
    .addr { font-size: 11px; color: #4b5563; margin-top: 4px; }
    .meta { margin-bottom: 10px; border-bottom: 1px solid #d4d4d8; padding-bottom: 8px; }
    .row { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 3px; }
    .label { color: #52525b; }
    .val { font-weight: 600; text-align: right; }
    table { width: 100%; border-collapse: collapse; margin: 8px 0 10px; }
    .total-row { display: flex; justify-content: space-between; align-items: baseline; font-size: 16px; font-weight: 800; border-top: 2px solid #111827; padding-top: 8px; margin-top: 6px; }
    .status-box { margin-top: 10px; padding: 7px 10px; border: 1.5px solid ${isPaid ? "#16a34a" : "#d97706"}; border-radius: 6px; text-align: center; font-weight: 700; font-size: 12px; color: ${isPaid ? "#15803d" : "#b45309"}; text-transform: uppercase; letter-spacing: 0.06em; }
    .foot { text-align: center; margin-top: 14px; padding-top: 10px; border-top: 1px dashed #a1a1aa; font-size: 11px; color: #52525b; }
    .no-print { margin-top: 14px; text-align: center; }
    .btn { background: #dc2626; color: #fff; border: none; border-radius: 6px; padding: 8px 16px; font-weight: 700; cursor: pointer; font-size: 12px; }
    @media print { .no-print { display: none; } body { padding: 4px; } }
  </style>
</head>
<body>
  <div class="head">
    <div class="brand">${escapeHtml(CONFIG.businessName)}</div>
    <div class="sub">${escapeHtml(CONFIG.tagline)}</div>
    <div class="addr">${escapeHtml(CONFIG.locationShort)}<br/>Tel: ${escapeHtml(CONFIG.phoneDisplay)}</div>
  </div>
  <div class="meta">
    <div class="row"><span class="label">Job Order / Ref:</span><span class="val">${escapeHtml(b.refCode)}</span></div>
    <div class="row"><span class="label">Schedule:</span><span class="val">${escapeHtml(b.date)} • ${escapeHtml(b.timeSlot)}</span></div>
    <div class="row"><span class="label">Service Mode:</span><span class="val">${escapeHtml(locationLine)}</span></div>
    <div class="row"><span class="label">Customer:</span><span class="val">${escapeHtml(b.customerName)}</span></div>
    <div class="row"><span class="label">Contact:</span><span class="val">${escapeHtml(b.customerPhone || "N/A")}</span></div>
    <div class="row"><span class="label">Vehicle:</span><span class="val">${escapeHtml(b.vehicleSizeLabel)}${b.vehicleModel ? " (" + escapeHtml(b.vehicleModel) + ")" : ""}</span></div>
    ${b.serviceLocation === "Home Service" && b.serviceAddress ? `<div class="row"><span class="label">Address:</span><span class="val">${escapeHtml(b.serviceAddress)}</span></div>` : ""}
    ${b.assignedCrew ? `<div class="row"><span class="label">Assigned Crew:</span><span class="val">${escapeHtml(b.assignedCrew)}</span></div>` : ""}
    ${b.handledBy ? `<div class="row"><span class="label">Handled By:</span><span class="val">${escapeHtml(b.handledBy)}</span></div>` : ""}
  </div>
  <table>
    <tbody>
      ${servicesHtml || `<tr><td>Car Care Service</td><td style="text-align:right;">${formatPeso(b.estimatedTotal)}</td></tr>`}
    </tbody>
  </table>
  <div class="total-row">
    <span>TOTAL</span>
    <span>${formatPeso(b.estimatedTotal)}</span>
  </div>
  <div class="status-box">
    ${isPaid ? `PAID • ${escapeHtml((b.paymentMethod || "Cash").toUpperCase())}` : "PAYMENT DUE UPON COMPLETION (CASH / GCASH)"}
  </div>
  ${b.notes ? `<div style="margin-top:8px; font-size:11px; color:#4b5563;"><strong>Notes:</strong> ${escapeHtml(b.notes)}</div>` : ""}
  <div class="foot">
    Thank you for trusting Bicutan Auto Exchange!<br/>
    Open Daily: 8:00 AM – 6:00 PM
  </div>
  <div class="no-print">
    <button class="btn" onclick="window.print()">Print Receipt</button>
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };<\/script>
</body>
</html>`;
    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  async function init() {
    bindEvents();
    const savedToken = sessionStorage.getItem(SESSION_TOKEN_KEY);
    if (savedToken) {
      try {
        const res = await fetch("/api/auth/me", {
          cache: "no-store",
          headers: { Authorization: `Bearer ${savedToken}` }
        });
        if (res.ok) {
          const data = await res.json();
          if (data && data.authenticated) {
            enterDashboard(data.role, savedToken, data);
            return;
          }
        }
      } catch {
        // fall through to login screen
      }
      sessionStorage.removeItem(SESSION_TOKEN_KEY);
      sessionStorage.removeItem(SESSION_ROLE_KEY);
    }
  }

  document.addEventListener("DOMContentLoaded", init);
})();
