/*
 * مفرزنات الرند — منطق المتجر ولوحة التحكم
 * موقع ثابت بالكامل: لا يحتاج خادماً ولا خطوات بناء.
 * البيانات: localStorage ثم data.json ثم البيانات الافتراضية المدمجة.
 */
(function () {
  "use strict";

  /* ======================================================================
     ثوابت ومساعدات عامة
     ====================================================================== */
  const STORAGE_KEY = "arrand_store_data_v1";
  const CART_KEY = "arrand_store_cart_v1";
  const SCHEMA_VERSION = 1;
  const DEFAULT_LOGO = "assets/logo.jpg";
  const DEFAULT_STORE_NAME = "مفرزنات الرند";
  const DEFAULT_WHATSAPP = "966570960560";
  const MAX_LOGO_FILE_BYTES = 5 * 1024 * 1024;
  const ART_TYPES = ["auto", "sambusa", "fingers", "puff", "mutabbaq", "kashna", "filling", "potato", "spices", "dessert", "generic"];
  const SECTION_THEMES = ["purple", "teal", "gold", "rose"];
  const SECTION_ICON_KEYS = ["sambusa", "pastry", "bowl", "spice", "dessert"];
  const NAV_SHORT_LABELS = {
    sambusa: "السمبوسة",
    pastries: "المعجنات",
    kashna: "الكشنة",
    spices: "البهارات"
  };

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const state = {
    data: null,
    cart: {},
    filter: "all",
    search: "",
    productQuery: "",
    productSectionFilter: "all"
  };

  const ui = {
    cartOpen: false,
    adminOpen: false,
    mobileNavOpen: false,
    productModalOpen: false,
    confirmOpen: false,
    adminTab: "identity",
    editingProductId: null,
    productModalDirty: false
  };

  let lastFocusBeforeCart = null;
  let lastFocusBeforeAdmin = null;
  let saveStatusTimer = null;
  let scrollSpyTicking = false;

  function deepClone(value) {
    return JSON.parse(JSON.stringify(value));
  }

  function esc(value) {
    return String(value == null ? "" : value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function toNumber(value, fallback = 0) {
    if (typeof value === "number") return Number.isFinite(value) ? value : fallback;
    if (value == null) return fallback;
    const normalized = String(value).trim().replace(/[٠-٩]/g, (d) => "٠١٢٣٤٥٦٧٨٩".indexOf(d)).replace(/[،,]/g, "").replace(/[^\d.+-]/g, "");
    if (normalized === "" || normalized === "." || normalized === "-" || normalized === "+") return fallback;
    const n = Number(normalized);
    return Number.isFinite(n) ? n : fallback;
  }

  function round2(value) {
    const n = Number(value);
    if (!Number.isFinite(n)) return 0;
    return Math.round((n + Number.EPSILON) * 100) / 100;
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function fmtNum(value, digits = null) {
    const n = round2(toNumber(value, 0));
    const options = digits === null
      ? { maximumFractionDigits: 2 }
      : { minimumFractionDigits: digits, maximumFractionDigits: digits };
    return n.toLocaleString("en-US", options);
  }

  function priceText(value) {
    return `${fmtNum(value)} ر.س`;
  }

  function moneyText(value) {
    return `${fmtNum(value, 2)} ر.س`;
  }

  function normAr(value) {
    return String(value == null ? "" : value)
      .toLowerCase()
      .replace(/[\u064B-\u0652\u0640\u0670]/g, "")
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .replace(/ؤ/g, "و")
      .replace(/ئ/g, "ي")
      .trim();
  }

  function isHexColor(value) {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value.trim());
  }

  function normalizeHex(value) {
    return isHexColor(value) ? value.trim().toLowerCase() : null;
  }

  function hexToRgb(hex) {
    const h = normalizeHex(hex) || "#000000";
    return {
      r: parseInt(h.slice(1, 3), 16),
      g: parseInt(h.slice(3, 5), 16),
      b: parseInt(h.slice(5, 7), 16)
    };
  }

  function rgbToHex(r, g, b) {
    const part = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
    return `#${part(r)}${part(g)}${part(b)}`;
  }

  function mixHex(hexA, hexB, ratio) {
    const a = hexToRgb(hexA);
    const b = hexToRgb(hexB);
    const t = clamp(ratio, 0, 1);
    return rgbToHex(a.r + (b.r - a.r) * t, a.g + (b.g - a.g) * t, a.b + (b.b - a.b) * t);
  }

  function relativeLuminance(hex) {
    const { r, g, b } = hexToRgb(hex);
    const channel = (v) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }

  function contrastRatio(l1, l2) {
    const light = Math.max(l1, l2);
    const dark = Math.min(l1, l2);
    return (light + 0.05) / (dark + 0.05);
  }

  function contrastColor(backgroundHex) {
    const bgLum = relativeLuminance(backgroundHex);
    const white = contrastRatio(bgLum, 1);
    const dark = contrastRatio(bgLum, relativeLuminance("#152228"));
    return white >= dark ? "#ffffff" : "#152228";
  }

  function normalizePhone(raw) {
    let digits = String(raw == null ? "" : raw).replace(/[^\d+]/g, "");
    digits = digits.replace(/\+/g, "");
    if (digits.startsWith("00")) digits = digits.slice(2);
    if (digits.startsWith("966")) {
      digits = "966" + digits.slice(3).replace(/^0+/, "");
    } else if (digits.startsWith("0")) {
      digits = "966" + digits.slice(1);
    } else if (digits.length === 9 && digits.startsWith("5")) {
      digits = "966" + digits;
    }
    if (!digits || digits.length < 8) return DEFAULT_WHATSAPP;
    return digits;
  }

  function localPhone(raw) {
    const intl = normalizePhone(raw);
    return intl.startsWith("966") && intl.length === 12 ? `0${intl.slice(3)}` : intl;
  }

  function waLink(text) {
    return `https://wa.me/${normalizePhone(state.data && state.data.store ? state.data.store.whatsapp : DEFAULT_WHATSAPP)}?text=${encodeURIComponent(text)}`;
  }

  function storeName() {
    const n = state.data && state.data.store ? String(state.data.store.name || "").trim() : "";
    return n || DEFAULT_STORE_NAME;
  }

  function greetingMessage() {
    return `السلام عليكم 🌙\nأود الاستفسار عن منتجات ${storeName()} والطلب منها.`;
  }

  function bigOrderGreeting() {
    return `السلام عليكم 🌙\nأرغب بالاستفسار عن طلب عزيمة أو إفطار جماعي من ${storeName()}.`;
  }

  function countLabel(n) {
    const num = Math.max(0, Math.floor(toNumber(n, 0)));
    if (num === 0) return "لا أصناف";
    if (num === 1) return "صنف واحد";
    if (num === 2) return "صنفان";
    if (num <= 10) return `${num} أصناف`;
    return `${num} صنفاً`;
  }

  function countLabelShort(n) {
    const num = Math.max(0, Math.floor(toNumber(n, 0)));
    if (num === 1) return "صنف واحد";
    if (num === 2) return "صنفان";
    if (num <= 10) return `${num} أصناف`;
    return `${num} صنفاً`;
  }

  function sectionTitle(section) {
    const t = section ? String(section.title || "").trim() : "";
    return t || "قسم";
  }

  function sectionSubtitle(section) {
    const s = section ? String(section.subtitle || "").trim() : "";
    return s || "اكتشف تشكيلة هذا القسم";
  }

  function navLabel(section) {
    if (!section) return "";
    const title = sectionTitle(section);
    const defaultSections = (window.ARRAND_DEFAULT_DATA && window.ARRAND_DEFAULT_DATA.sections) || [];
    const defaultSection = defaultSections.find((s) => s.id === section.id);
    if (defaultSection && defaultSection.title === title && NAV_SHORT_LABELS[section.id]) {
      return NAV_SHORT_LABELS[section.id];
    }
    return title.length > 18 ? `${title.slice(0, 17)}…` : title;
  }

  function safeFileNameDate() {
    const d = new Date();
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }

  function downloadTextFile(filename, text, mime = "application/json;charset=utf-8") {
    const blob = new Blob([text], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.rel = "noopener";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  /* ======================================================================
     الأيقونات
     ====================================================================== */
  const ICONS = {
    check: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5 12.5 4.2 4.2L19 7" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4 2.8 19.5h18.4L12 4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v4.5M12 17.2v.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    trash: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M9 7V4.5h6V7m-8 0 .8 12.2A1.8 1.8 0 0 0 9.6 21h4.8a1.8 1.8 0 0 0 1.8-1.8L17 7M10 11v6M14 11v6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    edit: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 20 1-4.2L16.2 4.6a2 2 0 0 1 2.8 0l.4.4a2 2 0 0 1 0 2.8L8.2 19 4 20Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="m14.5 6.5 3 3" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    copy: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M16 8V6.5A2.5 2.5 0 0 0 13.5 4h-7A2.5 2.5 0 0 0 4 6.5v7A2.5 2.5 0 0 0 6.5 16H8" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
    arrowUp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5m0 0-6 6m6-6 6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    arrowDown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14m0 0-6-6m6 6 6-6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    search: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="2"/><path d="m16 16 4.5 4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 6 12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    plus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    minus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>',
    phone: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.6 3.5h2.6l1.4 4-2 1.4a12.4 12.4 0 0 0 5.9 5.9l1.4-2 4 1.4v2.6c0 1.2-1 2.2-2.2 2.2C10 19 5 14 4.4 5.7c0-1.2 1-2.2 2.2-2.2Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12.04 2a9.9 9.9 0 0 0-8.5 14.96L2 22l5.2-1.5A9.9 9.9 0 1 0 12.04 2Zm5.8 14.06c-.24.68-1.4 1.3-1.94 1.34-.54.05-1.05.24-3.54-.74-3-1.18-4.9-4.28-5.05-4.48-.15-.2-1.2-1.62-1.2-3.1 0-1.46.77-2.18 1.05-2.48.27-.3.6-.37.8-.37h.58c.18 0 .43-.07.67.5.25.6.85 2.07.92 2.22.07.15.12.33.02.53-.1.2-.15.32-.3.5-.15.17-.3.39-.44.52-.15.15-.3.3-.13.6.17.3.77 1.27 1.65 2.05 1.13 1 2.08 1.32 2.38 1.47.3.15.47.12.65-.07.17-.2.75-.87.95-1.17.2-.3.4-.25.67-.15.28.1 1.75.82 2.05.97.3.15.5.22.57.35.08.12.08.72-.16 1.4Z" fill="currentColor"/></svg>',
    cart: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 4h2.2l2.1 10.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.55L20.5 8H6.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9.6" cy="20" r="1.4" fill="currentColor"/><circle cx="17.2" cy="20" r="1.4" fill="currentColor"/></svg>',
    sparkle: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.7 4.4 2.6 6.3 7 7-4.4.7-6.3 2.6-7 7-.7-4.4-2.6-6.3-7-7 4.4-.7 6.3-2.6 7-7Z" fill="currentColor"/><path d="M19 15.5c.3 1.8 1.2 2.7 3 3-1.8.3-2.7 1.2-3 3-.3-1.8-1.2-2.7-3-3 1.8-.3 2.7-1.2 3-3Z" fill="currentColor" opacity=".7"/></svg>',
    leaf: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 4C11 4 5 8 5 15c0 2.2.7 3.8 1.5 5C8 16 11 13 16 11c-4 3-7 6-8.5 9.5C10 22 20 19 20 4Z" fill="currentColor"/></svg>',
    truck: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6h11v10H3zM14 9h4l3 3v4h-7z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><circle cx="7" cy="18" r="2" fill="currentColor"/><circle cx="17.5" cy="18" r="2" fill="currentColor"/></svg>',
    card: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="2.5" y="5" width="19" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M2.5 10h19" fill="none" stroke="currentColor" stroke-width="1.8"/><path d="M6 15h4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    bag: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 8h14l1 11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2L5 8Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M9 8V6a3 3 0 0 1 6 0v2" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    listPlus: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 6h12M8 12h12M8 18h7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M3.5 6h.01M3.5 12h.01M3.5 18h.01" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/><path d="M18 15v6m-3-3h6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    send: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    moon: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z" fill="currentColor"/></svg>',
    upload: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 16V5m0 0L8 9m4-4 4 4M5 15v3.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    download: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3v11m0 0 4-4m-4 4-4-4M4 17v2.5A1.5 1.5 0 0 0 5.5 21h13a1.5 1.5 0 0 0 1.5-1.5V17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.6-5.9M4 4v4.5h4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
    info: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" stroke-width="1.9"/><path d="M12 11v5M12 7.5v.2" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
    user: '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M4.5 20c.8-4 3.7-6 7.5-6s6.7 2 7.5 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>',
    home: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11 12 4l8 7v8.5a.5.5 0 0 1-.5.5H15v-6H9v6H4.5a.5.5 0 0 1-.5-.5V11Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>',
    grid: '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="4" width="6.5" height="6.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="13.5" y="4" width="6.5" height="6.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="4" y="13.5" width="6.5" height="6.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.9"/><rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.8" fill="none" stroke="currentColor" stroke-width="1.9"/></svg>',
    utensils: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 3v7a3 3 0 0 0 6 0V3M10 3v18M17 3c-2 2.4-3 4.8-3 7.5 0 2 .9 3.2 2.5 3.5V21" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/></svg>'
  };

  const SECTION_ICONS = {
    sambusa: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M16 5.5c1.6 0 2.9 1.2 3.7 2.8l7 13.6c1 2 .1 4.1-2.1 4.1H7.4c-2.2 0-3.1-2.1-2.1-4.1l7-13.6C13.1 6.7 14.4 5.5 16 5.5Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M11.2 19.5c3.2 1.4 6.4 1.4 9.6 0M13 14.8c2 .9 4 .9 6 0" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>',
    pastry: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M4 20.5c0-7.5 4.5-13 12-13 5.5 0 9.5 2.5 11.5 7-2.5-1-4.8-.8-6.8.8-1.8 1.5-2.6 3.2-2.8 5.2-3.5-1.6-6.8-1.5-9.8.4-1.4.9-2.8 1.2-4.1-.4Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.5 13.5c2.4 1.2 4.8 2.5 6.8 4.8M15 9.5c2.7.8 5.3 2.2 7.3 4.3M22.5 14.5c1 .9 1.8 1.8 2.4 2.9" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"/></svg>',
    bowl: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M5 15h22c-.6 6-4.9 10-11 10S5.6 21 5 15Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 15h26M11 11c-1.5-1.7 1.5-2.6 0-4.6M16 11c-1.5-1.7 1.5-2.6 0-4.6M21 11c-1.5-1.7 1.5-2.6 0-4.6" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/></svg>',
    spice: '<svg viewBox="0 0 32 32" aria-hidden="true"><rect x="9" y="10" width="14" height="17" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="10.5" y="5.5" width="11" height="4.5" rx="1.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16 14.5c.5 2 1.3 2.8 3.3 3.3-2 .5-2.8 1.3-3.3 3.3-.5-2-1.3-2.8-3.3-3.3 2-.5 2.8-1.3 3.3-3.3Z" fill="currentColor"/></svg>',
    dessert: '<svg viewBox="0 0 32 32" aria-hidden="true"><path d="M8 16h16l-2 9.5H10L8 16Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M7 16c0-4 2.8-6.2 6-6.2.4-2.4 2-4 4.2-4 2.1 0 3.6 1.3 4.1 3.2 2.1.4 3.7 3 3.7 7H7Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="16" cy="8.5" r="1.2" fill="currentColor"/><path d="M13 20.5v2M16 20.5v2M19 20.5v2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>'
  };

  const SECTION_ICON_LABELS = {
    sambusa: "سمبوسة",
    pastry: "معجنات",
    bowl: "طبق / حشوة",
    spice: "بهارات",
    dessert: "حلويات"
  };

  function sectionIconSVG(icon) {
    return SECTION_ICONS[icon] || SECTION_ICONS.bowl;
  }

  const FEATURES = [
    { icon: ICONS.leaf, title: "طازج يومياً", text: "يُحضّر بعناية في مطبخ الرند" },
    { icon: ICONS.listPlus, title: "طلب سهل", text: "أضف للسلة وأرسل عبر واتساب" },
    { icon: ICONS.truck, title: "استلام أو توصيل", text: "أنت تختار الطريقة المناسبة" },
    { icon: ICONS.card, title: "دفع مرن", text: "تحويل بنكي أو عند الاستلام" }
  ];

  const STEPS = [
    { icon: ICONS.listPlus, title: "اختر أصنافك", text: "تصفّح القائمة، ابحث عمّا تشتهيه، وأضف الكميات المطلوبة إلى السلة." },
    { icon: ICONS.user, title: "أكمل بياناتك", text: "اكتب اسمك، واختر الاستلام من المتجر أو التوصيل، وأضف أي ملاحظات." },
    { icon: ICONS.whatsapp, title: "أرسل عبر واتساب", text: "اضغط إرسال الطلب لتُفتح محادثة واتساب برسالة جاهزة بتفاصيل طلبك وإجماليه." }
  ];

  /* ======================================================================
     الرسومات التوضيحية للمنتجات (SVG محلي)
     ====================================================================== */
  const TONES = {
    cheese: { fill: "#FFD866", fill2: "#FFE99A", dark: "#D9A42A", garnish: "#F5B83D", leaf: "#5BA36B" },
    chicken: { fill: "#F2B45A", fill2: "#FFD58C", dark: "#C9822E", garnish: "#E98B3A", leaf: "#5BA36B" },
    pizza: { fill: "#E7674F", fill2: "#F58C6B", dark: "#B94735", garnish: "#D94B3B", leaf: "#4F9A67" },
    meat: { fill: "#A9683E", fill2: "#C98A5C", dark: "#7A4828", garnish: "#8C5232", leaf: "#5BA36B" },
    halloumi: { fill: "#F7E9B8", fill2: "#FFF6D8", dark: "#CBB57A", garnish: "#7FB36A", leaf: "#4E9A68" },
    egg: { fill: "#FFD75E", fill2: "#FFF0A8", dark: "#D6A72E", garnish: "#F2B33A", leaf: "#5BA36B" },
    kudo: { fill: "#B9663F", fill2: "#DB8A5F", dark: "#884528", garnish: "#C7583E", leaf: "#5BA36B" },
    smoked: { fill: "#7B5545", fill2: "#9E7462", dark: "#55382C", garnish: "#8A5B49", leaf: "#5BA36B" },
    fajita: { fill: "#E88C52", fill2: "#F5B27A", dark: "#B9612D", garnish: "#4FA36B", leaf: "#4F9A67" },
    potato: { fill: "#F1C15A", fill2: "#FFDD8B", dark: "#C08D2C", garnish: "#FFD45E", leaf: "#5BA36B" },
    kashna: { fill: "#D96845", fill2: "#EE9168", dark: "#A9462A", garnish: "#4F9A67", leaf: "#4F9A67" },
    spice: { fill: "#B8743B", fill2: "#D99A5B", dark: "#7F4B21", garnish: "#E0A55E", leaf: "#5BA36B" },
    white: { fill: "#EFE4CC", fill2: "#FFF9EC", dark: "#C8B692", garnish: "#D9C7A3", leaf: "#5BA36B" },
    citrus: { fill: "#F2A23A", fill2: "#FFD36B", dark: "#C27A1E", garnish: "#F7B844", leaf: "#5BA36B" },
    dessert: { fill: "#E7A0C9", fill2: "#F7CBE2", dark: "#B9679A", garnish: "#D2A554", leaf: "#5BA36B" },
    generic: { fill: "#D9A65B", fill2: "#F0C886", dark: "#A87938", garnish: "#C79A4F", leaf: "#5BA36B" }
  };

  function resolveTone(product) {
    const name = String(product && product.name ? product.name : "");
    if (name.includes("بطاطس")) return "potato";
    if (name.includes("بيض")) return "egg";
    if (name.includes("بيتزا")) return "pizza";
    if (name.includes("فاهيتا")) return "fajita";
    if (name.includes("مدخن")) return "smoked";
    if (name.includes("كودو")) return "kudo";
    if (name.includes("بيضاء")) return "white";
    if (name.includes("حمضيات")) return "citrus";
    if (name.includes("بهارات")) return "spice";
    if (name.includes("حلوم")) return "halloumi";
    if (name.includes("حاشي") || name.includes("لحم")) return "meat";
    if (name.includes("دجاج")) return "chicken";
    if (name.includes("جبن") || name.includes("شيدر")) return "cheese";
    const section = product ? product.section : "";
    if (section === "kashna") return "kashna";
    if (section === "spices") return "spice";
    if (section === "dessert") return "dessert";
    return "generic";
  }

  function resolveArt(product) {
    if (product && product.art && product.art !== "auto" && ART_TYPES.includes(product.art)) return product.art;
    const name = String(product && product.name ? product.name : "");
    const section = product ? product.section : "";
    if (section === "sambusa") return "sambusa";
    if (section === "pastries") {
      if (name.includes("أصابع") || name.includes("اصابع")) return "fingers";
      if (name.includes("بف")) return "puff";
      if (name.includes("مطبق")) return "mutabbaq";
      return "generic";
    }
    if (section === "kashna") {
      if (name.includes("كرات") || name.includes("بطاطس")) return "potato";
      if (name.includes("كشنة") || name.includes("كشنه")) return "kashna";
      return "filling";
    }
    if (section === "spices") return "spices";
    if (section === "dessert") return "dessert";
    if (name.includes("سمبوسة") || name.includes("سمبوسه")) return "sambusa";
    if (name.includes("أصابع") || name.includes("اصابع")) return "fingers";
    if (name.includes("بف")) return "puff";
    if (name.includes("مطبق")) return "mutabbaq";
    if (name.includes("كشنة") || name.includes("كشنه")) return "kashna";
    if (name.includes("كرات") || name.includes("بطاطس")) return "potato";
    if (name.includes("بهار") || name.includes("حمضيات")) return "spices";
    if (name.includes("حلوى") || name.includes("حلويات") || name.includes("كيك")) return "dessert";
    return "generic";
  }

  function artBase(extra = "") {
    return `<circle cx="274" cy="34" r="46" fill="#fff" opacity=".30"/><circle cx="38" cy="162" r="36" fill="#fff" opacity=".22"/><circle cx="292" cy="146" r="7" fill="#fff" opacity=".5"/><circle cx="32" cy="38" r="4" fill="#fff" opacity=".55"/><path d="M282 18c1.4 4.2 2.8 5.6 7 7-4.2 1.4-5.6 2.8-7 7-1.4-4.2-2.8-5.6-7-7 4.2-1.4 5.6-2.8 7-7Z" fill="#fff" opacity=".7"/>${extra}`;
  }

  function artPlate(cx = 160, cy = 163, rx = 122, ry = 25) {
    return `<ellipse cx="${cx}" cy="${cy + 6}" rx="${rx}" ry="${ry}" fill="#3B2414" opacity=".11"/><ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="#fff" opacity=".94"/><ellipse cx="${cx}" cy="${cy}" rx="${rx - 15}" ry="${ry - 5}" fill="none" stroke="#147F91" stroke-opacity=".22" stroke-width="2"/><ellipse cx="${cx}" cy="${cy}" rx="${rx - 29}" ry="${ry - 10}" fill="none" stroke="#C79A4F" stroke-opacity=".4" stroke-width="1.6" stroke-dasharray="2 7" stroke-linecap="round"/>`;
  }

  function artSteam(xs = [138, 160, 182], y = 50, color = "#fff", opacity = 0.85) {
    return xs.map((x) => `<path d="M${x} ${y + 18}c-6-9 6-13 0-24" stroke="${color}" stroke-width="4.2" stroke-linecap="round" fill="none" opacity="${opacity}"/>`).join("");
  }

  function artLeaf(x, y, r, color = "#5BA36B") {
    return `<g transform="translate(${x} ${y}) rotate(${r})"><path d="M0 0C10-12 24-12 32 0 24 12 10 12 0 0Z" fill="${color}"/><path d="M3 0h26" stroke="#fff" stroke-opacity=".45" stroke-width="1.5" stroke-linecap="round"/></g>`;
  }

  function artTomato(x, y, r = 9) {
    return `<g transform="translate(${x} ${y})"><circle r="${r}" fill="#E7674F"/><circle cx="${-r * 0.3}" cy="${-r * 0.3}" r="${r * 0.3}" fill="#fff" opacity=".4"/></g>`;
  }

  function samosaShape(x, y, scale, rot, t) {
    return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})">
      <path d="M0 -47C7 -47 12 -40 17 -30L48 25C54 35 50 46 39 47H-39C-50 46 -54 35 -48 25L-17 -30C-12 -40 -7 -47 0 -47Z" fill="${t.fill}" stroke="${t.dark}" stroke-width="3" stroke-linejoin="round"/>
      <path d="M0 -37C5 -37 8 -32 12 -24L38 19C42 26 39 33 31 34H-5C-10 34 -12 29 -9 23L-12 -24C-8 -32 -5 -37 0 -37Z" fill="${t.fill2}" opacity=".55"/>
      <path d="M0 -42C1 -20 1 5 0 30" fill="none" stroke="${t.dark}" stroke-width="2.2" stroke-linecap="round" opacity=".5"/>
      <path d="M-38 33C-20 28 -8 28 0 31C8 28 20 28 38 33" fill="none" stroke="${t.dark}" stroke-width="2" stroke-linecap="round" opacity=".45"/>
      <circle cx="-14" cy="18" r="1.8" fill="${t.dark}" opacity=".5"/><circle cx="12" cy="8" r="1.8" fill="${t.dark}" opacity=".5"/><circle cx="18" cy="24" r="1.8" fill="${t.dark}" opacity=".45"/><circle cx="-20" cy="2" r="1.6" fill="${t.dark}" opacity=".4"/>
    </g>`;
  }

  function artSambusa(toneName) {
    const t = TONES[toneName] || TONES.cheese;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 164, 124, 24)}${artSteam([134, 158, 184], 44)}${samosaShape(104, 125, 0.72, -22, t)}${samosaShape(216, 125, 0.72, 22, t)}${artLeaf(60, 150, -20, t.leaf)}${artLeaf(254, 144, 196, t.leaf)}${artTomato(250, 160, 8)}${samosaShape(160, 136, 0.94, 0, t)}</svg>`;
  }

  function artFingers(toneName) {
    const t = TONES[toneName] || TONES.cheese;
    const roll = (x, y, rot, w, h) => `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" rx="${h / 2}" fill="${t.dark}"/><rect x="${-w / 2 + 2}" y="${-h / 2 + 2}" width="${w - 4}" height="${h - 4}" rx="${(h - 4) / 2}" fill="${t.fill}"/><path d="M${-w / 2 + 22} ${-h / 2 + 8}H${w / 2 - 30}" stroke="${t.fill2}" stroke-width="5" stroke-linecap="round" opacity=".8"/><circle cx="${-w / 4}" cy="-2" r="1.8" fill="#fff" opacity=".7"/><circle cx="0" cy="5" r="1.8" fill="#fff" opacity=".7"/><circle cx="${w / 4}" cy="-3" r="1.8" fill="#fff" opacity=".7"/></g>`;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 164, 124, 24)}${artSteam([136, 160, 184], 40)}${roll(162, 104, -16, 150, 34)}${roll(160, 132, -11, 156, 36)}${roll(158, 160, -7, 140, 34)}<g transform="translate(92 154) rotate(-7)"><circle r="17" fill="${t.dark}"/><circle r="13" fill="${t.fill2}"/><circle cx="-3" cy="-2" r="7" fill="${t.fill}"/><circle cx="4" cy="3" r="4" fill="#fff" opacity=".7"/></g>${artLeaf(248, 150, 190, t.leaf)}</svg>`;
  }

  function puffShape(x, y, scale, rot, t) {
    return `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${scale})">
      <rect x="-43" y="-38" width="86" height="76" rx="18" fill="${t.dark}"/>
      <rect x="-41" y="-36" width="82" height="72" rx="16" fill="${t.fill}"/>
      <rect x="-31" y="-27" width="62" height="54" rx="13" fill="${t.fill2}" opacity=".7"/>
      <path d="M-30 -18C-8 -30 12 -28 30 -14M-30 0C-10 -10 12 -10 30 2M-30 18C-10 10 12 10 30 20" fill="none" stroke="${t.dark}" stroke-width="2.4" stroke-linecap="round" opacity=".4"/>
      <circle cx="0" cy="4" r="15" fill="${t.dark}" opacity=".85"/><circle cx="0" cy="4" r="11" fill="${t.garnish}"/>
      <circle cx="-16" cy="-18" r="1.8" fill="#fff" opacity=".8"/><circle cx="14" cy="-20" r="1.8" fill="#fff" opacity=".8"/><circle cx="20" cy="-6" r="1.8" fill="#fff" opacity=".8"/>
    </g>`;
  }

  function artPuff(toneName) {
    const t = TONES[toneName] || TONES.chicken;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 164, 124, 24)}${artSteam([140, 162, 184], 38)}${puffShape(118, 118, 0.86, -9, t)}${puffShape(184, 132, 1, 7, t)}<g transform="translate(70 152)"><ellipse rx="24" ry="9" fill="#fff" opacity=".9"/><ellipse cy="-3" rx="19" ry="8" fill="${t.garnish}"/><ellipse cx="-4" cy="-5" rx="8" ry="3" fill="${t.fill2}" opacity=".7"/></g>${artLeaf(250, 150, 188, t.leaf)}</svg>`;
  }

  function artMutabbaq(toneName) {
    const t = TONES[toneName] || TONES.meat;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 164, 124, 24)}${artSteam([138, 160, 182], 38)}
      <g transform="translate(142 128) rotate(-5)">
        <rect x="-80" y="-48" width="160" height="96" rx="14" fill="${t.dark}"/>
        <rect x="-77" y="-45" width="154" height="90" rx="12" fill="${t.fill}"/>
        <rect x="-68" y="-36" width="136" height="72" rx="9" fill="${t.fill2}" opacity=".5"/>
        <path d="M-58 -18H58M-58 4H58M-58 26H58" stroke="${t.dark}" stroke-width="2.6" stroke-linecap="round" opacity=".3"/>
        <path d="M-30 -36V36M6 -36V36M42 -36V36" stroke="${t.dark}" stroke-width="2.6" stroke-linecap="round" opacity=".22"/>
        <path d="M-77 -45H-38L-77 -6Z" fill="${t.fill}" stroke="${t.dark}" stroke-width="2" stroke-linejoin="round"/>
        <circle cx="-50" cy="20" r="2" fill="#fff" opacity=".75"/><circle cx="-20" cy="-22" r="2" fill="#fff" opacity=".75"/><circle cx="26" cy="-20" r="2" fill="#fff" opacity=".75"/><circle cx="50" cy="14" r="2" fill="#fff" opacity=".75"/>
      </g>
      <g transform="translate(242 148) rotate(12)">
        <path d="M-34 -6L22 -22L36 14L-18 30Z" fill="${t.fill}" stroke="${t.dark}" stroke-width="2.5" stroke-linejoin="round"/>
        <path d="M-28 2L20 -13L24 -3L-24 12Z" fill="${t.garnish}"/>
        <path d="M-23 14L24 -1L28 9L-19 24Z" fill="${t.fill}" stroke="${t.dark}" stroke-width="2" stroke-linejoin="round"/>
      </g>
      ${artLeaf(70, 152, -18, t.leaf)}<g transform="translate(86 166)"><circle r="10" fill="#F5D25A"/><circle r="7.5" fill="#FFF2B0"/><path d="M0 -7V7M-7 0H7M-5 -5L5 5M5 -5L-5 5" stroke="#F5D25A" stroke-width="1.6"/></g>
    </svg>`;
  }

  function artKashna(toneName) {
    const t = TONES[toneName] || TONES.kashna;
    const pizza = toneName === "pizza";
    const toppings = pizza
      ? `<circle cx="132" cy="104" r="7" fill="#C74232"/><circle cx="170" cy="98" r="6" fill="#C74232"/><circle cx="198" cy="110" r="6.5" fill="#C74232"/><circle cx="150" cy="114" r="5" fill="#C74232"/><path d="M176 100c5-5 11-4 14 1-5 4-10 4-14-1Z" fill="#4F9A67"/><path d="M118 110c4-4 9-3 12 1-4 4-8 4-12-1Z" fill="#4F9A67"/>`
      : `<path d="M112 108C126 96 142 120 158 108S188 98 204 106" fill="none" stroke="${t.fill2}" stroke-width="6" stroke-linecap="round" opacity=".9"/><rect x="128" y="96" width="10" height="10" rx="2" fill="#fff" opacity=".85" transform="rotate(12 133 101)"/><rect x="164" y="106" width="10" height="10" rx="2" fill="#FFE2B8" transform="rotate(-14 169 111)"/><circle cx="190" cy="100" r="4" fill="${t.garnish}"/><path d="M138 112c4-5 9-5 13 0-4 5-9 5-13 0Z" fill="${t.leaf}"/>`;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artSteam([132, 156, 180], 34)}${artPlate(160, 166, 118, 22)}
      <path d="M76 112C80 156 106 174 160 174S240 156 244 112Z" fill="#fff" stroke="#D5E2E0" stroke-width="2.5"/>
      <path d="M88 140C104 158 130 166 160 166S216 158 232 140" fill="none" stroke="${t.dark}" stroke-width="5" opacity=".25" stroke-linecap="round"/>
      <ellipse cx="160" cy="110" rx="86" ry="27" fill="#F3F8F7" stroke="#D5E2E0" stroke-width="2.5"/>
      <ellipse cx="160" cy="110" rx="77" ry="22" fill="${t.fill}"/>
      ${toppings}
      <g transform="translate(198 108) rotate(-38)"><rect x="6" y="-5" width="76" height="10" rx="5" fill="#C8955A"/><ellipse rx="20" ry="13" fill="#D9A86A"/><ellipse cx="-3" cy="-2" rx="10" ry="5" fill="#E9C08B" opacity=".7"/></g>
      <path d="M100 122C118 132 202 132 220 122" fill="none" stroke="#fff" stroke-width="3" opacity=".55" stroke-linecap="round"/>
      ${artLeaf(70, 154, -20, t.leaf)}${artTomato(252, 152, 9)}
    </svg>`;
  }

  function artFilling(toneName) {
    const t = TONES[toneName] || TONES.kudo;
    const fajita = toneName === "fajita";
    const smoked = toneName === "smoked";
    const mound = fajita
      ? `<path d="M100 96C102 68 132 54 160 68C174 46 212 56 220 92Z" fill="${t.fill}"/><path d="M116 88c10-18 26-20 36-8" fill="none" stroke="#F6C36B" stroke-width="7" stroke-linecap="round"/><path d="M150 92c8-20 26-24 38-12" fill="none" stroke="#E7674F" stroke-width="7" stroke-linecap="round"/><path d="M184 90c4-12 14-18 24-14" fill="none" stroke="#5BA36B" stroke-width="7" stroke-linecap="round"/><rect x="128" y="76" width="26" height="8" rx="4" fill="#F6C36B" transform="rotate(-18 141 80)"/><rect x="168" y="70" width="24" height="8" rx="4" fill="#E7674F" transform="rotate(16 180 74)"/>`
      : `<path d="M100 96C102 64 130 50 158 66C174 46 212 54 220 92Z" fill="${t.fill}"/><path d="M114 86C130 70 148 84 162 70C176 82 194 70 208 86" fill="none" stroke="${t.fill2}" stroke-width="7" stroke-linecap="round" opacity=".85"/><circle cx="130" cy="80" r="6" fill="${t.dark}" opacity=".55"/><circle cx="166" cy="72" r="7" fill="${t.garnish}"/><circle cx="192" cy="82" r="5.5" fill="${t.dark}" opacity=".5"/><circle cx="148" cy="90" r="4" fill="${t.garnish}"/><path d="M176 86c5-5 11-5 15 0-4 5-10 5-15 0Z" fill="${t.leaf}"/>`;
    const wisps = smoked
      ? artSteam([128, 154, 180], 28, "#8D7B72", 0.7) + artSteam([142, 170], 44, "#B9A79D", 0.55)
      : artSteam([132, 160, 188], 36);
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 168, 118, 20)}${wisps}
      <g transform="translate(238 58) rotate(12)"><rect x="-34" y="-8" width="68" height="16" rx="8" fill="#EAF2F1" stroke="#CFDFDD" stroke-width="2"/><rect x="-22" y="-3" width="44" height="6" rx="3" fill="#B45A9C" opacity=".55"/></g>
      <path d="M88 100H232L220 172C219 178 214 182 208 182H112C106 182 101 178 100 172Z" fill="#fff" stroke="#D2E0DE" stroke-width="2.5"/>
      <path d="M92 130H228L226 146H94Z" fill="#B45A9C"/>
      <circle cx="118" cy="156" r="3" fill="#C79A4F"/><rect x="130" y="152" width="42" height="7" rx="3.5" fill="#147F91" opacity=".28"/><rect x="182" y="152" width="26" height="7" rx="3.5" fill="#B45A9C" opacity=".3"/>
      ${mound}
      <rect x="80" y="88" width="160" height="18" rx="9" fill="#F4F9F8" stroke="#D2E0DE" stroke-width="2.5"/>
      <path d="M90 88C94 68 118 58 136 72" fill="none" stroke="#fff" stroke-width="5" stroke-linecap="round" opacity=".7"/>
      ${artLeaf(64, 154, -16, t.leaf)}${artTomato(256, 150, 9)}
    </svg>`;
  }

  function artPotato(toneName) {
    const t = TONES[toneName] || TONES.potato;
    const ball = (x, y, r) => `<circle cx="${x}" cy="${y + 4}" r="${r}" fill="#3B2414" opacity=".12"/><circle cx="${x}" cy="${y}" r="${r}" fill="#D99B32"/><circle cx="${x}" cy="${y}" r="${r - 3}" fill="${t.fill}"/><path d="M${x - r + 8} ${y - r + 10}C${x - r + 16} ${y - r + 2} ${x - 6} ${y - r + 2} ${x + 2} ${y - r + 6}" fill="none" stroke="${t.fill2}" stroke-width="5" stroke-linecap="round" opacity=".85"/><circle cx="${x + 6}" cy="${y - 2}" r="1.7" fill="#B77B22" opacity=".6"/><circle cx="${x - 8}" cy="${y + 7}" r="1.5" fill="#B77B22" opacity=".5"/><circle cx="${x + 9}" cy="${y + 9}" r="1.3" fill="#B77B22" opacity=".45"/>`;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 164, 124, 24)}${artSteam([134, 160, 186], 36)}
      ${ball(108, 128, 30)}${ball(176, 108, 32)}${ball(226, 138, 27)}
      <g transform="translate(198 158)"><circle r="28" fill="#D99B32"/><circle r="25" fill="${t.fill}"/><path d="M-24 -4C-14 -14 14 -14 24 -4" fill="none" stroke="${t.fill2}" stroke-width="5" stroke-linecap="round" opacity=".85"/><circle r="16" fill="#E7A93E"/><circle r="12" fill="#FFD866"/><path d="M-8 8C-4 20 8 22 12 10 10 16 0 18 -8 8Z" fill="#FFE99A"/></g>
      ${ball(134, 150, 27)}
      ${artLeaf(64, 150, -22, t.leaf)}${artLeaf(256, 148, 192, t.leaf)}
    </svg>`;
  }

  function artSpices(toneName) {
    const t = TONES[toneName] || TONES.spice;
    const isCitrus = toneName === "citrus";
    const isWhite = toneName === "white";
    const extra = isCitrus
      ? `<g transform="translate(258 70)"><circle r="27" fill="#F2A23A"/><circle r="22" fill="#FFD36B"/><circle r="17" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/><path d="M0 -22V22M-22 0H22M-15 -15L15 15M15 -15L-15 15" fill="none" stroke="#fff" stroke-width="2" opacity=".7"/></g>`
      : isWhite
        ? `${artLeaf(238, 62, -28, "#8FAE6B")}${artLeaf(260, 76, -58, "#A9C184")}`
        : `<g transform="translate(258 66)"><path d="M0 -24L6 -8L22 -8L10 2L15 18L0 9L-15 18L-10 2L-22 -8L-6 -8Z" fill="#6E4424"/><circle r="4" fill="#A56B3C"/></g>`;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}
      <ellipse cx="160" cy="174" rx="120" ry="18" fill="#3B2414" opacity=".1"/>
      <ellipse cx="160" cy="168" rx="118" ry="18" fill="#fff" opacity=".85"/>
      <g transform="translate(114 104)">
        <rect x="-32" y="-28" width="64" height="92" rx="15" fill="#fff" opacity=".82" stroke="#D5E1DF" stroke-width="2.5"/>
        <rect x="-27" y="-8" width="54" height="62" rx="10" fill="${t.fill}"/>
        <rect x="-20" y="8" width="40" height="22" rx="5" fill="#FFF8EC" opacity=".9"/>
        <path d="M-12 15H12M-12 22H6" fill="none" stroke="${t.dark}" stroke-width="2.4" stroke-linecap="round" opacity=".6"/>
        <rect x="-28" y="-44" width="56" height="20" rx="7" fill="#B45A9C"/><rect x="-21" y="-39" width="42" height="4" rx="2" fill="#fff" opacity=".3"/>
      </g>
      <g transform="translate(206 128)">
        <ellipse cy="-10" rx="52" ry="30" fill="${t.fill}"/>
        <ellipse cx="-8" cy="-18" rx="30" ry="16" fill="${t.fill2}" opacity=".75"/>
        <circle cx="18" cy="-14" r="3" fill="${t.dark}" opacity=".45"/><circle cx="-16" cy="-6" r="2.4" fill="${t.dark}" opacity=".4"/><circle cx="4" cy="-4" r="2.6" fill="${t.dark}" opacity=".4"/>
        <path d="M-52 -4C-44 26 -24 38 0 38S44 26 52 -4Z" fill="#fff" stroke="#D5E1DF" stroke-width="2.5"/>
        <ellipse cy="-4" rx="52" ry="15" fill="#F1F7F6" stroke="#D5E1DF" stroke-width="2.5"/>
        <path d="M-38 12C-24 26 24 26 38 12" fill="none" stroke="${t.dark}" stroke-width="5" opacity=".25" stroke-linecap="round"/>
      </g>
      <g transform="translate(88 162) rotate(-24)"><rect x="-30" y="-5" width="60" height="10" rx="5" fill="#8A5A31"/><rect x="-26" y="-3" width="52" height="3" rx="1.5" fill="#B98050" opacity=".7"/></g>
      <g transform="translate(104 172) rotate(-12)"><rect x="-28" y="-4" width="56" height="8" rx="4" fill="#754827"/><rect x="-24" y="-2" width="48" height="2.5" rx="1.2" fill="#A56B3C" opacity=".7"/></g>
      ${extra}
      ${artLeaf(244, 160, 196, "#6E9A5B")}
    </svg>`;
  }

  function artDessert(toneName) {
    const t = TONES[toneName] || TONES.dessert;
    const ball = (x, y, r) => `<circle cx="${x}" cy="${y + 3}" r="${r}" fill="#3B2414" opacity=".12"/><circle cx="${x}" cy="${y}" r="${r}" fill="#B9792E"/><circle cx="${x}" cy="${y}" r="${r - 3}" fill="#D99B45"/><path d="M${x - r + 8} ${y - r + 9}C${x - r + 16} ${y - r + 1} ${x - 4} ${y - r + 1} ${x + 3} ${y - r + 5}" fill="none" stroke="#F0BC6A" stroke-width="4.5" stroke-linecap="round" opacity=".8"/><path d="M${x - r + 8} ${y + 2}C${x - r + 18} ${y + r - 2} ${x - 6} ${y + r - 4} ${x + 2} ${y + r - 8}" fill="none" stroke="#7A4828" stroke-width="4" stroke-linecap="round" opacity=".65"/>`;
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 164, 124, 24)}${artSteam([140, 160, 180], 34, "#fff", 0.6)}
      ${ball(116, 130, 28)}${ball(170, 108, 30)}${ball(222, 134, 26)}${ball(164, 152, 27)}
      <path d="M126 112C138 100 150 116 162 104S186 100 200 112" fill="none" stroke="#7A4828" stroke-width="3.5" stroke-linecap="round" opacity=".65"/>
      <g transform="translate(244 158)"><circle r="8" fill="#D2A554"/><circle r="4" fill="#7A4828"/></g>
      ${artLeaf(70, 150, -20, "#6E9A5B")}
    </svg>`;
  }

  function artGeneric(toneName) {
    return `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${artBase()}${artPlate(160, 166, 124, 22)}
      <path d="M86 158C86 100 118 64 160 64S234 100 234 158Z" fill="#fff" stroke="#D5E1DF" stroke-width="3"/>
      <path d="M104 140C108 102 130 82 160 82" fill="none" stroke="#fff" stroke-width="6" stroke-linecap="round" opacity=".9"/>
      <path d="M88 150C118 140 202 140 232 150" fill="none" stroke="#B45A9C" stroke-width="5" opacity=".65"/>
      <path d="M92 130C118 122 202 122 228 130" fill="none" stroke="#C79A4F" stroke-width="4" opacity=".55" stroke-dasharray="3 9" stroke-linecap="round"/>
      <rect x="150" y="48" width="20" height="18" rx="8" fill="#147F91"/><circle cx="160" cy="44" r="9" fill="#147F91"/><circle cx="157" cy="41" r="3" fill="#fff" opacity=".35"/>
      <path d="M262 44c1.4 4.2 2.8 5.6 7 7-4.2 1.4-5.6 2.8-7 7-1.4-4.2-2.8-5.6-7-7 4.2-1.4 5.6-2.8 7-7Z" fill="#C79A4F" opacity=".8"/>
    </svg>`;
  }

  function productArtSVG(product) {
    const toneName = resolveTone(product);
    switch (resolveArt(product)) {
      case "sambusa": return artSambusa(toneName);
      case "fingers": return artFingers(toneName);
      case "puff": return artPuff(toneName);
      case "mutabbaq": return artMutabbaq(toneName);
      case "kashna": return artKashna(toneName);
      case "filling": return artFilling(toneName);
      case "potato": return artPotato(toneName);
      case "spices": return artSpices(toneName);
      case "dessert": return artDessert(toneName);
      default: return artGeneric(toneName);
    }
  }

  /* ======================================================================
     البيانات: التطبيع والتخزين
     ====================================================================== */
  const DEFAULT_COLORS = { primary: "#b45a9c", secondary: "#147f91", accent: "#c79a4f", cream: "#fbf8f3" };

  function getDefaultData() {
    if (window.ARRAND_DEFAULT_DATA && typeof window.ARRAND_DEFAULT_DATA === "object") {
      return deepClone(window.ARRAND_DEFAULT_DATA);
    }
    return {
      schema: SCHEMA_VERSION,
      store: { name: DEFAULT_STORE_NAME, tagline: "حلويات الرند • مذاق بيتي أصيل", ramadanWord: "رمضان", logo: DEFAULT_LOGO, whatsapp: DEFAULT_WHATSAPP },
      colors: deepClone(DEFAULT_COLORS),
      announcement: { visible: false, text: "" },
      banners: { hero: true, features: true, steps: true, cta: true, decor: true },
      hero: { kicker: "", title: DEFAULT_STORE_NAME, subtitle: "", primaryCta: "تسوّق الآن", secondaryCta: "اطلب عبر واتساب" },
      ctaBanner: { title: "طلبات العزائم والمناسبات", text: "", button: "تواصل معنا عبر واتساب" },
      globalDiscount: { enabled: false, percent: 10 },
      sections: [],
      products: []
    };
  }

  function asString(value, fallback = "") {
    if (value == null) return fallback;
    return typeof value === "string" ? value : String(value);
  }

  function pickString(obj, key, fallback) {
    if (obj && typeof obj === "object" && Object.prototype.hasOwnProperty.call(obj, key) && obj[key] != null) {
      return asString(obj[key]);
    }
    return fallback;
  }

  function asBool(value, fallback) {
    if (typeof value === "boolean") return value;
    if (value === "true" || value === 1 || value === "1") return true;
    if (value === "false" || value === 0 || value === "0") return false;
    return fallback;
  }

  function uniqueId(base, used) {
    const cleanBase = String(base || "item").replace(/[^A-Za-z0-9_-]/g, "_") || "item";
    if (!used.has(cleanBase)) {
      used.add(cleanBase);
      return cleanBase;
    }
    let i = 2;
    while (used.has(`${cleanBase}_${i}`)) i += 1;
    const id = `${cleanBase}_${i}`;
    used.add(id);
    return id;
  }

  function normalizeDiscount(raw, fallback) {
    const fb = fallback && typeof fallback === "object" ? fallback : { enabled: false, type: "percent", value: 0, showOnCard: true };
    const d = raw && typeof raw === "object" ? raw : {};
    const type = d.type === "amount" ? "amount" : "percent";
    let value = toNumber(d.value, toNumber(fb.value, 0));
    if (!Number.isFinite(value) || value < 0) value = 0;
    if (type === "percent") value = clamp(value, 0, 100);
    return {
      enabled: asBool(d.enabled, !!fb.enabled),
      type,
      value: round2(value),
      showOnCard: asBool(d.showOnCard, fb.showOnCard !== false)
    };
  }

  function normalizeProduct(raw, index, usedIds) {
    const p = raw && typeof raw === "object" ? raw : {};
    const fallbackId = `p_${Date.now().toString(36)}_${index + 1}`;
    const id = uniqueId(asString(p.id).trim() || fallbackId, usedIds);
    const name = asString(p.name).trim() || "منتج بدون اسم";
    const unit = asString(p.unit).trim() || "الحبة";
    const price = round2(Math.max(0, toNumber(p.price, 0)));
    let stock = null;
    if (p.stock !== null && p.stock !== undefined && String(p.stock).trim() !== "") {
      stock = Math.max(0, Math.floor(toNumber(p.stock, 0)));
    }
    return {
      id,
      name,
      desc: asString(p.desc).trim(),
      section: asString(p.section).trim(),
      unit,
      price,
      available: asBool(p.available, true),
      stock,
      discount: normalizeDiscount(p.discount),
      art: ART_TYPES.includes(p.art) ? p.art : "auto"
    };
  }

  function normalizeSection(raw, index, usedIds) {
    const s = raw && typeof raw === "object" ? raw : {};
    const fallbackId = `sec_${index + 1}`;
    const id = uniqueId(asString(s.id).trim() || fallbackId, usedIds);
    return {
      id,
      title: asString(s.title).trim() || "قسم جديد",
      subtitle: asString(s.subtitle).trim(),
      icon: SECTION_ICON_KEYS.includes(s.icon) ? s.icon : "bowl",
      theme: SECTION_THEMES.includes(s.theme) ? s.theme : "purple",
      visible: asBool(s.visible, true)
    };
  }

  function normalizeData(raw) {
    const def = getDefaultData();
    let src = raw;
    if (src && typeof src === "object" && !Array.isArray(src) && src.data && typeof src.data === "object" && !Array.isArray(src.data)) {
      src = src.data;
    }
    if (!src || typeof src !== "object" || Array.isArray(src)) src = {};

    const s = src.store && typeof src.store === "object" ? src.store : {};
    const defStore = def.store || {};
    const store = {
      name: pickString(s, "name", asString(defStore.name, DEFAULT_STORE_NAME)).trim() || DEFAULT_STORE_NAME,
      tagline: pickString(s, "tagline", asString(defStore.tagline, "")).trim(),
      ramadanWord: pickString(s, "ramadanWord", asString(defStore.ramadanWord, "رمضان")).trim() || "رمضان",
      logo: pickString(s, "logo", asString(defStore.logo, DEFAULT_LOGO)).trim() || DEFAULT_LOGO,
      whatsapp: pickString(s, "whatsapp", asString(defStore.whatsapp, DEFAULT_WHATSAPP)).trim() || DEFAULT_WHATSAPP
    };

    const c = src.colors && typeof src.colors === "object" ? src.colors : {};
    const defColors = def.colors || DEFAULT_COLORS;
    const colors = {
      primary: normalizeHex(c.primary) || normalizeHex(defColors.primary) || DEFAULT_COLORS.primary,
      secondary: normalizeHex(c.secondary) || normalizeHex(defColors.secondary) || DEFAULT_COLORS.secondary,
      accent: normalizeHex(c.accent) || normalizeHex(defColors.accent) || DEFAULT_COLORS.accent,
      cream: normalizeHex(c.cream) || normalizeHex(defColors.cream) || DEFAULT_COLORS.cream
    };

    const defAnn = def.announcement || { visible: false, text: "" };
    const ann = src.announcement && typeof src.announcement === "object" ? src.announcement : {};
    const announcement = {
      visible: asBool(ann.visible, asBool(defAnn.visible, false)),
      text: pickString(ann, "text", asString(defAnn.text, ""))
    };

    const defBanners = def.banners || { hero: true, features: true, steps: true, cta: true, decor: true };
    const b = src.banners && typeof src.banners === "object" ? src.banners : {};
    const banners = {
      hero: asBool(b.hero, asBool(defBanners.hero, true)),
      features: asBool(b.features, asBool(defBanners.features, true)),
      steps: asBool(b.steps, asBool(defBanners.steps, true)),
      cta: asBool(b.cta, asBool(defBanners.cta, true)),
      decor: asBool(b.decor, asBool(defBanners.decor, true))
    };

    const defHero = def.hero || {};
    const h = src.hero && typeof src.hero === "object" ? src.hero : {};
    const hero = {
      kicker: pickString(h, "kicker", asString(defHero.kicker, "")),
      title: pickString(h, "title", asString(defHero.title, DEFAULT_STORE_NAME)).trim() || asString(defHero.title, DEFAULT_STORE_NAME),
      subtitle: pickString(h, "subtitle", asString(defHero.subtitle, "")).trim(),
      primaryCta: pickString(h, "primaryCta", asString(defHero.primaryCta, "تسوّق الآن")).trim() || "تسوّق الآن",
      secondaryCta: pickString(h, "secondaryCta", asString(defHero.secondaryCta, "اطلب عبر واتساب")).trim() || "اطلب عبر واتساب"
    };

    const defCta = def.ctaBanner || {};
    const ct = src.ctaBanner && typeof src.ctaBanner === "object" ? src.ctaBanner : {};
    const ctaBanner = {
      title: pickString(ct, "title", asString(defCta.title, "طلبات العزائم والمناسبات")).trim() || "طلبات العزائم والمناسبات",
      text: pickString(ct, "text", asString(defCta.text, "")).trim() || asString(defCta.text, ""),
      button: pickString(ct, "button", asString(defCta.button, "تواصل معنا عبر واتساب")).trim() || "تواصل معنا عبر واتساب"
    };

    const defGlobal = def.globalDiscount || { enabled: false, percent: 10 };
    const g = src.globalDiscount && typeof src.globalDiscount === "object" ? src.globalDiscount : {};
    const globalDiscount = {
      enabled: asBool(g.enabled, asBool(defGlobal.enabled, false)),
      percent: clamp(toNumber(g.percent, toNumber(defGlobal.percent, 10)), 0, 90)
    };
    globalDiscount.percent = round2(globalDiscount.percent);

    const usedSectionIds = new Set();
    const defSections = Array.isArray(def.sections) ? def.sections : [];
    let sectionsSource = Array.isArray(src.sections) ? src.sections : defSections;
    if (!sectionsSource.length) sectionsSource = defSections;
    let sections = sectionsSource.map((sec, i) => normalizeSection(sec, i, usedSectionIds));
    if (!sections.length) {
      const usedFallback = new Set();
      sections = [{ id: uniqueId("sec_main", usedFallback), title: "القائمة", subtitle: "اكتشف تشكيلة منتجاتنا", icon: "bowl", theme: "purple", visible: true }];
    }

    const usedProductIds = new Set();
    const defProducts = Array.isArray(def.products) ? def.products : [];
    const productsSource = Array.isArray(src.products) ? src.products : defProducts;
    const sectionIds = new Set(sections.map((sec) => sec.id));
    const firstSectionId = sections[0].id;
    const products = productsSource.map((prod, i) => {
      const product = normalizeProduct(prod, i, usedProductIds);
      if (!sectionIds.has(product.section)) product.section = firstSectionId;
      return product;
    });

    return {
      schema: SCHEMA_VERSION,
      store,
      colors,
      announcement,
      banners,
      hero,
      ctaBanner,
      globalDiscount,
      sections,
      products
    };
  }

  function loadStoredData() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object") return null;
      return normalizeData(parsed);
    } catch (err) {
      return null;
    }
  }

  function setSaveStatus(text, failed) {
    const el = $("#saveStatus");
    if (!el) return;
    el.classList.toggle("is-saving", !!failed);
    const span = el.querySelector("span");
    if (span) span.textContent = text;
  }

  function markSaved() {
    setSaveStatus("تم الحفظ تلقائياً", false);
    clearTimeout(saveStatusTimer);
    saveStatusTimer = setTimeout(() => {
      setSaveStatus("كل التغييرات محفوظة", false);
    }, 2200);
  }

  function saveData() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.data));
      markSaved();
      return true;
    } catch (err) {
      setSaveStatus("تعذّر الحفظ في المتصفح", true);
      toast("تعذّر حفظ التعديلات. قد تكون مساحة التخزين في المتصفح ممتلئة.", "error");
      return false;
    }
  }

  function loadCartRaw() {
    try {
      const raw = localStorage.getItem(CART_KEY);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};
      return parsed;
    } catch (err) {
      return {};
    }
  }

  function saveCart() {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(state.cart));
    } catch (err) {
      /* تجاهل أخطاء التخزين للسلة */
    }
  }

  /* ======================================================================
     حسابات المنتجات والسلة
     ====================================================================== */
  function getProduct(id) {
    if (!state.data || !Array.isArray(state.data.products)) return null;
    return state.data.products.find((p) => p.id === id) || null;
  }

  function getSection(id) {
    if (!state.data || !Array.isArray(state.data.sections)) return null;
    return state.data.sections.find((s) => s.id === id) || null;
  }

  function isSoldOut(product) {
    if (!product) return true;
    if (!product.available) return true;
    return product.stock !== null && product.stock <= 0;
  }

  function maxQtyFor(product) {
    if (!product) return 0;
    return product.stock === null ? Infinity : Math.max(0, Math.floor(product.stock));
  }

  function effectivePrice(product) {
    if (!product) return 0;
    const base = Math.max(0, round2(product.price));
    const d = product.discount;
    if (!d || !d.enabled) return base;
    const value = Math.max(0, toNumber(d.value, 0));
    if (d.type === "percent") {
      return round2(Math.max(0, base - base * clamp(value, 0, 100) / 100));
    }
    return round2(Math.max(0, base - value));
  }

  function productDiscountAmount(product) {
    if (!product) return 0;
    return round2(Math.max(0, product.price - effectivePrice(product)));
  }

  function hasActiveDiscount(product) {
    return !!(product && product.discount && product.discount.enabled && productDiscountAmount(product) > 0.004);
  }

  function hasVisibleDiscount(product) {
    return hasActiveDiscount(product) && !!(product.discount && product.discount.showOnCard);
  }

  function discountBadgeText(product) {
    if (!product || !product.discount) return "";
    const d = product.discount;
    if (d.type === "amount") return `خصم ${fmtNum(d.value)} ر.س`;
    return `خصم ${fmtNum(d.value)}%`;
  }

  function visibleSections() {
    return state.data.sections.filter((s) => s.visible);
  }

  function activeSections() {
    return visibleSections().filter((s) => state.data.products.some((p) => p.section === s.id));
  }

  function cartQty(id) {
    return Math.max(0, Math.floor(toNumber(state.cart[id], 0)));
  }

  function sanitizeCart(shouldSave = true) {
    const next = {};
    const raw = state.cart && typeof state.cart === "object" ? state.cart : {};
    Object.keys(raw).forEach((id) => {
      const p = getProduct(id);
      if (!p) return;
      const section = getSection(p.section);
      if (!section || !section.visible) return;
      if (isSoldOut(p)) return;
      const qty = Math.floor(toNumber(raw[id], 0));
      if (qty <= 0) return;
      const max = maxQtyFor(p);
      const clamped = Number.isFinite(max) ? Math.min(qty, max) : qty;
      if (clamped > 0) next[id] = clamped;
    });
    state.cart = next;
    if (shouldSave) saveCart();
  }

  function cartTotals() {
    const productOrder = new Map(state.data.products.map((p, i) => [p.id, i]));
    const lines = Object.keys(state.cart || {}).map((id) => {
      const product = getProduct(id);
      const qty = Math.floor(toNumber(state.cart[id], 0));
      if (!product || qty <= 0) return null;
      const unit = effectivePrice(product);
      return {
        id,
        product,
        qty,
        unit,
        original: product.price,
        lineTotal: round2(unit * qty),
        originalLineTotal: round2(product.price * qty)
      };
    }).filter(Boolean);
    lines.sort((a, b) => (productOrder.get(a.id) ?? 0) - (productOrder.get(b.id) ?? 0));

    const count = lines.reduce((sum, l) => sum + l.qty, 0);
    const subtotal = round2(lines.reduce((sum, l) => sum + l.originalLineTotal, 0));
    const afterProduct = round2(lines.reduce((sum, l) => sum + l.lineTotal, 0));
    const productDiscount = round2(Math.max(0, subtotal - afterProduct));
    const g = state.data.globalDiscount || { enabled: false, percent: 0 };
    const globalPercent = clamp(toNumber(g.percent, 0), 0, 90);
    const globalDiscount = g.enabled ? round2(afterProduct * globalPercent / 100) : 0;
    const total = round2(Math.max(0, afterProduct - globalDiscount));
    return {
      lines,
      count,
      subtotal,
      afterProduct,
      productDiscount,
      globalDiscount,
      globalPercent,
      globalEnabled: !!g.enabled,
      total
    };
  }

  /* ======================================================================
     الثيم (الألوان)
     ====================================================================== */
  function applyTheme() {
    const c = state.data.colors || DEFAULT_COLORS;
    const root = document.documentElement;
    const primary = normalizeHex(c.primary) || DEFAULT_COLORS.primary;
    const secondary = normalizeHex(c.secondary) || DEFAULT_COLORS.secondary;
    const accent = normalizeHex(c.accent) || DEFAULT_COLORS.accent;
    const cream = normalizeHex(c.cream) || DEFAULT_COLORS.cream;
    const pRgb = hexToRgb(primary);
    const sRgb = hexToRgb(secondary);
    const aRgb = hexToRgb(accent);
    const cRgb = hexToRgb(cream);

    root.style.setProperty("--primary", primary);
    root.style.setProperty("--primary-rgb", `${pRgb.r}, ${pRgb.g}, ${pRgb.b}`);
    root.style.setProperty("--primary-dark", mixHex(primary, "#1a0f18", 0.24));
    root.style.setProperty("--primary-darker", mixHex(primary, "#1a0f18", 0.42));
    root.style.setProperty("--on-primary", contrastColor(primary));

    root.style.setProperty("--secondary", secondary);
    root.style.setProperty("--secondary-rgb", `${sRgb.r}, ${sRgb.g}, ${sRgb.b}`);
    root.style.setProperty("--secondary-dark", mixHex(secondary, "#061c22", 0.28));
    root.style.setProperty("--secondary-darker", mixHex(secondary, "#061c22", 0.46));
    root.style.setProperty("--on-secondary", contrastColor(secondary));

    root.style.setProperty("--accent", accent);
    root.style.setProperty("--accent-rgb", `${aRgb.r}, ${aRgb.g}, ${aRgb.b}`);
    root.style.setProperty("--accent-dark", mixHex(accent, "#1d1508", 0.3));
    root.style.setProperty("--on-accent", contrastColor(accent));

    root.style.setProperty("--cream", cream);
    root.style.setProperty("--cream-rgb", `${cRgb.r}, ${cRgb.g}, ${cRgb.b}`);

    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute("content", secondary);
  }

  /* ======================================================================
     عرض واجهة المتجر
     ====================================================================== */
  function setLogoImage(img, src) {
    if (!img) return;
    const value = String(src || "").trim() || DEFAULT_LOGO;
    img.onerror = function handleLogoError() {
      if (img.getAttribute("src") !== DEFAULT_LOGO) {
        img.onerror = null;
        img.setAttribute("src", DEFAULT_LOGO);
      }
    };
    img.setAttribute("src", value);
  }

  function renderHeader() {
    const s = state.data.store;
    const headerName = $("#headerStoreName");
    const headerTagline = $("#headerTagline");
    if (headerName) headerName.textContent = storeName();
    if (headerTagline) headerTagline.textContent = s.tagline || "";
    setLogoImage($("#headerLogo"), s.logo);
    setLogoImage($("#footerLogo"), s.logo);
    document.title = `${storeName()} | مفرزنات وحلويات رمضانية طازجة`;
  }

  function renderAnnouncement() {
    const bar = $("#announcementBar");
    if (!bar) return;
    const ann = state.data.announcement;
    const text = String(ann.text || "").trim();
    if (!ann.visible || !text) {
      bar.hidden = true;
      bar.innerHTML = "";
      return;
    }
    const local = localPhone(state.data.store.whatsapp);
    bar.hidden = false;
    bar.innerHTML = `<div class="announcement-inner"><span class="announcement-spark" aria-hidden="true">${ICONS.sparkle}</span><span>${esc(text)}</span><span class="announcement-spark" aria-hidden="true">${ICONS.sparkle}</span></div><a class="announcement-phone" href="tel:${esc(local)}" dir="ltr" aria-label="اتصل بنا على ${esc(local)}">${ICONS.phone}<span>${esc(local)}</span></a>`;
  }

  function renderNavigation() {
    const sections = activeSections();
    const items = [
      { id: "home", label: "الرئيسية", icon: ICONS.home },
      { id: "menu", label: "القائمة", icon: ICONS.grid }
    ];
    sections.forEach((section) => {
      items.push({
        id: `cat-${section.id}`,
        label: navLabel(section),
        icon: sectionIconSVG(section.icon),
        catId: section.id
      });
    });
    items.push({ id: "contact", label: "تواصل معنا", icon: ICONS.phone });

    const mainNav = $("#mainNav");
    const mobileNav = $("#mobileNavLinks");
    if (mainNav) {
      mainNav.innerHTML = items.map((item) => `<a href="#${esc(item.id)}" data-nav-id="${esc(item.id)}"${item.catId ? ` data-goto-cat="${esc(item.catId)}"` : ""}>${esc(item.label)}</a>`).join("");
    }
    if (mobileNav) {
      mobileNav.innerHTML = items.map((item) => `<a href="#${esc(item.id)}" data-nav-id="${esc(item.id)}"${item.catId ? ` data-goto-cat="${esc(item.catId)}"` : ""}>${item.icon}<span>${esc(item.label)}</span></a>`).join("");
    }
  }

  function renderHero() {
    const banners = state.data.banners;
    const hero = state.data.hero;
    const home = $("#home");
    if (home) home.hidden = !banners.hero;
    document.body.classList.toggle("hero-off", !banners.hero);
    document.body.classList.toggle("decor-off", !banners.decor);

    const ramadanWord = $("#ramadanWord");
    const kicker = $("#heroKicker");
    const title = $("#heroTitle");
    const sub = $("#heroSub");
    const primaryText = $("#heroPrimaryCtaText");
    const secondaryText = $("#heroSecondaryCtaText");
    const heroWa = $("#heroWhatsApp");

    if (ramadanWord) ramadanWord.textContent = state.data.store.ramadanWord || "رمضان";
    if (kicker) {
      kicker.textContent = hero.kicker || "";
      kicker.hidden = !String(hero.kicker || "").trim();
    }
    if (title) title.textContent = hero.title || "";
    if (sub) sub.textContent = hero.subtitle || "";
    if (primaryText) primaryText.textContent = hero.primaryCta || "تسوّق الآن";
    if (secondaryText) secondaryText.textContent = hero.secondaryCta || "اطلب عبر واتساب";
    if (heroWa) heroWa.href = waLink(greetingMessage());
  }

  function renderFeatures() {
    const section = $("#featuresSection");
    const card = $("#featuresCard");
    if (!section || !card) return;
    section.hidden = !state.data.banners.features;
    if (!state.data.banners.features) return;
    card.innerHTML = FEATURES.map((f) => `<div class="feature-item"><span class="feature-icon" aria-hidden="true">${f.icon}</span><span><strong>${esc(f.title)}</strong><small>${esc(f.text)}</small></span></div>`).join("");
  }

  function productCardHTML(product) {
    const section = getSection(product.section);
    const eff = effectivePrice(product);
    const soldOut = isSoldOut(product);
    const qty = cartQty(product.id);
    const max = maxQtyFor(product);
    const showDisc = hasVisibleDiscount(product);
    const toneName = resolveTone(product);
    const sectionName = section ? sectionTitle(section) : "";

    let badges = "";
    if (showDisc) {
      badges += `<span class="badge badge-discount">${ICONS.sparkle}<span>${esc(discountBadgeText(product))}</span></span>`;
    }
    if (soldOut) {
      badges += '<span class="badge badge-soldout">نفدت الكمية</span>';
    } else if (product.stock !== null && product.stock <= 5) {
      badges += `<span class="badge badge-low">بقي ${fmtNum(product.stock)} فقط</span>`;
    }

    let action = "";
    if (soldOut) {
      action = '<button type="button" class="add-btn" disabled>نفدت الكمية</button>';
    } else if (qty > 0) {
      const incDisabled = Number.isFinite(max) && qty >= max ? " disabled" : "";
      action = `<div class="qty-stepper" role="group" aria-label="كمية ${esc(product.name)}">
        <button type="button" class="qty-btn" data-action="dec" data-id="${esc(product.id)}" aria-label="تقليل كمية ${esc(product.name)}">${ICONS.minus}</button>
        <span class="qty-value" aria-live="polite">${fmtNum(qty)}</span>
        <button type="button" class="qty-btn" data-action="inc" data-id="${esc(product.id)}" aria-label="زيادة كمية ${esc(product.name)}"${incDisabled}>${ICONS.plus}</button>
      </div>`;
    } else {
      action = `<button type="button" class="add-btn" data-action="add" data-id="${esc(product.id)}" aria-label="إضافة ${esc(product.name)} إلى السلة">${ICONS.plus}<span>أضف</span></button>`;
    }

    return `<article class="product-card${soldOut ? " is-soldout" : ""}" data-product-id="${esc(product.id)}" data-section-id="${esc(product.section)}" aria-label="${esc(product.name)}${sectionName ? ` — ${esc(sectionName)}` : ""}">
      <div class="product-media tone-${esc(toneName)}">
        ${productArtSVG(product)}
        ${badges ? `<div class="badge-row">${badges}</div>` : ""}
        <span class="product-unit-chip">${esc(product.unit)}</span>
      </div>
      <div class="product-body">
        <h3 class="product-title">${esc(product.name)}</h3>
        <p class="product-desc">${esc(product.desc || "")}</p>
        <div class="product-foot">
          <div class="price-block">
            <span class="price-now">${fmtNum(eff)} <span class="currency">ر.س</span></span>
            ${showDisc ? `<span class="price-old">${fmtNum(product.price)} ر.س</span>` : ""}
          </div>
          ${action}
        </div>
      </div>
    </article>`;
  }

  function menuEmptyHTML(options) {
    const opts = options || {};
    const icon = opts.search ? ICONS.search : sectionIconSVG("bowl");
    return `<div class="menu-empty">
      <span class="menu-empty-icon" aria-hidden="true">${icon}</span>
      <h3>${esc(opts.title || "لا توجد نتائج")}</h3>
      <p>${esc(opts.text || "")}</p>
      ${opts.showReset ? `<button type="button" class="btn btn-primary" data-action="reset-menu-filters">عرض كل الأصناف</button>` : ""}
    </div>`;
  }

  function renderChips(sections) {
    const chips = $("#filterChips");
    if (!chips) return;
    const list = sections || activeSections();
    const sectionIds = new Set(list.map((s) => s.id));
    const allCount = state.data.products.filter((p) => sectionIds.has(p.section)).length;
    let html = `<button type="button" class="chip${state.filter === "all" ? " is-active" : ""}" data-action="filter" data-filter="all" aria-pressed="${state.filter === "all"}">${ICONS.grid}<span>كل الأصناف</span><span class="chip-count">${fmtNum(allCount)}</span></button>`;
    list.forEach((section) => {
      const count = state.data.products.filter((p) => p.section === section.id).length;
      const active = state.filter === section.id;
      html += `<button type="button" class="chip${active ? " is-active" : ""}" data-action="filter" data-filter="${esc(section.id)}" aria-pressed="${active}">${sectionIconSVG(section.icon)}<span>${esc(navLabel(section))}</span><span class="chip-count">${fmtNum(count)}</span></button>`;
    });
    chips.innerHTML = html;
  }

  function productMatchesSearch(product, section, normalizedQuery) {
    if (!normalizedQuery) return true;
    const haystack = [
      product.name,
      product.desc,
      product.unit,
      section ? section.title : ""
    ].map(normAr).join(" ");
    return haystack.includes(normalizedQuery);
  }

  function renderMenuContent() {
    const content = $("#menuContent");
    if (!content) return;
    const sections = activeSections();
    if (state.filter !== "all" && !sections.some((s) => s.id === state.filter)) {
      state.filter = "all";
    }
    const rawSearch = state.search.trim();
    const query = normAr(rawSearch);
    const sectionsToShow = state.filter === "all" ? sections : sections.filter((s) => s.id === state.filter);

    let html = "";
    let totalMatches = 0;

    sectionsToShow.forEach((section) => {
      const items = state.data.products.filter((p) => p.section === section.id && productMatchesSearch(p, section, query));
      if (!items.length) return;
      totalMatches += items.length;
      const sid = esc(section.id);
      html += `<section class="category-block" id="cat-${sid}" aria-labelledby="cat-title-${sid}">
        <div class="category-banner theme-${esc(section.theme)}">
          <span class="category-icon" aria-hidden="true">${sectionIconSVG(section.icon)}</span>
          <div class="category-info">
            <h3 id="cat-title-${sid}">${esc(sectionTitle(section))}</h3>
            <p>${esc(sectionSubtitle(section))}</p>
          </div>
          <div class="category-meta">
            <span class="category-count">${ICONS.bag}<span>${esc(countLabelShort(items.length))}</span></span>
          </div>
        </div>
        <div class="product-grid">${items.map(productCardHTML).join("")}</div>
      </section>`;
    });

    if (!totalMatches) {
      let title = "لا توجد نتائج مطابقة";
      let text = "جرّب كلمة بحث أخرى أو تصفّح جميع الأصناف.";
      let searchEmpty = false;
      if (query) {
        title = "لم نعثر على نتائج لبحثك";
        text = `لا يوجد صنف يطابق «${rawSearch}». جرّب كلمة أخرى أو تصفّح القائمة كاملة.`;
        searchEmpty = true;
      } else if (!sections.length) {
        title = "القائمة قيد التجهيز";
        text = "لم تُضف أصناف ظاهرة إلى القائمة بعد. تابعنا قريباً.";
      } else if (state.filter !== "all") {
        const sec = getSection(state.filter);
        title = "هذا القسم فارغ حالياً";
        text = `لم نضف أصنافاً إلى قسم «${sectionTitle(sec)}» بعد.`;
      }
      html = menuEmptyHTML({
        title,
        text,
        search: searchEmpty,
        showReset: !!(query || state.filter !== "all" || sections.length)
      });
    }

    content.innerHTML = html;
  }

  function updateSearchClear() {
    const clearBtn = $("#clearSearch");
    if (clearBtn) clearBtn.hidden = !state.search;
  }

  function renderMenu() {
    const sections = activeSections();
    renderChips(sections);
    renderMenuContent();
    updateSearchClear();
    scheduleScrollSpy();
  }

  function renderSteps() {
    const section = $("#stepsSection");
    const grid = $("#stepsGrid");
    if (!section || !grid) return;
    section.hidden = !state.data.banners.steps;
    if (!state.data.banners.steps) return;
    grid.innerHTML = STEPS.map((step, index) => `<article class="step-card">
      <span class="step-num" aria-hidden="true">${index + 1}</span>
      <span class="step-icon" aria-hidden="true">${step.icon}</span>
      <h3>${esc(step.title)}</h3>
      <p>${esc(step.text)}</p>
    </article>`).join("");
  }

  function renderCta() {
    const section = $("#ctaSection");
    const banner = $("#ctaBanner");
    if (!section || !banner) return;
    section.hidden = !state.data.banners.cta;
    if (!state.data.banners.cta) return;
    const cta = state.data.ctaBanner;
    const lantern = `<svg viewBox="0 0 120 150" fill="none" aria-hidden="true"><path d="M60 4v20" stroke="#F4D492" stroke-width="3" stroke-linecap="round"/><path d="M40 28c0-8 8-12 20-12s20 4 20 12" stroke="#F4D492" stroke-width="3"/><rect x="34" y="28" width="52" height="10" rx="4" fill="#F4D492"/><path d="M28 42c0-3 3-4 6-4h52c3 0 6 1 6 4l8 50c1 7-4 12-10 12H30c-6 0-11-5-10-12l8-50Z" fill="#F4D492" fill-opacity=".22" stroke="#F4D492" stroke-width="3"/><path d="M44 44v58M76 44v58M40 70h40" stroke="#F4D492" stroke-width="2" opacity=".6"/><rect x="42" y="104" width="36" height="9" rx="3" fill="#F4D492"/><path d="M52 118h16l-3 16H55l-3-16Z" fill="#F4D492" fill-opacity=".7"/></svg>`;
    banner.innerHTML = `<div class="cta-decor" aria-hidden="true">${lantern}</div>
      <div class="cta-content">
        <span class="cta-eyebrow">${ICONS.moon}<span>طلبات العزائم والمناسبات</span></span>
        <h2>${esc(cta.title)}</h2>
        <p>${esc(cta.text)}</p>
      </div>
      <div class="cta-actions">
        <a class="btn btn-whatsapp btn-lg" href="${waLink(bigOrderGreeting())}" target="_blank" rel="noopener">${ICONS.whatsapp}<span>${esc(cta.button)}</span></a>
        <a class="cta-phone" href="tel:${esc(localPhone(state.data.store.whatsapp))}">${ICONS.phone}<span>${esc(localPhone(state.data.store.whatsapp))}</span></a>
      </div>`;
  }

  function renderFooter() {
    const s = state.data.store;
    const local = localPhone(s.whatsapp);
    const name = storeName();
    const tagline = s.tagline || "";

    const footerStoreName = $("#footerStoreName");
    const footerTagline = $("#footerTagline");
    const footerAbout = $("#footerAbout");
    const footerYear = $("#footerYear");
    const footerCopyrightName = $("#footerCopyrightName");
    if (footerStoreName) footerStoreName.textContent = name;
    if (footerTagline) footerTagline.textContent = tagline;
    if (footerAbout) {
      footerAbout.textContent = tagline
        ? `${tagline} — سمبوسة ومعجنات وحشوات وبهارات طازجة تُحضّر بعناية لتزيّن مائدتكم.`
        : "سمبوسة ومعجنات وحشوات وبهارات طازجة تُحضّر بعناية لتزيّن مائدتكم الرمضانية.";
    }
    if (footerYear) footerYear.textContent = String(new Date().getFullYear());
    if (footerCopyrightName) footerCopyrightName.textContent = name;

    const quickLinks = $("#footerQuickLinks");
    if (quickLinks) {
      const links = [
        { id: "home", label: "الرئيسية" },
        { id: "menu", label: "القائمة" }
      ];
      if (state.data.banners.steps) links.push({ id: "stepsSection", label: "خطوات الطلب" });
      links.push({ id: "contact", label: "تواصل معنا" });
      quickLinks.innerHTML = links.map((l) => `<li><a href="#${esc(l.id)}">${esc(l.label)}</a></li>`).join("");
    }

    const categoryLinks = $("#footerCategoryLinks");
    if (categoryLinks) {
      const sections = activeSections();
      categoryLinks.innerHTML = sections.length
        ? sections.map((sec) => `<li><a href="#cat-${esc(sec.id)}" data-goto-cat="${esc(sec.id)}">${esc(sectionTitle(sec))}</a></li>`).join("")
        : '<li><span style="color:rgba(255,255,255,.6);font-size:13px">لا توجد أقسام ظاهرة حالياً</span></li>';
    }

    const phoneLink = $("#footerPhoneLink");
    const phoneText = $("#footerPhoneText");
    const waLinkEl = $("#footerWhatsAppLink");
    if (phoneLink) phoneLink.href = `tel:${local}`;
    if (phoneText) phoneText.textContent = local;
    if (waLinkEl) waLinkEl.href = waLink(greetingMessage());

    const fab = $("#whatsappFab");
    const mobileWa = $("#mobileWhatsAppBtn");
    if (fab) fab.href = waLink(greetingMessage());
    if (mobileWa) mobileWa.href = waLink(greetingMessage());
  }

  function renderStorefront() {
    applyTheme();
    renderHeader();
    renderAnnouncement();
    renderNavigation();
    renderHero();
    renderFeatures();
    renderMenu();
    renderSteps();
    renderCta();
    renderFooter();
    scheduleScrollSpy();
  }

  /* ======================================================================
     السلة والعرض والتنبيهات
     ====================================================================== */
  function toast(message, type = "success") {
    const region = $("#toastRegion");
    if (!region) return;
    while (region.children.length >= 3) region.firstElementChild.remove();
    const el = document.createElement("div");
    el.className = `toast${type === "error" ? " toast-error" : ""}`;
    el.setAttribute("role", type === "error" ? "alert" : "status");
    el.innerHTML = type === "error" ? ICONS.alert : ICONS.check;
    const span = document.createElement("span");
    span.textContent = message;
    el.appendChild(span);
    region.appendChild(el);
    setTimeout(() => {
      el.classList.add("is-out");
      setTimeout(() => el.remove(), 280);
    }, 3200);
  }

  function bumpCartBadge() {
    const badge = $("#cartCount");
    if (!badge) return;
    badge.classList.remove("bump");
    void badge.offsetWidth;
    badge.classList.add("bump");
    setTimeout(() => badge.classList.remove("bump"), 400);
  }

  function cartItemHTML(line) {
    const p = line.product;
    const showStrike = hasVisibleDiscount(p) && line.unit < line.original;
    const max = maxQtyFor(p);
    const incDisabled = Number.isFinite(max) && line.qty >= max ? " disabled" : "";
    return `<div class="cart-item" data-cart-id="${esc(p.id)}">
      <div class="cart-item-media tone-${esc(resolveTone(p))}">${productArtSVG(p)}</div>
      <div class="cart-item-info">
        <p class="cart-item-name">${esc(p.name)}</p>
        <p class="cart-item-meta">${esc(p.unit)} • الكمية ${fmtNum(line.qty)}</p>
        <div class="cart-item-price">
          <strong>${moneyText(line.unit)}</strong>
          ${showStrike ? `<s>${moneyText(line.original)}</s>` : ""}
          <span>• الإجمالي ${moneyText(line.lineTotal)}</span>
        </div>
      </div>
      <div class="cart-item-side">
        <button type="button" class="cart-remove" data-action="remove" data-id="${esc(p.id)}" aria-label="إزالة ${esc(p.name)} من السلة" title="إزالة">${ICONS.trash}</button>
        <div class="qty-stepper qty-stepper-sm" role="group" aria-label="كمية ${esc(p.name)}">
          <button type="button" class="qty-btn" data-action="dec" data-id="${esc(p.id)}" aria-label="تقليل كمية ${esc(p.name)}">${ICONS.minus}</button>
          <span class="qty-value" aria-live="polite">${fmtNum(line.qty)}</span>
          <button type="button" class="qty-btn" data-action="inc" data-id="${esc(p.id)}" aria-label="زيادة كمية ${esc(p.name)}"${incDisabled}>${ICONS.plus}</button>
        </div>
      </div>
    </div>`;
  }

  function cartSummaryHTML(totals) {
    let html = `<div class="summary-row"><span>المجموع الفرعي</span><strong>${moneyText(totals.subtotal)}</strong></div>`;
    if (totals.productDiscount > 0.004) {
      html += `<div class="summary-row summary-discount"><span>خصم المنتجات</span><strong>− ${moneyText(totals.productDiscount)}</strong></div>`;
    }
    if (totals.globalDiscount > 0.004) {
      html += `<div class="summary-row summary-discount"><span>خصم العرض (${fmtNum(totals.globalPercent)}%)</span><strong>− ${moneyText(totals.globalDiscount)}</strong></div>`;
    }
    html += `<div class="summary-row summary-total"><span>الإجمالي النهائي</span><strong>${moneyText(totals.total)}</strong></div>`;

    const notes = [];
    if (totals.productDiscount > 0.004) notes.push("خصومات المنتجات مطبقة");
    if (totals.globalDiscount > 0.004) notes.push(`خصم العرض ${fmtNum(totals.globalPercent)}% مطبق بعد خصومات المنتجات`);
    if (totals.globalEnabled && totals.globalDiscount <= 0.004) notes.push("خصم العرض مفعّل لكن نسبته 0%");
    html += `<div class="summary-note">${esc(notes.length ? `${notes.join(" • ")}.` : "الأسعار نهائية ولا توجد خصومات إضافية حالياً.")}</div>`;
    return html;
  }

  function updateMobileCartBar(totalsArg) {
    const totals = totalsArg || cartTotals();
    const hasItems = totals.count > 0;
    const bar = $("#mobileCartBar");
    if (bar) {
      bar.classList.toggle("is-visible", hasItems);
      bar.tabIndex = hasItems ? 0 : -1;
      bar.setAttribute("aria-hidden", hasItems ? "false" : "true");
    }
    document.body.classList.toggle("has-mobile-cart", hasItems);
    const count = $("#mobileCartCount");
    const meta = $("#mobileCartMeta");
    const total = $("#mobileCartTotal");
    if (count) count.textContent = fmtNum(totals.count);
    if (meta) meta.textContent = hasItems ? countLabelShort(totals.count) : "0 صنف";
    if (total) total.textContent = moneyText(totals.total);
  }

  function updateOrderMethodUI() {
    const selected = document.querySelector('input[name="orderMethod"]:checked');
    const method = selected && selected.value === "delivery" ? "delivery" : "pickup";
    const label = $("#orderNotesLabel");
    const notes = $("#orderNotes");
    if (label) {
      label.textContent = method === "delivery" ? "عنوان التوصيل وملاحظات التوصيل *" : "ملاحظات الاستلام (اختياري)";
    }
    if (notes) {
      notes.placeholder = method === "delivery"
        ? "الحي، الشارع، رقم المنزل، وأي ملاحظات للتوصيل…"
        : "أي ملاحظات إضافية تساعدنا في تجهيز طلبك…";
      if (method === "delivery") notes.setAttribute("aria-required", "true");
      else notes.removeAttribute("aria-required");
    }
  }

  function renderCart() {
    const totals = cartTotals();
    const cartCount = $("#cartCount");
    if (cartCount) cartCount.textContent = fmtNum(totals.count);
    const openBtn = $("#openCartBtn");
    if (openBtn) openBtn.setAttribute("aria-label", totals.count ? `فتح سلة التسوق — ${countLabel(totals.count)}` : "فتح سلة التسوق");
    const headCount = $("#cartHeadCount");
    if (headCount) headCount.textContent = fmtNum(totals.count);

    const emptyEl = $("#cartEmpty");
    const filledEl = $("#cartFilled");
    const itemsEl = $("#cartItems");
    const summaryEl = $("#cartSummary");
    const hasItems = totals.count > 0;
    if (emptyEl) emptyEl.hidden = hasItems;
    if (filledEl) filledEl.hidden = !hasItems;
    if (itemsEl) itemsEl.innerHTML = hasItems ? totals.lines.map(cartItemHTML).join("") : "";
    if (summaryEl) summaryEl.innerHTML = hasItems ? cartSummaryHTML(totals) : "";
    updateMobileCartBar(totals);
    updateOrderMethodUI();
  }

  function afterCartChange(options = {}) {
    saveCart();
    renderCart();
    renderMenu();
    if (options.bump) bumpCartBadge();
    if (options.toast) toast(options.toast, "success");
  }

  function addToCart(id) {
    const p = getProduct(id);
    if (!p) return;
    if (isSoldOut(p)) {
      toast("هذا المنتج غير متوفر حالياً.", "error");
      return;
    }
    const current = cartQty(id);
    const max = maxQtyFor(p);
    if (current >= max) {
      toast(`الكمية المتوفرة ${fmtNum(max)} فقط.`, "error");
      return;
    }
    state.cart[id] = current + 1;
    afterCartChange({ bump: true, toast: `تمت إضافة «${p.name}» إلى السلة.` });
  }

  function changeQty(id, delta) {
    const p = getProduct(id);
    if (!p) {
      delete state.cart[id];
      afterCartChange();
      return;
    }
    const current = cartQty(id);
    let next = current + delta;
    if (delta > 0) {
      if (isSoldOut(p)) {
        delete state.cart[id];
        saveCart();
        renderCart();
        renderMenu();
        toast("نفدت الكمية من هذا المنتج.", "error");
        return;
      }
      const max = maxQtyFor(p);
      if (current >= max) {
        toast(`الكمية المتوفرة ${fmtNum(max)} فقط.`, "error");
        return;
      }
      next = Math.min(max, next);
    }
    if (next <= 0) delete state.cart[id];
    else state.cart[id] = next;
    afterCartChange({ bump: delta > 0 });
  }

  function removeFromCart(id) {
    const p = getProduct(id);
    if (!(id in state.cart)) return;
    delete state.cart[id];
    afterCartChange({ toast: p ? `تمت إزالة «${p.name}» من السلة.` : null });
  }

  function buildOrderMessage(totals, customer) {
    const linesText = totals.lines.map((l, index) => {
      const strike = hasVisibleDiscount(l.product) && l.unit < l.original
        ? ` (بدلاً من ${fmtNum(l.original, 2)} ر.س)`
        : "";
      return `${index + 1}) ${l.product.name}\n    الكمية: ${fmtNum(l.qty)} × ${fmtNum(l.unit, 2)} ر.س = ${fmtNum(l.lineTotal, 2)} ر.س${strike}`;
    }).join("\n");

    const methodLabel = customer.method === "delivery" ? "توصيل" : "استلام من المتجر";
    const parts = [];
    parts.push(`🌙 *طلب جديد من ${storeName()}*`);
    parts.push("━━━━━━━━━━━━━━━━");
    parts.push(`👤 *الاسم:* ${customer.name}`);
    parts.push(`📦 *طريقة الاستلام:* ${methodLabel}`);
    if (customer.notes) {
      parts.push(customer.method === "delivery"
        ? `📍 *العنوان / ملاحظات التوصيل:* ${customer.notes}`
        : `📝 *ملاحظات الاستلام:* ${customer.notes}`);
    }
    parts.push("━━━━━━━━━━━━━━━━");
    parts.push("🛒 *تفاصيل الطلب:*");
    parts.push(linesText);
    parts.push("━━━━━━━━━━━━━━━━");
    parts.push(`المجموع الفرعي: ${fmtNum(totals.subtotal, 2)} ر.س`);
    if (totals.productDiscount > 0.004) parts.push(`خصم المنتجات: -${fmtNum(totals.productDiscount, 2)} ر.س`);
    if (totals.globalDiscount > 0.004) parts.push(`خصم العرض (${fmtNum(totals.globalPercent)}%): -${fmtNum(totals.globalDiscount, 2)} ر.س`);
    parts.push(`*الإجمالي النهائي: ${fmtNum(totals.total, 2)} ر.س*`);
    parts.push("━━━━━━━━━━━━━━━━");
    parts.push("💳 *طريقة الدفع:* الدفع خارجي (تحويل بنكي أو عند الاستلام)");
    parts.push("شكراً لكم 🌙");
    return parts.join("\n");
  }

  function setFieldError(input, errorEl, message) {
    if (errorEl) {
      errorEl.textContent = message || "";
      errorEl.classList.toggle("is-visible", !!message);
    }
    const field = input ? input.closest(".field") : null;
    if (field) field.classList.toggle("has-error", !!message);
    if (input) input.setAttribute("aria-invalid", message ? "true" : "false");
  }

  function handleOrderSubmit(event) {
    event.preventDefault();
    const totals = cartTotals();
    if (!totals.lines.length) {
      toast("سلتك فارغة — أضف بعض الأصناف أولاً.", "error");
      return;
    }
    const nameInput = $("#orderName");
    const notesInput = $("#orderNotes");
    const name = nameInput ? nameInput.value.trim() : "";
    const notes = notesInput ? notesInput.value.trim() : "";
    const selected = document.querySelector('input[name="orderMethod"]:checked');
    const method = selected && selected.value === "delivery" ? "delivery" : "pickup";

    let valid = true;
    let firstInvalid = null;
    if (name.length < 2) {
      setFieldError(nameInput, $("#orderNameError"), "يرجى كتابة الاسم الكامل (حرفان على الأقل).");
      valid = false;
      firstInvalid = firstInvalid || nameInput;
    } else {
      setFieldError(nameInput, $("#orderNameError"), "");
    }
    if (method === "delivery" && notes.length < 5) {
      setFieldError(notesInput, $("#orderNotesError"), "يرجى كتابة عنوان التوصيل أو ملاحظات التوصيل (5 أحرف على الأقل).");
      valid = false;
      firstInvalid = firstInvalid || notesInput;
    } else {
      setFieldError(notesInput, $("#orderNotesError"), "");
    }
    if (!valid) {
      if (firstInvalid) firstInvalid.focus();
      return;
    }

    const message = buildOrderMessage(totals, { name, notes, method });
    const url = waLink(message);
    const win = window.open(url, "_blank");
    if (win) {
      try { win.opener = null; } catch (err) { /* تجاهل */ }
    } else {
      window.location.href = url;
    }
    toast("تم تجهيز طلبك في واتساب — راجع الرسالة ثم اضغط إرسال.");
  }

  function syncBodyScroll() {
    const locked = ui.cartOpen || ui.adminOpen || ui.productModalOpen || ui.confirmOpen;
    document.body.classList.toggle("no-scroll", locked);
  }

  function openCart() {
    if (ui.cartOpen) return;
    lastFocusBeforeCart = document.activeElement;
    ui.cartOpen = true;
    closeMobileNav();
    renderCart();
    const scrollArea = $("#cartScroll");
    if (scrollArea) scrollArea.scrollTop = 0;
    const backdrop = $("#cartBackdrop");
    const drawer = $("#cartDrawer");
    if (backdrop) backdrop.hidden = false;
    if (drawer) {
      drawer.classList.add("is-open");
      drawer.setAttribute("aria-hidden", "false");
    }
    requestAnimationFrame(() => {
      if (backdrop) backdrop.classList.add("is-open");
    });
    syncBodyScroll();
    setTimeout(() => {
      const btn = $("#closeCartBtn");
      if (btn && ui.cartOpen) btn.focus({ preventScroll: true });
    }, 90);
  }

  function closeCart() {
    if (!ui.cartOpen) return;
    ui.cartOpen = false;
    const backdrop = $("#cartBackdrop");
    const drawer = $("#cartDrawer");
    if (drawer) {
      drawer.classList.remove("is-open");
      drawer.setAttribute("aria-hidden", "true");
    }
    if (backdrop) backdrop.classList.remove("is-open");
    syncBodyScroll();
    setTimeout(() => {
      if (!ui.cartOpen && backdrop) backdrop.hidden = true;
    }, 330);
    if (lastFocusBeforeCart && document.contains(lastFocusBeforeCart)) {
      try { lastFocusBeforeCart.focus({ preventScroll: true }); } catch (err) { /* تجاهل */ }
    }
    lastFocusBeforeCart = null;
  }

  function openMobileNav() {
    ui.mobileNavOpen = true;
    const nav = $("#mobileNav");
    const toggle = $("#menuToggle");
    const backdrop = $("#navBackdrop");
    if (nav) {
      nav.classList.add("is-open");
      nav.setAttribute("aria-hidden", "false");
    }
    if (toggle) toggle.setAttribute("aria-expanded", "true");
    if (backdrop) backdrop.hidden = false;
  }

  function closeMobileNav() {
    ui.mobileNavOpen = false;
    const nav = $("#mobileNav");
    const toggle = $("#menuToggle");
    const backdrop = $("#navBackdrop");
    if (nav) {
      nav.classList.remove("is-open");
      nav.setAttribute("aria-hidden", "true");
    }
    if (toggle) toggle.setAttribute("aria-expanded", "false");
    if (backdrop) backdrop.hidden = true;
  }

  function toggleMobileNav() {
    if (ui.mobileNavOpen) closeMobileNav();
    else openMobileNav();
  }

  function prefersReducedMotion() {
    return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  function scrollToTarget(id) {
    const behavior = prefersReducedMotion() ? "auto" : "smooth";
    if (!id || id === "home" || id === "top") {
      window.scrollTo({ top: 0, behavior });
      return;
    }
    const el = document.getElementById(id);
    if (!el || el.hidden) {
      if (id === "menu") window.scrollTo({ top: 0, behavior });
      return;
    }
    const header = $("#siteHeader");
    const toolbar = $("#menuToolbar");
    let offset = (header ? header.offsetHeight : 0) + 14;
    if (id.startsWith("cat-") && toolbar) offset += toolbar.offsetHeight + 12;
    const top = el.getBoundingClientRect().top + window.scrollY - offset;
    window.scrollTo({ top: Math.max(0, top), behavior });
  }

  function updateActiveNav() {
    const header = $("#siteHeader");
    const toolbar = $("#menuToolbar");
    const headerH = header ? header.offsetHeight : 0;
    const scrollY = window.scrollY || window.pageYOffset || 0;
    const docHeight = document.documentElement.scrollHeight;
    let active = "home";

    if (scrollY < 80) {
      active = "home";
    } else if (window.innerHeight + scrollY >= docHeight - 70) {
      active = "contact";
    } else {
      const menu = $("#menu");
      const menuTop = menu ? menu.getBoundingClientRect().top + scrollY : Infinity;
      if (scrollY + headerH + 170 >= menuTop) active = "menu";
      const threshold = headerH + (toolbar ? toolbar.offsetHeight : 0) + 105;
      $$("#menuContent .category-block").forEach((block) => {
        if (block.getBoundingClientRect().top <= threshold) active = block.id;
      });
    }

    $$(".main-nav a, .mobile-nav-links a").forEach((a) => {
      const isActive = a.dataset.navId === active;
      a.classList.toggle("is-active", isActive);
      if (isActive) a.setAttribute("aria-current", "true");
      else a.removeAttribute("aria-current");
    });
  }

  function handleScroll() {
    const header = $("#siteHeader");
    if (header) header.classList.toggle("is-scrolled", (window.scrollY || 0) > 8);
    updateActiveNav();
  }

  function scheduleScrollSpy() {
    if (scrollSpyTicking) return;
    scrollSpyTicking = true;
    requestAnimationFrame(() => {
      scrollSpyTicking = false;
      handleScroll();
    });
  }

  /* ======================================================================
     نافذة التأكيد
     ====================================================================== */
  let confirmResolver = null;
  let confirmPreviousFocus = null;

  function confirmDialog(options = {}) {
    return new Promise((resolve) => {
      const dialog = $("#confirmDialog");
      const backdrop = $("#confirmBackdrop");
      const okBtn = $("#confirmOkBtn");
      const cancelBtn = $("#confirmCancelBtn");
      if (!dialog || !backdrop || !okBtn || !cancelBtn) {
        resolve(window.confirm(options.message || options.title || "تأكيد؟"));
        return;
      }
      confirmResolver = resolve;
      confirmPreviousFocus = document.activeElement;
      const titleEl = $("#confirmTitle");
      const msgEl = $("#confirmMessage");
      if (titleEl) titleEl.textContent = options.title || "تأكيد الإجراء";
      if (msgEl) msgEl.textContent = options.message || "";
      okBtn.textContent = options.confirmText || "تأكيد";
      okBtn.className = `btn ${options.danger === false ? "btn-primary" : "btn-danger"}`;
      cancelBtn.textContent = options.cancelText || "إلغاء";
      backdrop.hidden = false;
      dialog.classList.add("is-open");
      dialog.setAttribute("aria-hidden", "false");
      ui.confirmOpen = true;
      syncBodyScroll();
      requestAnimationFrame(() => backdrop.classList.add("is-open"));
      setTimeout(() => {
        if (ui.confirmOpen) okBtn.focus({ preventScroll: true });
      }, 60);
    });
  }

  function closeConfirm(result) {
    if (!ui.confirmOpen) return;
    ui.confirmOpen = false;
    const dialog = $("#confirmDialog");
    const backdrop = $("#confirmBackdrop");
    if (dialog) {
      dialog.classList.remove("is-open");
      dialog.setAttribute("aria-hidden", "true");
    }
    if (backdrop) {
      backdrop.classList.remove("is-open");
      setTimeout(() => {
        if (!ui.confirmOpen && backdrop) backdrop.hidden = true;
      }, 240);
    }
    syncBodyScroll();
    const resolve = confirmResolver;
    confirmResolver = null;
    const previousFocus = confirmPreviousFocus;
    confirmPreviousFocus = null;
    if (previousFocus && document.contains(previousFocus) && previousFocus.getClientRects().length) {
      try { previousFocus.focus({ preventScroll: true }); } catch (err) { /* تجاهل */ }
    }
    if (resolve) resolve(!!result);
  }

  /* ======================================================================
     لوحة التحكم — عام
     ====================================================================== */
  const COLOR_FIELDS = [
    { key: "primary", picker: "#admColorPrimary", hex: "#admColorPrimaryHex" },
    { key: "secondary", picker: "#admColorSecondary", hex: "#admColorSecondaryHex" },
    { key: "accent", picker: "#admColorAccent", hex: "#admColorAccentHex" },
    { key: "cream", picker: "#admColorCream", hex: "#admColorCreamHex" }
  ];

  const ART_LABELS = {
    auto: "تلقائي",
    sambusa: "سمبوسة",
    fingers: "أصابع جبن",
    puff: "بف",
    mutabbaq: "مطبق",
    kashna: "كشنة / طبق",
    filling: "حشوة / علبة",
    potato: "كرات بطاطس",
    spices: "بهارات",
    dessert: "حلويات",
    generic: "طبق عام"
  };

  function sectionCountLabel(n) {
    const num = Math.max(0, Math.floor(toNumber(n, 0)));
    if (num === 1) return "قسم واحد";
    if (num === 2) return "قسمان";
    if (num <= 10) return `${num} أقسام`;
    return `${num} قسماً`;
  }

  function productCountLabel(n) {
    const num = Math.max(0, Math.floor(toNumber(n, 0)));
    if (num === 0) return "لا منتجات";
    if (num === 1) return "منتج واحد";
    if (num === 2) return "منتجان";
    if (num <= 10) return `${num} منتجات`;
    return `${num} منتجاً`;
  }

  function syncAdminColorControls() {
    COLOR_FIELDS.forEach((field) => {
      const hex = normalizeHex(state.data.colors[field.key]) || DEFAULT_COLORS[field.key];
      const picker = $(field.picker);
      const text = $(field.hex);
      if (picker) picker.value = hex;
      if (text) {
        text.value = hex;
        text.classList.remove("is-invalid");
      }
    });
  }

  function syncAdminIdentityForm() {
    const d = state.data;
    const setVal = (selector, value) => {
      const el = $(selector);
      if (el) el.value = value == null ? "" : String(value);
    };
    const setCheck = (selector, value) => {
      const el = $(selector);
      if (el) el.checked = !!value;
    };

    setVal("#admStoreName", d.store.name);
    setVal("#admTagline", d.store.tagline);
    setVal("#admRamadan", d.store.ramadanWord);
    setVal("#admWhatsapp", d.store.whatsapp);
    setVal("#admHeroTitle", d.hero.title);
    setVal("#admHeroSub", d.hero.subtitle);
    setVal("#admHeroKicker", d.hero.kicker);
    setVal("#admHeroPrimaryCta", d.hero.primaryCta);
    setVal("#admHeroSecondaryCta", d.hero.secondaryCta);

    const logoPath = $("#admLogoPath");
    if (logoPath) {
      if (String(d.store.logo || "").startsWith("data:")) {
        logoPath.value = "";
        logoPath.placeholder = "صورة مرفوعة من الجهاز — اكتب مساراً لاستبدالها";
      } else {
        logoPath.value = d.store.logo;
        logoPath.placeholder = DEFAULT_LOGO;
      }
    }
    setLogoImage($("#admLogoPreview"), d.store.logo);
    syncAdminColorControls();

    setCheck("#admAnnVisible", d.announcement.visible);
    setVal("#admAnnText", d.announcement.text);
    setCheck("#admBannerHero", d.banners.hero);
    setCheck("#admBannerFeatures", d.banners.features);
    setCheck("#admBannerSteps", d.banners.steps);
    setCheck("#admBannerCta", d.banners.cta);
    setCheck("#admBannerDecor", d.banners.decor);

    setCheck("#admGlobalEnabled", d.globalDiscount.enabled);
    setVal("#admGlobalPercent", d.globalDiscount.percent);
  }

  function commitData(options = {}) {
    saveData();
    if (options.cart) sanitizeCart(true);
    renderStorefront();
    renderCart();
    if (options.sections) renderAdminSections();
    if (options.filterOptions) renderAdminProductFilterOptions();
    if (options.products) renderAdminProducts();
    if (options.offers) renderAdminOffers();
    if (options.publishMeta) updatePublishMeta();
    if (options.identity) syncAdminIdentityForm();
  }

  function openAdmin(tab) {
    if (ui.adminOpen) {
      if (tab) switchAdminTab(tab);
      return;
    }
    lastFocusBeforeAdmin = document.activeElement;
    closeMobileNav();
    closeCart();
    ui.adminOpen = true;
    syncAdminIdentityForm();
    renderAdminAll();
    const panel = $("#adminPanel");
    if (panel) {
      panel.classList.add("is-open");
      panel.setAttribute("aria-hidden", "false");
    }
    switchAdminTab(tab || ui.adminTab || "identity");
    syncBodyScroll();
    setTimeout(() => {
      const btn = $("#closeAdminBtn");
      if (btn && ui.adminOpen) btn.focus({ preventScroll: true });
    }, 80);
  }

  function closeAdmin() {
    if (!ui.adminOpen) return;
    ui.adminOpen = false;
    const panel = $("#adminPanel");
    if (panel) {
      panel.classList.remove("is-open");
      panel.setAttribute("aria-hidden", "true");
    }
    syncBodyScroll();
    if (lastFocusBeforeAdmin && document.contains(lastFocusBeforeAdmin)) {
      try { lastFocusBeforeAdmin.focus({ preventScroll: true }); } catch (err) { /* تجاهل */ }
    }
    lastFocusBeforeAdmin = null;
  }

  function switchAdminTab(tab) {
    const allowed = ["identity", "sections", "products", "offers", "backup"];
    const target = allowed.includes(tab) ? tab : "identity";
    ui.adminTab = target;
    $$("[data-admin-tab]").forEach((btn) => btn.classList.toggle("is-active", btn.dataset.adminTab === target));
    $$("[data-admin-panel]").forEach((panel) => panel.classList.toggle("is-active", panel.dataset.adminPanel === target));
    if (target === "sections") renderAdminSections();
    else if (target === "products") {
      renderAdminProductFilterOptions();
      renderAdminProducts();
    } else if (target === "offers") renderAdminOffers();
    else if (target === "backup") updatePublishMeta();
    const main = $(".admin-main");
    if (main) main.scrollTop = 0;
  }

  function renderAdminAll() {
    renderAdminSections();
    renderAdminProductFilterOptions();
    renderAdminProducts();
    renderAdminOffers();
    updatePublishMeta();
  }

  /* ======================================================================
     لوحة التحكم — الهوية والواجهة
     ====================================================================== */
  function readFileAsText(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("تعذّر قراءة الملف."));
      reader.readAsText(file, "utf-8");
    });
  }

  function readFileAsDataURL(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ""));
      reader.onerror = () => reject(new Error("تعذّر قراءة الملف."));
      reader.readAsDataURL(file);
    });
  }

  function compressLogoImage(file, maxDim = 640) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const img = new Image();
        img.onload = () => {
          try {
            const width = img.naturalWidth || img.width;
            const height = img.naturalHeight || img.height;
            if (!width || !height) {
              reject(new Error("الملف المختار ليس صورة صالحة."));
              return;
            }
            const scale = Math.min(1, maxDim / Math.max(width, height));
            const w = Math.max(1, Math.round(width * scale));
            const h = Math.max(1, Math.round(height * scale));
            const canvas = document.createElement("canvas");
            canvas.width = w;
            canvas.height = h;
            const ctx = canvas.getContext("2d");
            if (!ctx) {
              reject(new Error("تعذّر تجهيز الصورة."));
              return;
            }
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, 0, w, h);
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL("image/jpeg", 0.9));
          } catch (err) {
            reject(new Error("تعذّر معالجة الصورة."));
          }
        };
        img.onerror = () => reject(new Error("الملف المختار ليس صورة صالحة."));
        img.src = String(reader.result || "");
      };
      reader.onerror = () => reject(new Error("تعذّر قراءة الملف."));
      reader.readAsDataURL(file);
    });
  }

  async function handleLogoUpload(file) {
    if (!file) return;
    if (!file.type || !file.type.startsWith("image/")) {
      toast("يرجى اختيار ملف صورة (PNG أو JPG أو WebP أو SVG).", "error");
      return;
    }
    if (file.size > MAX_LOGO_FILE_BYTES) {
      toast("حجم الصورة كبير — الحد الأقصى 5 ميجابايت.", "error");
      return;
    }
    try {
      let dataUrl;
      if (file.type === "image/svg+xml") {
        if (file.size > 300 * 1024) {
          toast("ملف SVG كبير جداً — استخدم ملفاً أصغر من 300 كيلوبايت.", "error");
          return;
        }
        dataUrl = await readFileAsDataURL(file);
      } else {
        dataUrl = await compressLogoImage(file, 640);
      }
      const previous = state.data.store.logo;
      state.data.store.logo = dataUrl;
      if (!saveData()) {
        state.data.store.logo = previous;
        return;
      }
      syncAdminIdentityForm();
      renderStorefront();
      renderCart();
      toast("تم رفع الشعار وحفظه في هذا المتصفح.");
    } catch (err) {
      toast(err && err.message ? err.message : "تعذّر رفع الصورة.", "error");
    }
  }

  function bindIdentityAdmin() {
    const bindText = (selector, apply, after) => {
      const el = $(selector);
      if (!el) return;
      el.addEventListener("input", () => {
        apply(el.value);
        commitData();
        if (after) after("input");
      });
      el.addEventListener("blur", () => {
        if (after) after("blur");
      });
    };

    const fallbackHero = getDefaultData().hero || {};

    bindText("#admStoreName", (v) => { state.data.store.name = v; }, (evt) => {
      const el = $("#admStoreName");
      if (evt === "blur") {
        if (!el.value.trim()) el.value = DEFAULT_STORE_NAME;
        state.data.store.name = el.value.trim() || DEFAULT_STORE_NAME;
        commitData();
      }
    });

    bindText("#admTagline", (v) => { state.data.store.tagline = v; }, (evt) => {
      const el = $("#admTagline");
      if (evt === "blur") {
        el.value = el.value.trim();
        state.data.store.tagline = el.value;
        commitData();
      }
    });

    bindText("#admRamadan", (v) => { state.data.store.ramadanWord = v; }, (evt) => {
      const el = $("#admRamadan");
      if (evt === "blur") {
        if (!el.value.trim()) el.value = "رمضان";
        state.data.store.ramadanWord = el.value.trim() || "رمضان";
        commitData();
      }
    });

    bindText("#admWhatsapp", (v) => { state.data.store.whatsapp = v; }, (evt) => {
      const el = $("#admWhatsapp");
      if (evt === "blur") {
        if (!el.value.trim()) el.value = DEFAULT_WHATSAPP;
        state.data.store.whatsapp = el.value.trim() || DEFAULT_WHATSAPP;
        commitData();
      }
    });

    bindText("#admHeroTitle", (v) => { state.data.hero.title = v; }, (evt) => {
      const el = $("#admHeroTitle");
      if (evt === "blur") {
        if (!el.value.trim()) el.value = fallbackHero.title || "";
        state.data.hero.title = el.value.trim() || fallbackHero.title || "";
        commitData();
      }
    });

    bindText("#admHeroSub", (v) => { state.data.hero.subtitle = v; }, (evt) => {
      const el = $("#admHeroSub");
      if (evt === "blur") {
        el.value = el.value.trim();
        state.data.hero.subtitle = el.value;
        commitData();
      }
    });

    bindText("#admHeroKicker", (v) => { state.data.hero.kicker = v; }, null);

    bindText("#admHeroPrimaryCta", (v) => { state.data.hero.primaryCta = v; }, (evt) => {
      const el = $("#admHeroPrimaryCta");
      if (evt === "blur") {
        if (!el.value.trim()) el.value = fallbackHero.primaryCta || "تسوّق الآن";
        state.data.hero.primaryCta = el.value.trim() || "تسوّق الآن";
        commitData();
      }
    });

    bindText("#admHeroSecondaryCta", (v) => { state.data.hero.secondaryCta = v; }, (evt) => {
      const el = $("#admHeroSecondaryCta");
      if (evt === "blur") {
        if (!el.value.trim()) el.value = fallbackHero.secondaryCta || "اطلب عبر واتساب";
        state.data.hero.secondaryCta = el.value.trim() || "اطلب عبر واتساب";
        commitData();
      }
    });

    bindText("#admLogoPath", (v) => {
      state.data.store.logo = v.trim() || DEFAULT_LOGO;
      setLogoImage($("#admLogoPreview"), state.data.store.logo);
    }, (evt) => {
      const el = $("#admLogoPath");
      if (evt === "blur") {
        if (String(state.data.store.logo || "").startsWith("data:")) return;
        state.data.store.logo = el.value.trim() || DEFAULT_LOGO;
        el.value = state.data.store.logo;
        el.placeholder = DEFAULT_LOGO;
        commitData();
      }
    });

    const uploadBtn = $("#admLogoUploadBtn");
    const logoFile = $("#admLogoFile");
    if (uploadBtn && logoFile) {
      uploadBtn.addEventListener("click", () => {
        logoFile.value = "";
        logoFile.click();
      });
      logoFile.addEventListener("change", async () => {
        const file = logoFile.files && logoFile.files[0];
        if (!file) return;
        await handleLogoUpload(file);
        logoFile.value = "";
      });
    }

    const resetLogoBtn = $("#admLogoResetBtn");
    if (resetLogoBtn) {
      resetLogoBtn.addEventListener("click", () => {
        state.data.store.logo = DEFAULT_LOGO;
        const pathInput = $("#admLogoPath");
        if (pathInput) {
          pathInput.value = DEFAULT_LOGO;
          pathInput.placeholder = DEFAULT_LOGO;
        }
        setLogoImage($("#admLogoPreview"), DEFAULT_LOGO);
        commitData();
        toast("تمت استعادة الشعار الافتراضي.");
      });
    }

    COLOR_FIELDS.forEach((field) => {
      const picker = $(field.picker);
      const hexInput = $(field.hex);
      if (!picker || !hexInput) return;

      picker.addEventListener("input", () => {
        const val = normalizeHex(picker.value);
        if (!val) return;
        state.data.colors[field.key] = val;
        hexInput.value = val;
        hexInput.classList.remove("is-invalid");
        commitData();
      });

      hexInput.addEventListener("input", () => {
        const raw = hexInput.value.trim();
        const val = normalizeHex(raw.startsWith("#") ? raw : `#${raw}`);
        if (val) {
          state.data.colors[field.key] = val;
          picker.value = val;
          hexInput.classList.remove("is-invalid");
          commitData();
        } else {
          hexInput.classList.add("is-invalid");
        }
      });

      hexInput.addEventListener("blur", () => {
        const raw = hexInput.value.trim();
        const val = normalizeHex(raw.startsWith("#") ? raw : `#${raw}`);
        if (val) state.data.colors[field.key] = val;
        const current = normalizeHex(state.data.colors[field.key]) || DEFAULT_COLORS[field.key];
        state.data.colors[field.key] = current;
        hexInput.value = current;
        hexInput.classList.remove("is-invalid");
        picker.value = current;
        commitData();
      });
    });

    const resetColorsBtn = $("#admColorsReset");
    if (resetColorsBtn) {
      resetColorsBtn.addEventListener("click", () => {
        state.data.colors = deepClone(DEFAULT_COLORS);
        syncAdminColorControls();
        commitData();
        toast("تمت استعادة الألوان الافتراضية.");
      });
    }
  }

  /* ======================================================================
     لوحة التحكم — الأقسام والبنرات
     ====================================================================== */
  function renderAdminSections() {
    const list = $("#adminSectionsList");
    const countEl = $("#admSectionsCount");
    if (countEl) countEl.textContent = sectionCountLabel(state.data.sections.length);
    if (!list) return;
    list.innerHTML = state.data.sections.map((section, index) => {
      const productCount = state.data.products.filter((p) => p.section === section.id).length;
      const upDisabled = index === 0 ? " disabled" : "";
      const downDisabled = index === state.data.sections.length - 1 ? " disabled" : "";
      return `<div class="admin-section-row${section.visible ? "" : " is-hidden-section"}" data-section-id="${esc(section.id)}">
        <span class="admin-section-icon" aria-hidden="true">${sectionIconSVG(section.icon)}</span>
        <div class="admin-section-fields">
          <input type="text" data-section-field="title" value="${esc(section.title)}" maxlength="50" placeholder="اسم القسم" aria-label="اسم القسم">
          <input type="text" class="sub" data-section-field="subtitle" value="${esc(section.subtitle)}" maxlength="110" placeholder="وصف مختصر للقسم" aria-label="وصف القسم">
        </div>
        <div class="admin-section-actions">
          <span class="pill" title="عدد المنتجات في القسم">${esc(productCountLabel(productCount))}</span>
          <button type="button" class="mini-btn" data-action="move-section" data-dir="up" data-id="${esc(section.id)}" title="تحريك للأعلى" aria-label="تحريك القسم للأعلى"${upDisabled}>${ICONS.arrowUp}</button>
          <button type="button" class="mini-btn" data-action="move-section" data-dir="down" data-id="${esc(section.id)}" title="تحريك للأسفل" aria-label="تحريك القسم للأسفل"${downDisabled}>${ICONS.arrowDown}</button>
          <label class="switch" title="إظهار / إخفاء القسم"><input type="checkbox" data-section-toggle="${esc(section.id)}"${section.visible ? " checked" : ""} aria-label="إظهار قسم ${esc(section.title)}"><span class="switch-slider"></span></label>
          <button type="button" class="mini-btn mini-btn-danger" data-action="delete-section" data-id="${esc(section.id)}" title="حذف القسم" aria-label="حذف القسم"${state.data.sections.length <= 1 ? " disabled" : ""}>${ICONS.trash}</button>
        </div>
      </div>`;
    }).join("");
  }

  function moveSection(id, dir) {
    const idx = state.data.sections.findIndex((s) => s.id === id);
    if (idx < 0) return;
    const swap = dir === "up" ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= state.data.sections.length) return;
    const arr = state.data.sections;
    const temp = arr[idx];
    arr[idx] = arr[swap];
    arr[swap] = temp;
    commitData({ sections: true, filterOptions: true, products: true });
  }

  async function deleteSection(id) {
    if (state.data.sections.length <= 1) {
      toast("لا يمكن حذف القسم الوحيد — يجب أن يبقى قسم واحد على الأقل.", "error");
      return;
    }
    const section = getSection(id);
    if (!section) return;
    const others = state.data.sections.filter((s) => s.id !== id);
    const target = others[0];
    const affected = state.data.products.filter((p) => p.section === id);
    const message = affected.length
      ? `سيتم حذف قسم «${sectionTitle(section)}» ونقل ${productCountLabel(affected.length)} إلى قسم «${sectionTitle(target)}». هل تريد المتابعة؟`
      : `سيتم حذف قسم «${sectionTitle(section)}». هل تريد المتابعة؟`;
    const ok = await confirmDialog({
      title: "حذف القسم",
      message,
      confirmText: "حذف القسم",
      cancelText: "إلغاء",
      danger: true
    });
    if (!ok) return;
    state.data.sections = others;
    affected.forEach((p) => { p.section = target.id; });
    if (state.filter === id) state.filter = "all";
    if (state.productSectionFilter === id) state.productSectionFilter = "all";
    commitData({ cart: true, sections: true, filterOptions: true, products: true, offers: true });
    toast(`تم حذف قسم «${sectionTitle(section)}»${affected.length ? ` ونقل ${productCountLabel(affected.length)} إلى قسم «${sectionTitle(target)}»` : ""}.`);
  }

  function bindSectionsAdmin() {
    const list = $("#adminSectionsList");
    if (list) {
      list.addEventListener("input", (event) => {
        const input = event.target.closest("[data-section-field]");
        if (!input) return;
        const row = input.closest("[data-section-id]");
        if (!row) return;
        const section = getSection(row.dataset.sectionId);
        if (!section) return;
        const field = input.dataset.sectionField;
        if (field !== "title" && field !== "subtitle") return;
        section[field] = input.value;
        commitData({ filterOptions: true, products: true });
      });

      list.addEventListener("change", (event) => {
        const toggle = event.target.closest("[data-section-toggle]");
        if (!toggle) return;
        const section = getSection(toggle.dataset.sectionToggle);
        if (!section) return;
        section.visible = toggle.checked;
        commitData({ cart: true, sections: true, filterOptions: true, products: true, offers: true });
        toast(section.visible ? `تم إظهار قسم «${sectionTitle(section)}».` : `تم إخفاء قسم «${sectionTitle(section)}».`);
      });
    }

    const addBtn = $("#addSectionBtn");
    if (addBtn) {
      addBtn.addEventListener("click", () => {
        const titleInput = $("#newSectionTitle");
        const subtitleInput = $("#newSectionSubtitle");
        const themeSelect = $("#newSectionTheme");
        const iconSelect = $("#newSectionIcon");
        const title = titleInput ? titleInput.value.trim() : "";
        if (title.length < 2) {
          toast("يرجى إدخال اسم القسم (حرفان على الأقل).", "error");
          if (titleInput) titleInput.focus();
          return;
        }
        const used = new Set(state.data.sections.map((s) => s.id));
        const id = uniqueId(`sec_${Date.now().toString(36)}`, used);
        state.data.sections.push({
          id,
          title,
          subtitle: subtitleInput ? subtitleInput.value.trim() : "",
          icon: iconSelect && SECTION_ICON_KEYS.includes(iconSelect.value) ? iconSelect.value : "bowl",
          theme: themeSelect && SECTION_THEMES.includes(themeSelect.value) ? themeSelect.value : "purple",
          visible: true
        });
        if (titleInput) titleInput.value = "";
        if (subtitleInput) subtitleInput.value = "";
        commitData({ sections: true, filterOptions: true, products: true });
        toast(`تمت إضافة قسم «${title}». أضف منتجات إليه من تبويب المنتجات.`);
      });
    }

    const toggleBindings = [
      ["#admAnnVisible", (v) => { state.data.announcement.visible = v; }],
      ["#admBannerHero", (v) => { state.data.banners.hero = v; }],
      ["#admBannerFeatures", (v) => { state.data.banners.features = v; }],
      ["#admBannerSteps", (v) => { state.data.banners.steps = v; }],
      ["#admBannerCta", (v) => { state.data.banners.cta = v; }],
      ["#admBannerDecor", (v) => { state.data.banners.decor = v; }]
    ];
    toggleBindings.forEach(([selector, apply]) => {
      const el = $(selector);
      if (!el) return;
      el.addEventListener("change", () => {
        apply(el.checked);
        commitData();
      });
    });

    const annText = $("#admAnnText");
    if (annText) {
      annText.addEventListener("input", () => {
        state.data.announcement.text = annText.value;
        commitData();
      });
      annText.addEventListener("blur", () => {
        annText.value = annText.value.trim();
        state.data.announcement.text = annText.value;
        commitData();
      });
    }
  }

  /* ======================================================================
     لوحة التحكم — المنتجات
     ====================================================================== */
  function renderAdminProductFilterOptions() {
    const select = $("#admProductSectionFilter");
    if (!select) return;
    const current = state.productSectionFilter;
    const exists = current === "all" || state.data.sections.some((s) => s.id === current);
    if (!exists) state.productSectionFilter = "all";
    const allLabel = `كل الأقسام (${productCountLabel(state.data.products.length)})`;
    select.innerHTML = `<option value="all">${esc(allLabel)}</option>` + state.data.sections.map((section) => {
      const count = state.data.products.filter((p) => p.section === section.id).length;
      return `<option value="${esc(section.id)}">${esc(sectionTitle(section))} (${esc(productCountLabel(count))})</option>`;
    }).join("");
    select.value = state.productSectionFilter;
  }

  function adminProductRowHTML(product) {
    const section = getSection(product.section);
    const eff = effectivePrice(product);
    const soldOut = isSoldOut(product);
    const activeDisc = hasActiveDiscount(product);

    let badges = "";
    if (soldOut) {
      badges += '<span class="status-badge status-off">نفدت الكمية</span>';
    } else if (product.stock !== null && product.stock <= 5) {
      badges += `<span class="status-badge status-low">بقي ${fmtNum(product.stock)} فقط</span>`;
    }
    if (activeDisc) {
      badges += `<span class="status-badge status-discount">${esc(discountBadgeText(product))}</span>`;
    }

    const meta = [
      `<span>${esc(section ? sectionTitle(section) : "بدون قسم")}</span>`,
      `<span>${esc(product.unit)}</span>`
    ];
    if (product.stock !== null) meta.push(`<span>المخزون: ${fmtNum(product.stock)}</span>`);
    if (product.art && product.art !== "auto") meta.push(`<span>الرسم: ${esc(ART_LABELS[product.art] || product.art)}</span>`);

    return `<div class="admin-product-row" data-product-id="${esc(product.id)}">
      <div class="admin-product-thumb tone-${esc(resolveTone(product))}">${productArtSVG(product)}</div>
      <div class="admin-product-main">
        <div class="admin-product-name"><strong>${esc(product.name)}</strong>${badges}</div>
        <p class="admin-product-meta">${meta.join("")}</p>
      </div>
      <div class="admin-product-price">
        <strong>${priceText(eff)}</strong>
        ${activeDisc ? `<s>${priceText(product.price)}</s>` : ""}
      </div>
      <div class="admin-product-actions">
        <button type="button" class="mini-btn" data-action="edit-product" data-id="${esc(product.id)}" title="تعديل المنتج" aria-label="تعديل ${esc(product.name)}">${ICONS.edit}</button>
        <button type="button" class="mini-btn" data-action="duplicate-product" data-id="${esc(product.id)}" title="نسخ المنتج" aria-label="نسخ ${esc(product.name)}">${ICONS.copy}</button>
        <button type="button" class="mini-btn mini-btn-danger" data-action="delete-product" data-id="${esc(product.id)}" title="حذف المنتج" aria-label="حذف ${esc(product.name)}">${ICONS.trash}</button>
      </div>
    </div>`;
  }

  function renderAdminProducts() {
    const list = $("#adminProductsList");
    const countEl = $("#admProductsCount");
    const navCount = $("#adminNavProductCount");
    if (navCount) navCount.textContent = fmtNum(state.data.products.length);
    if (!list) return;

    const sectionId = state.productSectionFilter;
    const query = normAr(state.productQuery);
    const filtered = state.data.products.filter((p) => {
      if (sectionId !== "all" && p.section !== sectionId) return false;
      if (!query) return true;
      const section = getSection(p.section);
      const haystack = [p.name, p.desc, p.unit, section ? section.title : ""].map(normAr).join(" ");
      return haystack.includes(query);
    });

    if (countEl) countEl.textContent = `عرض ${fmtNum(filtered.length)} من ${fmtNum(state.data.products.length)}`;

    if (!filtered.length) {
      list.innerHTML = `<div class="admin-empty">${state.data.products.length ? "لا توجد منتجات مطابقة للبحث أو التصفية الحالية." : "لم تُضف أي منتجات بعد. اضغط «إضافة منتج جديد» للبدء."}</div>`;
      return;
    }
    list.innerHTML = filtered.map(adminProductRowHTML).join("");
  }

  function clearProductErrors() {
    const pairs = [
      ["#pfName", "#pfNameError"],
      ["#pfSection", "#pfSectionError"],
      ["#pfUnit", "#pfUnitError"],
      ["#pfPrice", "#pfPriceError"],
      ["#pfDiscountValue", "#pfDiscountError"]
    ];
    pairs.forEach(([inputSel, errorSel]) => setFieldError($(inputSel), $(errorSel), ""));
    const stock = $("#pfStock");
    if (stock) {
      stock.removeAttribute("aria-invalid");
      const field = stock.closest(".field");
      if (field) field.classList.remove("has-error");
    }
  }

  function updateProductDiscountUI() {
    const enabledEl = $("#pfDiscountEnabled");
    const typeEl = $("#pfDiscountType");
    const priceEl = $("#pfPrice");
    const valueEl = $("#pfDiscountValue");
    const showEl = $("#pfDiscountShow");
    const fields = $("#pfDiscountFields");
    const label = $("#pfDiscountValueLabel");
    const preview = $("#pfDiscountPreview");
    if (!enabledEl || !typeEl || !priceEl || !valueEl || !fields || !preview) return;

    const enabled = !!enabledEl.checked;
    const type = typeEl.value === "amount" ? "amount" : "percent";
    fields.classList.toggle("is-off", !enabled);
    if (label) label.textContent = type === "amount" ? "قيمة الخصم (ر.س)" : "قيمة الخصم (%)";

    if (!enabled) {
      preview.innerHTML = "الخصم الخاص بهذا المنتج غير مفعّل — سيُعرض المنتج بسعره الأصلي.";
      return;
    }
    const priceRaw = priceEl.value.trim();
    const price = priceRaw === "" ? NaN : toNumber(priceRaw, NaN);
    const valueRaw = valueEl.value.trim();
    const value = valueRaw === "" ? NaN : toNumber(valueRaw, NaN);

    if (!Number.isFinite(price) || price <= 0) {
      preview.innerHTML = "أدخل سعر المنتج أولاً لمعاينة السعر بعد الخصم.";
      return;
    }
    if (!Number.isFinite(value) || value <= 0) {
      preview.innerHTML = "أدخل قيمة خصم أكبر من صفر لمعاينة السعر النهائي.";
      return;
    }
    if (type === "percent" && value >= 100) {
      preview.innerHTML = "نسبة الخصم يجب أن تكون أقل من 100%.";
      return;
    }
    if (type === "amount" && value >= price) {
      preview.innerHTML = "قيمة الخصم يجب أن تكون أقل من سعر المنتج.";
      return;
    }
    const eff = type === "percent"
      ? round2(Math.max(0, price - price * value / 100))
      : round2(Math.max(0, price - value));
    const show = showEl ? !!showEl.checked : true;
    preview.innerHTML = `السعر بعد الخصم: <strong>${fmtNum(eff)} ر.س</strong> بدلاً من ${fmtNum(price)} ر.س — ${show ? "سيظهر الخصم على كرت المنتج (شارة وسعر قديم مشطوب)." : "لن تظهر شارة الخصم ولا السعر القديم على الكرت (يبقى السعر المخفض ظاهراً)، ويُطبّق الخصم في السلة ورسالة الطلب."}`;
  }

  function openProductModal(id) {
    const isEdit = !!id;
    const product = isEdit ? getProduct(id) : null;
    if (isEdit && !product) {
      toast("المنتج غير موجود.", "error");
      return;
    }
    if (!state.data.sections.length) {
      toast("أضف قسماً أولاً قبل إضافة المنتجات.", "error");
      return;
    }
    ui.editingProductId = isEdit ? product.id : null;
    ui.productModalDirty = false;

    const titleEl = $("#productModalTitle");
    if (titleEl) titleEl.textContent = isEdit ? "تعديل المنتج" : "إضافة منتج جديد";
    const idInput = $("#pfId");
    if (idInput) idInput.value = isEdit ? product.id : "";
    const nameInput = $("#pfName");
    if (nameInput) nameInput.value = isEdit ? product.name : "";
    const unitInput = $("#pfUnit");
    if (unitInput) unitInput.value = isEdit ? product.unit : "الحبة";
    const priceInput = $("#pfPrice");
    if (priceInput) priceInput.value = isEdit ? String(product.price) : "";
    const artSelect = $("#pfArt");
    if (artSelect) artSelect.value = isEdit && ART_TYPES.includes(product.art) ? product.art : "auto";
    const descInput = $("#pfDesc");
    if (descInput) descInput.value = isEdit ? product.desc : "";
    const availableSelect = $("#pfAvailable");
    if (availableSelect) availableSelect.value = isEdit ? (product.available ? "true" : "false") : "true";
    const stockInput = $("#pfStock");
    if (stockInput) stockInput.value = isEdit && product.stock !== null ? String(product.stock) : "";

    const sectionSelect = $("#pfSection");
    if (sectionSelect) {
      sectionSelect.innerHTML = state.data.sections.map((s) => `<option value="${esc(s.id)}">${esc(sectionTitle(s))}${s.visible ? "" : " (مخفي)"}</option>`).join("");
      const preferred = state.productSectionFilter !== "all" && getSection(state.productSectionFilter)
        ? state.productSectionFilter
        : state.data.sections[0].id;
      sectionSelect.value = isEdit ? product.section : preferred;
    }

    const d = isEdit && product.discount ? product.discount : { enabled: false, type: "percent", value: 0, showOnCard: true };
    const discEnabled = $("#pfDiscountEnabled");
    if (discEnabled) discEnabled.checked = !!d.enabled;
    const discType = $("#pfDiscountType");
    if (discType) discType.value = d.type === "amount" ? "amount" : "percent";
    const discValue = $("#pfDiscountValue");
    if (discValue) discValue.value = d.value ? String(d.value) : "";
    const discShow = $("#pfDiscountShow");
    if (discShow) discShow.checked = d.showOnCard !== false;

    clearProductErrors();
    updateProductDiscountUI();

    const backdrop = $("#productModalBackdrop");
    const modal = $("#productModal");
    if (backdrop) backdrop.hidden = false;
    if (modal) {
      modal.classList.add("is-open");
      modal.setAttribute("aria-hidden", "false");
    }
    ui.productModalOpen = true;
    syncBodyScroll();
    requestAnimationFrame(() => {
      if (backdrop) backdrop.classList.add("is-open");
    });
    setTimeout(() => {
      const target = $("#pfName");
      if (target && ui.productModalOpen) target.focus({ preventScroll: true });
    }, 90);
  }

  async function closeProductModal(force = false) {
    if (!ui.productModalOpen) return;
    if (!force && ui.productModalDirty) {
      const ok = await confirmDialog({
        title: "إغلاق دون حفظ؟",
        message: "لديك تغييرات غير محفوظة في نموذج المنتج. هل تريد إغلاق النافذة دون حفظها؟",
        confirmText: "إغلاق دون حفظ",
        cancelText: "متابعة التعديل",
        danger: true
      });
      if (!ok) return;
    }
    ui.productModalOpen = false;
    const backdrop = $("#productModalBackdrop");
    const modal = $("#productModal");
    if (modal) {
      modal.classList.remove("is-open");
      modal.setAttribute("aria-hidden", "true");
    }
    if (backdrop) {
      backdrop.classList.remove("is-open");
      setTimeout(() => {
        if (!ui.productModalOpen && backdrop) backdrop.hidden = true;
      }, 240);
    }
    ui.editingProductId = null;
    ui.productModalDirty = false;
    syncBodyScroll();
    if (ui.adminOpen) {
      const activeTabBtn = $("[data-admin-tab].is-active");
      const fallbackBtn = ui.adminTab === "products" ? $("#admAddProductBtn") : activeTabBtn;
      if (fallbackBtn) {
        try { fallbackBtn.focus({ preventScroll: true }); } catch (err) { /* تجاهل */ }
      }
    }
  }

  function validateProductForm() {
    const nameInput = $("#pfName");
    const sectionInput = $("#pfSection");
    const unitInput = $("#pfUnit");
    const priceInput = $("#pfPrice");
    const stockInput = $("#pfStock");
    const discValueInput = $("#pfDiscountValue");

    const name = nameInput.value.trim();
    const sectionId = sectionInput.value;
    const unit = unitInput.value.trim();
    const priceRaw = priceInput.value.trim();
    const price = priceRaw === "" ? NaN : toNumber(priceRaw, NaN);
    const stockRaw = stockInput ? stockInput.value.trim() : "";
    let stock = null;
    const stockError = "";
    let valid = true;
    let firstInvalid = null;

    const fail = (input, errorEl, message) => {
      setFieldError(input, errorEl, message);
      valid = false;
      firstInvalid = firstInvalid || input;
    };

    if (name.length < 2) fail(nameInput, $("#pfNameError"), "يرجى إدخال اسم المنتج (حرفان على الأقل).");
    else setFieldError(nameInput, $("#pfNameError"), "");

    if (!sectionId || !getSection(sectionId)) fail(sectionInput, $("#pfSectionError"), "يرجى اختيار القسم.");
    else setFieldError(sectionInput, $("#pfSectionError"), "");

    if (!unit) fail(unitInput, $("#pfUnitError"), "يرجى إدخال وحدة البيع (مثل: الحبة، علبة).");
    else setFieldError(unitInput, $("#pfUnitError"), "");

    if (priceRaw === "" || !Number.isFinite(price) || price < 0) fail(priceInput, $("#pfPriceError"), "يرجى إدخال سعر صحيح (0 أو أكثر).");
    else setFieldError(priceInput, $("#pfPriceError"), "");

    if (stockRaw !== "") {
      stock = toNumber(stockRaw, NaN);
      if (!Number.isFinite(stock) || stock < 0 || !Number.isInteger(stock)) {
        stock = null;
        valid = false;
        firstInvalid = firstInvalid || stockInput;
        if (stockInput) {
          stockInput.setAttribute("aria-invalid", "true");
          const field = stockInput.closest(".field");
          if (field) field.classList.add("has-error");
        }
      } else if (stockInput) {
        stockInput.removeAttribute("aria-invalid");
        const field = stockInput.closest(".field");
        if (field) field.classList.remove("has-error");
      }
    } else if (stockInput) {
      stockInput.removeAttribute("aria-invalid");
      const field = stockInput.closest(".field");
      if (field) field.classList.remove("has-error");
    }

    const discountEnabled = $("#pfDiscountEnabled") ? !!$("#pfDiscountEnabled").checked : false;
    const discountType = $("#pfDiscountType") && $("#pfDiscountType").value === "amount" ? "amount" : "percent";
    const discountValueRaw = discValueInput ? discValueInput.value.trim() : "";
    const discountValue = discountValueRaw === "" ? NaN : toNumber(discountValueRaw, NaN);
    const showOnCard = $("#pfDiscountShow") ? !!$("#pfDiscountShow").checked : true;

    if (discountEnabled) {
      if (!Number.isFinite(discountValue) || discountValue <= 0) {
        fail(discValueInput, $("#pfDiscountError"), "يرجى إدخال قيمة خصم أكبر من صفر.");
      } else if (discountType === "percent" && discountValue >= 100) {
        fail(discValueInput, $("#pfDiscountError"), "نسبة الخصم يجب أن تكون أقل من 100%.");
      } else if (discountType === "amount" && (!Number.isFinite(price) || price <= 0 || discountValue >= price)) {
        fail(discValueInput, $("#pfDiscountError"), "قيمة الخصم يجب أن تكون أقل من سعر المنتج.");
      } else {
        setFieldError(discValueInput, $("#pfDiscountError"), "");
      }
    } else {
      setFieldError(discValueInput, $("#pfDiscountError"), "");
    }

    const values = {
      name,
      desc: $("#pfDesc") ? $("#pfDesc").value.trim() : "",
      section: sectionId,
      unit,
      price: Number.isFinite(price) ? round2(Math.max(0, price)) : 0,
      available: $("#pfAvailable") ? $("#pfAvailable").value !== "false" : true,
      stock,
      art: $("#pfArt") && ART_TYPES.includes($("#pfArt").value) ? $("#pfArt").value : "auto",
      discount: {
        enabled: discountEnabled,
        type: discountType,
        value: Number.isFinite(discountValue) && discountValue > 0 ? round2(discountValue) : 0,
        showOnCard
      }
    };

    const stockErrorText = stockRaw !== "" && !Number.isFinite(toNumber(stockRaw, NaN))
      ? "الكمية المتاحة يجب أن تكون رقماً صحيحاً (0 أو أكثر)، أو اتركها فارغة."
      : (stockRaw !== "" && Number.isFinite(toNumber(stockRaw, NaN)) && !Number.isInteger(toNumber(stockRaw, NaN))
        ? "الكمية المتاحة يجب أن تكون رقماً صحيحاً (0 أو أكثر)، أو اتركها فارغة."
        : (stockRaw !== "" && toNumber(stockRaw, NaN) < 0 ? "الكمية المتاحة يجب أن تكون رقماً صحيحاً (0 أو أكثر)، أو اتركها فارغة." : stockError));

    return { valid, values, firstInvalid, stockError: stockErrorText };
  }

  function handleProductSubmit(event) {
    event.preventDefault();
    const result = validateProductForm();
    if (!result.valid) {
      if (result.stockError) toast(result.stockError, "error");
      if (result.firstInvalid) result.firstInvalid.focus();
      return;
    }
    const values = result.values;
    const wasEdit = !!ui.editingProductId;
    if (wasEdit) {
      const product = getProduct(ui.editingProductId);
      if (!product) {
        toast("المنتج المطلوب غير موجود.", "error");
        return;
      }
      Object.assign(product, values);
    } else {
      const used = new Set(state.data.products.map((p) => p.id));
      const id = uniqueId(`p_${Date.now().toString(36)}`, used);
      state.data.products.push(Object.assign({ id }, values));
    }
    if (state.productSectionFilter !== "all" && !getSection(state.productSectionFilter)) {
      state.productSectionFilter = "all";
    }
    closeProductModal(true);
    commitData({ cart: true, sections: true, filterOptions: true, products: true, offers: true });
    toast(wasEdit ? "تم حفظ تعديلات المنتج." : `تمت إضافة «${values.name}» إلى القائمة.`);
  }

  function duplicateProduct(id) {
    const product = getProduct(id);
    if (!product) return;
    const used = new Set(state.data.products.map((p) => p.id));
    const newId = uniqueId(`${product.id}_copy`, used);
    const copy = deepClone(product);
    copy.id = newId;
    copy.name = `${product.name} (نسخة)`.slice(0, 80);
    const index = state.data.products.findIndex((p) => p.id === id);
    state.data.products.splice(index + 1, 0, copy);
    commitData({ sections: true, filterOptions: true, products: true, offers: true });
    toast(`تم إنشاء نسخة من «${product.name}».`);
  }

  async function deleteProduct(id) {
    const product = getProduct(id);
    if (!product) return;
    const inCart = cartQty(id) > 0;
    const ok = await confirmDialog({
      title: "حذف المنتج",
      message: `سيتم حذف «${product.name}» نهائياً من القائمة${inCart ? " وإزالته من سلة الطلبات الحالية" : ""}. هل تريد المتابعة؟`,
      confirmText: "حذف المنتج",
      cancelText: "إلغاء",
      danger: true
    });
    if (!ok) return;
    state.data.products = state.data.products.filter((p) => p.id !== id);
    if (id in state.cart) delete state.cart[id];
    commitData({ cart: true, sections: true, filterOptions: true, products: true, offers: true });
    toast(`تم حذف «${product.name}».`);
  }

  function bindProductsAdmin() {
    const addBtn = $("#admAddProductBtn");
    if (addBtn) addBtn.addEventListener("click", () => openProductModal(null));

    const searchInput = $("#admProductSearch");
    if (searchInput) {
      searchInput.addEventListener("input", () => {
        state.productQuery = searchInput.value;
        renderAdminProducts();
      });
    }

    const sectionFilter = $("#admProductSectionFilter");
    if (sectionFilter) {
      sectionFilter.addEventListener("change", () => {
        state.productSectionFilter = sectionFilter.value;
        renderAdminProducts();
      });
    }

    const form = $("#productForm");
    if (form) {
      form.addEventListener("input", (event) => {
        ui.productModalDirty = true;
        const target = event.target;
        if (!target) return;
        if (target.id === "pfName") setFieldError($("#pfName"), $("#pfNameError"), "");
        else if (target.id === "pfUnit") setFieldError($("#pfUnit"), $("#pfUnitError"), "");
        else if (target.id === "pfPrice") {
          setFieldError($("#pfPrice"), $("#pfPriceError"), "");
          updateProductDiscountUI();
        } else if (target.id === "pfDiscountValue") {
          setFieldError($("#pfDiscountValue"), $("#pfDiscountError"), "");
          updateProductDiscountUI();
        } else if (target.id === "pfStock") {
          target.removeAttribute("aria-invalid");
          const field = target.closest(".field");
          if (field) field.classList.remove("has-error");
        }
      });
      form.addEventListener("change", (event) => {
        ui.productModalDirty = true;
        const target = event.target;
        if (!target) return;
        if (target.id === "pfDiscountEnabled" || target.id === "pfDiscountType" || target.id === "pfDiscountShow") {
          updateProductDiscountUI();
        } else if (target.id === "pfSection") {
          setFieldError($("#pfSection"), $("#pfSectionError"), "");
        }
      });
      form.addEventListener("submit", handleProductSubmit);
    }
  }

  /* ======================================================================
     لوحة التحكم — العروض والخصومات
     ====================================================================== */
  function updateGlobalOfferPreview() {
    const preview = $("#globalOfferPreview");
    if (!preview) return;
    const g = state.data.globalDiscount;
    const enabled = !!g.enabled;
    const percent = clamp(toNumber(g.percent, 0), 0, 90);
    preview.classList.toggle("is-on", enabled);
    if (!enabled) {
      preview.innerHTML = "الخصم العام غير مفعّل حالياً. الشريط الإعلاني يظهر كنص فقط دون أي تأثير على الأسعار.";
      return;
    }
    const example = round2(100 * (1 - percent / 100));
    preview.innerHTML = `الخصم العام مفعّل: <strong>${fmtNum(percent)}%</strong> يُطبّق على المجموع بعد خصومات المنتجات. مثال: منتجات بقيمة 100.00 ر.س ← الإجمالي <strong>${fmtNum(example, 2)} ر.س</strong>.`;
  }

  function renderActiveDiscounts() {
    const wrap = $("#adminActiveDiscounts");
    const countEl = $("#admDiscountsCount");
    if (!wrap) return;
    const active = state.data.products.filter((p) => hasActiveDiscount(p));
    if (countEl) {
      countEl.textContent = active.length === 0 ? "لا خصومات نشطة" : active.length === 1 ? "خصم واحد نشط" : active.length === 2 ? "خصمان نشطان" : `${fmtNum(active.length)} خصومات نشطة`;
    }
    if (!active.length) {
      wrap.innerHTML = '<div class="admin-empty">لا توجد خصومات منتجات نشطة حالياً. يمكنك إضافة خصم من تبويب «المنتجات» عند تعديل أي منتج.</div>';
      return;
    }
    wrap.innerHTML = active.map((product) => {
      const eff = effectivePrice(product);
      const d = product.discount;
      const desc = d.type === "amount" ? `خصم ${fmtNum(d.value)} ر.س` : `خصم ${fmtNum(d.value)}%`;
      return `<div class="active-discount-row">
        <div>
          <strong>${esc(product.name)}</strong>
          <small>${esc(desc)} ← ${moneyText(eff)} بدلاً من ${moneyText(product.price)} • ${d.showOnCard ? "يظهر على الكرت" : "بدون شارة على الكرت"}</small>
        </div>
        <button type="button" class="link-btn" data-action="edit-product" data-id="${esc(product.id)}">تعديل الخصم</button>
      </div>`;
    }).join("");
  }

  function renderAdminOffers() {
    const enabled = $("#admGlobalEnabled");
    const percentInput = $("#admGlobalPercent");
    if (enabled) enabled.checked = !!state.data.globalDiscount.enabled;
    if (percentInput) percentInput.value = String(state.data.globalDiscount.percent);
    updateGlobalOfferPreview();
    renderActiveDiscounts();
  }

  function bindOffersAdmin() {
    const enabled = $("#admGlobalEnabled");
    if (enabled) {
      enabled.addEventListener("change", () => {
        state.data.globalDiscount.enabled = enabled.checked;
        if (enabled.checked && !(toNumber(state.data.globalDiscount.percent, 0) > 0)) {
          state.data.globalDiscount.percent = 10;
          const percentInput = $("#admGlobalPercent");
          if (percentInput) percentInput.value = "10";
        }
        commitData();
        updateGlobalOfferPreview();
        toast(enabled.checked ? `تم تفعيل الخصم العام (${fmtNum(state.data.globalDiscount.percent)}%).` : "تم إيقاف الخصم العام.");
      });
    }

    const percentInput = $("#admGlobalPercent");
    if (percentInput) {
      percentInput.addEventListener("input", () => {
        const raw = percentInput.value.trim();
        let value = raw === "" ? 0 : toNumber(raw, NaN);
        if (!Number.isFinite(value)) value = 0;
        value = round2(clamp(value, 0, 90));
        state.data.globalDiscount.percent = value;
        commitData();
        updateGlobalOfferPreview();
      });
      percentInput.addEventListener("blur", () => {
        const value = round2(clamp(toNumber(percentInput.value, state.data.globalDiscount.percent), 0, 90));
        state.data.globalDiscount.percent = value;
        percentInput.value = String(value);
        commitData();
        updateGlobalOfferPreview();
      });
    }
  }

  /* ======================================================================
     لوحة التحكم — النسخ الاحتياطي والنشر
     ====================================================================== */
  function updatePublishMeta() {
    const el = $("#publishMeta");
    if (!el) return;
    el.textContent = `جاهز للتنزيل • ${productCountLabel(state.data.products.length)} • ${sectionCountLabel(state.data.sections.length)}`;
  }

  function bindBackupAdmin() {
    const exportBtn = $("#admExportBtn");
    if (exportBtn) {
      exportBtn.addEventListener("click", () => {
        const payload = {
          app: "ArrandStore",
          version: SCHEMA_VERSION,
          exportedAt: new Date().toISOString(),
          data: state.data
        };
        downloadTextFile(`arrand-store-backup-${safeFileNameDate()}.json`, JSON.stringify(payload, null, 2));
        toast("تم تنزيل النسخة الاحتياطية بصيغة JSON.");
      });
    }

    const publishBtn = $("#admPublishBtn");
    if (publishBtn) {
      publishBtn.addEventListener("click", () => {
        downloadTextFile("data.json", JSON.stringify(state.data, null, 2));
        updatePublishMeta();
        toast("تم تنزيل data.json — استبدل به الملف الموجود بجانب index.html ثم ارفعه إلى GitHub.");
      });
    }

    const importBtn = $("#admImportBtn");
    const importFile = $("#admImportFile");
    if (importBtn && importFile) {
      importBtn.addEventListener("click", () => {
        importFile.value = "";
        importFile.click();
      });
      importFile.addEventListener("change", async () => {
        const file = importFile.files && importFile.files[0];
        if (!file) return;
        try {
          const text = await readFileAsText(file);
          const parsed = JSON.parse(text.replace(/^\uFEFF/, "").trim());
          const source = parsed && typeof parsed === "object" && parsed.data && typeof parsed.data === "object" && !Array.isArray(parsed.data) ? parsed.data : parsed;
          const looksValid = source && typeof source === "object" && !Array.isArray(source)
            && (Array.isArray(source.products) || Array.isArray(source.sections) || (source.store && typeof source.store === "object"));
          if (!looksValid) throw new Error("الملف لا يحتوي على بيانات متجر صالحة.");
          const ok = await confirmDialog({
            title: "استيراد نسخة احتياطية",
            message: "سيتم استبدال جميع البيانات الحالية (المنتجات، الأقسام، الإعدادات، الألوان والنصوص) بمحتوى الملف. هل تريد المتابعة؟",
            confirmText: "استيراد واستبدال",
            cancelText: "إلغاء",
            danger: true
          });
          if (!ok) return;
          state.data = normalizeData(parsed);
          state.filter = "all";
          state.search = "";
          state.productQuery = "";
          state.productSectionFilter = "all";
          const menuSearch = $("#menuSearch");
          if (menuSearch) menuSearch.value = "";
          const admSearch = $("#admProductSearch");
          if (admSearch) admSearch.value = "";
          saveData();
          sanitizeCart(true);
          applyTheme();
          syncAdminIdentityForm();
          renderStorefront();
          renderCart();
          renderAdminAll();
          switchAdminTab(ui.adminTab);
          toast("تم استيراد البيانات بنجاح.");
        } catch (err) {
          const msg = err instanceof SyntaxError
            ? "تعذّر قراءة الملف — تأكد من أنه ملف JSON صالح."
            : (err && err.message ? err.message : "تعذّر استيراد الملف.");
          toast(msg, "error");
        } finally {
          importFile.value = "";
        }
      });
    }

    const resetBtn = $("#admResetBtn");
    if (resetBtn) {
      resetBtn.addEventListener("click", async () => {
        const ok = await confirmDialog({
          title: "استعادة المنيو الافتراضي",
          message: "سيتم حذف جميع تعديلاتك الحالية (المنتجات، الأسعار، الأقسام، النصوص، الألوان والشعار) وإرجاع المتجر إلى الوضع الافتراضي. لا يمكن التراجع عن هذه الخطوة.",
          confirmText: "استعادة الافتراضي",
          cancelText: "إلغاء",
          danger: true
        });
        if (!ok) return;
        state.data = normalizeData(getDefaultData());
        state.filter = "all";
        state.search = "";
        state.productQuery = "";
        state.productSectionFilter = "all";
        const menuSearch = $("#menuSearch");
        if (menuSearch) menuSearch.value = "";
        const admSearch = $("#admProductSearch");
        if (admSearch) admSearch.value = "";
        saveData();
        sanitizeCart(true);
        applyTheme();
        syncAdminIdentityForm();
        renderStorefront();
        renderCart();
        renderAdminAll();
        switchAdminTab(ui.adminTab);
        toast("تمت استعادة المنيو والإعدادات الافتراضية.");
      });
    }
  }

  /* ======================================================================
     البحث والتصفية
     ====================================================================== */
  function resetMenuFilters() {
    state.filter = "all";
    state.search = "";
    const input = $("#menuSearch");
    if (input) input.value = "";
    renderMenu();
    requestAnimationFrame(() => scrollToTarget("menu"));
  }

  function setMenuFilter(filterId) {
    const sections = activeSections();
    let target = filterId || "all";
    if (target !== "all" && !sections.some((s) => s.id === target)) target = "all";
    state.filter = target;
    renderChips(sections);
    renderMenuContent();
    updateSearchClear();
    scheduleScrollSpy();
    requestAnimationFrame(() => scrollToTarget(target === "all" ? "menu" : `cat-${target}`));
  }

  /* ======================================================================
     التركيز ولوحة المفاتيح
     ====================================================================== */
  function getFocusable(container) {
    if (!container) return [];
    const selector = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';
    return $$(selector, container).filter((el) => {
      if (!el.getClientRects().length) return false;
      const style = window.getComputedStyle(el);
      return style.visibility !== "hidden" && style.display !== "none";
    });
  }

  function activeDialogContainer() {
    if (ui.confirmOpen) return $("#confirmDialog");
    if (ui.productModalOpen) return $("#productModal");
    if (ui.cartOpen) return $("#cartDrawer");
    if (ui.adminOpen) return $("#adminPanel");
    return null;
  }

  function handleGlobalKeydown(event) {
    if (event.key === "Escape") {
      if (ui.confirmOpen) {
        event.preventDefault();
        closeConfirm(false);
      } else if (ui.productModalOpen) {
        event.preventDefault();
        closeProductModal();
      } else if (ui.mobileNavOpen) {
        event.preventDefault();
        closeMobileNav();
      } else if (ui.cartOpen) {
        event.preventDefault();
        closeCart();
      } else if (ui.adminOpen) {
        event.preventDefault();
        closeAdmin();
      }
      return;
    }

    if (event.key !== "Tab") return;
    const container = activeDialogContainer();
    if (!container) return;
    const focusable = getFocusable(container);
    if (!focusable.length) {
      event.preventDefault();
      return;
    }
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    const active = document.activeElement;
    if (!container.contains(active)) {
      event.preventDefault();
      (event.shiftKey ? last : first).focus();
      return;
    }
    if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  /* ======================================================================
     ربط الأحداث
     ====================================================================== */
  function bindMenuEvents() {
    const searchInput = $("#menuSearch");
    const clearBtn = $("#clearSearch");

    const applySearch = () => {
      state.search = searchInput ? searchInput.value : "";
      renderMenuContent();
      updateSearchClear();
      scheduleScrollSpy();
    };

    if (searchInput) {
      searchInput.addEventListener("input", applySearch);
      searchInput.addEventListener("search", applySearch);
    }
    if (clearBtn) {
      clearBtn.addEventListener("click", () => {
        state.search = "";
        if (searchInput) {
          searchInput.value = "";
          searchInput.focus();
        }
        renderMenuContent();
        updateSearchClear();
        scheduleScrollSpy();
      });
    }

    const emptyBrowseBtn = $("#emptyCartBrowseBtn");
    if (emptyBrowseBtn) {
      emptyBrowseBtn.addEventListener("click", () => {
        closeCart();
        state.filter = "all";
        state.search = "";
        if (searchInput) searchInput.value = "";
        renderMenu();
        setTimeout(() => scrollToTarget("menu"), 80);
      });
    }
  }

  function bindCartEvents() {
    const openCartBtn = $("#openCartBtn");
    if (openCartBtn) openCartBtn.addEventListener("click", openCart);

    const mobileBar = $("#mobileCartBar");
    if (mobileBar) mobileBar.addEventListener("click", openCart);

    const closeBtn = $("#closeCartBtn");
    if (closeBtn) closeBtn.addEventListener("click", closeCart);

    const backdrop = $("#cartBackdrop");
    if (backdrop) backdrop.addEventListener("click", closeCart);

    const form = $("#orderForm");
    if (form) form.addEventListener("submit", handleOrderSubmit);

    $$('input[name="orderMethod"]').forEach((radio) => {
      radio.addEventListener("change", () => {
        updateOrderMethodUI();
        setFieldError($("#orderNotes"), $("#orderNotesError"), "");
      });
    });

    const nameInput = $("#orderName");
    if (nameInput) {
      nameInput.addEventListener("input", () => setFieldError(nameInput, $("#orderNameError"), ""));
    }
    const notesInput = $("#orderNotes");
    if (notesInput) {
      notesInput.addEventListener("input", () => setFieldError(notesInput, $("#orderNotesError"), ""));
    }
  }

  function bindShellEvents() {
    const openAdminBtn = $("#openAdminBtn");
    if (openAdminBtn) openAdminBtn.addEventListener("click", () => openAdmin());

    const mobileAdminBtn = $("#mobileAdminBtn");
    if (mobileAdminBtn) mobileAdminBtn.addEventListener("click", () => openAdmin());

    const menuToggle = $("#menuToggle");
    if (menuToggle) menuToggle.addEventListener("click", toggleMobileNav);

    const navBackdrop = $("#navBackdrop");
    if (navBackdrop) navBackdrop.addEventListener("click", closeMobileNav);

    const closeAdminBtn = $("#closeAdminBtn");
    if (closeAdminBtn) closeAdminBtn.addEventListener("click", closeAdmin);

    $$("[data-admin-tab]").forEach((btn) => {
      btn.addEventListener("click", () => switchAdminTab(btn.dataset.adminTab));
    });

    const closeProductBtn = $("#closeProductModalBtn");
    if (closeProductBtn) closeProductBtn.addEventListener("click", () => closeProductModal());

    const cancelProductBtn = $("#cancelProductBtn");
    if (cancelProductBtn) cancelProductBtn.addEventListener("click", () => closeProductModal());

    const productBackdrop = $("#productModalBackdrop");
    if (productBackdrop) productBackdrop.addEventListener("click", () => closeProductModal());

    const confirmOkBtn = $("#confirmOkBtn");
    if (confirmOkBtn) confirmOkBtn.addEventListener("click", () => closeConfirm(true));

    const confirmCancelBtn = $("#confirmCancelBtn");
    if (confirmCancelBtn) confirmCancelBtn.addEventListener("click", () => closeConfirm(false));

    const confirmBackdrop = $("#confirmBackdrop");
    if (confirmBackdrop) confirmBackdrop.addEventListener("click", () => closeConfirm(false));

    window.addEventListener("scroll", scheduleScrollSpy, { passive: true });
    window.addEventListener("resize", () => {
      if (ui.mobileNavOpen && window.innerWidth > 900) closeMobileNav();
      scheduleScrollSpy();
    });
  }

  function handleGlobalClick(event) {
    const actionEl = event.target.closest("[data-action]");
    if (actionEl) {
      const action = actionEl.dataset.action;
      const id = actionEl.dataset.id || "";
      switch (action) {
        case "add":
          addToCart(id);
          return;
        case "inc":
          changeQty(id, 1);
          return;
        case "dec":
          changeQty(id, -1);
          return;
        case "remove":
          removeFromCart(id);
          return;
        case "filter":
          setMenuFilter(actionEl.dataset.filter);
          return;
        case "reset-menu-filters":
          resetMenuFilters();
          return;
        case "edit-product":
          openProductModal(id);
          return;
        case "duplicate-product":
          duplicateProduct(id);
          return;
        case "delete-product":
          deleteProduct(id);
          return;
        case "move-section":
          moveSection(id, actionEl.dataset.dir);
          return;
        case "delete-section":
          deleteSection(id);
          return;
        default:
          return;
      }
    }

    const anchor = event.target.closest('a[href^="#"]');
    if (!anchor) return;
    const href = anchor.getAttribute("href");
    if (!href || href === "#") return;
    const id = href.slice(1);
    const gotoCat = anchor.dataset.gotoCat || "";
    event.preventDefault();
    closeMobileNav();

    if (gotoCat) {
      state.filter = "all";
      state.search = "";
      const searchInput = $("#menuSearch");
      if (searchInput) searchInput.value = "";
      renderMenu();
      requestAnimationFrame(() => scrollToTarget(`cat-${gotoCat}`));
    } else {
      requestAnimationFrame(() => scrollToTarget(id));
    }
  }

  function bindAllEvents() {
    bindMenuEvents();
    bindCartEvents();
    bindShellEvents();
    bindIdentityAdmin();
    bindSectionsAdmin();
    bindProductsAdmin();
    bindOffersAdmin();
    bindBackupAdmin();
    document.addEventListener("click", handleGlobalClick);
    document.addEventListener("keydown", handleGlobalKeydown);
  }

  /* ======================================================================
     تحميل البيانات المنشورة ثم الإقلاع
     ====================================================================== */
  async function loadPublishedData() {
    if (window.location.protocol === "file:") return null;
    const controller = typeof AbortController !== "undefined" ? new AbortController() : null;
    const timer = setTimeout(() => {
      if (controller) controller.abort();
    }, 3500);
    try {
      const response = await fetch("./data.json", {
        cache: "no-store",
        signal: controller ? controller.signal : undefined
      });
      if (!response.ok) return null;
      const json = await response.json();
      if (!json || typeof json !== "object") return null;
      return normalizeData(json);
    } catch (err) {
      return null;
    } finally {
      clearTimeout(timer);
    }
  }

  async function init() {
    state.cart = loadCartRaw();
    let data = loadStoredData();
    if (!data) data = await loadPublishedData();
    if (!data) data = normalizeData(getDefaultData());
    state.data = normalizeData(data);

    sanitizeCart(true);
    applyTheme();
    bindAllEvents();
    syncAdminIdentityForm();
    renderAdminAll();
    renderStorefront();
    renderCart();
    handleScroll();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
