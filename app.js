// Ledgerly Minimalist PWA Finance Tracker

// 1. Configuration & API URL
// Locally: reads from window.__ENV__ (config.js synced from .env by server.py).
// On Vercel (where config.js is gitignored): uses /api/config, /api/login, /api/logout, and /api/ledger with HttpOnly session cookies.
const LOCAL_ENV = typeof window !== "undefined" && window.__ENV__ ? window.__ENV__ : null;
let API_URL = LOCAL_ENV && LOCAL_ENV.PWA_API_URL ? LOCAL_ENV.PWA_API_URL.trim() : "/api/ledger";
let APP_PASSWORD_HASH = LOCAL_ENV && LOCAL_ENV.APP_PASSWORD_HASH ? LOCAL_ENV.APP_PASSWORD_HASH.trim().toLowerCase() : "";
let serverAuthRequired = true;
let serverAuthenticated = false;

function isUsingVercelProxy() {
  return API_URL.startsWith("/api/");
}

function getLedgerFetchOptions(options = {}) {
  if (isUsingVercelProxy()) {
    return { ...options, credentials: "same-origin" };
  }
  return options;
}

// Clean up any legacy dummy cache
try {
  localStorage.removeItem("ledgerly_txs");
} catch (e) {}

// 1. Initial State & Category Schema
const INITIAL_CATEGORIES = [
  {
    id: "internet",
    name: "Internet",
    icon: "wifi",
    spent: 0,
    budget: 0,
    subtitle: "XL & Telkomsel",
    caution: false,
    subitems: [],
  },
  {
    id: "subscription",
    name: "Subscription",
    icon: "subscriptions",
    spent: 0,
    budget: 0,
    subtitle: "Streaming, Gym & Memberships",
    caution: false,
    subitems: [],
  },
  {
    id: "transport",
    name: "Transport",
    icon: "directions_car",
    spent: 0,
    budget: 0,
    subtitle: "Fuel, Tolls & Parking",
    caution: false,
    subitems: [],
  },
  {
    id: "misc",
    name: "Misc",
    icon: "category",
    spent: 0,
    budget: 0,
    subtitle: "Parents, Tithe & Entertainment",
    caution: false,
    subitems: [],
  },
  {
    id: "donation",
    name: "Donation",
    icon: "volunteer_activism",
    spent: 0,
    budget: 0,
    subtitle: "Charity & Giving",
    caution: false,
    subitems: [],
  },
  {
    id: "daily-expense",
    name: "Daily Expense",
    icon: "shopping_bag",
    spent: 0,
    budget: 0,
    subtitle: "Groceries, Meals & Coffee",
    caution: false,
    subitems: [],
  },
];

function getStoredTransactions() {
  try {
    const data = localStorage.getItem("ledgerly_sheet_records");
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch (e) {
    console.error("Error reading localStorage:", e);
  }
  return [];
}

function getStoredBudgets() {
  try {
    const data = localStorage.getItem("ledgerly_sheet_budgets");
    if (data) {
      const parsed = JSON.parse(data);
      if (Array.isArray(parsed)) return parsed;
    }
  } catch (e) {
    console.error("Error reading budgets from localStorage:", e);
  }
  return [];
}

function getLocalTodayStr() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function calculateSalaryMonth(dateStr) {
  const parts = String(dateStr || "").split("-");
  if (parts.length !== 3) return "2026-11";
  let year = parseInt(parts[0], 10);
  let month = parseInt(parts[1], 10);
  const day = parseInt(parts[2], 10);
  if (day >= 25) {
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
  return `${year}-${String(month).padStart(2, "0")}`;
}

let transactions = getStoredTransactions();
let budgets = getStoredBudgets();
let categories = INITIAL_CATEGORIES;
let currentTab = "overview";
let isSyncing = false;
let selectedSalaryMonth = calculateSalaryMonth(getLocalTodayStr());

// Keypad & Add Form State
let newTxType = "expense";
let newTxAmountStr = "45000";
let newTxCategory = "Daily Expense";
let newTxChannel = "Credit Card";

// Helpers
function formatRupiah(num) {
  const rounded = Math.round(Number(num) || 0);
  return "Rp " + rounded.toLocaleString("id-ID");
}

function getAvailableSalaryMonths() {
  const set = new Set();
  const currentSm = calculateSalaryMonth(getLocalTodayStr());
  if (currentSm) set.add(currentSm);

  transactions.forEach((tx) => {
    const sm = tx.salary_month || (tx.date ? tx.date.substring(0, 7) : "");
    if (sm && sm.length >= 7) set.add(sm.substring(0, 7));
  });
  budgets.forEach((b) => {
    const sm = b.salary_month ? String(b.salary_month).substring(0, 7) : "";
    if (sm && sm.length >= 7) set.add(sm.substring(0, 7));
  });

  const arr = Array.from(set).sort();
  return arr.length > 0 ? arr : [currentSm];
}

function formatMonthLabel(monthKey) {
  if (!monthKey || monthKey.length < 7) return { full: monthKey, short: monthKey };
  const parts = monthKey.split("-");
  const year = parseInt(parts[0], 10);
  const month = parseInt(parts[1], 10) - 1;
  const d = new Date(year, month, 1);
  return {
    full: d.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    short: d.toLocaleDateString("en-US", { month: "short", year: "numeric" }).toUpperCase(),
  };
}

function changeMonth(direction) {
  const available = getAvailableSalaryMonths();
  let currentIndex = available.indexOf(selectedSalaryMonth);
  if (currentIndex === -1) currentIndex = available.length - 1;

  let newIndex = currentIndex + direction;
  if (newIndex >= 0 && newIndex < available.length) {
    selectedSalaryMonth = available[newIndex];
    updateCategoryBudgets();
    renderOverview();
    renderRecords();
  }
}

function getCategoryIcon(catName = "", payee = "") {
  const text = (catName + " " + payee).toLowerCase();
  if (text.includes("coffee") || text.includes("sbux") || text.includes("tuku") || text.includes("jus")) return "coffee";
  if (text.includes("grab") || text.includes("mrt") || text.includes("petrol") || text.includes("spbu") || text.includes("transport")) return "directions_car";
  if (text.includes("tokopedia") || text.includes("shopee") || text.includes("uniqlo") || text.includes("shopping")) return "shopping_bag";
  if (text.includes("bakmi") || text.includes("restaurant") || text.includes("ramen") || text.includes("nasi") || text.includes("food")) return "restaurant";
  if (text.includes("gym") || text.includes("ftl") || text.includes("fitness")) return "fitness_center";
  if (text.includes("google") || text.includes("spotv") || text.includes("vidio") || text.includes("subscrip") || text.includes("cloud")) return "subscriptions";
  if (text.includes("barber") || text.includes("captain")) return "content_cut";
  if (text.includes("clean") || text.includes("fres")) return "local_laundry_service";
  if (text.includes("giveback") || text.includes("perpuluhan") || text.includes("tithe") || text.includes("donation") || text.includes("gereja")) return "volunteer_activism";
  if (text.includes("income") || text.includes("payroll") || text.includes("salary") || text.includes("reversal") || text.includes("refund")) return "payments";
  return "receipt_long";
}

function formatDateGroup(dateStr) {
  if (!dateStr) return { label: "Earlier", sub: "" };
  try {
    const cleanStr = String(dateStr).split("T")[0];
    const parts = cleanStr.split("-");
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      const d = new Date(year, month, day);

      const dayOfWeek = d.toLocaleDateString("en-US", { weekday: "short" });
      const monthName = d.toLocaleDateString("en-US", { month: "short" });
      return {
        label: `${dayOfWeek}, ${monthName} ${day} ${year}`,
        sub: "",
      };
    }
  } catch (e) {}
  return { label: dateStr, sub: "" };
}

// 2. DOM Elements
const views = {
  overview: document.getElementById("view-overview"),
  add: document.getElementById("view-add"),
  records: document.getElementById("view-records"),
};

const navButtons = {
  overview: document.getElementById("nav-btn-overview"),
  add: document.getElementById("nav-btn-add"),
  records: document.getElementById("nav-btn-records"),
};

const headerSubtitle = document.getElementById("header-subtitle");
const themeToggleBtn = document.getElementById("theme-toggle-btn");
const themeIcon = document.getElementById("theme-icon");
const syncNowBtn = document.getElementById("sync-now-btn");
const syncNowIcon = document.getElementById("sync-now-icon");
const syncStatusBadge = document.getElementById("sync-status-badge");
const syncStatusText = document.getElementById("sync-status-text");
const syncStatusDot = document.getElementById("sync-status-dot");

// 3. Tab Switching
function switchTab(target) {
  currentTab = target;
  Object.keys(views).forEach((key) => {
    if (key === target) {
      views[key].classList.add("active");
    } else {
      views[key].classList.remove("active");
    }
  });

  if (target === "overview") {
    headerSubtitle.textContent = "Overview";
    navButtons.overview.className = "flex flex-col items-center justify-center min-w-[56px] min-h-[44px] text-primary transition-all group";
    navButtons.overview.querySelector("div").className = "w-10 h-7 rounded-full flex items-center justify-center bg-primary/10 transition-colors";
    navButtons.records.className = "flex flex-col items-center justify-center min-w-[56px] min-h-[44px] text-on-surface-variant hover:text-on-surface transition-all group";
    navButtons.records.querySelector("div").className = "w-10 h-7 rounded-full flex items-center justify-center transition-colors";
  } else if (target === "records") {
    headerSubtitle.textContent = "Records";
    navButtons.records.className = "flex flex-col items-center justify-center min-w-[56px] min-h-[44px] text-primary transition-all group";
    navButtons.records.querySelector("div").className = "w-10 h-7 rounded-full flex items-center justify-center bg-primary/10 transition-colors";
    navButtons.overview.className = "flex flex-col items-center justify-center min-w-[56px] min-h-[44px] text-on-surface-variant hover:text-on-surface transition-all group";
    navButtons.overview.querySelector("div").className = "w-10 h-7 rounded-full flex items-center justify-center transition-colors";
  } else if (target === "add") {
    headerSubtitle.textContent = "Add Transaction";
  }

  window.scrollTo({ top: 0, behavior: "smooth" });
}

navButtons.overview.addEventListener("click", () => switchTab("overview"));
navButtons.add.addEventListener("click", () => switchTab("add"));
navButtons.records.addEventListener("click", () => switchTab("records"));

document.getElementById("back-to-overview-btn").addEventListener("click", () => switchTab("records"));
document.getElementById("add-quick-tx-btn").addEventListener("click", () => switchTab("add"));

// Month Navigation Listeners
document.getElementById("prev-month-btn")?.addEventListener("click", () => changeMonth(-1));
document.getElementById("next-month-btn")?.addEventListener("click", () => changeMonth(1));
document.getElementById("records-prev-month-btn")?.addEventListener("click", () => changeMonth(-1));
document.getElementById("records-next-month-btn")?.addEventListener("click", () => changeMonth(1));

// 4. Fetch Google Sheet Transactions
async function fetchSheetData(isManual = false) {
  if (!API_URL) {
    console.warn("API_URL is not configured. Please define PWA_API_URL in .env or config.js");
    if (syncStatusText) syncStatusText.textContent = "CONFIG REQUIRED";
    if (syncStatusDot) syncStatusDot.className = "w-1.5 h-1.5 rounded-full bg-amber-400";
    if (isManual) {
      showToast("PWA_API_URL is not configured. Set it in .env or config.js", "error");
    }
    return;
  }

  if (isSyncing) return;
  isSyncing = true;

  if (syncNowIcon) syncNowIcon.classList.add("animate-spin");
  if (syncStatusText) syncStatusText.textContent = "SYNCING...";
  if (syncStatusDot) {
    syncStatusDot.className = "w-1.5 h-1.5 rounded-full bg-amber-400 animate-ping";
  }

  try {
    const res = await fetch(API_URL, getLedgerFetchOptions({ method: "GET" }));
    if (res.status === 401 && isUsingVercelProxy()) {
      serverAuthenticated = false;
      lockApp();
      throw new Error("Session expired. Please unlock with your password.");
    }
    if (!res.ok) throw new Error("HTTP error " + res.status);
    const data = await res.json();

    if (data.status === "success" && Array.isArray(data.records)) {
      // Sort newest first
      transactions = data.records.sort((a, b) => {
        if (!a.date) return 1;
        if (!b.date) return -1;
        return b.date.localeCompare(a.date);
      });

      // Ensure salary_month is present
      transactions.forEach((t) => {
        if (!t.salary_month) {
          t.salary_month = t.date ? t.date.substring(0, 7) : "2026-11";
        }
      });

      // Store budgets from raw_budget if provided
      if (Array.isArray(data.budgets)) {
        budgets = data.budgets;
        localStorage.setItem("ledgerly_sheet_budgets", JSON.stringify(budgets));
      }

      // Save to localStorage for offline cache
      localStorage.setItem("ledgerly_sheet_records", JSON.stringify(transactions));
      localStorage.setItem("ledgerly_last_sync", new Date().toISOString());

      // Update active month to latest available if not in list
      const available = getAvailableSalaryMonths();
      if (!available.includes(selectedSalaryMonth) && available.length > 0) {
        selectedSalaryMonth = available[available.length - 1];
      }

      updateCategoryBudgets();
      renderRecords();
      renderOverview();

      if (syncStatusText) syncStatusText.textContent = `SYNCED LIVE (${transactions.length})`;
      if (syncStatusDot) syncStatusDot.className = "w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse";
      if (syncStatusBadge) {
        syncStatusBadge.className = "flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[11px] font-mono font-semibold tracking-wider uppercase w-fit mt-1 cursor-pointer";
      }

      if (isManual) {
        showToast(`Synced ${transactions.length} records from Google Sheet`);
      }
    } else {
      throw new Error(data.message || "Failed to parse records");
    }
  } catch (err) {
    console.warn("Sheet fetch error (using cache):", err);
    if (syncStatusText) syncStatusText.textContent = `OFFLINE (${transactions.length})`;
    if (syncStatusDot) syncStatusDot.className = "w-1.5 h-1.5 rounded-full bg-amber-400";
    if (isManual) {
      showToast("Unable to reach Google Sheet. Showing offline records.", "error");
    }
  } finally {
    isSyncing = false;
    if (syncNowIcon) syncNowIcon.classList.remove("animate-spin");
  }
}

// Calculate Categories Budget (from raw_budget) & Spent (from Month Transactions)
function updateCategoryBudgets() {
  const monthBudgets = budgets.filter((b) => {
    const sm = b.salary_month ? String(b.salary_month).substring(0, 7) : "";
    return sm === selectedSalaryMonth;
  });

  categories.forEach((cat) => {
    cat.spent = 0;
    cat.budget = 0;
    cat.subitems = [];

    const catBudgets = monthBudgets.filter((b) => (b.category || "").toLowerCase() === cat.name.toLowerCase());
    catBudgets.forEach((b) => {
      const amt = Number(b.amount) || 0;
      cat.budget += amt;
      if (b.sub_category) {
        cat.subitems.push({
          name: b.sub_category,
          spent: 0,
          budget: amt,
        });
      }
    });
  });

  const monthTxs = transactions.filter((tx) => {
    const sm = tx.salary_month || (tx.date ? tx.date.substring(0, 7) : "");
    return sm === selectedSalaryMonth;
  });

  monthTxs.forEach((tx) => {
    if (tx.type !== "expense") return;
    const catName = (tx.category || "").toLowerCase().trim();
    const matched = categories.find((c) => c.name.toLowerCase() === catName || catName.includes(c.id) || c.name.toLowerCase().includes(catName));

    const targetCat = matched || categories.find((c) => c.id === "misc");
    if (targetCat) {
      targetCat.spent += tx.amount;
      if (tx.sub_category) {
        const subName = tx.sub_category.toLowerCase().trim();
        const subMatched = targetCat.subitems.find((s) => s.name.toLowerCase() === subName);
        if (subMatched) {
          subMatched.spent += tx.amount;
        }
      }
    }
  });
}

// 5. Render Overview View (Filtered by selectedSalaryMonth)
function renderOverview() {
  const currentDateLabel = document.getElementById("current-date-label");
  if (currentDateLabel) {
    currentDateLabel.textContent = new Date().toLocaleDateString("en-US", {
      weekday: "long",
      month: "short",
      day: "numeric",
      year: "numeric",
    });
  }

  const monthMeta = formatMonthLabel(selectedSalaryMonth);
  const overviewMonthLabel = document.getElementById("selected-month-label");
  if (overviewMonthLabel) {
    overviewMonthLabel.textContent = `Salary Month: ${monthMeta.full}`;
  }

  const monthTxs = transactions.filter((tx) => {
    const sm = tx.salary_month || (tx.date ? tx.date.substring(0, 7) : "");
    return sm === selectedSalaryMonth;
  });

  const totalCap = categories.reduce((sum, c) => sum + (c.budget || 0), 0);
  let totalSpent = 0;
  let totalIncome = 0;

  monthTxs.forEach((tx) => {
    if (tx.type === "expense") {
      totalSpent += tx.amount;
    } else if (tx.type === "income") {
      totalIncome += tx.amount;
    }
  });

  const remaining = Math.max(0, totalCap - totalSpent + totalIncome);
  const percentLeft = totalCap > 0 ? Math.max(0, Math.min(100, Math.round((remaining / totalCap) * 100))) : 0;
  const percentSpent = totalCap > 0 ? Math.max(0, Math.min(100, Math.round((totalSpent / totalCap) * 100))) : 0;

  document.getElementById("hero-remaining-amount").textContent = formatRupiah(remaining);
  const heroCapEl = document.getElementById("hero-cap-amount");
  if (heroCapEl) heroCapEl.textContent = formatRupiah(totalCap);
  document.getElementById("budget-left-badge").textContent = `${percentLeft}% LEFT`;
  document.getElementById("hero-circle-percent").textContent = `${percentLeft}%`;

  const offset = 175.93 * (1 - percentLeft / 100);
  const circleEl = document.getElementById("hero-circle-progress");
  if (circleEl) {
    circleEl.style.strokeDashoffset = offset.toFixed(1);
  }

  document.getElementById("hero-gauge-spent").style.width = `${percentSpent}%`;
  document.getElementById("hero-gauge-rem").style.width = `${100 - percentSpent}%`;
  document.getElementById("hero-spent-summary").textContent = `${formatRupiah(totalSpent)} SPENT (${percentSpent}%)`;
  document.getElementById("hero-remaining-summary").textContent = `${formatRupiah(remaining)} REMAINING`;

  document.getElementById("stat-total-spent").textContent = formatRupiah(totalSpent);
  document.getElementById("stat-total-income").textContent = formatRupiah(totalIncome);

  const catCountBadge = document.getElementById("category-count-badge");
  if (catCountBadge) catCountBadge.textContent = categories.length;

  // Render Accordion
  const accordionContainer = document.getElementById("category-accordion-list");
  accordionContainer.innerHTML = "";

  categories.forEach((cat, index) => {
    const percent = cat.budget > 0 ? Math.min(100, Math.round((cat.spent / cat.budget) * 100)) : cat.spent > 0 ? 100 : 0;
    const isCaution = percent >= 75;
    const barColor = isCaution ? "bg-secondary-fixed-dim" : "bg-primary";
    const percentTextColor = isCaution ? "text-secondary" : "text-primary";

    const detailsEl = document.createElement("details");
    detailsEl.className = "group bg-surface-container rounded-xl shadow-sm hover:bg-surface-container-high transition-colors overflow-hidden border border-white/5";
    if (index === 0) detailsEl.open = true;

    const subitemsHtml =
      cat.subitems.length > 0
        ? `<div class="px-3.5 pb-3 pt-1 border-t border-white/5 flex flex-col gap-1.5">
          ${cat.subitems
            .map(
              (sub) => `
            <div class="flex items-center justify-between text-[11px]">
              <span class="text-on-surface-variant truncate">${sub.name}</span>
              <span class="font-mono text-on-surface shrink-0">${formatRupiah(sub.spent)} <span class="text-outline">/ ${formatRupiah(sub.budget)}</span></span>
            </div>
          `,
            )
            .join("")}
        </div>`
        : "";

    detailsEl.innerHTML = `
      <summary class="list-none cursor-pointer p-3.5 flex flex-col gap-2.5 select-none">
        <div class="flex items-start gap-3">
          <div class="w-9 h-9 rounded-lg bg-surface-bright/50 text-primary flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">${cat.icon}</span>
          </div>
          <div class="flex flex-col flex-1 min-w-0">
            <div class="flex items-center justify-between gap-2">
              <div class="flex items-center gap-1.5 min-w-0">
                <span class="text-sm font-semibold text-on-surface">${cat.name}</span>
                ${isCaution ? '<span class="bg-secondary/15 text-secondary text-[10px] font-mono px-1.5 py-0.2 rounded font-semibold uppercase">Caution</span>' : ""}
              </div>
              <div class="flex items-center gap-1">
                <span class="font-mono text-xs ${percentTextColor} font-semibold shrink-0">${percent}%</span>
                <span class="material-symbols-outlined text-[16px] text-on-surface-variant group-open:rotate-180 transition-transform">expand_more</span>
              </div>
            </div>
            <div class="font-mono text-xs text-on-surface font-semibold mt-0.5">
              ${formatRupiah(cat.spent)} <span class="text-on-surface-variant font-normal text-[11px]">/ ${formatRupiah(cat.budget)}</span>
            </div>
            <span class="text-xs text-on-surface-variant mt-0.5">${cat.subtitle}</span>
          </div>
        </div>
        <div class="w-full h-1.5 rounded-full bg-surface-container-lowest overflow-hidden">
          <div class="h-full ${barColor} rounded-full" style="width: ${percent}%"></div>
        </div>
      </summary>
      ${subitemsHtml}
    `;

    accordionContainer.appendChild(detailsEl);
  });
}

// 6. Render Records View (Strictly for selectedSalaryMonth, grouped by transaction_date)
function renderRecords(query = "", filterType = "all") {
  const feed = document.getElementById("records-transaction-feed");
  feed.innerHTML = "";

  // Filter transactions strictly for the active salary_month
  const monthTxs = transactions.filter((tx) => {
    const sm = tx.salary_month || (tx.date ? tx.date.substring(0, 7) : "");
    return sm === selectedSalaryMonth;
  });

  // Apply Search & Filter Pills
  let filtered = monthTxs.filter((tx) => {
    if (filterType === "expense" && tx.type !== "expense") return false;
    if (filterType === "income" && tx.type !== "income") return false;
    if (filterType === "Credit Card" && !tx.channel.toLowerCase().includes("credit")) return false;
    if (filterType === "Debit Card" && !tx.channel.toLowerCase().includes("debit")) return false;

    if (query) {
      const q = query.toLowerCase();
      const matchPayee = (tx.payee || "").toLowerCase().includes(q);
      const matchCat = (tx.category || "").toLowerCase().includes(q);
      const matchSubCat = (tx.sub_category || "").toLowerCase().includes(q);
      const matchAcc = (tx.account || "").toLowerCase().includes(q);
      const matchChannel = (tx.channel || "").toLowerCase().includes(q);
      if (!matchPayee && !matchCat && !matchSubCat && !matchAcc && !matchChannel) return false;
    }
    return true;
  });

  // 1. Update Month Header & Top Cadence Card
  const monthMeta = formatMonthLabel(selectedSalaryMonth);
  const salaryBadge = document.getElementById("records-salary-month-badge");
  const monthTitle = document.getElementById("records-month-title");
  const txCountSub = document.getElementById("records-tx-count-sub");
  const dateRangeEl = document.getElementById("records-month-date-range");

  if (salaryBadge) salaryBadge.textContent = `SALARY MONTH: ${monthMeta.short}`;
  if (monthTitle) monthTitle.textContent = monthMeta.full;
  if (txCountSub) txCountSub.textContent = `${monthTxs.length} verified transactions from sheet`;

  // Calculate Date range from transactions in this month
  if (dateRangeEl) {
    if (monthTxs.length > 0) {
      const dates = monthTxs
        .map((t) => t.date)
        .filter(Boolean)
        .sort();
      const first = formatDateGroup(dates[0]);
      const last = formatDateGroup(dates[dates.length - 1]);
      if (first.label === last.label) {
        dateRangeEl.textContent = first.label;
      } else {
        dateRangeEl.textContent = `${first.label} – ${last.label}`;
      }
    } else {
      dateRangeEl.textContent = monthMeta.full;
    }
  }

  // 2. Update Filter Pill Badges for this month
  const expenseCount = monthTxs.filter((t) => t.type === "expense").length;
  const incomeCount = monthTxs.filter((t) => t.type === "income").length;
  document.getElementById("badge-count-all").textContent = monthTxs.length;
  document.getElementById("badge-count-expense").textContent = expenseCount;
  document.getElementById("badge-count-income").textContent = incomeCount;

  // 3. Calculate Inflow, Outflow, Total Spending for this month (Positive POV for outflow)
  let totalIn = 0;
  let totalOut = 0;
  monthTxs.forEach((t) => {
    if (t.type === "income") totalIn += t.amount;
    else totalOut += t.amount;
  });

  // POV Positive for Outflow: Total Spending = Outflow - Inflow (Red for spending, Green for net income)
  const netSpending = totalOut - totalIn;
  const spendingPrefix = netSpending >= 0 ? "+Rp " : "-Rp ";
  const spendingColor = netSpending >= 0 ? "text-secondary" : "text-primary";
  const netEl = document.getElementById("records-net-cashflow");
  if (netEl) {
    netEl.textContent = spendingPrefix + Math.round(Math.abs(netSpending)).toLocaleString("id-ID");
    netEl.className = `text-sm font-mono font-semibold tracking-tight ${spendingColor}`;
  }

  // Reverse sign for In and Out (Positive for outflow)
  const outEl = document.getElementById("records-cadence-out");
  const inEl = document.getElementById("records-cadence-in");
  if (outEl) outEl.textContent = `+${formatRupiah(totalOut)} Out`;
  if (inEl) inEl.textContent = `-${formatRupiah(totalIn)} In`;

  // Pulse Bar ratio: Outflow is primary
  const totalVolume = totalIn + totalOut;
  const outPercent = totalVolume > 0 ? Math.round((totalOut / totalVolume) * 100) : 50;
  const inPercent = totalVolume > 0 ? 100 - outPercent : 50;
  const barOut = document.getElementById("records-bar-out");
  const barIn = document.getElementById("records-bar-in");
  if (barOut) barOut.style.width = `${outPercent}%`;
  if (barIn) barIn.style.width = `${inPercent}%`;

  // Empty state handling
  if (filtered.length === 0) {
    if (isSyncing && transactions.length === 0) {
      feed.innerHTML = `
        <div class="p-12 text-center text-on-surface-variant flex flex-col items-center justify-center gap-3">
          <span class="material-symbols-outlined text-[32px] text-primary animate-spin">refresh</span>
          <span class="text-xs font-mono text-on-surface">Syncing live records from Google Sheet...</span>
        </div>
      `;
    } else {
      feed.innerHTML = `
        <div class="p-8 text-center text-on-surface-variant flex flex-col items-center justify-center gap-2">
          <span class="material-symbols-outlined text-[36px] text-outline">search_off</span>
          <span class="text-sm">No transactions in ${monthMeta.full} matching filter.</span>
        </div>
      `;
    }
    return;
  }

  // Sort transactions strictly descending by transaction_date (newest first)
  filtered.sort((a, b) => {
    const dateA = a.date ? a.date.split("T")[0] : "";
    const dateB = b.date ? b.date.split("T")[0] : "";
    if (dateA !== dateB) {
      return dateB.localeCompare(dateA); // Newest date first
    }
    return (b.amount || 0) - (a.amount || 0);
  });

  // Group strictly by transaction_date, preserving descending order
  const dateMap = new Map();
  filtered.forEach((tx) => {
    const dateKey = tx.date ? tx.date.split("T")[0] : "Earlier";
    if (!dateMap.has(dateKey)) {
      const groupInfo = formatDateGroup(dateKey);
      dateMap.set(dateKey, {
        dateKey: dateKey,
        label: groupInfo.label,
        sub: groupInfo.sub,
        items: [],
      });
    }
    dateMap.get(dateKey).items.push(tx);
  });

  // Sort groups strictly from newest to oldest date
  const sortedGroups = Array.from(dateMap.values()).sort((a, b) => {
    return b.dateKey.localeCompare(a.dateKey);
  });

  sortedGroups.forEach((group) => {
    const groupEl = document.createElement("div");
    groupEl.className = "flex flex-col gap-2 w-full";

    let groupOutflow = 0;
    let groupInflow = 0;
    group.items.forEach((item) => {
      if (item.type === "income") groupInflow += item.amount;
      else groupOutflow += item.amount;
    });
    const netGroupSpending = groupOutflow - groupInflow;
    const groupSpendingFormatted = (netGroupSpending >= 0 ? "+" : "-") + formatRupiah(Math.abs(netGroupSpending));

    groupEl.innerHTML = `
      <div class="flex items-center justify-between px-1 py-0.5">
        <div class="flex items-center gap-2">
          <span class="text-sm font-semibold text-on-surface">${group.label}</span>
          ${group.sub ? `<span class="text-xs text-on-surface-variant font-normal">${group.sub}</span>` : ""}
        </div>
        <span class="font-mono text-[10px] text-outline uppercase font-medium">${group.items.length} TXS • ${groupSpendingFormatted}</span>
      </div>
      <div class="flex flex-col gap-1.5 w-full cards-container"></div>
    `;

    const cardsContainer = groupEl.querySelector(".cards-container");
    group.items.forEach((tx) => {
      const isIncome = tx.type === "income";
      const card = document.createElement("div");
      card.className = "group w-full bg-surface-container hover:bg-surface-container-high rounded-xl p-3 flex items-center justify-between transition-all duration-150 active:scale-[0.98] cursor-pointer shadow-sm border border-white/5";

      const amountColor = isIncome ? "text-primary" : "text-secondary-fixed-dim";
      const amountPrefix = isIncome ? "+" : "-";
      const icon = getCategoryIcon(tx.category, tx.payee);

      card.innerHTML = `
        <div class="flex items-center gap-3 min-w-0">
          <div class="w-9 h-9 rounded-lg bg-surface-container-high ${isIncome ? "text-primary" : "text-secondary"} flex items-center justify-center shrink-0">
            <span class="material-symbols-outlined text-[18px]">${icon}</span>
          </div>
          <div class="flex flex-col min-w-0">
            <span class="text-sm font-medium text-on-surface truncate">${tx.payee}</span>
            <div class="flex items-center gap-1.5 text-[11px] mt-0.5">
              <span class="text-primary-fixed-dim font-medium">${tx.category}</span>
              <span class="text-outline/50">•</span>
              <span class="font-mono text-[10px] text-on-surface-variant uppercase font-medium">${tx.channel}</span>
            </div>
            ${tx.account ? `<span class="font-mono text-[10px] text-outline truncate max-w-[220px] mt-0.5">${tx.account}</span>` : ""}
          </div>
        </div>
        <div class="flex flex-col items-end shrink-0 pl-2">
          <span class="font-mono text-xs font-semibold ${amountColor}">${amountPrefix}${formatRupiah(tx.amount)}</span>
        </div>
      `;

      card.addEventListener("click", () => openTransactionModal(tx));
      cardsContainer.appendChild(card);
    });

    feed.appendChild(groupEl);
  });
}

// 7. Transaction Detail Modal
const modalBackdrop = document.getElementById("tx-modal-backdrop");
const modalCard = document.getElementById("tx-modal-card");

function openTransactionModal(tx) {
  const isIncome = tx.type === "income";
  document.getElementById("modal-payee").textContent = tx.payee;
  document.getElementById("modal-meta").textContent = `${isIncome ? "Income Record" : "Expense Record"} • ${tx.date || ""}`;
  document.getElementById("modal-amount").textContent = (isIncome ? "+" : "-") + formatRupiah(tx.amount);
  document.getElementById("modal-amount").className = `text-2xl font-mono font-semibold tracking-tight ${isIncome ? "text-primary" : "text-secondary"}`;
  document.getElementById("modal-method").textContent = `${tx.channel || ""} • ${tx.account || ""}`;
  document.getElementById("modal-category").textContent = tx.category || "—";
  const subCatEl = document.getElementById("modal-sub-category");
  if (subCatEl) {
    subCatEl.textContent = tx.sub_category || "—";
  }
  document.getElementById("modal-icon").textContent = getCategoryIcon(tx.category, tx.payee);

  modalBackdrop.classList.remove("hidden");
  modalBackdrop.classList.add("flex");
  setTimeout(() => {
    modalCard.classList.remove("translate-y-full");
  }, 10);
}

function closeTransactionModal() {
  modalCard.classList.add("translate-y-full");
  setTimeout(() => {
    modalBackdrop.classList.add("hidden");
    modalBackdrop.classList.remove("flex");
  }, 250);
}

document.getElementById("modal-close-btn").addEventListener("click", closeTransactionModal);
document.getElementById("modal-done-btn").addEventListener("click", closeTransactionModal);
modalBackdrop.addEventListener("click", (e) => {
  if (e.target === modalBackdrop) closeTransactionModal();
});
document.getElementById("modal-receipt-btn").addEventListener("click", () => {
  showToast("Record exported");
  closeTransactionModal();
});

// 8. Search & Filters in Records
const searchInput = document.getElementById("records-search-input");
const clearSearchBtn = document.getElementById("clear-search-btn");
let activeFilter = "all";

searchInput.addEventListener("input", () => {
  const val = searchInput.value.trim();
  clearSearchBtn.classList.toggle("hidden", val.length === 0);
  clearSearchBtn.classList.toggle("flex", val.length > 0);
  renderRecords(val, activeFilter);
});

clearSearchBtn.addEventListener("click", () => {
  searchInput.value = "";
  clearSearchBtn.classList.add("hidden");
  clearSearchBtn.classList.remove("flex");
  renderRecords("", activeFilter);
  searchInput.focus();
});

document.querySelectorAll(".records-filter-pill").forEach((pill) => {
  pill.addEventListener("click", () => {
    document.querySelectorAll(".records-filter-pill").forEach((p) => {
      p.className =
        "records-filter-pill flex-shrink-0 h-8 px-3 rounded-full font-mono text-[11px] uppercase tracking-wider transition-all flex items-center gap-1 bg-surface-container-high text-on-surface-variant hover:text-on-surface active:scale-95";
    });
    pill.className = "records-filter-pill flex-shrink-0 h-8 px-3 rounded-full font-mono text-[11px] uppercase tracking-wider transition-all flex items-center gap-1 bg-primary text-on-primary shadow-sm font-semibold active:scale-95";

    activeFilter = pill.getAttribute("data-filter");
    renderRecords(searchInput.value.trim(), activeFilter);
  });
});

// 9. Manual Sync Triggers
if (syncNowBtn) {
  syncNowBtn.addEventListener("click", () => fetchSheetData(true));
}
if (syncStatusBadge) {
  syncStatusBadge.addEventListener("click", () => fetchSheetData(true));
}

// 10. Add Transaction Handler
function initAddView() {
  const chipsGrid = document.getElementById("category-chips-grid");
  chipsGrid.innerHTML = "";

  const categoryOptions = [
    { name: "Internet", icon: "wifi", short: "Internet" },
    { name: "Subscription", icon: "subscriptions", short: "Subs" },
    { name: "Transport", icon: "directions_car", short: "Transport" },
    { name: "Misc", icon: "category", short: "Misc" },
    { name: "Donation", icon: "volunteer_activism", short: "Donation" },
    { name: "Daily Expense", icon: "shopping_bag", short: "Daily" },
  ];

  categoryOptions.forEach((opt) => {
    const isSelected = opt.name === newTxCategory;
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `category-chip flex flex-col items-center justify-center p-2 rounded-xl transition-all active:scale-95 ${
      isSelected ? "bg-surface-container-high text-primary shadow-sm border border-primary/30" : "bg-surface-container text-on-surface-variant border border-transparent"
    }`;
    btn.innerHTML = `
      <div class="w-8 h-8 rounded-lg ${isSelected ? "bg-primary/20 text-primary" : "bg-surface-container-high text-on-surface"} flex items-center justify-center mb-1">
        <span class="material-symbols-outlined text-[18px]">${opt.icon}</span>
      </div>
      <span class="text-[10px] font-mono text-center truncate w-full">${opt.short}</span>
    `;

    btn.addEventListener("click", () => {
      newTxCategory = opt.name;
      document.getElementById("add-selected-cat-label").textContent = opt.name;
      document.querySelectorAll(".category-chip").forEach((c) => {
        c.className = "category-chip flex flex-col items-center justify-center p-2 rounded-xl transition-all active:scale-95 bg-surface-container text-on-surface-variant border border-transparent";
        c.querySelector("div").className = "w-8 h-8 rounded-lg bg-surface-container-high text-on-surface flex items-center justify-center mb-1";
      });
      btn.className = "category-chip flex flex-col items-center justify-center p-2 rounded-xl transition-all active:scale-95 bg-surface-container-high text-primary shadow-sm border border-primary/30";
      btn.querySelector("div").className = "w-8 h-8 rounded-lg bg-primary/20 text-primary flex items-center justify-center mb-1";
    });

    chipsGrid.appendChild(btn);
  });

  // Type Toggle (Expense / Income)
  const btnExpense = document.getElementById("btn-type-expense");
  const btnIncome = document.getElementById("btn-type-income");
  const currencySymbol = document.getElementById("input-currency-symbol");

  btnExpense.addEventListener("click", () => {
    newTxType = "expense";
    btnExpense.className = "flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold transition-all duration-200 bg-secondary-container text-on-secondary-container shadow-sm active:scale-98";
    btnIncome.className = "flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold transition-all duration-200 text-on-surface-variant hover:text-on-surface active:scale-98";
    currencySymbol.className = "text-xl font-mono text-secondary select-none";
  });

  btnIncome.addEventListener("click", () => {
    newTxType = "income";
    btnIncome.className = "flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold transition-all duration-200 bg-primary-container text-on-primary-container shadow-sm active:scale-98";
    btnExpense.className = "flex-1 py-2 rounded-lg flex items-center justify-center gap-1.5 text-xs font-semibold transition-all duration-200 text-on-surface-variant hover:text-on-surface active:scale-98";
    currencySymbol.className = "text-xl font-mono text-primary select-none";
  });

  const bankSelect = document.getElementById("form-bank-select");
  const dateInput = document.getElementById("form-date-input");
  const salaryMonthBadge = document.getElementById("form-salary-month-badge");

  function updateSalaryMonthPreview() {
    if (!dateInput || !salaryMonthBadge) return;
    const sm = calculateSalaryMonth(dateInput.value);
    const label = formatMonthLabel(sm);
    salaryMonthBadge.textContent = `Salary: ${label.short}`;
  }

  if (dateInput) {
    dateInput.value = getLocalTodayStr();
    updateSalaryMonthPreview();
    dateInput.addEventListener("change", updateSalaryMonthPreview);
  }

  function updateAmountChannelPreview() {
    const bank = bankSelect ? bankSelect.value : "BCA";
    document.getElementById("amount-channel-preview").innerHTML = `
      <span class="material-symbols-outlined text-[12px] text-primary">swap_horiz</span>
      <span>IDR • ${bank} · ${newTxChannel}</span>
    `;
  }

  if (bankSelect) {
    bankSelect.addEventListener("change", updateAmountChannelPreview);
  }

  // Channel Pills
  document.querySelectorAll(".channel-pill").forEach((pill) => {
    pill.addEventListener("click", () => {
      document.querySelectorAll(".channel-pill").forEach((p) => {
        p.className = "channel-pill py-2 px-1 rounded-lg bg-surface-container text-on-surface-variant font-mono text-[11px] text-center font-medium active:scale-95 transition-all hover:text-on-surface border border-transparent";
      });
      pill.className = "channel-pill py-2 px-1 rounded-lg bg-primary/20 text-primary font-mono text-[11px] text-center font-medium border border-primary/30 active:scale-95 transition-all";
      newTxChannel = pill.getAttribute("data-channel");
      updateAmountChannelPreview();
    });
  });

  // Amount
  const amountDisplay = document.getElementById("keypad-amount-display");
  // amountDisplay.textContent = Number(newTxAmountStr).toLocaleString("id-ID");
  amountDisplay.value = Number(newTxAmountStr).toLocaleString("id-ID");

  function updateAmount(key) {
    if (key === "backspace" || key === "Backspace") {
      if (newTxAmountStr.length > 1) {
        newTxAmountStr = newTxAmountStr.slice(0, -1);
      } else {
        newTxAmountStr = "0";
      }
    } else if (key === "000") {
      if (newTxAmountStr !== "0" && newTxAmountStr.length <= 7) {
        newTxAmountStr += "000";
      }
    } else {
      if (newTxAmountStr === "0") {
        newTxAmountStr = key;
      } else if (newTxAmountStr.length < 9) {
        newTxAmountStr += key;
      }
    }
    // amountDisplay.textContent = Number(newTxAmountStr).toLocaleString("id-ID");
    amountDisplay.value = Number(newTxAmountStr).toLocaleString("id-ID");
  }

  // Amount - Typing directly in the box
  amountDisplay.addEventListener("input", () => {
    const digits = amountDisplay.value.replace(/\D/g, "");

    // Take only the first 9 digits or 0 if there's nothing
    newTxAmountStr = String(Number(digits.slice(0, 9) || "0"));

    amountDisplay.value = String(Number(newTxAmountStr).toLocaleString("id-ID"));
  });

  // Amount - Input using keyboard
  document.addEventListener("keydown", (event) => {
    if (currentTab !== "add" || event.target.tagName === "INPUT") {
      return;
    }
    if (("0123456789".includes(event.key) && event.key.length === 1) || event.key === "Backspace") {
      updateAmount(event.key);
    }
  });

  // Amount - Input using keypad
  document.querySelectorAll(".keypad-key").forEach((keyEl) => {
    keyEl.addEventListener("click", () => {
      const key = keyEl.getAttribute("data-key");
      updateAmount(key);
    });
  });

  // Save Transaction
  const saveBtn = document.getElementById("save-transaction-btn");
  saveBtn.addEventListener("click", async () => {
    const amountNum = parseInt(newTxAmountStr, 10);
    if (!amountNum || amountNum <= 0) {
      showToast("Please enter a valid amount", "error");
      return;
    }

    const merchant = document.getElementById("form-merchant-input").value.trim() || "Transaction";
    const bank = document.getElementById("form-bank-select").value;
    const inputDate = dateInput && dateInput.value ? dateInput.value : getLocalTodayStr();
    const salaryMonth = calculateSalaryMonth(inputDate);
    const txTypeLabel = newTxType === "income" ? "Income" : "Expense";

    const newTx = {
      id: "pwa-" + Date.now(),
      date: inputDate,
      salary_month: salaryMonth,
      payee: merchant,
      note: "",
      channel: newTxChannel,
      account: bank,
      category: newTxCategory,
      sub_category: "",
      type: newTxType,
      amount: amountNum,
    };

    saveBtn.disabled = true;
    saveBtn.innerHTML = `
      <span class="material-symbols-outlined text-[18px] animate-spin">refresh</span>
      <span>Saving to Sheet...</span>
    `;

    try {
      if (API_URL) {
        const payload = {
          action: "addTransaction",
          salary_month: `${salaryMonth}-01`,
          date: inputDate,
          bank_name: bank,
          spending_channel: newTxChannel,
          merchant: merchant,
          category: newTxCategory,
          sub_category: "",
          amount: amountNum,
          transaction_type: txTypeLabel,
        };

        const res = await fetch(
          API_URL,
          getLedgerFetchOptions({
            method: "POST",
            headers: { "Content-Type": "text/plain;charset=utf-8" },
            body: JSON.stringify(payload),
          }),
        );
        if (res.status === 401 && isUsingVercelProxy()) {
          serverAuthenticated = false;
          lockApp();
          throw new Error("Session expired. Please unlock with your password.");
        }

        if (!res.ok) throw new Error("HTTP error " + res.status);
        const result = await res.json();
        if (result.status !== "success") {
          throw new Error(result.message || "Apps Script failed to save transaction");
        }
      }

      transactions.unshift(newTx);
      localStorage.setItem("ledgerly_sheet_records", JSON.stringify(transactions));
      selectedSalaryMonth = salaryMonth;

      updateCategoryBudgets();
      renderOverview();
      renderRecords();

      // Reset form inputs
      newTxAmountStr = "0";
      // amountDisplay.textContent = "0";
      amountDisplay.value = "0";
      document.getElementById("form-merchant-input").value = "";

      showToast(API_URL ? `Saved to Sheet: ${formatRupiah(amountNum)} (${merchant})` : `Saved locally: ${formatRupiah(amountNum)}`);
      switchTab("records");
    } catch (err) {
      console.error("Failed to save transaction to sheet:", err);
      showToast("Failed to push to Google Sheet: " + err.message, "error");
    } finally {
      saveBtn.disabled = false;
      saveBtn.innerHTML = `
        <span class="material-symbols-outlined text-[20px]" style="font-variation-settings: 'FILL' 1;">check_circle</span>
        <span>Save Transaction</span>
      `;
    }
  });
}

// 11. CSV Export Action (for selected month)
document.getElementById("export-csv-btn").addEventListener("click", () => {
  const monthTxs = transactions.filter((tx) => {
    const sm = tx.salary_month || (tx.date ? tx.date.substring(0, 7) : "");
    return sm === selectedSalaryMonth;
  });

  let csvContent = "data:text/csv;charset=utf-8,ID,Date,Merchant,Type,Category,SubCategory,Channel,Account,Amount\n";
  monthTxs.forEach((tx) => {
    const row = [
      tx.id,
      tx.date,
      `"${(tx.payee || "").replace(/"/g, '""')}"`,
      tx.type,
      `"${(tx.category || "").replace(/"/g, '""')}"`,
      `"${(tx.sub_category || "").replace(/"/g, '""')}"`,
      tx.channel,
      `"${(tx.account || "").replace(/"/g, '""')}"`,
      tx.amount,
    ].join(",");
    csvContent += row + "\n";
  });

  const encodedUri = encodeURI(csvContent);
  const link = document.createElement("a");
  link.setAttribute("href", encodedUri);
  link.setAttribute("download", `ledgerly_${selectedSalaryMonth}_records.csv`);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  showToast(`Exported ${monthTxs.length} records for ${formatMonthLabel(selectedSalaryMonth).full}`);
});

// 12. Toast Notification
let toastTimer = null;
function showToast(message, type = "success") {
  const toast = document.getElementById("toast-notification");
  const msgEl = document.getElementById("toast-message");
  const iconEl = document.getElementById("toast-icon");

  msgEl.textContent = message;
  iconEl.textContent = type === "error" ? "error" : "check_circle";
  iconEl.className = type === "error" ? "material-symbols-outlined text-secondary text-[18px]" : "material-symbols-outlined text-primary text-[18px]";

  clearTimeout(toastTimer);
  toast.classList.remove("opacity-0", "translate-y-3");
  toast.classList.add("opacity-100", "translate-y-0");

  toastTimer = setTimeout(() => {
    toast.classList.remove("opacity-100", "translate-y-0");
    toast.classList.add("opacity-0", "translate-y-3");
  }, 2200);
}

// 13. Theme Switcher (Dark / Light)
function applyTheme(theme) {
  const isLight = theme === "light";
  document.documentElement.classList.toggle("light", isLight);
  document.documentElement.classList.toggle("dark", !isLight);
  if (themeIcon) {
    themeIcon.textContent = isLight ? "light_mode" : "dark_mode";
  }
  const themeMeta = document.querySelector('meta[name="theme-color"]');
  if (themeMeta) {
    themeMeta.setAttribute("content", isLight ? "#f4f7fc" : "#0b1326");
  }
  try {
    localStorage.setItem("ledgerly_theme", isLight ? "light" : "dark");
  } catch (e) {}
}

// Initialize saved theme on load
applyTheme(localStorage.getItem("ledgerly_theme") === "light" ? "light" : "dark");

themeToggleBtn.addEventListener("click", () => {
  const currentlyLight = document.documentElement.classList.contains("light");
  applyTheme(currentlyLight ? "dark" : "light");
});

// 14. PWA Service Worker
if ("serviceWorker" in navigator) {
  window.addEventListener("load", () => {
    navigator.serviceWorker.register("./sw.js").then(
      (reg) => console.log("PWA Service Worker registered:", reg.scope),
      (err) => console.log("PWA Service Worker registration failed:", err),
    );
  });
}

// 15. Security: Password & WebAuthn Fingerprint Lock
const BIOMETRIC_CRED_KEY = "ledgerly_biometric_cred_id";
const SESSION_UNLOCK_KEY = "ledgerly_unlocked";

const appShell = document.getElementById("app-shell");
const lockScreen = document.getElementById("app-lock-screen");
const lockForm = document.getElementById("lock-form");
const lockPasswordInput = document.getElementById("lock-password-input");
const lockErrorMsg = document.getElementById("lock-error-msg");
const lockBiometricBtn = document.getElementById("lock-biometric-btn");
const lockToggleVisibility = document.getElementById("lock-toggle-visibility");
const lockVisibilityIcon = document.getElementById("lock-visibility-icon");
const biometricSetupBtn = document.getElementById("biometric-setup-btn");
const lockAppBtn = document.getElementById("lock-app-btn");

async function sha256Hex(text) {
  const data = new TextEncoder().encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(hashBuffer))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function bufToBase64(buffer) {
  const bytes = new Uint8Array(buffer);
  let binary = "";
  bytes.forEach((b) => {
    binary += String.fromCharCode(b);
  });
  return btoa(binary);
}

function base64ToBuf(base64) {
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function isBiometricSupported() {
  if (!window.PublicKeyCredential || !navigator.credentials) return false;
  try {
    return await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch (e) {
    return false;
  }
}

async function refreshBiometricUI() {
  const supported = await isBiometricSupported();
  const enrolledId = localStorage.getItem(BIOMETRIC_CRED_KEY);
  const lockEnabled = isUsingVercelProxy() ? serverAuthRequired : Boolean(APP_PASSWORD_HASH);
  const canUseBiometricUnlock = supported && enrolledId && (!isUsingVercelProxy() || serverAuthenticated);

  if (lockBiometricBtn) {
    if (canUseBiometricUnlock) {
      lockBiometricBtn.classList.remove("hidden");
      lockBiometricBtn.classList.add("flex");
    } else {
      lockBiometricBtn.classList.add("hidden");
      lockBiometricBtn.classList.remove("flex");
    }
  }

  if (biometricSetupBtn) {
    if (supported && lockEnabled) {
      biometricSetupBtn.classList.remove("hidden");
      biometricSetupBtn.classList.add("flex");
      biometricSetupBtn.title = enrolledId ? "Fingerprint Unlock Enabled (Tap to Re-enroll or Remove)" : "Enable Fingerprint Unlock";
      biometricSetupBtn.classList.toggle("text-primary", Boolean(enrolledId));
    } else {
      biometricSetupBtn.classList.add("hidden");
      biometricSetupBtn.classList.remove("flex");
    }
  }

  if (lockAppBtn) {
    if (lockEnabled) {
      lockAppBtn.classList.remove("hidden");
      lockAppBtn.classList.add("flex");
    }
  }
}

async function enrollBiometric() {
  const supported = await isBiometricSupported();
  if (!supported) {
    showToast("Biometrics not supported on this device/browser", "error");
    return;
  }

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);
    const userId = new Uint8Array(16);
    crypto.getRandomValues(userId);

    const credential = await navigator.credentials.create({
      publicKey: {
        challenge: challenge,
        rp: { name: "Ledgerly Finance Tracker" },
        user: {
          id: userId,
          name: "ledgerly-owner",
          displayName: "Ledgerly Owner",
        },
        pubKeyCredParams: [
          { type: "public-key", alg: -7 },
          { type: "public-key", alg: -257 },
        ],
        authenticatorSelection: {
          authenticatorAttachment: "platform",
          userVerification: "required",
          residentKey: "preferred",
        },
        timeout: 60000,
      },
    });

    if (credential && credential.rawId) {
      localStorage.setItem(BIOMETRIC_CRED_KEY, bufToBase64(credential.rawId));
      await refreshBiometricUI();
      showToast("Fingerprint unlock enabled for this device");
    }
  } catch (err) {
    console.warn("Biometric enrollment cancelled/failed:", err);
    showToast("Fingerprint setup cancelled", "error");
  }
}

async function unlockWithBiometric() {
  const enrolledId = localStorage.getItem(BIOMETRIC_CRED_KEY);
  if (!enrolledId) return;

  if (lockErrorMsg) lockErrorMsg.classList.add("hidden");

  try {
    const challenge = new Uint8Array(32);
    crypto.getRandomValues(challenge);

    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge: challenge,
        allowCredentials: [
          {
            id: base64ToBuf(enrolledId),
            type: "public-key",
            transports: ["internal"],
          },
        ],
        userVerification: "required",
        timeout: 60000,
      },
    });

    if (assertion) {
      unlockApp();
    }
  } catch (err) {
    console.warn("Biometric unlock failed:", err);
    if (lockErrorMsg) {
      lockErrorMsg.textContent = "Fingerprint not recognized. Please use password.";
      lockErrorMsg.classList.remove("hidden");
    }
  }
}

function lockApp() {
  sessionStorage.removeItem(SESSION_UNLOCK_KEY);
  if (appShell) appShell.classList.add("pointer-events-none", "select-none", "blur-md");
  if (lockScreen) {
    lockScreen.classList.remove("hidden");
    lockScreen.classList.add("flex");
  }
  if (lockPasswordInput) {
    lockPasswordInput.value = "";
    lockPasswordInput.focus();
  }
  if (lockErrorMsg) lockErrorMsg.classList.add("hidden");
  refreshBiometricUI();
}

function unlockApp() {
  sessionStorage.setItem(SESSION_UNLOCK_KEY, "true");
  if (appShell) appShell.classList.remove("pointer-events-none", "select-none", "blur-md");
  if (lockScreen) {
    lockScreen.classList.add("hidden");
    lockScreen.classList.remove("flex");
  }
  if (lockErrorMsg) lockErrorMsg.classList.add("hidden");

  bootApp();
}

let appBooted = false;
function bootApp() {
  if (!appBooted) {
    appBooted = true;
    updateCategoryBudgets();
    renderRecords();
    initAddView();
    renderOverview();
    switchTab("overview");
    fetchSheetData(false);
  } else {
    renderOverview();
    renderRecords();
  }
}

if (lockToggleVisibility && lockPasswordInput && lockVisibilityIcon) {
  lockToggleVisibility.addEventListener("click", () => {
    const isHidden = lockPasswordInput.type === "password";
    lockPasswordInput.type = isHidden ? "text" : "password";
    lockVisibilityIcon.textContent = isHidden ? "visibility_off" : "visibility";
  });
}

if (lockForm) {
  lockForm.addEventListener("submit", async (e) => {
    e.preventDefault();
    const entered = lockPasswordInput ? lockPasswordInput.value : "";
    if (!entered) {
      if (lockErrorMsg) {
        lockErrorMsg.textContent = "Please enter your password.";
        lockErrorMsg.classList.remove("hidden");
      }
      return;
    }

    if (isUsingVercelProxy()) {
      try {
        const res = await fetch("/api/login", {
          method: "POST",
          credentials: "same-origin",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ password: entered }),
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok && data.status === "success") {
          serverAuthenticated = true;
          unlockApp();
        } else {
          if (lockErrorMsg) {
            lockErrorMsg.textContent = data.message || "Incorrect password. Try again.";
            lockErrorMsg.classList.remove("hidden");
          }
          if (lockPasswordInput) {
            lockPasswordInput.value = "";
            lockPasswordInput.focus();
          }
        }
      } catch (err) {
        if (lockErrorMsg) {
          lockErrorMsg.textContent = "Unable to verify password. Check your connection.";
          lockErrorMsg.classList.remove("hidden");
        }
      }
      return;
    }

    const enteredHash = await sha256Hex(entered);
    if (enteredHash === APP_PASSWORD_HASH) {
      unlockApp();
    } else {
      if (lockErrorMsg) {
        lockErrorMsg.textContent = "Incorrect password. Try again.";
        lockErrorMsg.classList.remove("hidden");
      }
      if (lockPasswordInput) {
        lockPasswordInput.value = "";
        lockPasswordInput.focus();
      }
    }
  });
}

if (lockBiometricBtn) {
  lockBiometricBtn.addEventListener("click", unlockWithBiometric);
}

if (biometricSetupBtn) {
  biometricSetupBtn.addEventListener("click", () => {
    const enrolledId = localStorage.getItem(BIOMETRIC_CRED_KEY);
    if (enrolledId) {
      localStorage.removeItem(BIOMETRIC_CRED_KEY);
      refreshBiometricUI();
      showToast("Fingerprint unlock disabled on this device");
    } else {
      enrollBiometric();
    }
  });
}

if (lockAppBtn) {
  lockAppBtn.addEventListener("click", lockApp);
}

// Initial Security Gate & Boot
async function initSecurityAndBoot() {
  // On Vercel (no local config.js), fetch non-sensitive auth status from /api/config
  if (isUsingVercelProxy()) {
    try {
      const res = await fetch("/api/config", { cache: "no-store", credentials: "same-origin" });
      if (res.ok) {
        const cfg = await res.json();
        serverAuthRequired = Boolean(cfg.authRequired);
        serverAuthenticated = Boolean(cfg.authenticated);
      }
    } catch (err) {
      console.warn("Unable to load /api/config:", err);
      serverAuthRequired = true;
      serverAuthenticated = false;
    }

    await refreshBiometricUI();
    if (!serverAuthRequired || (serverAuthenticated && sessionStorage.getItem(SESSION_UNLOCK_KEY) === "true")) {
      unlockApp();
    } else {
      lockApp();
      if (serverAuthenticated && localStorage.getItem(BIOMETRIC_CRED_KEY)) {
        unlockWithBiometric();
      }
    }
    return;
  }

  await refreshBiometricUI();
  if (!APP_PASSWORD_HASH || sessionStorage.getItem(SESSION_UNLOCK_KEY) === "true") {
    unlockApp();
  } else {
    lockApp();
  }
}

initSecurityAndBoot();
