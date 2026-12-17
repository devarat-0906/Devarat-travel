const API_URL = "https://onrender.com";

const CURR_RATES = {
    RUB: { rate: 1, sym: "₽" },
    USD: { rate: 0.0105, sym: "\$" },
    EUR: { rate: 0.0098, sym: "€" },
    KZT: { rate: 5.15, sym: "₸" }
};

const VISA_RULES_RU = {
    "Ереван": "🛂 Без визы • Въезд по внутреннему или загранпаспорту РФ",
    "Стамбул": "🛂 Без визы до 60 дней • Нужен загранпаспорт (от 120 дней)",
    "Анталья": "🛂 Без визы до 60 дней • Нужен загранпаспорт (от 120 дней)",
    "Дубай": "🛂 Без визы до 90 дней • Бесплатный штамп по прилёте",
    "Тбилиси": "🛂 Без визы до 1 года • Нужен действующий загранпаспорт",
    "Баку": "🛂 Без визы до 90 дней • Нужен действующий загранпаспорт",
    "Ташкент": "🛂 Без визы • Нужен действующий загранпаспорт",
    "Алматы": "🛂 Без визы • Можно въехать по внутреннему паспорту РФ",
    "Белград": "🛂 Без визы до 30 дней • Нужен действующий загранпаспорт",
    "Бангкок": "🛂 Без визы до 60 дней • Нужен загранпаспорт",
    "Пхукет": "🛂 Без визы до 60 дней • Нужен загранпаспорт",
    "Пекин": "🛂 Безвизовый транзит 144 ч или виза КНР",
    "Париж": "🛂 Требуется действующая шенгенская виза (тип C)",
    "Рим": "🛂 Требуется действующая шенгенская виза (тип C)",
    "Лондон": "🛂 Требуется национальная виза Великобритании"
};

function safeReadStorage(key, fallback) {
    try {
        const raw = localStorage.getItem(key);
        return raw ? JSON.parse(raw) : fallback;
    } catch (e) {
        return fallback;
    }
}

let state = {
    mode: "avia",
    isMulti: false,
    sort: "cheap",
    pax: 1,
    cabin: "eco",
    curr: localStorage.getItem("devavia_curr") || "RUB",
    dark: localStorage.getItem("devavia_theme") === "dark",
    seat: "14A",
    exploreTag: "all",
    maxBudgetRub: 50000,
    selectedCalDay: "",
    filters: {
        direct: false,
        withBagPrice: false,
        noNight: false,
        maxHours: 48,
        cancel: false,
        food: false,
        timeSlot: "all",
        airline: "all",
        airport: "all"
    },
    user: safeReadStorage("devarat_travel_user", null),
    bookings: safeReadStorage("devarat_travel_bookings", []),
    favorites: safeReadStorage("devavia_favorites", []),
    alerts: safeReadStorage("devavia_alerts", []),
    recent: safeReadStorage("devavia_recent", [
        { from: "Москва", to: "Ереван" },
        { from: "Москва", to: "Стамбул" },
        { from: "Москва", to: "Сочи" }
    ])
};

const tmr = new Date(Date.now() + 86400000 * 7).toISOString().split("T")[0];
const tmr2 = new Date(Date.now() + 86400000 * 11).toISOString().split("T")[0];

let multiLegs = [
    { from: "Москва", to: "Стамбул", date: tmr },
    { from: "Стамбул", to: "Рим", date: tmr2 }
];

let rawOffers = [];
let filteredOffers = [];
let isLiveSearch = false;
let exploreOffersCache = [];

function initApp() {
    const currEl = document.getElementById("currSelect");
    if (currEl) currEl.value = state.curr;
    if (state.dark) {
        document.documentElement.setAttribute("data-theme", "dark");
        const tb = document.getElementById("themeBtn");
        if (tb) tb.textContent = "☀️";
    }
    const d1 = document.getElementById("dateFrom");
    const c1 = document.getElementById("checkInDate");
    const c2 = document.getElementById("checkOutDate");
    if (d1) d1.value = tmr;
    if (c1) c1.value = tmr;
    if (c2) c2.value = new Date(Date.now() + 86400000 * 14).toISOString().split("T")[0];

    renderAuthBtn();
    drawRecentBar();
    renderExplore();
    renderResults();
}

function toggleMultiRouteMode() {
    state.isMulti = !state.isMulti;
    const btn = document.getElementById("toggleMultiBtn");
    if (state.isMulti) {
        switchMode("avia");
        document.getElementById("transportPanel").style.display = "none";
        document.getElementById("multiRoutePanel").style.display = "block";
        btn.textContent = "← Простой маршрут";
        renderMultiLegs();
    } else {
        document.getElementById("multiRoutePanel").style.display = "none";
        document.getElementById("transportPanel").style.display = "block";
        btn.textContent = "🔀 Сложный маршрут";
        renderResults();
    }
}

function renderMultiLegs() {
    const box = document.getElementById("multiLegsContainer");
    let html = "";
    for (let i = 0; i < multiLegs.length; i++) {
        const leg = multiLegs[i];
        html += '<div class="multi-leg-row">';
        html += '<div class="field-box"><label>Сегмент ' + (i + 1) + ': Откуда</label>';
        html += '<input type="text" value="' + leg.from + '" list="citiesList" oninput="fetchLivePlaces(this.value)" onchange="multiLegs[' + i + '].from=this.value"></div>';
        html += '<div class="field-box"><label>Куда</label>';
        html += '<input type="text" value="' + leg.to + '" list="citiesList" oninput="fetchLivePlaces(this.value)" onchange="multiLegs[' + i + '].to=this.value"></div>';
        html += '<div class="field-box"><label>Дата</label>';
        html += '<input type="date" value="' + leg.date + '" onchange="multiLegs[' + i + '].date=this.value"></div>';
        html += multiLegs.length > 2 ? '<button type="button" class="btn btn-outline btn-sm" style="color:var(--danger);" onclick="removeMultiLeg(' + i + ')">✕</button>' : '<div></div>';
        html += '</div>';
    }
    box.innerHTML = html;
}

function addMultiLeg() {
    if (multiLegs.length >= 4) { showToast("Максимум 4 сегмента в одном маршруте"); return; }
    const last = multiLegs[multiLegs.length - 1];
    multiLegs.push({ from: last.to, to: "Москва", date: tmr2 });
    renderMultiLegs();
}

function removeMultiLeg(idx) {
    multiLegs.splice(idx, 1);
    renderMultiLegs();
}

async function runMultiSearch() {
    const box = document.getElementById("resultsContainer");
    document.getElementById("calBox").style.display = "none";
    const routeTitle = multiLegs.map(function(l) { return l.from; }).join(" → ") + " → " + multiLegs[multiLegs.length - 1].to;
    document.getElementById("resHeading").textContent = "Сложный маршрут: " + routeTitle;
    box.innerHTML = '<div class="card-box" style="text-align:center; padding:30px;">🔀 Подбираем стыковочные сегменты...</div>';

    let combinedOffers = [];
    for (let i = 0; i < multiLegs.length; i++) {
        const leg = multiLegs[i];
        try {
            const url = API_URL + "/flights?origin_city=" + encodeURIComponent(leg.from) + "&destination_city=" + encodeURIComponent(leg.to) + "&depart_date=" + leg.date;
            const res = await fetch(url);
            const data = await res.json();
            if (data.flights && data.flights.length > 0) {
                const best = data.flights[0];
                best.badge = "Сегмент " + (i + 1) + " из " + multiLegs.length;
                combinedOffers.push(best);
            }
        } catch (e) {}
    }

    rawOffers = combinedOffers;
    isLiveSearch = true;
    buildSidebarFilters();
    applyFiltersAndDraw();
}

function openAlertModal() {
    const from = document.getElementById("fromCity").value || "Москва";
    const to = document.getElementById("toCity").value || "Ереван";
    const routeName = from + " → " + to;
    const minRub = (filteredOffers.length > 0) ? filteredOffers[0].price : 15000;
    const suggestedRub = Math.round(minRub * 0.9);

    const body = document.getElementById("alertBody");
    let html = '<h3>🔔 Следить за ценой</h3>';
    html += '<p style="font-size:13px; color:var(--text-muted); margin:6px 0 14px;">Маршрут: <strong>' + routeName + '</strong> (сейчас от ' + fmtPrice(minRub) + ')</p>';
    html += '<form onsubmit="submitPriceAlert(event, \'' + routeName + '\', ' + minRub + ')">';
    html += '<div class="form-group"><label>Ваш Email для уведомлений</label><input type="email" id="alertEmail" required value="' + (state.user ? state.user.email : '') + '" placeholder="mail@example.com"></div>';
    html += '<div class="form-group"><label>Желаемая цена (в ₽)</label><input type="number" id="alertTarget" required value="' + suggestedRub + '"></div>';
    html += '<button type="submit" class="btn btn-primary" style="width:100%;">Сохранить подписку</button></form>';
    body.innerHTML = html;
    document.getElementById("alertModal").classList.add("open");
}

async function submitPriceAlert(e, routeName, curRub) {
    e.preventDefault();
    const em = document.getElementById("alertEmail").value;
    const target = parseInt(document.getElementById("alertTarget").value, 10) || curRub;
    try {
        await fetch(API_URL + "/alerts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ user_email: em, route: routeName, target_price: target, current_price: curRub })
        });
    } catch (err) {}
    state.alerts.unshift({ route: routeName, target_price: target, current_price: curRub, date: new Date().toLocaleDateString("ru-RU") });
    localStorage.setItem("devavia_alerts", JSON.stringify(state.alerts));
    closeModals();
    showToast("🔔 Подписка сохранена! Доступна во вкладке «Билеты»");
}

function updatePaxAndClass(val) {
    const parts = val.split("_");
    state.pax = parseInt(parts[0], 10) || 1;
    state.cabin = parts[1] || "eco";
    renderLiveCalFromOffers();
    applyFiltersAndDraw();
}

function calcFinalRub(baseRub) {
    const mult = state.cabin === "biz" ? 2.4 : 1;
    const bagMult = state.filters.withBagPrice ? 1.15 : 1;
    return Math.round(baseRub * mult * bagMult * state.pax);
}

function formatRuShortDate(isoStr) {
    if (!isoStr || isoStr.length < 10) return "";
    const d = new Date(isoStr.slice(0, 10));
    return d.toLocaleDateString("ru-RU", { day: "numeric", month: "short", weekday: "short" });
}

function saveRecentSearch(from, to) {
    const list = state.recent.filter(function(x) { return !(x.from === from && x.to === to); });
    list.unshift({ from: from, to: to });
    state.recent = list.slice(0, 5);
    localStorage.setItem("devavia_recent", JSON.stringify(state.recent));
    drawRecentBar();
}

function drawRecentBar() {
    const bar = document.getElementById("recentSearchesBar");
    if (!bar) return;
    if (!state.recent || state.recent.length === 0) { bar.innerHTML = ""; return; }
    let html = '<span>Недавние:</span>';
    for (let i = 0; i < state.recent.length; i++) {
        const r = state.recent[i];
        html += '<button type="button" class="recent-chip" onclick="jumpToRoute(\'' + r.from + '\',\'' + r.to + '\',\'\')">' + r.from + ' → ' + r.to + '</button>';
    }
    bar.innerHTML = html;
}

let logoTapCount = 0;
let logoTapTimer = null;
function handleLogoTap() {
    logoTapCount++;
    clearTimeout(logoTapTimer);
    if (logoTapCount >= 5) {
        logoTapCount = 0;
        openOwnerStats();
        return;
    }
    logoTapTimer = setTimeout(function() {
        logoTapCount = 0;
        openPage("search");
    }, 400);
}

async function openOwnerStats() {
    const body = document.getElementById("statsBody");
    body.innerHTML = '<h3>📊 Статистика владельца devavia</h3><p style="font-size:13px; color:var(--text-muted); margin-top:8px;">Загрузка аналитики...</p>';
    document.getElementById("statsModal").classList.add("open");
    try {
        const res = await fetch(API_URL + "/stats");
        const st = await res.json();
        let topHtml = "";
        for (let i = 0; i < (st.top_routes || []).length; i++) {
            const r = st.top_routes[i];
            topHtml += '<div style="display:flex; justify-content:space-between; font-size:13px; padding:6px 0; border-bottom:1px solid var(--border);"><span>' + r.route + '</span><strong>' + r.count + ' поисков</strong></div>';
        }
        let html = '<h3>📊 Кабинет владельца devavia</h3>';
        html += '<p style="font-size:12px; color:var(--text-muted); margin-top:4px;">Партнёрский маркер: <strong>824231</strong></p>';
        html += '<div class="stat-grid">';
        html += '<div class="stat-box"><div class="stat-num">' + st.searches + '</div><div style="font-size:11px; color:var(--text-muted);">Поисков рейсов</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + st.partner_clicks + '</div><div style="font-size:11px; color:var(--text-muted);">Переходов к оплате</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + st.users + '</div><div style="font-size:11px; color:var(--text-muted);">Пользователей</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + (st.alerts || 0) + '</div><div style="font-size:11px; color:var(--text-muted);">Подписок на цены</div></div>';
        html += '</div><h4 style="font-size:13px; margin:10px 0 6px;">Популярные направления:</h4>';
        html += topHtml || '<p style="font-size:12px; color:var(--text-muted);">Пока нет данных</p>';
        body.innerHTML = html;
    } catch (e) {
        body.innerHTML = '<h3>📊 Статистика временно недоступна</h3>';
    }
}

let placeTimer = null;
function fetchLivePlaces(val) {
    clearTimeout(placeTimer);
    if (!val || val.trim().length < 2) return;
    placeTimer = setTimeout(async function() {
        try {
            const res = await fetch(API_URL + "/places?term=" + encodeURIComponent(val.trim()));
            const list = await res.json();
            if (list && list.length > 0) {
                const dl = document.getElementById("citiesList");
                let opts = "";
                for (let i = 0; i < list.length; i++) {
                    opts += '<option value="' + list[i].name + '">' + list[i].name + ' (' + list[i].code + '), ' + list[i].country + '</option>';
                }
                dl.innerHTML = opts;
            }
        } catch (e) {}
    }, 300);
}

function fmtPrice(rubVal) {
    const c = CURR_RATES[state.curr] || CURR_RATES.RUB;
    const converted = Math.round(rubVal * c.rate);
    return converted.toLocaleString("ru-RU") + " " + c.sym;
}

function changeCurrency(newCurr) {
    state.curr = newCurr;
    localStorage.setItem("devavia_curr", newCurr);
    updateBudgetFilter(state.maxBudgetRub);
    renderLiveCalFromOffers();
    applyFiltersAndDraw();
}

function showToast(msg) {
    const t = document.getElementById("toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("show");
    setTimeout(function() { t.classList.remove("show"); }, 3000);
}

function toggleTheme() {
    state.dark = !state.dark;
    if (state.dark) {
        document.documentElement.setAttribute("data-theme", "dark");
        document.getElementById("themeBtn").textContent = "☀️";
        localStorage.setItem("devavia_theme", "dark");
    } else {
        document.documentElement.removeAttribute("data-theme");
        document.getElementById("themeBtn").textContent = "🌙";
        localStorage.setItem("devavia_theme", "light");
    }
}

function openPage(pageName) {
    const views = document.querySelectorAll(".page-view");
    for (let i = 0; i < views.length; i++) views[i].classList.remove("active");
    document.getElementById("page-" + pageName).classList.add("active");

    const btns = document.querySelectorAll(".nav-tab, .mob-nav-btn");
    for (let i = 0; i < btns.length; i++) {
        btns[i].classList.toggle("active", btns[i].dataset.page === pageName);
    }
    if (pageName === "trips") renderTripsPage();
    if (pageName === "explore") renderExplore();
    window.scrollTo({ top: 0, behavior: "smooth" });
}

function switchMode(m) {
    state.mode = m;
    state.filters.airline = "all";
    state.filters.airport = "all";
    state.filters.timeSlot = "all";
    state.selectedCalDay = "";
    const tabs = document.querySelectorAll(".tab-btn");
    for (let i = 0; i < tabs.length; i++) tabs[i].classList.toggle("active", tabs[i].dataset.mode === m);
    const words = { avia: "авиабилетов", train: "Ж/Д билетов", hotel: "отелей" };
    document.getElementById("heroWord").textContent = words[m];
    document.getElementById("transportPanel").style.display = (m === "avia" && !state.isMulti
