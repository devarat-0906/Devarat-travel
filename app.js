const API_HOST = ["devarat-api", "onrender", "com"].join(".");
const API_URL = window.location.hostname.includes("onrender")
    ? "/api"
    : ("https://" + API_HOST + "/api");

const CURR_RATES = {
    RUB: { rate: 1, sym: "₽" },
    USD: { rate: 0.0105, sym: "$" },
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

const DEFAULT_CHECKLIST = [
    { id: "c1", text: "Проверить срок действия загранпаспорта / паспорта РФ", done: false },
    { id: "c2", text: "Сохранить маршрут-квитанцию и бронь отеля офлайн", done: false },
    { id: "c3", text: "Измерить ручную кладь по требованиям авиакомпании", done: false },
    { id: "c4", text: "Оформить туристическую страховку на даты поездки", done: false },
    { id: "c5", text: "Пройти онлайн-регистрацию за 24 часа до вылета", done: false }
];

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
    mapView: false,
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
    checklist: safeReadStorage("devavia_checklist", DEFAULT_CHECKLIST),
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
let visibleExploreList = [];
let currentAlertRoute = "";
let currentAlertPrice = 0;
let deferredPwaPrompt = null;
let exploreLeafletMap = null;
let exploreMarkersLayer = null;
let lastAdminPass = "";
let homePopularList = [];
let hotTicketIndex = 0;

window.addEventListener("beforeinstallprompt", function(e) {
    e.preventDefault();
    deferredPwaPrompt = e;
    const btn = document.getElementById("installPwaBtn");
    if (btn) btn.style.display = "inline-flex";
});

function installPWA() {
    if (!deferredPwaPrompt) {
        showToast("Откройте меню браузера и нажмите «На экран Домой»");
        return;
    }
    deferredPwaPrompt.prompt();
    deferredPwaPrompt.userChoice.then(function() {
        deferredPwaPrompt = null;
        const btn = document.getElementById("installPwaBtn");
        if (btn) btn.style.display = "none";
    });
}

function registerServiceWorker() {
    if ("serviceWorker" in navigator) {
        navigator.serviceWorker.register("sw.js").catch(function() {});
    }
}

function updateDynamicSeo(from, to, minRub) {
    const pricePart = minRub ? (" от " + fmtPrice(minRub)) : "";
    const titleStr = "Авиабилеты " + from + " — " + to + pricePart + " | devavia";
    document.title = titleStr;
    const og = document.getElementById("ogTitle");
    if (og) og.setAttribute("content", titleStr);
    const md = document.getElementById("metaDesc");
    if (md) md.setAttribute("content", "Купить дешёвые авиабилеты " + from + " — " + to + pricePart + ". Сравнение рейсов, отелей и онлайн-табло на devavia.");
}

function initApp() {
    registerServiceWorker();
    const currEl = document.getElementById("currSelect");
    if (currEl) currEl.value = state.curr;
    if (state.dark) {
        document.documentElement.setAttribute("data-theme", "dark");
        const tb = document.getElementById("themeBtn");
        if (tb) tb.textContent = "☀️";
    }

    renderAuthBtn();

    const pageId = document.body.dataset.pageId || "home";
    const d1 = document.getElementById("dateFrom");
    const c1 = document.getElementById("checkInDate");
    const c2 = document.getElementById("checkOutDate");
    if (d1 && !d1.value) d1.value = tmr;
    if (c1 && !c1.value) c1.value = tmr;
    if (c2 && !c2.value) {
        c2.value = new Date(Date.now() + 86400000 * 14).toISOString().split("T")[0];
    }

    if (pageId === "home") {
        drawRecentBar();
        renderHomePopularDestinations();
    } else if (pageId === "results") {
        const params = new URLSearchParams(window.location.search);
        const qMode = params.get("mode") || "avia";
        const qFrom = params.get("from");
        const qTo = params.get("to");
        const qDate = params.get("date");
        const qRet = params.get("ret");
        const qPax = params.get("pax");

        if (qPax) {
            const pSel = document.getElementById("passSelect");
            if (pSel) pSel.value = qPax;
            const parts = qPax.split("_");
            state.pax = parseInt(parts[0], 10) || 1;
            state.cabin = parts[1] || "eco";
        }

        if (qMode === "hotel") {
            const hcEl = document.getElementById("hotelCity");
            if (qTo && hcEl) hcEl.value = qTo;
            if (qDate && c1) c1.value = qDate;
            if (qRet && c2) c2.value = qRet;
            switchMode("hotel");
        } else if (qMode === "ai") {
            const aiQ = document.getElementById("aiQueryInput");
            const aiB = document.getElementById("aiBudgetInput");
            const fEl = document.getElementById("fromCity");
            if (qFrom && fEl) fEl.value = qFrom;
            if (params.get("q") && aiQ) aiQ.value = params.get("q");
            if (params.get("budget") && aiB) aiB.value = params.get("budget");
            switchMode("ai");
            runAiTripSearch(null);
        } else if (qMode === "multi") {
            const savedLegs = safeReadStorage("devavia_multi_legs", null);
            if (savedLegs && savedLegs.length >= 2) multiLegs = savedLegs;
            state.isMulti = true;
            document.getElementById("transportPanel").style.display = "none";
            document.getElementById("multiRoutePanel").style.display = "block";
            renderMultiLegs();
            runMultiSearch();
        } else {
            const fEl = document.getElementById("fromCity");
            const tEl = document.getElementById("toCity");
            const d2 = document.getElementById("dateTo");
            if (qFrom && fEl) fEl.value = qFrom;
            if (qTo && tEl) tEl.value = qTo;
            if (qDate && d1) d1.value = qDate;
            if (qRet && d2) d2.value = qRet;
            switchMode(qMode === "train" ? "train" : "avia");
        }
    } else if (pageId === "explore") {
        renderExplore();
    } else if (pageId === "trips") {
        renderTripsPage();
    } else if (pageId === "profile") {
        renderProfilePage("login");
    }
}

function swapCitiesOnly() {
    const f = document.getElementById("fromCity");
    const t = document.getElementById("toCity");
    const tmp = f.value;
    f.value = t.value;
    t.value = tmp;
}

function goToResultsPage(e) {
    if (e) e.preventDefault();
    const from = document.getElementById("fromCity").value || "Москва";
    const to = document.getElementById("toCity").value || "Ереван";
    const dt = document.getElementById("dateFrom").value || tmr;
    const ret = document.getElementById("dateTo").value || "";
    const pax = document.getElementById("passSelect").value || "1_eco";
    const m = state.mode === "train" ? "train" : "avia";

    let url = "results.html?mode=" + m
        + "&from=" + encodeURIComponent(from)
        + "&to=" + encodeURIComponent(to)
        + "&date=" + encodeURIComponent(dt)
        + "&pax=" + encodeURIComponent(pax);
    if (ret) url += "&ret=" + encodeURIComponent(ret);
    window.location.href = url;
}

function goToHotelResultsPage(e) {
    if (e) e.preventDefault();
    const city = document.getElementById("hotelCity").value || "Стамбул";
    const d1 = document.getElementById("checkInDate").value || tmr;
    const d2 = document.getElementById("checkOutDate").value || tmr2;
    const url = "results.html?mode=hotel&to=" + encodeURIComponent(city)
        + "&date=" + encodeURIComponent(d1) + "&ret=" + encodeURIComponent(d2);
    window.location.href = url;
}

function goToAiResultsPage(e) {
    if (e) e.preventDefault();
    const from = document.getElementById("fromCity").value || "Москва";
    const q = document.getElementById("aiQueryInput").value || "На море без визы";
    const b = document.getElementById("aiBudgetInput").value || "65000";
    const url = "results.html?mode=ai&from=" + encodeURIComponent(from)
        + "&q=" + encodeURIComponent(q) + "&budget=" + encodeURIComponent(b);
    window.location.href = url;
}

function goToMultiResultsPage() {
    localStorage.setItem("devavia_multi_legs", JSON.stringify(multiLegs));
    window.location.href = "results.html?mode=multi";
}
function openHomePopular(idx) {
    const item = homePopularList[idx];
    if (!item) return;
    jumpToRoute(item.from, item.to, item.date || "");
}

function nextHotTicket(e) {
    if (e) e.stopPropagation();
    if (homePopularList.length === 0) return;
    hotTicketIndex = (hotTicketIndex + 1) % homePopularList.length;
    renderHotTicketWidget();
}

function renderHotTicketWidget() {
    const box = document.getElementById("hotTicketSlider");
    if (!box || homePopularList.length === 0) return;
    const item = homePopularList[hotTicketIndex];
    const oldPrice = Math.round(item.price * 1.48);

    let html = '<div class="avs-hot-ticket" onclick="openHomePopular(' + hotTicketIndex + ')">';
    html += '<div style="display:flex; justify-content:space-between; align-items:center;">';
    html += '<span class="avs-discount-pill">Суперскидка 32%</span>';
    html += '<button type="button" class="icon-circle-btn" onclick="nextHotTicket(event)" title="Следующий горящий билет">›</button></div>';
    html += '<div style="display:flex; align-items:baseline; gap:10px; margin:4px 0;">';
    html += '<strong style="font-size:24px; font-weight:800;">' + fmtPrice(item.price) + '</strong>';
    html += '<span style="font-size:14px; color:var(--text-muted); text-decoration:line-through;">' + fmtPrice(oldPrice) + '</span></div>';
    html += '<div style="font-size:15px; font-weight:700; margin-bottom:4px;">' + item.from + ' — ' + item.to + '</div>';
    html += '<div style="font-size:12px; color:var(--text-muted);">✈️ ' + item.airline + ' • Вылет: ' + (item.date || tmr) + ' • Прямой</div>';
    html += '</div>';
    box.innerHTML = html;
}

async function renderHomePopularDestinations() {
    const grid = document.getElementById("homePopularGrid");
    const hotBox = document.getElementById("hotTicketSlider");
    if (!grid && !hotBox) return;
    const fromCity = (document.getElementById("fromCity") ? document.getElementById("fromCity").value : "") || "Москва";
    const lbl = document.getElementById("homeOriginLabel");
    if (lbl) lbl.textContent = fromCity;

    if (grid) {
        grid.innerHTML = '<div class="card-box" style="grid-column:1/-1; text-align:center;">🌍 Загружаем популярные направления...</div>';
    }
    try {
        const res = await fetch(API_URL + "/special-offers?origin_city=" + encodeURIComponent(fromCity));
        const data = await res.json();
        homePopularList = (data.offers || []).slice(0, 8);
    } catch (e) {
        homePopularList = [];
    }

    if (homePopularList.length === 0) {
        homePopularList = [
            { from: fromCity, to: "Ереван", country: "Армения", price: 8450, date: tmr, airline: "FlyOne Armenia" },
            { from: fromCity, to: "Стамбул", country: "Турция", price: 11200, date: tmr, airline: "Turkish Airlines" },
            { from: fromCity, to: "Сочи", country: "Россия", price: 5900, date: tmr, airline: "Аэрофлот" },
            { from: fromCity, to: "Дубай", country: "ОАЭ", price: 16800, date: tmr, airline: "flydubai" }
        ];
    }

    renderHotTicketWidget();

    if (grid) {
        let html = "";
        for (let i = 0; i < homePopularList.length; i++) {
            const o = homePopularList[i];
            html += '<div class="dest-card" onclick="openHomePopular(' + i + ')">';
            html += '<div style="display:flex; justify-content:space-between; align-items:center;">';
            html += '<span class="tag-pill">' + o.country + '</span>';
            html += '<strong style="color:var(--copper); font-size:15px;">от ' + fmtPrice(o.price) + '</strong></div>';
            html += '<h3 style="margin:10px 0 4px;">' + o.from + ' → ' + o.to + '</h3>';
            html += '<p style="font-size:12px; color:var(--text-muted);">' + o.airline + ' • Нажмите для выбора рейса →</p></div>';
        }
        grid.innerHTML = html;
    }
}

function toggleMobileFilters(show) {
    const el = document.getElementById("filtersAside");
    if (!el) return;
    if (show) el.classList.add("mob-open");
    else el.classList.remove("mob-open");
}

function toggleMultiRouteMode() {
    state.isMulti = !state.isMulti;
    const btn = document.getElementById("toggleMultiBtn");
    const isHome = (document.body.dataset.pageId || "home") === "home";
    const showFlex = isHome ? "flex" : "block";
    if (state.isMulti) {
        switchMode("avia");
        document.getElementById("transportPanel").style.display = "none";
        document.getElementById("multiRoutePanel").style.display = "block";
        btn.textContent = "← Простой маршрут";
        renderMultiLegs();
    } else {
        document.getElementById("multiRoutePanel").style.display = "none";
        document.getElementById("transportPanel").style.display = showFlex;
        btn.textContent = "🔀 Сложный маршрут";
        if (document.body.dataset.pageId === "results") renderResults();
    }
}

function renderMultiLegs() {
    const box = document.getElementById("multiLegsContainer");
    let html = "";
    for (let i = 0; i < multiLegs.length; i++) {
        const leg = multiLegs[i];
        html += '<div class="multi-leg-row">';
        html += '<div class="field-box"><label>Сегмент ' + (i + 1) + ': Откуда</label>';
        html += '<input type="text" value="' + leg.from + '" list="citiesList" ';
        html += 'oninput="fetchLivePlaces(this.value)" onchange="multiLegs[' + i + '].from=this.value"></div>';
        html += '<div class="field-box"><label>Куда</label>';
        html += '<input type="text" value="' + leg.to + '" list="citiesList" ';
        html += 'oninput="fetchLivePlaces(this.value)" onchange="multiLegs[' + i + '].to=this.value"></div>';
        html += '<div class="field-box"><label>Дата</label>';
        html += '<input type="date" value="' + leg.date + '" onchange="multiLegs[' + i + '].date=this.value"></div>';
        if (multiLegs.length > 2) {
            html += '<button type="button" class="btn btn-outline btn-sm" style="color:var(--danger);" ';
            html += 'onclick="removeMultiLeg(' + i + ')">✕</button>';
        } else {
            html += '<div></div>';
        }
        html += '</div>';
    }
    box.innerHTML = html;
}

function addMultiLeg() {
    if (multiLegs.length >= 4) {
        showToast("Максимум 4 сегмента в одном маршруте");
        return;
    }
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
    if (!box) return;
    document.getElementById("calBox").style.display = "none";
    const routeTitle = multiLegs.map(function(l) { return l.from; }).join(" → ")
        + " → " + multiLegs[multiLegs.length - 1].to;
    document.getElementById("resHeading").textContent = "Сложный маршрут: " + routeTitle;
    box.innerHTML = '<div class="card-box" style="text-align:center; padding:30px;">🔀 Подбираем стыковочные сегменты...</div>';

    let combinedOffers = [];
    for (let i = 0; i < multiLegs.length; i++) {
        const leg = multiLegs[i];
        try {
            const url = API_URL + "/flights?origin_city=" + encodeURIComponent(leg.from)
                + "&destination_city=" + encodeURIComponent(leg.to) + "&depart_date=" + leg.date;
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

async function runAiTripSearch(e) {
    if (e) e.preventDefault();
    const box = document.getElementById("resultsContainer");
    if (!box) return;
    const q = document.getElementById("aiQueryInput").value || "На море без визы";
    const budget = parseInt(document.getElementById("aiBudgetInput").value, 10) || 65000;
    const from = document.getElementById("fromCity").value || "Москва";

    document.getElementById("calBox").style.display = "none";
    document.getElementById("resHeading").textContent = "✨ ИИ-подбор отпуска из г. " + from;
    document.getElementById("resSub").textContent = "Анализируем перелёты и отели под запрос: «" + q + "»";
    box.innerHTML = '<div class="card-box" style="text-align:center; padding:34px;">✨ ИИ-помощник devavia подбирает лучший перелёт и отель под ваш бюджет...</div>';

    try {
        const url = API_URL + "/ai-trip?query=" + encodeURIComponent(q)
            + "&origin_city=" + encodeURIComponent(from) + "&budget=" + budget;
        const res = await fetch(url);
        const pkg = await res.json();

        let html = '<div class="ai-bundle-card">';
        html += '<div style="display:flex; justify-content:space-between; align-items:flex-start; flex-wrap:wrap; gap:10px;">';
        html += '<div><span class="tag-pill">✨ ИИ-рекомендация • ' + pkg.dates + '</span>';
        html += '<h3 style="font-size:22px; margin-top:8px;">' + from + ' → ' + pkg.destination + '</h3>';
        html += '<p style="font-size:13px; color:var(--text-muted); margin-top:4px;">' + pkg.reason + '</p></div>';
        html += '<div style="text-align:right;"><div style="font-size:11px; color:var(--text-muted);">Итого за тур (Перелёт + Отель)</div>';
        html += '<div class="avs-price" style="color:var(--copper);">' + fmtPrice(pkg.total_price) + '</div></div></div>';

        html += '<div class="ai-bundle-grid">';
        if (pkg.flight) {
            html += '<div class="ai-sub-box"><div style="font-size:11px; font-weight:700; color:var(--copper);">✈️ ПЕРЕЛЁТ ТУДА И ОБРАТНО</div>';
            html += '<div style="font-weight:800; font-size:15px; margin:4px 0;">' + pkg.flight.carrier + '</div>';
            html += '<div style="font-size:12px; color:var(--text-muted);">Вылет ' + pkg.flight.dep + ' • В пути ' + pkg.flight.durText + '</div>';
            html += '<div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">';
            html += '<strong>' + fmtPrice(pkg.flight.price) + '</strong>';
            if (pkg.flight.buyUrl) {
                html += '<a href="' + pkg.flight.buyUrl + '" target="_blank" class="btn btn-outline btn-sm">Билет ↗</a>';
            }
            html += '</div></div>';
        }
        if (pkg.hotel) {
            html += '<div class="ai-sub-box"><div style="font-size:11px; font-weight:700; color:var(--copper);">🏨 ПРОЖИВАНИЕ (5 НОЧЕЙ)</div>';
            html += '<div style="font-weight:800; font-size:15px; margin:4px 0;">' + pkg.hotel.name + '</div>';
            html += '<div style="font-size:12px; color:var(--text-muted);">' + pkg.hotel.district + '</div>';
            html += '<div style="display:flex; justify-content:space-between; align-items:center; margin-top:10px;">';
            html += '<strong>' + fmtPrice(pkg.hotel.price) + '</strong>';
            if (pkg.hotel.buyUrl) {
                html += '<a href="' + pkg.hotel.buyUrl + '" target="_blank" class="btn btn-outline btn-sm">Отель ↗</a>';
            }
            html += '</div></div>';
        }
        html += '</div></div>';
        box.innerHTML = html;
    } catch (err) {
        box.innerHTML = '<div class="card-box" style="text-align:center;">Не удалось сформировать подборку. Попробуйте повторить запрос.</div>';
    }
}
function openAlertModal() {
    const fromEl = document.getElementById("fromCity");
    const toEl = document.getElementById("toCity");
    const from = fromEl ? fromEl.value : "Москва";
    const to = toEl ? toEl.value : "Ереван";
    currentAlertRoute = from + " → " + to;
    currentAlertPrice = (filteredOffers.length > 0) ? filteredOffers[0].price : 15000;
    const suggestedRub = Math.round(currentAlertPrice * 0.9);
    const userEmail = state.user ? state.user.email : "";

    const body = document.getElementById("alertBody");
    let html = '<h3>🔔 Следить за ценой</h3>';
    html += '<p style="font-size:13px; color:var(--text-muted); margin:6px 0 14px;">';
    html += 'Маршрут: <strong>' + currentAlertRoute + '</strong> (сейчас от ' + fmtPrice(currentAlertPrice) + ')</p>';
    html += '<form onsubmit="submitPriceAlert(event)">';
    html += '<div class="form-group"><label>Ваш Email для уведомлений</label>';
    html += '<input type="email" id="alertEmail" required value="' + userEmail + '" placeholder="mail@example.com"></div>';
    html += '<div class="form-group"><label>Желаемая цена (в ₽)</label>';
    html += '<input type="number" id="alertTarget" required value="' + suggestedRub + '"></div>';
    html += '<button type="submit" class="btn btn-primary" style="width:100%;">Сохранить подписку</button></form>';
    body.innerHTML = html;
    document.getElementById("alertModal").classList.add("open");
}

async function submitPriceAlert(e) {
    e.preventDefault();
    const em = document.getElementById("alertEmail").value;
    const target = parseInt(document.getElementById("alertTarget").value, 10) || currentAlertPrice;
    try {
        await fetch(API_URL + "/alerts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                user_email: em,
                route: currentAlertRoute,
                target_price: target,
                current_price: currentAlertPrice
            })
        });
    } catch (err) {}
    state.alerts.unshift({
        route: currentAlertRoute,
        target_price: target,
        current_price: currentAlertPrice,
        date: new Date().toLocaleDateString("ru-RU")
    });
    localStorage.setItem("devavia_alerts", JSON.stringify(state.alerts));
    closeModals();
    showToast("🔔 Подписка сохранена! Доступна на странице «Мои поездки»");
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
    const list = state.recent.filter(function(x) {
        return !(x.from === from && x.to === to);
    });
    list.unshift({ from: from, to: to });
    state.recent = list.slice(0, 5);
    localStorage.setItem("devavia_recent", JSON.stringify(state.recent));
    drawRecentBar();
}

function jumpRecent(idx) {
    const item = state.recent[idx];
    if (!item) return;
    jumpToRoute(item.from, item.to, "");
}

function drawRecentBar() {
    const bar = document.getElementById("recentSearchesBar");
    if (!bar) return;
    if (!state.recent || state.recent.length === 0) {
        bar.innerHTML = "";
        return;
    }
    let html = '<span>Недавние:</span>';
    for (let i = 0; i < state.recent.length; i++) {
        const r = state.recent[i];
        html += '<button type="button" class="recent-chip" onclick="jumpRecent(' + i + ')">'
            + r.from + ' → ' + r.to + '</button>';
    }
    bar.innerHTML = html;
}

let logoTapCount = 0;
let logoTapTimer = null;
function handleLogoTap(e) {
    logoTapCount++;
    clearTimeout(logoTapTimer);
    if (logoTapCount >= 5) {
        if (e) e.preventDefault();
        logoTapCount = 0;
        openOwnerStats();
        return;
    }
    logoTapTimer = setTimeout(function() {
        logoTapCount = 0;
    }, 450);
}

function openOwnerStats() {
    const body = document.getElementById("statsBody");
    if (!body) return;
    let html = '<h3>🔐 Вход в кабинет владельца</h3>';
    html += '<p style="font-size:12px; color:var(--text-muted); margin:6px 0 14px;">Введите мастер-пароль администратора devavia</p>';
    html += '<form onsubmit="loadOwnerStatsWithPass(event)">';
    html += '<div class="form-group"><label>Пароль владельца</label>';
    html += '<input type="password" id="ownerPassInput" required placeholder="••••••••"></div>';
    html += '<button type="submit" class="btn btn-primary" style="width:100%;">Открыть статистику</button></form>';
    body.innerHTML = html;
    document.getElementById("statsModal").classList.add("open");
}

function downloadStatsCsv() {
    if (!lastAdminPass) return;
    window.open(API_URL + "/stats/export?password=" + encodeURIComponent(lastAdminPass), "_blank");
}

async function loadOwnerStatsWithPass(e) {
    e.preventDefault();
    const passVal = document.getElementById("ownerPassInput").value;
    lastAdminPass = passVal;
    const body = document.getElementById("statsBody");
    body.innerHTML = '<h3>📊 Загрузка аналитики...</h3>';
    try {
        const res = await fetch(API_URL + "/stats?password=" + encodeURIComponent(passVal));
        const st = await res.json();
        if (!res.ok) {
            body.innerHTML = '<h3 style="color:var(--danger);">⛔ ' + (st.detail || "Доступ запрещён") + '</h3>';
            return;
        }
        let topHtml = "";
        for (let i = 0; i < (st.top_routes || []).length; i++) {
            const r = st.top_routes[i];
            topHtml += '<div style="display:flex; justify-content:space-between; font-size:13px; padding:6px 0; border-bottom:1px solid var(--border);">';
            topHtml += '<span>' + r.route + '</span><strong>' + r.count + ' поисков</strong></div>';
        }
        let html = '<h3>📊 Кабинет владельца devavia</h3>';
        html += '<p style="font-size:12px; color:var(--text-muted); margin-top:4px;">Маркер: <strong>824231</strong></p>';
        html += '<div class="stat-grid">';
        html += '<div class="stat-box"><div class="stat-num">' + st.searches + '</div><div style="font-size:11px; color:var(--text-muted);">Поисков</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + st.partner_clicks + '</div><div style="font-size:11px; color:var(--text-muted);">Переходов</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + st.users + '</div><div style="font-size:11px; color:var(--text-muted);">Пользователей</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + (st.alerts || 0) + '</div><div style="font-size:11px; color:var(--text-muted);">Подписок</div></div>';
        html += '</div><h4 style="font-size:13px; margin:10px 0 6px;">Популярные направления:</h4>';
        html += topHtml || '<p style="font-size:12px; color:var(--text-muted);">Пока нет данных</p>';
        html += '<button type="button" class="btn btn-outline btn-sm" style="width:100%; margin-top:14px;" onclick="downloadStatsCsv()">📥 Скачать аналитику в Excel / CSV</button>';
        body.innerHTML = html;
    } catch (err) {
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
                if (!dl) return;
                let opts = "";
                for (let i = 0; i < list.length; i++) {
                    opts += '<option value="' + list[i].name + '">' + list[i].name
                        + ' (' + list[i].code + '), ' + list[i].country + '</option>';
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
    const pageId = document.body.dataset.pageId || "home";
    if (pageId === "home") {
        renderHomePopularDestinations();
    } else if (pageId === "explore") {
        updateBudgetFilter(state.maxBudgetRub);
    } else if (pageId === "trips") {
        renderTripsPage();
    } else if (pageId === "results") {
        renderLiveCalFromOffers();
        applyFiltersAndDraw();
    }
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
    const tb = document.getElementById("themeBtn");
    if (state.dark) {
        document.documentElement.setAttribute("data-theme", "dark");
        if (tb) tb.textContent = "☀️";
        localStorage.setItem("devavia_theme", "dark");
    } else {
        document.documentElement.removeAttribute("data-theme");
        if (tb) tb.textContent = "🌙";
        localStorage.setItem("devavia_theme", "light");
    }
}

function switchMode(m) {
    state.mode = m;
    state.filters.airline = "all";
    state.filters.airport = "all";
    state.filters.timeSlot = "all";
    state.selectedCalDay = "";
    const tabs = document.querySelectorAll(".tab-btn, .avs-tile-btn");
    for (let i = 0; i < tabs.length; i++) {
        if (tabs[i].dataset.mode) {
            tabs[i].classList.toggle("active", tabs[i].dataset.mode === m);
        }
    }
    const words = { avia: "авиабилеты", train: "Ж/Д билеты", hotel: "отели", ai: "туры с ИИ" };
    const hw = document.getElementById("heroWord");
    if (hw) hw.textContent = words[m] || "авиабилеты";
    const isHome = (document.body.dataset.pageId || "home") === "home";
    const showType = isHome ? "flex" : "block";
    document.getElementById("transportPanel").style.display =
        (m === "avia" && !state.isMulti) || m === "train" ? showType : "none";
    document.getElementById("multiRoutePanel").style.display =
        (m === "avia" && state.isMulti) ? "block" : "none";
    document.getElementById("hotelPanel").style.display = m === "hotel" ? showType : "none";
    document.getElementById("aiTripPanel").style.display = m === "ai" ? showType : "none";
    if (document.body.dataset.pageId === "results" && !state.isMulti && m !== "ai") {
        renderResults();
    }
}

function swapCities() {
    const f = document.getElementById("fromCity");
    const t = document.getElementById("toCity");
    const tmp = f.value;
    f.value = t.value;
    t.value = tmp;
    if (document.body.dataset.pageId === "results") renderResults();
}

function setSort(s) {
    state.sort = s;
    applyFiltersAndDraw();
}

let calDaysList = [];
function selectCalIdx(idx) {
    if (idx < 0) state.selectedCalDay = "";
    else state.selectedCalDay = calDaysList[idx] || "";
    renderLiveCalFromOffers();
    applyFiltersAndDraw();
}

function renderLiveCalFromOffers() {
    const box = document.getElementById("calBox");
    if (!box) return;
    if (state.mode !== "avia" || state.isMulti || rawOffers.length === 0) {
        box.style.display = "none";
        return;
    }
    const dayMinMap = {};
    for (let i = 0; i < rawOffers.length; i++) {
        const parts = rawOffers[i].carrier.split("•");
        const dStr = parts[1] ? parts[1].trim() : "";
        if (dStr && dStr.length === 10) {
            const p = calcFinalRub(rawOffers[i].price);
            if (!dayMinMap[dStr] || p < dayMinMap[dStr]) {
                dayMinMap[dStr] = p;
            }
        }
    }
    calDaysList = Object.keys(dayMinMap).sort();
    if (calDaysList.length === 0) {
        box.style.display = "none";
        return;
    }

    box.style.display = "block";
    let maxP = 1;
    for (let j = 0; j < calDaysList.length; j++) {
        if (dayMinMap[calDaysList[j]] > maxP) maxP = dayMinMap[calDaysList[j]];
    }

    let html = '<div class="cal-col ' + (state.selectedCalDay === "" ? "active" : "") + '" onclick="selectCalIdx(-1)">';
    html += '<span class="cal-price">Все дни</span><div class="cal-bar" style="height:46px"></div><span class="cal-date">Месяц</span></div>';

    for (let k = 0; k < calDaysList.length; k++) {
        const dIso = calDaysList[k];
        const pr = dayMinMap[dIso];
        const h = Math.max(22, Math.round((pr / maxP) * 62));
        const dObj = new Date(dIso);
        const lbl = dObj.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
        const act = state.selectedCalDay === dIso ? "active" : "";
        html += '<div class="cal-col ' + act + '" onclick="selectCalIdx(' + k + ')">';
        html += '<span class="cal-price">' + fmtPrice(pr) + '</span>';
        html += '<div class="cal-bar" style="height:' + h + 'px"></div>';
        html += '<span class="cal-date">' + lbl + '</span></div>';
    }
    document.getElementById("calBars").innerHTML = html;
}
let sidebarAirports = [];
let sidebarAirlines = [];

function selectAirportIdx(idx) {
    state.filters.airport = idx < 0 ? "all" : (sidebarAirports[idx] || "all");
    applyFiltersAndDraw();
}

function selectAirlineIdx(idx) {
    state.filters.airline = idx < 0 ? "all" : (sidebarAirlines[idx] || "all");
    applyFiltersAndDraw();
}

function buildSidebarFilters() {
    const box = document.getElementById("dynamicFilters");
    if (!box) return;
    if (state.mode === "hotel") {
        let hHtml = '<label class="toggle-row"><span>Завтрак включён</span><label class="switch-ui">';
        hHtml += '<input type="checkbox" ' + (state.filters.food ? "checked" : "") + ' onchange="state.filters.food=this.checked; applyFiltersAndDraw()">';
        hHtml += '<span class="switch-slider"></span></label></label>';
        hHtml += '<label class="toggle-row"><span>Бесплатная отмена</span><label class="switch-ui">';
        hHtml += '<input type="checkbox" ' + (state.filters.cancel ? "checked" : "") + ' onchange="state.filters.cancel=this.checked; applyFiltersAndDraw()">';
        hHtml += '<span class="switch-slider"></span></label></label>';
        box.innerHTML = hHtml;
        return;
    }

    let html = '<label class="toggle-row"><span>Только прямые рейсы</span><label class="switch-ui">';
    html += '<input type="checkbox" ' + (state.filters.direct ? "checked" : "") + ' onchange="state.filters.direct=this.checked; applyFiltersAndDraw()">';
    html += '<span class="switch-slider"></span></label></label>';

    html += '<label class="toggle-row"><span>Показать цену с багажом 23 кг</span><label class="switch-ui">';
    html += '<input type="checkbox" ' + (state.filters.withBagPrice ? "checked" : "") + ' onchange="state.filters.withBagPrice=this.checked; renderLiveCalFromOffers(); applyFiltersAndDraw()">';
    html += '<span class="switch-slider"></span></label></label>';

    html += '<label class="toggle-row"><span>Без ночных пересадок</span><label class="switch-ui">';
    html += '<input type="checkbox" ' + (state.filters.noNight ? "checked" : "") + ' onchange="state.filters.noNight=this.checked; applyFiltersAndDraw()">';
    html += '<span class="switch-slider"></span></label></label>';

    html += '<div class="filter-section"><h4>Время в пути <span style="color:var(--copper);" id="maxDurLbl">до ' + state.filters.maxHours + ' ч</span></h4>';
    html += '<input type="range" min="2" max="48" value="' + state.filters.maxHours + '" style="width:100%; accent-color:var(--copper); cursor:pointer;" oninput="updateMaxHours(this.value)"></div>';

    const slots = [
        { id: "all", name: "Любое время" },
        { id: "morning", name: "🌅 Утро (06–12)" },
        { id: "day", name: "☀️ День (12–18)" },
        { id: "evening", name: "🌆 Вечер (18–00)" }
    ];
    html += '<div class="filter-section"><h4>Время вылета</h4><div class="time-pills">';
    for (let i = 0; i < slots.length; i++) {
        const sl = slots[i];
        const act = state.filters.timeSlot === sl.id ? "active" : "";
        html += '<div class="time-pill ' + act + '" onclick="setTimeSlot(this.dataset.slot)" data-slot="' + sl.id + '">' + sl.name + '</div>';
    }
    html += '</div></div>';

    if (state.mode === "avia" && rawOffers.length > 0) {
        const apSeen = {};
        sidebarAirports = [];
        for (let k = 0; k < rawOffers.length; k++) {
            const c1 = rawOffers[k].codeFrom;
            const c2 = rawOffers[k].codeTo;
            if (c1 && !apSeen[c1]) { apSeen[c1] = true; sidebarAirports.push(c1); }
            if (c2 && !apSeen[c2]) { apSeen[c2] = true; sidebarAirports.push(c2); }
        }
        if (sidebarAirports.length > 1) {
            html += '<div class="filter-section"><h4>Аэропорты</h4>';
            html += '<label class="check-row"><input type="radio" name="apFilter" ' + (state.filters.airport === "all" ? "checked" : "") + ' onchange="selectAirportIdx(-1)"> Все аэропорты</label>';
            for (let aIdx = 0; aIdx < sidebarAirports.length; aIdx++) {
                const ap = sidebarAirports[aIdx];
                const chk = state.filters.airport === ap ? "checked" : "";
                html += '<label class="check-row"><input type="radio" name="apFilter" ' + chk + ' onchange="selectAirportIdx(' + aIdx + ')"> Аэропорт ' + ap + '</label>';
            }
            html += '</div>';
        }

        const seen = {};
        sidebarAirlines = [];
        for (let i = 0; i < rawOffers.length; i++) {
            const cleanName = rawOffers[i].carrier.split("•")[0].trim();
            if (!seen[cleanName]) {
                seen[cleanName] = true;
                sidebarAirlines.push(cleanName);
            }
        }
        html += '<div class="filter-section"><h4>Авиакомпании</h4>';
        html += '<label class="check-row"><input type="radio" name="airFilter" ' + (state.filters.airline === "all" ? "checked" : "") + ' onchange="selectAirlineIdx(-1)"> Все авиакомпании</label>';
        for (let j = 0; j < sidebarAirlines.length; j++) {
            const al = sidebarAirlines[j];
            const chk = state.filters.airline === al ? "checked" : "";
            html += '<label class="check-row"><input type="radio" name="airFilter" ' + chk + ' onchange="selectAirlineIdx(' + j + ')"> ' + al + '</label>';
        }
        html += '</div>';
    }
    box.innerHTML = html;
}

function updateMaxHours(val) {
    state.filters.maxHours = parseInt(val, 10);
    const lbl = document.getElementById("maxDurLbl");
    if (lbl) lbl.textContent = "до " + val + " ч";
    applyFiltersAndDraw();
}

function setTimeSlot(slot) {
    state.filters.timeSlot = slot;
    buildSidebarFilters();
    applyFiltersAndDraw();
}

function runSearch(e) {
    e.preventDefault();
    state.filters.airline = "all";
    state.filters.airport = "all";
    state.selectedCalDay = "";
    renderResults();
}

async function renderResults() {
    const box = document.getElementById("resultsContainer");
    if (!box) return;
    const from = document.getElementById("fromCity").value || "Москва";
    const to = document.getElementById("toCity").value || "Ереван";
    const dt = document.getElementById("dateFrom").value || tmr;
    const retDt = document.getElementById("dateTo").value || "";
    isLiveSearch = false;

    if (state.mode === "avia") {
        saveRecentSearch(from, to);
        box.innerHTML = '<div class="card-box" style="text-align:center; padding:30px;">🌍 Ищем живые рейсы ' + from + ' → ' + to + '...</div>';
        try {
            const url = API_URL + "/flights?origin_city=" + encodeURIComponent(from)
                + "&destination_city=" + encodeURIComponent(to)
                + "&depart_date=" + dt + "&return_date=" + retDt;
            const res = await fetch(url);
            const data = await res.json();
            rawOffers = data.flights || [];
            isLiveSearch = data.mode === "live";
            document.getElementById("resHeading").textContent = from + (retDt ? " ⇄ " : " → ") + to;
            const minP = rawOffers.length > 0 ? rawOffers[0].price : 0;
            updateDynamicSeo(from, to, minP);
        } catch (e) {
            rawOffers = [];
        }
    } else if (state.mode === "train") {
        document.getElementById("resHeading").textContent = "Поезда: " + from + " → " + to;
        rawOffers = [
            { id: "№ 104В", logo: "РЖД", carrier: "Двухэтажный скорый", aircraft: "Купе • Ресторан", badge: "Фирменный", dep: "10:15", arr: "09:40", durMin: 1405, durText: "23 ч 25 мин", stops: 0, baggage: true, baggageText: "Купе", price: 6190, from: from, to: to, codeFrom: "РЖД", termFrom: from, codeTo: "РЖД", termTo: to, buyUrl: "" },
            { id: "№ 756А", logo: "ЭКСП", carrier: "Скоростной «Ласточка»", aircraft: "Wi-Fi • Розетки", badge: "Быстрый", dep: "07:05", arr: "23:10", durMin: 965, durText: "16 ч 05 мин", stops: 0, baggage: false, baggageText: "Сидячий", price: 3450, from: from, to: to, codeFrom: "РЖД", termFrom: from, codeTo: "РЖД", termTo: to, buyUrl: "" }
        ];
    } else {
        const hc = document.getElementById("hotelCity").value || "Стамбул";
        const cIn = document.getElementById("checkInDate").value || tmr;
        const cOut = document.getElementById("checkOutDate").value || tmr2;
        const guests = document.getElementById("hotelGuestsSelect") ? document.getElementById("hotelGuestsSelect").value : "2";
        document.getElementById("resHeading").textContent = "Отели: " + hc;
        box.innerHTML = '<div class="card-box" style="text-align:center; padding:30px;">🏨 Подбираем лучшие отели в городе ' + hc + '...</div>';
        try {
            const hUrl = API_URL + "/hotels?city=" + encodeURIComponent(hc)
                + "&check_in=" + cIn + "&check_out=" + cOut + "&adults=" + guests;
            const res = await fetch(hUrl);
            const data = await res.json();
            rawOffers = data.hotels || [];
            isLiveSearch = data.mode === "live";
        } catch (e) {
            rawOffers = [];
        }
    }

    renderLiveCalFromOffers();
    buildSidebarFilters();
    applyFiltersAndDraw();
}

function isFav(item) {
    const key = item.id + "_" + item.price;
    for (let i = 0; i < state.favorites.length; i++) {
        if (state.favorites[i].key === key) return true;
    }
    return false;
}

function toggleFavorite(idx, event) {
    if (event) event.stopPropagation();
    const it = filteredOffers[idx];
    if (!it) return;
    const key = it.id + "_" + it.price;
    let foundIdx = -1;
    for (let i = 0; i < state.favorites.length; i++) {
        if (state.favorites[i].key === key) { foundIdx = i; break; }
    }
    if (foundIdx !== -1) {
        state.favorites.splice(foundIdx, 1);
        showToast("Удалено из избранного");
    } else {
        state.favorites.unshift({
            key: key,
            route: it.name ? ("🏨 " + it.name) : (it.from + " → " + it.to),
            carrier: it.carrier || it.district,
            dep: it.dep || "Заезд",
            priceRub: it.price,
            buyUrl: it.buyUrl || ""
        });
        showToast("❤️ Сохранено на страницу «Мои поездки»!");
    }
    localStorage.setItem("devavia_favorites", JSON.stringify(state.favorites));
    applyFiltersAndDraw();
}

function applyFiltersAndDraw() {
    const box = document.getElementById("resultsContainer");
    if (!box) return;
    let list = rawOffers.slice();

    if (state.mode === "hotel") {
        if (state.filters.food) list = list.filter(function(x) { return x.breakfast; });
        if (state.filters.cancel) list = list.filter(function(x) { return x.freeCancel; });
    } else {
        if (state.selectedCalDay) {
            list = list.filter(function(x) { return x.carrier.indexOf(state.selectedCalDay) !== -1; });
        }
        if (state.filters.direct) list = list.filter(function(x) { return x.stops === 0; });
        if (state.filters.airport !== "all") {
            list = list.filter(function(x) {
                return x.codeFrom === state.filters.airport || x.codeTo === state.filters.airport;
            });
        }
        if (state.filters.noNight) {
            list = list.filter(function(x) {
                const hr = parseInt((x.dep || "12:00").split(":")[0], 10);
                return hr >= 6 && hr <= 23;
            });
        }
        if (state.filters.maxHours < 48) {
            list = list.filter(function(x) { return (x.durMin / 60) <= state.filters.maxHours; });
        }
        if (state.filters.airline !== "all") {
            list = list.filter(function(x) { return x.carrier.indexOf(state.filters.airline) !== -1; });
        }
        if (state.filters.timeSlot !== "all") {
            list = list.filter(function(x) {
                const hr = parseInt((x.dep || "12:00").split(":")[0], 10);
                if (state.filters.timeSlot === "morning") return hr >= 6 && hr < 12;
                if (state.filters.timeSlot === "day") return hr >= 12 && hr < 18;
                if (state.filters.timeSlot === "evening") return hr >= 18 || hr < 6;
                return true;
            });
        }
    }

    if (!state.isMulti) {
        if (state.sort === "cheap") list.sort(function(a, b) { return a.price - b.price; });
        else if (state.sort === "fast" && state.mode !== "hotel") list.sort(function(a, b) { return a.durMin - b.durMin; });
    }

    filteredOffers = list;
    const classLabel = (state.mode === "avia" && state.cabin === "biz") ? " • Бизнес-класс" : "";
    document.getElementById("resSub").textContent = "Найдено: " + list.length + (isLiveSearch ? " • Живой эфир API" : "") + classLabel;

    let minDirectPrice = Infinity;
    for (let m = 0; m < list.length; m++) {
        if (list[m].stops === 0 && list[m].price < minDirectPrice) minDirectPrice = list[m].price;
    }

    let html = "";
    for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (state.mode === "hotel") {
            const heartIcon = isFav(it) ? "❤️" : "🤍";
            const imgTag = it.photo
                ? '<img class="hotel-thumb" src="' + it.photo + '" alt="' + it.name + '" onerror="this.style.display=\'none\'">'
                : '<div class="hotel-thumb" style="display:flex;align-items:center;justify-content:center;font-size:32px;">🏨</div>';
            html += '<div class="avs-card-wrap">';
            if (i === 0) html += '<div class="avs-ribbon rib-green">Лучшая цена</div>';
            html += '<div class="avs-card" onclick="bookItem(' + i + ')">';
            html += '<div class="hotel-card-grid">' + imgTag;
            html += '<div><div style="display:flex;justify-content:space-between;align-items:flex-start;gap:8px;">';
            html += '<div><div style="font-size:17px;font-weight:800;">' + it.name + '</div>';
            html += '<div style="color:var(--copper);font-size:13px;margin:2px 0;">' + it.stars + '</div></div>';
            html += '<button class="icon-circle-btn" onclick="toggleFavorite(' + i + ', event)">' + heartIcon + '</button></div>';
            html += '<div style="font-size:12px;color:var(--text-muted);margin:6px 0;">📍 ' + it.district + '</div>';
            html += '<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:10px;">';
            if (it.breakfast) html += '<span class="avs-bag-pill">🍳 Завтрак включён</span>';
            html += '<span class="avs-bag-pill">✓ Бесплатная отмена</span></div>';
            html += '<div style="display:flex;justify-content:space-between;align-items:center;padding-top:8px;border-top:1px solid var(--border);">';
            html += '<div class="avs-price" style="font-size:21px;">' + fmtPrice(it.price) + '</div>';
            html += '<button class="btn btn-primary btn-sm">Забронировать ↗</button></div>';
            html += '</div></div></div></div>';
        } else {
            const heartIcon = isFav(it) ? "❤️" : "🤍";
            const finalRub = calcFinalRub(it.price);
            const withBagRub = Math.round(finalRub * 1.15);
            const cleanAirline = it.carrier.split("•")[0].trim();
            const rawDate = it.carrier.split("•")[1] ? it.carrier.split("•")[1].trim() : "";
            const prettyDate = formatRuShortDate(rawDate);
            const stopsLabel = it.stops === 0 ? "прямой" : "1 пересадка";
            const seatsLeft = (i % 4) + 2;

            let ribbonHtml = "";
            if (state.isMulti) {
                ribbonHtml = '<div class="avs-ribbon rib-blue">' + it.badge + '</div>';
            } else if (i === 0) {
                ribbonHtml = '<div class="avs-ribbon rib-green">Самый дешёвый</div>';
            } else if (it.stops === 0 && it.price === minDirectPrice) {
                ribbonHtml = '<div class="avs-ribbon rib-purple">Самый дешёвый прямой</div>';
            } else if (i === 1) {
                ribbonHtml = '<div class="avs-ribbon rib-orange">Рекомендуемый</div>';
            } else {
                const hr = parseInt((it.dep || "12:00").split(":")[0], 10);
                if (hr >= 6 && hr < 12) ribbonHtml = '<div class="avs-ribbon rib-blue">Вылет утром</div>';
            }

            const bagSubLine = state.filters.withBagPrice
                ? '<span class="avs-bag-pill">✓ Багаж 23 кг включён</span><span class="avs-bag-pill">Ручная кладь 10 кг</span>'
                : '<span>' + fmtPrice(withBagRub) + ' с багажом 23 кг</span><span class="avs-bag-pill">Ручная кладь 10 кг</span>';

            const extraNote = (it.aircraft && it.aircraft.indexOf("Обратно:") !== -1)
                ? ('<div style="font-size:11px; color:var(--copper); font-weight:600; margin-top:8px;">🔄 ' + it.aircraft + '</div>')
                : '';

            html += '<div class="avs-card-wrap">' + ribbonHtml;
            html += '<div class="avs-card" onclick="bookItem(' + i + ')">';
            html += '<div class="avs-top"><div>';
            html += '<div class="avs-price">' + fmtPrice(finalRub) + '</div>';
            html += '<div class="avs-scarcity">Осталось ' + seatsLeft + ' билета по этой цене</div>';
            html += '<div class="avs-bag-line">' + bagSubLine + '</div>';
            html += '</div><div class="avs-actions">';
            html += '<span style="font-size:12px; font-weight:700; color:var(--text-muted); margin-right:4px;">' + cleanAirline + '</span>';
            html += '<button class="icon-circle-btn" onclick="toggleFavorite(' + i + ', event)" title="В избранное">' + heartIcon + '</button>';
            html += '<button class="icon-circle-btn" onclick="shareFlight(' + i + ', event)" title="Поделиться">📤</button>';
            html += '</div></div>';
            html += '<div class="avs-bottom">';
            html += '<div class="carrier-logo" title="' + cleanAirline + '">' + it.logo + '</div>';
            html += '<div><div class="avs-time">' + it.dep + '</div><div class="avs-city-date">' + it.from + (prettyDate ? '<br>' + prettyDate : '') + '</div></div>';
            html += '<div class="avs-path-col"><div class="avs-path-top"><span>🛫</span><span>' + it.durText + ' в пути, ' + stopsLabel + '</span><span>🛬</span></div>';
            html += '<div class="avs-line"><div class="avs-line-fill"></div></div>';
            html += '<div class="avs-path-codes"><span>' + it.codeFrom + '</span><span>' + it.codeTo + '</span></div></div>';
            html += '<div style="text-align:right;"><div class="avs-time">' + it.arr + '</div><div class="avs-city-date">' + it.to + (prettyDate ? '<br>' + prettyDate : '') + '</div></div>';
            html += '</div>' + extraNote + '</div></div>';
        }
    }
    box.innerHTML = html || '<div class="card-box" style="text-align:center; margin-top:16px;">По выбранным фильтрам вариантов нет.</div>';
}
function shareFlight(idx, event) {
    if (event) event.stopPropagation();
    const it = filteredOffers[idx];
    if (!it) return;
    const text = "✈️ Найдено на devavia: " + it.from + " → " + it.to + " (" + it.carrier + "), вылет в " + it.dep + ", цена " + fmtPrice(calcFinalRub(it.price));
    if (navigator.share) {
        navigator.share({ title: "Билет на devavia", text: text }).catch(function() {});
    } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text);
        showToast("📤 Информация скопирована!");
    }
}

function bookItem(idx) {
    const offer = filteredOffers[idx];
    if (!offer) return;

    if (state.mode === "hotel" && offer.buyUrl) {
        fetch(API_URL + "/track", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ event_type: "partner_click", route: "Отель: " + offer.name })
        }).catch(function() {});
        window.open(offer.buyUrl, "_blank");
        showToast("Переходим к бронированию отеля...");
        return;
    }

    const modalBox = document.getElementById("bookingModalBox");
    const body = document.getElementById("bookingBody");
    body.innerHTML = "";

    if (offer.buyUrl) {
        modalBox.classList.add("flight-detail-modal");
        const cleanAirline = offer.carrier.split("•")[0].trim();
        const datePart = offer.carrier.split("•")[1] ? offer.carrier.split("•")[1].trim() : "";
        const baseTotalRub = calcFinalRub(offer.price);
        const bagExtraRub = Math.round(baseTotalRub * 0.15);
        const isBiz = state.cabin === "biz";
        const visaRule = VISA_RULES_RU[offer.to] || "";

        let html = '<div class="fd-topbar"><div style="display:flex; gap:8px; align-items:center;">';
        html += '<button class="btn btn-outline btn-sm" onclick="toggleFavorite(' + idx + ', event)">' + (isFav(offer) ? '❤️ В избранном' : '🤍 Добавить в избранное') + '</button>';
        html += '<button class="btn btn-outline btn-sm" onclick="shareFlight(' + idx + ', event)">📤 Поделиться</button>';
        html += '</div></div>';

        html += '<div class="fd-grid"><div>';
        html += '<div class="fd-card"><h3 style="font-size:17px; margin-bottom:10px;">Условия тарифа (' + (isBiz ? 'Бизнес-класс' : 'Эконом') + ' • ' + state.pax + ' пасс.)</h3>';
        html += '<div style="font-size:13px; display:flex; flex-direction:column; gap:7px;">';
        html += '<div><span style="color:var(--success); font-weight:700;">✓</span> ' + (isBiz ? 'Ручная кладь 2 шт. до 15 кг + Бизнес-зал' : 'Ручная кладь 1 шт. (до 10 кг, 40×30×20 см)') + '</div>';
        html += '<div id="fdBagStatus">' + (isBiz ? '<span style="color:var(--success); font-weight:700;">✓</span> Багаж 2 места до 32 кг включён' : '<span style="color:var(--text-muted);">✕</span> Багаж не включён (можно добавить справа)') + '</div>';
        html += '<div><span style="color:var(--success); font-weight:700;">✓</span> ' + (isBiz ? 'Бесплатный обмен и возврат билета' : 'Обмен и возврат по правилам авиакомпании') + '</div>';
        html += '</div>' + (visaRule ? ('<div class="visa-banner">' + visaRule + '</div>') : '') + '</div>';

        html += '<div class="fd-card"><div style="font-size:18px; font-weight:800; margin-bottom:2px;">' + offer.from + ' — ' + offer.to + '</div>';
        html += '<div style="font-size:12px; color:var(--text-muted); margin-bottom:14px;">' + offer.durText + ' в пути • ' + (offer.stops === 0 ? 'Прямой рейс' : '1 пересадка') + '</div>';
        html += '<div style="display:flex; align-items:center; justify-content:space-between; background:var(--bg-subtle); padding:10px 12px; border-radius:12px; border:1px solid var(--border);">';
        html += '<div style="display:flex; align-items:center; gap:10px;"><div class="carrier-logo" style="width:38px; height:38px; font-size:13px;">' + offer.logo + '</div>';
        html += '<div><div style="font-size:11px; color:var(--text-muted);">Авиакомпания</div><div style="font-weight:800; font-size:15px;">' + cleanAirline + '</div></div></div>';
        html += '<span class="tag-pill">Рейс ' + offer.id + '</span></div>';

        html += '<div class="fd-timeline">';
        html += '<div class="fd-point"><div class="fd-dot"></div><div style="display:flex; gap:14px;"><div><strong style="font-size:16px;">' + offer.dep + '</strong><div style="font-size:11px; color:var(--text-muted);">' + datePart + '</div></div><div><strong style="font-size:14px;">' + offer.from + '</strong><div style="font-size:12px; color:var(--text-muted);">Аэропорт вылета (' + offer.codeFrom + ')</div></div></div></div>';
        html += '<div class="fd-point"><div class="fd-dot"></div><div style="display:flex; gap:14px;"><div><strong style="font-size:16px;">' + offer.arr + '</strong><div style="font-size:11px; color:var(--text-muted);">' + datePart + '</div></div><div><strong style="font-size:14px;">' + offer.to + '</strong><div style="font-size:12px; color:var(--text-muted);">Аэропорт прилёта (' + offer.codeTo + ')</div></div></div></div>';
        html += '</div>';

        if (offer.aircraft && offer.aircraft.indexOf("Обратно:") !== -1) {
            html += '<div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--border); font-size:12px; color:var(--copper); font-weight:600;">🔄 ' + offer.aircraft + '</div>';
        }
        html += '</div></div>';

        html += '<div>';
        if (!isBiz) {
            html += '<label class="fd-bag-toggle"><div><div style="font-size:13px; font-weight:700;">Добавить багаж 23 кг</div><div style="font-size:12px; color:var(--copper); font-weight:600;">+' + fmtPrice(bagExtraRub) + '</div></div>';
            html += '<input type="checkbox" onchange="toggleDetailBag(this.checked, ' + baseTotalRub + ', ' + bagExtraRub + ')"></label>';
        }
        html += '<div class="fd-card" style="text-align:center;"><div style="font-size:12px; color:var(--text-muted); margin-bottom:4px;">Итого за ' + state.pax + ' пасс.</div>';
        html += '<div id="fdFinalPrice" style="font-size:28px; font-weight:800; margin-bottom:14px;">' + fmtPrice(baseTotalRub) + '</div>';
        html += '<button class="btn btn-primary" style="width:100%; font-size:15px; padding:13px;" onclick="proceedPartnerBuy(' + idx + ')">Купить билет ↗</button>';
        html += '<div style="font-size:11px; color:var(--text-muted); margin-top:10px;">Официальный партнёр devavia • Без скрытых комиссий</div></div>';
        html += '<div class="fd-card" style="font-size:12px; color:var(--text-muted); line-height:1.4;">🛡️ <strong>Безопасное бронирование:</strong> оплата проходит напрямую на сайте авиакомпании или аккредитованного агентства.</div>';
        html += '</div></div>';

        body.innerHTML = html;
        document.getElementById("bookingModal").classList.add("open");
        return;
    }

    modalBox.classList.remove("flight-detail-modal");
    state.seat = "14A";

    const h = document.createElement("h3");
    h.textContent = offer.name || (offer.from + " → " + offer.to);
    const p = document.createElement("p");
    p.style.fontSize = "13px";
    p.style.color = "var(--text-muted)";
    p.style.marginBottom = "12px";
    p.textContent = (offer.carrier || offer.city) + " • " + fmtPrice(offer.price);
    body.append(h, p);

    if (!offer.name) {
        const grid = document.createElement("div");
        grid.className = "seat-grid";
        const seats = ["12A", "12B", "12C", "12D", "14A", "14B", "14C", "14D"];
        for (let i = 0; i < seats.length; i++) {
            const s = seats[i];
            const b = document.createElement("button");
            b.type = "button";
            b.className = "seat-btn" + (s === state.seat ? " selected" : "");
            b.textContent = s;
            b.onclick = function() {
                state.seat = s;
                const all = grid.querySelectorAll(".seat-btn");
                for (let k = 0; k < all.length; k++) all[k].classList.remove("selected");
                b.classList.add("selected");
            };
            grid.appendChild(b);
        }
        body.appendChild(grid);
    }

    const form = document.createElement("form");
    form.onsubmit = async function(e) {
        e.preventDefault();
        const pass = document.getElementById("bPass").value;
        const doc = document.getElementById("bDoc").value;
        const titleStr = offer.name || (offer.from + " → " + offer.to + " (Место " + state.seat + ")");
        const priceStr = fmtPrice(offer.price);
        const email = state.user ? state.user.email : "guest@devavia.ru";

        try {
            const res = await fetch(API_URL + "/book", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ user_email: email, title: titleStr, passenger: pass, doc_num: doc, price: priceStr })
            });
            const d = await res.json();
            state.bookings.unshift({ code: d.code, title: titleStr, date: d.created_at, passenger: pass, price: priceStr });
        } catch (err) {
            state.bookings.unshift({ code: "DVA-" + Math.floor(100000 + Math.random() * 900000), title: titleStr, date: new Date().toLocaleDateString("ru-RU"), passenger: pass, price: priceStr });
        }
        localStorage.setItem("devarat_travel_bookings", JSON.stringify(state.bookings));
        closeModals();
        showToast("Билет оформлен! Доступен на странице «Мои поездки»");
    };

    const g1 = document.createElement("div"); g1.className = "form-group";
    g1.innerHTML = "<label>ФИО пассажира</label>";
    const i1 = document.createElement("input"); i1.id = "bPass"; i1.required = true; i1.placeholder = "Иванов Иван";
    if (state.user) i1.value = state.user.name;
    g1.appendChild(i1);

    const g2 = document.createElement("div"); g2.className = "form-group";
    g2.innerHTML = "<label>Номер паспорта</label>";
    const i2 = document.createElement("input"); i2.id = "bDoc"; i2.required = true; i2.placeholder = "4510 123456";
    if (state.user && state.user.docNum) i2.value = state.user.docNum;
    g2.appendChild(i2);

    const btn = document.createElement("button");
    btn.type = "submit"; btn.className = "btn btn-primary"; btn.style.width = "100%";
    btn.textContent = "Оформить за " + fmtPrice(offer.price);

    form.append(g1, g2, btn);
    body.appendChild(form);
    document.getElementById("bookingModal").classList.add("open");
}

function toggleDetailBag(checked, baseRub, extraRub) {
    const totalRub = checked ? (baseRub + extraRub) : baseRub;
    document.getElementById("fdFinalPrice").textContent = fmtPrice(totalRub);
    const stEl = document.getElementById("fdBagStatus");
    if (checked) {
        stEl.innerHTML = '<span style="color:var(--success); font-weight:700;">✓</span> Багаж 1 место до 23 кг включён';
    } else {
        stEl.innerHTML = '<span style="color:var(--text-muted);">✕</span> Багаж не включён (можно добавить справа)';
    }
}

function proceedPartnerBuy(idx) {
    const offer = filteredOffers[idx];
    if (!offer || !offer.buyUrl) return;
    fetch(API_URL + "/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ event_type: "partner_click", route: offer.from + " → " + offer.to })
    }).catch(function() {});
    window.open(offer.buyUrl, "_blank");
    showToast("Переходим к официальной оплате билета...");
}

function toggleExploreMapView() {
    state.mapView = !state.mapView;
    const btn = document.getElementById("toggleMapViewBtn");
    const mapBox = document.getElementById("exploreMapBox");
    const gridBox = document.getElementById("exploreGrid");
    if (state.mapView) {
        btn.textContent = "📋 Списком";
        mapBox.style.display = "block";
        gridBox.style.display = "none";
        drawExploreMapPins();
    } else {
        btn.textContent = "🗺 Карта цен";
        mapBox.style.display = "none";
        gridBox.style.display = "grid";
    }
}

function drawExploreMapPins() {
    if (typeof L === "undefined") return;
    const mapBox = document.getElementById("exploreMapBox");
    if (!mapBox || mapBox.style.display === "none") return;

    if (!exploreLeafletMap) {
        exploreLeafletMap = L.map("exploreMapBox").setView([43.0, 48.0], 3);
        L.tileLayer("https://{s}about:sanitized{z}/{x}/{y}{r}.png", {
            attribution: "&copy; OpenStreetMap"
        }).addTo(exploreLeafletMap);
        exploreMarkersLayer = L.layerGroup().addTo(exploreLeafletMap);
    }
    setTimeout(function() { exploreLeafletMap.invalidateSize(); }, 100);
    exploreMarkersLayer.clearLayers();

    for (let i = 0; i < visibleExploreList.length; i++) {
        const o = visibleExploreList[i];
        if (!o.lat || !o.lon) continue;
        const pinHtml = '<div class="map-price-pin">' + o.to + '<span>' + fmtPrice(o.price) + '</span></div>';
        const icon = L.divIcon({ className: "", html: pinHtml, iconSize: [110, 38], iconAnchor: [55, 19] });
        const marker = L.marker([o.lat, o.lon], { icon: icon });
        marker.on("click", function() { openExploreCard(i); });
        marker.addTo(exploreMarkersLayer);
    }
}

function setExploreTag(tag) {
    state.exploreTag = tag;
    const chips = document.querySelectorAll(".chip-btn");
    for (let i = 0; i < chips.length; i++) {
        chips[i].classList.toggle("active", chips[i].dataset.tag === tag);
    }
    drawExploreCards();
}

function updateBudgetFilter(rubVal) {
    state.maxBudgetRub = parseInt(rubVal, 10);
    const lbl = document.getElementById("budgetValLabel");
    if (lbl) lbl.textContent = fmtPrice(state.maxBudgetRub);
    drawExploreCards();
}

async function renderExplore() {
    const grid = document.getElementById("exploreGrid");
    if (!grid) return;
    const fromInput = document.getElementById("exploreOriginInput") || document.getElementById("fromCity");
    const fromCity = (fromInput ? fromInput.value : "") || "Москва";
    const titleEl = document.getElementById("exploreOriginTitle");
    if (titleEl) titleEl.textContent = fromCity;
    const lbl = document.getElementById("budgetValLabel");
    if (lbl) lbl.textContent = fmtPrice(state.maxBudgetRub);
    grid.innerHTML = '<div class="card-box" style="grid-column:1/-1; text-align:center;">🌍 Загружаем лучшие направления мира...</div>';

    try {
        const res = await fetch(API_URL + "/special-offers?origin_city=" + encodeURIComponent(fromCity));
        const data = await res.json();
        exploreOffersCache = data.offers || [];
    } catch (e) {
        exploreOffersCache = [];
    }
    drawExploreCards();
}

function openExploreCard(idx) {
    const o = visibleExploreList[idx];
    if (!o) return;
    jumpToRoute(o.from, o.to, o.date);
}

function drawExploreCards() {
    const grid = document.getElementById("exploreGrid");
    if (!grid) return;
    const noVisaCountries = ["Турция", "Армения", "Грузия", "Азербайджан", "Узбекистан", "Казахстан", "ОАЭ", "Таиланд", "Сербия", "Россия"];
    const seaCountries = ["Турция", "ОАЭ", "Таиланд", "Россия"];
    const cisCountries = ["Армения", "Грузия", "Азербайджан", "Узбекистан", "Казахстан"];

    visibleExploreList = exploreOffersCache.filter(function(o) {
        if (o.price > state.maxBudgetRub) return false;
        if (state.exploreTag === "novisa") return noVisaCountries.indexOf(o.country) !== -1;
        if (state.exploreTag === "sea") return seaCountries.indexOf(o.country) !== -1;
        if (state.exploreTag === "cis") return cisCountries.indexOf(o.country) !== -1;
        return true;
    });

    if (state.mapView) drawExploreMapPins();

    if (visibleExploreList.length > 0) {
        let html = "";
        for (let i = 0; i < visibleExploreList.length; i++) {
            const o = visibleExploreList[i];
            html += '<div class="dest-card" onclick="openExploreCard(' + i + ')">';
            html += '<div style="display:flex; justify-content:space-between; align-items:center;">';
            html += '<span class="tag-pill">' + o.country + '</span>';
            html += '<strong style="color:var(--copper); font-size:15px;">от ' + fmtPrice(o.price) + '</strong></div>';
            html += '<h3 style="margin:10px 0 4px;">' + o.from + ' → ' + o.to + '</h3>';
            html += '<p style="font-size:12px; color:var(--text-muted);">' + o.airline + ' • Вылет: ' + o.date + '</p></div>';
        }
        grid.innerHTML = html;
        return;
    }

    grid.innerHTML = '<div class="card-box" style="grid-column:1/-1; text-align:center;">По выбранному бюджету (' + fmtPrice(state.maxBudgetRub) + ') направлений не найдено.</div>';
}

function jumpToRoute(f, t, dt) {
    const pageId = document.body.dataset.pageId || "home";
    if (pageId !== "results") {
        let url = "results.html?mode=avia&from=" + encodeURIComponent(f) + "&to=" + encodeURIComponent(t);
        if (dt) url += "&date=" + encodeURIComponent(dt);
        window.location.href = url;
        return;
    }
    state.isMulti = false;
    const btn = document.getElementById("toggleMultiBtn");
    if (btn) btn.textContent = "🔀 Сложный маршрут";
    document.getElementById("fromCity").value = f;
    document.getElementById("toCity").value = t;
    if (dt) document.getElementById("dateFrom").value = dt;
    switchMode("avia");
}

function toggleChecklistItem(idx) {
    state.checklist[idx].done = !state.checklist[idx].done;
    localStorage.setItem("devavia_checklist", JSON.stringify(state.checklist));
    renderChecklist();
}

function renderChecklist() {
    const box = document.getElementById("travelChecklistBox");
    if (!box) return;
    let html = "";
    for (let i = 0; i < state.checklist.length; i++) {
        const item = state.checklist[i];
        const styleStr = item.done ? "text-decoration:line-through; color:var(--text-muted);" : "";
        html += '<label class="check-row" style="padding:7px 0; border-bottom:1px solid var(--border);">';
        html += '<input type="checkbox" ' + (item.done ? "checked" : "") + ' onchange="toggleChecklistItem(' + i + ')">';
        html += '<span style="' + styleStr + '">' + item.text + '</span></label>';
    }
    box.innerHTML = html;
}

async function checkFlightStatusUI(e) {
    e.preventDefault();
    const num = document.getElementById("statusFlightNum").value || "SU-1862";
    const city = document.getElementById("statusCityInput").value || "Ереван";
    const resBox = document.getElementById("flightStatusResult");
    resBox.innerHTML = '<div style="font-size:13px; color:var(--text-muted);">⏳ Проверяем статус рейса и погоду...</div>';
    try {
        const url = API_URL + "/flight-status?flight_num=" + encodeURIComponent(num)
            + "&city=" + encodeURIComponent(city);
        const res = await fetch(url);
        const st = await res.json();
        let html = '<div style="background:var(--bg-subtle); border:1px solid var(--border); border-radius:12px; padding:14px; display:flex; justify-content:space-between; flex-wrap:wrap; gap:12px;">';
        html += '<div><div style="font-size:12px; color:var(--text-muted);">' + st.airline + ' • <strong>' + st.flight + '</strong></div>';
        html += '<div style="font-size:15px; font-weight:800; color:var(--success); margin:3px 0;">✓ ' + st.status + '</div>';
        html += '<div style="font-size:12px; color:var(--text-muted);">' + st.terminal + '</div></div>';
        html += '<div style="text-align:right;"><div style="font-size:12px; color:var(--text-muted);">Погода в г. ' + st.city + '</div>';
        html += '<div style="font-size:17px; font-weight:800; color:var(--copper); margin-top:3px;">🌤 ' + st.weather + '</div></div></div>';
        resBox.innerHTML = html;
    } catch (err) {
        resBox.innerHTML = '<div style="font-size:13px; color:var(--danger);">Не удалось получить данные табло</div>';
    }
}

function renderTripsPage() {
    renderChecklist();
    const alertBox = document.getElementById("alertsPageContainer");
    if (!alertBox) return;
    if (state.alerts.length > 0) {
        let aHtml = '<h3 style="font-size:17px; margin-bottom:10px;">🔔 Отслеживаемые цены (' + state.alerts.length + ')</h3>';
        for (let i = 0; i < state.alerts.length; i++) {
            const al = state.alerts[i];
            aHtml += '<div class="card-box" style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">';
            aHtml += '<div><strong>' + al.route + '</strong><div style="font-size:12px; color:var(--text-muted);">Добавлено: ' + al.date + ' • Текущая: ' + fmtPrice(al.current_price) + '</div></div>';
            aHtml += '<span class="tag-pill">Цель: до ' + fmtPrice(al.target_price) + '</span></div>';
        }
        alertBox.innerHTML = aHtml;
    } else {
        alertBox.innerHTML = "";
    }

    const favBox = document.getElementById("favsPageContainer");
    if (state.favorites.length > 0) {
        let fHtml = '<h3 style="font-size:17px; margin-bottom:10px;">❤️ Сохранённые варианты (' + state.favorites.length + ')</h3>';
        for (let i = 0; i < state.favorites.length; i++) {
            const fv = state.favorites[i];
            fHtml += '<div class="card-box" style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">';
            fHtml += '<div><strong>' + fv.route + '</strong><div style="font-size:12px; color:var(--text-muted);">' + fv.carrier + ' • ' + fv.dep + '</div></div>';
            fHtml += '<div style="display:flex; gap:8px; align-items:center;"><strong style="color:var(--copper);">' + fmtPrice(fv.priceRub) + '</strong>';
            if (fv.buyUrl) {
                fHtml += '<a href="' + fv.buyUrl + '" target="_blank" class="btn btn-primary btn-sm">Открыть ↗</a>';
            }
            fHtml += '</div></div>';
        }
        favBox.innerHTML = fHtml;
    } else {
        favBox.innerHTML = "";
    }

    const box = document.getElementById("tripsPageContainer");
    if (state.bookings.length === 0) {
        box.innerHTML = '<div class="card-box" style="text-align:center; padding:36px;">У вас пока нет оформленных билетов.<br><a href="index.html" class="btn btn-primary btn-sm" style="margin-top:12px;">Найти билеты</a></div>';
        return;
    }
    let html = '<h3 style="font-size:17px; margin-bottom:10px;">🎫 Оформленные маршрут-квитанции</h3>';
    for (let i = 0; i < state.bookings.length; i++) {
        const b = state.bookings[i];
        html += '<div class="card-box" style="margin-bottom:12px;">';
        html += '<div style="display:flex; justify-content:space-between; color:var(--copper); font-weight:700; font-size:13px;"><span>Бронь ' + b.code + '</span><span>' + b.price + '</span></div>';
        html += '<div style="font-size:16px; font-weight:700; margin:6px 0;">' + b.title + '</div>';
        html += '<div style="font-size:12px; color:var(--text-muted);">Пассажир: ' + b.passenger + ' • Оформлено: ' + b.date + '</div></div>';
    }
    box.innerHTML = html;
}

function renderAuthBtn() {
    const area = document.getElementById("authArea");
    if (!area) return;
    if (state.user) {
        area.innerHTML = '<a href="profile.html" class="btn btn-primary btn-sm">👤 ' + state.user.name + '</a>';
    } else {
        area.innerHTML = '<a href="profile.html" class="btn btn-primary btn-sm">Войти</a>';
    }
}

function openAuth(mode) {
    window.location.href = "profile.html";
}

function savePassengerDocs(e) {
    e.preventDefault();
    if (!state.user) return;
    state.user.name = document.getElementById("profFullName").value.trim() || state.user.name;
    state.user.docNum = document.getElementById("profDocNum").value.trim();
    state.user.phone = document.getElementById("profPhone").value.trim();
    localStorage.setItem("devarat_travel_user", JSON.stringify(state.user));
    renderAuthBtn();
    showToast("✓ Данные пассажира сохранены в профиле!");
}

function logoutProfile() {
    state.user = null;
    localStorage.removeItem("devarat_travel_user");
    renderAuthBtn();
    renderProfilePage("login");
    showToast("Вы вышли из аккаунта");
}

function renderProfilePage(authTab) {
    const box = document.getElementById("profilePageContent");
    if (!box) return;

    if (state.user) {
        const miles = 500 + (state.bookings.length * 350) + (state.favorites.length * 50);
        const docVal = state.user.docNum || "";
        const phoneVal = state.user.phone || "";

        let html = '<div style="display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:12px; margin-bottom:20px;">';
        html += '<div><h1 style="font-size:26px;">Личный кабинет <span class="brand-text">' + state.user.name + '</span></h1>';
        html += '<p style="font-size:13px; color:var(--text-muted);">' + state.user.email + ' • Участник программы devavia Miles</p></div>';
        html += '<button type="button" class="btn btn-outline btn-sm" style="color:var(--danger);" onclick="logoutProfile()">Выйти из аккаунта</button></div>';

        html += '<div class="stat-grid" style="grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); margin-bottom:20px;">';
        html += '<div class="stat-box"><div class="stat-num">✨ ' + miles + '</div><div style="font-size:12px; color:var(--text-muted);">Бонусных миль</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + state.bookings.length + '</div><div style="font-size:12px; color:var(--text-muted);">Маршрут-квитанций</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + state.alerts.length + '</div><div style="font-size:12px; color:var(--text-muted);">Подписок на цены</div></div>';
        html += '<div class="stat-box"><div class="stat-num">' + state.favorites.length + '</div><div style="font-size:12px; color:var(--text-muted);">В избранном</div></div></div>';

        html += '<div class="dest-grid" style="margin-top:0;">';
        html += '<div class="card-box"><h3 style="margin-bottom:6px;">🪪 Документы пассажира</h3>';
        html += '<p style="font-size:12px; color:var(--text-muted); margin-bottom:14px;">Сохраните данные один раз для быстрого оформления билетов</p>';
        html += '<form onsubmit="savePassengerDocs(event)">';
        html += '<div class="form-group"><label>ФИО как в документе</label><input type="text" id="profFullName" value="' + state.user.name + '" required></div>';
        html += '<div class="form-group"><label>Серия и номер паспорта</label><input type="text" id="profDocNum" value="' + docVal + '" placeholder="4510 123456"></div>';
        html += '<div class="form-group"><label>Телефон для связи</label><input type="tel" id="profPhone" value="' + phoneVal + '" placeholder="+7 (999) 000-00-00"></div>';
        html += '<button type="submit" class="btn btn-primary" style="width:100%;">Сохранить данные</button></form></div>';

        html += '<div class="card-box" style="display:flex; flex-direction:column; justify-content:space-between;">';
        html += '<div><h3 style="margin-bottom:8px;">🧭 Быстрые разделы</h3>';
        html += '<p style="font-size:13px; color:var(--text-muted); margin-bottom:14px;">Управляйте вашими билетами, следите за снижением цен и проверяйте нормы ручной клади.</p></div>';
        html += '<div style="display:flex; flex-direction:column; gap:8px;">';
        html += '<a href="trips.html" class="btn btn-outline" style="width:100%;">🎫 Мои билеты, подписки и чек-лист</a>';
        html += '<a href="explore.html" class="btn btn-outline" style="width:100%;">🌍 Подобрать маршрут по бюджету</a>';
        html += '<a href="index.html" class="btn btn-primary" style="width:100%;">✈️ Новый поиск авиабилетов</a>';
        html += '</div></div></div>';

        box.innerHTML = html;
        return;
    }

    const isLog = authTab !== "register";
    let formHtml = '<div class="card-box" style="max-width:440px; margin:16px auto; padding:28px;">';
    formHtml += '<h1 style="font-size:23px; margin-bottom:6px;">' + (isLog ? "Вход в личный кабинет" : "Регистрация в devavia") + '</h1>';
    formHtml += '<p style="font-size:13px; color:var(--text-muted); margin-bottom:18px;">Сохраняйте документы пассажира, подписки на цены и получайте 500 приветственных миль</p>';
    formHtml += '<form onsubmit="submitProfileAuth(event, ' + isLog + ')">';
    if (!isLog) {
        formHtml += '<div class="form-group"><label>Ваше имя и фамилия</label><input type="text" id="profAuthName" required placeholder="Иван Иванов"></div>';
    }
    formHtml += '<div class="form-group"><label>Email</label><input type="email" id="profAuthEmail" required placeholder="mail@example.com"></div>';
    formHtml += '<div class="form-group"><label>Пароль</label><input type="password" id="profAuthPass" required placeholder="••••••••"></div>';
    formHtml += '<button type="submit" class="btn btn-primary" style="width:100%; margin-top:4px;">' + (isLog ? "Войти в кабинет" : "Создать аккаунт (+500 миль)") + '</button></form>';
    formHtml += '<p style="text-align:center; font-size:13px; margin-top:16px;">';
    formHtml += isLog
        ? 'Ещё нет аккаунта? <a href="#" style="color:var(--copper); font-weight:700;" onclick="event.preventDefault(); renderProfilePage(\'register\')">Зарегистрироваться</a>'
        : 'Уже есть аккаунт? <a href="#" style="color:var(--copper); font-weight:700;" onclick="event.preventDefault(); renderProfilePage(\'login\')">Войти</a>';
    formHtml += '</p></div>';
    box.innerHTML = formHtml;
}

async function submitProfileAuth(e, isLog) {
    e.preventDefault();
    const em = document.getElementById("profAuthEmail").value.trim();
    const pw = document.getElementById("profAuthPass").value;
    const nmEl = document.getElementById("profAuthName");
    const nm = nmEl ? nmEl.value.trim() : em.split("@")[0];
    try {
        const res = await fetch(API_URL + (isLog ? "/login" : "/register"), {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ name: nm, email: em, password: pw })
        });
        const d = await res.json();
        if (!res.ok) {
            showToast(d.detail || "Неверный логин или пароль");
            return;
        }
        state.user = { name: d.name, email: d.email, docNum: "", phone: "" };
    } catch (err) {
        state.user = { name: nm, email: em, docNum: "", phone: "" };
    }
    localStorage.setItem("devarat_travel_user", JSON.stringify(state.user));
    renderAuthBtn();
    renderProfilePage("login");
    showToast("Добро пожаловать, " + state.user.name + "!");
}

function closeModals() {
    const m = document.querySelectorAll(".modal-backdrop");
    for (let i = 0; i < m.length; i++) m[i].classList.remove("open");
}

let aiChatHistory = [
    { role: "bot", text: "Привет! Я devavia AI. Подскажу, куда лучше слетать, какие карты работают на месте и как удобнее добраться из аэропорта. Куда планируете поездку?", city: "" }
];

function openAiChat() {
    renderAiChatMessages();
    document.getElementById("aiChatModal").classList.add("open");
}

function renderAiChatMessages() {
    const box = document.getElementById("aiChatMessages");
    if (!box) return;
    let html = "";
    for (let i = 0; i < aiChatHistory.length; i++) {
        const m = aiChatHistory[i];
        const cls = m.role === "user" ? "user" : "bot";
        const contentHtml = m.typing
            ? '<div class="typing-indicator"><span></span><span></span><span></span></div>'
            : m.text.replace(/\*\*(.*?)\*\*/g, "<strong>$1</strong>");
        html += '<div class="ai-msg ' + cls + '">' + contentHtml;
        if (m.role === "bot" && m.city && !m.typing) {
            html += '<div style="margin-top:8px; padding-top:8px; border-top:1px solid var(--border);">';
            html += '<button type="button" class="btn btn-primary btn-sm" onclick="aiJumpToCity(\'' + m.city + '\')">Посмотреть билеты в г. ' + m.city + ' →</button>';
            html += '</div>';
        }
        html += '</div>';
    }
    box.innerHTML = html;
    box.scrollTop = box.scrollHeight;
}

function aiJumpToCity(targetCity) {
    const fEl = document.getElementById("fromCity");
    const from = (fEl ? fEl.value : "") || "Москва";
    closeModals();
    jumpToRoute(from, targetCity, "");
}

function sendQuickAi(text) {
    const inp = document.getElementById("aiChatInput");
    if (inp) inp.value = text;
    submitAiChat(null);
}

function localAiFallback(text, originCity) {
    const q = text.toLowerCase();
    if (q.includes("стамбул")) {
        return {
            reply: "Стамбул — отличный выбор на 3–4 дня:\n\n• Оплата: российские карты не сработают, лучше взять наличные доллары или евро и поменять их в городе.\n• Из аэропорта: быстрее всего на метро M11 до станции Gayrettepe или на автобусе Havaist.\n• Что посмотреть: в первый день — площадь Султанахмет и Цистерну Базилика, во второй — паром по Босфору и Галатскую башню, в третий — район Кадыкёй.",
            city: "Стамбул"
        };
    }
    if (q.includes("дуба")) {
        return {
            reply: "По Дубаю расклад такой:\n\n• Оплата: карты МИР не принимают, берите наличные доллары или карту UnionPay (например, РСХБ).\n• Из аэропорта: прямо из терминалов 1 и 3 идёт красная ветка метро.\n• Маршрут: начните с Бурдж-Халифы и фонтанов у Dubai Mall, на второй день выберитесь на пляж JBR и Dubai Marina, а на третий загляните в старый район Дейра.",
            city: "Дубай"
        };
    }
    if (q.includes("ереван")) {
        return {
            reply: "В Ереван можно лететь даже по внутреннему паспорту РФ:\n\n• Оплата: карты МИР работают в банкоматах ВТБ Армения, но в кафе и такси удобнее платить наличными драмами.\n• Из аэропорта: круглосуточно ходит автобус №201 до центра или можно вызвать Яндекс Go.\n• Маршрут: погуляйте по Каскаду и Северному проспекту, съездите в Гарни и Гегард, а один день оставьте на поездку к озеру Севан.",
            city: "Ереван"
        };
    }
    return {
        reply: "Из г. " + originCity + " сейчас проще и выгоднее всего улететь по этим направлениям:\n\n1. Стамбул — без визы, около 4.5 часов в пути, много рейсов каждый день.\n2. Ереван — можно по обычному паспорту РФ, вкусная кухня и короткий перелёт.\n3. Сочи — море и горы без загранпаспорта.\n4. Дубай — тёплое море и бесплатный штамп по прилёте.",
        city: "Стамбул"
    };
}

async function submitAiChat(e) {
    if (e) e.preventDefault();
    const inp = document.getElementById("aiChatInput");
    const text = (inp ? inp.value : "").trim();
    if (!text) return;
    inp.value = "";

    const fEl = document.getElementById("fromCity");
    const originCity = (fEl ? fEl.value : "") || "Москва";
    aiChatHistory.push({ role: "user", text: text, city: "" });
    aiChatHistory.push({ role: "bot", text: "", city: "", typing: true });
    renderAiChatMessages();

    try {
        const res = await fetch(API_URL + "/ai-chat", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ message: text, origin_city: originCity })
        });
        const data = await res.json();
        aiChatHistory.pop();
        if (res.ok && data.reply) {
            aiChatHistory.push({ role: "bot", text: data.reply, city: data.suggested_city || "" });
        } else {
            const fb = localAiFallback(text, originCity);
            aiChatHistory.push({ role: "bot", text: fb.reply, city: fb.city });
        }
    } catch (err) {
        aiChatHistory.pop();
        const fb = localAiFallback(text, originCity);
        aiChatHistory.push({ role: "bot", text: fb.reply, city: fb.city });
    }
    renderAiChatMessages();
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initApp);
} else {
    initApp();
}
