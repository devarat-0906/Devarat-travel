const SUB = "devarat-api";
const DOM = SUB + ".onrender.com";
const API_URL = window.location.hostname.includes("onrender") ? "/api" : ("https://" + DOM + "/api");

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
    user: JSON.parse(localStorage.getItem("devarat_travel_user")) || null,
    bookings: JSON.parse(localStorage.getItem("devarat_travel_bookings")) || [],
    favorites: JSON.parse(localStorage.getItem("devavia_favorites")) || [],
    alerts: JSON.parse(localStorage.getItem("devavia_alerts")) || [],
    recent: JSON.parse(localStorage.getItem("devavia_recent")) || [
        { from: "Москва", to: "Ереван" },
        { from: "Москва", to: "Стамбул" },
        { from: "Москва", to: "Сочи" }
    ]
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
    document.getElementById("currSelect").value = state.curr;
    if (state.dark) {
        document.documentElement.setAttribute("data-theme", "dark");
        document.getElementById("themeBtn").textContent = "☀️";
    }
    document.getElementById("dateFrom").value = tmr;
    document.getElementById("checkInDate").value = tmr;
    document.getElementById("checkOutDate").value = new Date(Date.now() + 86400000 * 14).toISOString().split("T")[0];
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
        html += '<div class="field-box"><label>Сегмент ' + (i + 1) + ': Откуда</label><input type="text" value="' + leg.from + '" list="citiesList" oninput="fetchLivePlaces(this.value)" onchange="multiLegs[' + i + '].from=this.value"></div>';
        html += '<div class="field-box"><label>Куда</label><input type="text" value="' + leg.to + '" list="citiesList" oninput="fetchLivePlaces(this.value)" onchange="multiLegs[' + i + '].to=this.value"></div>';
        html += '<div class="field-box"><label>Дата</label><input type="date" value="' + leg.date + '" onchange="multiLegs[' + i + '].date=this.value"></div>';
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
    body.innerHTML = '<h3>🔔 Следить за ценой</h3>' +
        '<p style="font-size:13px; color:var(--text-muted); margin:6px 0 14px;">Маршрут: <strong>' + routeName + '</strong> (сейчас от ' + fmtPrice(minRub) + ')</p>' +
        '<form onsubmit="submitPriceAlert(event, \'' + routeName + '\', ' + minRub + ')">' +
        '<div class="form-group"><label>Ваш Email для уведомлений</label><input type="email" id="alertEmail" required value="' + (state.user ? state.user.email : '') + '" placeholder="mail@example.com"></div>' +
        '<div class="form-group"><label>Желаемая цена (в ₽)</label><input type="number" id="alertTarget" required value="' + suggestedRub + '"></div>' +
        '<button type="submit" class="btn btn-primary" style="width:100%;">Сохранить подписку</button></form>';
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
        body.innerHTML = '<h3>📊 Кабинет владельца devavia</h3>' +
            '<p style="font-size:12px; color:var(--text-muted); margin-top:4px;">Партнёрский маркер: <strong>824231</strong></p>' +
            '<div class="stat-grid">' +
            '<div class="stat-box"><div class="stat-num">' + st.searches + '</div><div style="font-size:11px; color:var(--text-muted);">Поисков рейсов</div></div>' +
            '<div class="stat-box"><div class="stat-num">' + st.partner_clicks + '</div><div style="font-size:11px; color:var(--text-muted);">Переходов к оплате</div></div>' +
            '<div class="stat-box"><div class="stat-num">' + st.users + '</div><div style="font-size:11px; color:var(--text-muted);">Пользователей</div></div>' +
            '<div class="stat-box"><div class="stat-num">' + (st.alerts || 0) + '</div><div style="font-size:11px; color:var(--text-muted);">Подписок на цены</div></div>' +
            '</div><h4 style="font-size:13px; margin:10px 0 6px;">Популярные направления:</h4>' +
            (topHtml || '<p style="font-size:12px; color:var(--text-muted);">Пока нет данных</p>');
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
    document.getElementById("transportPanel").style.display = (m === "avia" && !state.isMulti) || m === "train" ? "block" : "none";
    document.getElementById("multiRoutePanel").style.display = (m === "avia" && state.isMulti) ? "block" : "none";
    document.getElementById("hotelPanel").style.display = m === "hotel" ? "block" : "none";
    if (!state.isMulti) renderResults();
}

function swapCities() {
    const f = document.getElementById("fromCity");
    const t = document.getElementById("toCity");
    const tmp = f.value;
    f.value = t.value;
    t.value = tmp;
    renderResults();
}

function setSort(s) {
    state.sort = s;
    applyFiltersAndDraw();
}

function renderLiveCalFromOffers() {
    const box = document.getElementById("calBox");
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
    const days = Object.keys(dayMinMap).sort();
    if (days.length === 0) { box.style.display = "none"; return; }

    box.style.display = "block";
    let maxP = 1;
    for (let j = 0; j < days.length; j++) {
        if (dayMinMap[days[j]] > maxP) maxP = dayMinMap[days[j]];
    }

    let html = '<div class="cal-col ' + (state.selectedCalDay === "" ? 'active' : '') + '" onclick="filterByCalDay(\'\')">' +
               '<span class="cal-price">Все дни</span><div class="cal-bar" style="height:46px"></div><span class="cal-date">Месяц</span></div>';

    for (let k = 0; k < days.length; k++) {
        const dIso = days[k];
        const pr = dayMinMap[dIso];
        const h = Math.max(22, Math.round((pr / maxP) * 62));
        const dObj = new Date(dIso);
        const lbl = dObj.toLocaleDateString("ru-RU", { day: "numeric", month: "short" });
        const act = state.selectedCalDay === dIso ? "active" : "";
        html += '<div class="cal-col ' + act + '" onclick="filterByCalDay(\'' + dIso + '\')">' +
                '<span class="cal-price">' + fmtPrice(pr) + '</span><div class="cal-bar" style="height:' + h + 'px"></div><span class="cal-date">' + lbl + '</span></div>';
    }
    document.getElementById("calBars").innerHTML = html;
}

function filterByCalDay(dIso) {
    state.selectedCalDay = dIso;
    renderLiveCalFromOffers();
    applyFiltersAndDraw();
}

function buildSidebarFilters() {
    const box = document.getElementById("dynamicFilters");
    if (state.mode === "hotel") {
        box.innerHTML = '<label class="toggle-row"><span>Завтрак включён</span><label class="switch-ui"><input type="checkbox" ' + (state.filters.food ? "checked" : "") + ' onchange="state.filters.food=this.checked; applyFiltersAndDraw()"><span class="switch-slider"></span></label></label>' +
            '<label class="toggle-row"><span>Бесплатная отмена</span><label class="switch-ui"><input type="checkbox" ' + (state.filters.cancel ? "checked" : "") + ' onchange="state.filters.cancel=this.checked; applyFiltersAndDraw()"><span class="switch-slider"></span></label></label>';
        return;
    }

    let html = '';
    html += '<label class="toggle-row"><span>Только прямые рейсы</span><label class="switch-ui"><input type="checkbox" ' + (state.filters.direct ? "checked" : "") + ' onchange="state.filters.direct=this.checked; applyFiltersAndDraw()"><span class="switch-slider"></span></label></label>';
    html += '<label class="toggle-row"><span>Показать цену с багажом 23 кг</span><label class="switch-ui"><input type="checkbox" ' + (state.filters.withBagPrice ? "checked" : "") + ' onchange="state.filters.withBagPrice=this.checked; renderLiveCalFromOffers(); applyFiltersAndDraw()"><span class="switch-slider"></span></label></label>';
    html += '<label class="toggle-row"><span>Без ночных пересадок</span><label class="switch-ui"><input type="checkbox" ' + (state.filters.noNight ? "checked" : "") + ' onchange="state.filters.noNight=this.checked; applyFiltersAndDraw()"><span class="switch-slider"></span></label></label>';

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
        html += '<div class="time-pill ' + act + '" onclick="setTimeSlot(\'' + sl.id + '\')">' + sl.name + '</div>';
    }
    html += '</div></div>';

    if (state.mode === "avia" && rawOffers.length > 0) {
        const apSeen = {};
        const airports = [];
        for (let k = 0; k < rawOffers.length; k++) {
            const c1 = rawOffers[k].codeFrom;
            const c2 = rawOffers[k].codeTo;
            if (c1 && !apSeen[c1]) { apSeen[c1] = true; airports.push(c1); }
            if (c2 && !apSeen[c2]) { apSeen[c2] = true; airports.push(c2); }
        }
        if (airports.length > 1) {
            html += '<div class="filter-section"><h4>Аэропорты</h4>' +
                '<label class="check-row"><input type="radio" name="apFilter" ' + (state.filters.airport === "all" ? "checked" : "") + ' onchange="setAirportFilter(\'all\')"> Все аэропорты</label>';
            for (let aIdx = 0; aIdx < airports.length; aIdx++) {
                const ap = airports[aIdx];
                const chk = state.filters.airport === ap ? "checked" : "";
                html += '<label class="check-row"><input type="radio" name="apFilter" ' + chk + ' onchange="setAirportFilter(\'' + ap + '\')"> Аэропорт ' + ap + '</label>';
            }
            html += '</div>';
        }

        const seen = {};
        const airlines = [];
        for (let i = 0; i < rawOffers.length; i++) {
            const cleanName = rawOffers[i].carrier.split("•")[0].trim();
            if (!seen[cleanName]) {
                seen[cleanName] = true;
                airlines.push(cleanName);
            }
        }
        html += '<div class="filter-section"><h4>Авиакомпании</h4>' +
            '<label class="check-row"><input type="radio" name="airFilter" ' + (state.filters.airline === "all" ? "checked" : "") + ' onchange="setAirlineFilter(\'all\')"> Все авиакомпании</label>';
        for (let j = 0; j < airlines.length; j++) {
            const al = airlines[j];
            const chk = state.filters.airline === al ? "checked" : "";
            html += '<label class="check-row"><input type="radio" name="airFilter" ' + chk + ' onchange="setAirlineFilter(\'' + al.replace(/'/g, "") + '\')"> ' + al + '</label>';
        }
        html += '</div>';
    }
    box.innerHTML = html;
}

function setAirportFilter(ap) {
    state.filters.airport = ap;
    applyFiltersAndDraw();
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

function setAirlineFilter(al) {
    state.filters.airline = al;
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
    const from = document.getElementById("fromCity").value || "Москва";
    const to = document.getElementById("toCity").value || "Ереван";
    const dt = document.getElementById("dateFrom").value || tmr;
    const retDt = document.getElementById("dateTo").value || "";
    isLiveSearch = false;

    if (state.mode === "avia") {
        saveRecentSearch(from, to);
        box.innerHTML = '<div class="card-box" style="text-align:center; padding:30px;">🌍 Ищем живые рейсы ' + from + ' → ' + to + '...</div>';
        try {
            const url = API_URL + "/flights?origin_city=" + encodeURIComponent(from) + "&destination_city=" + encodeURIComponent(to) + "&depart_date=" + dt + "&return_date=" + retDt;
            const res = await fetch(url);
            const data = await res.json();
            rawOffers = data.flights || [];
            isLiveSearch = data.mode === "live";
            document.getElementById("resHeading").textContent = from + (retDt ? " ⇄ " : " → ") + to;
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
        document.getElementById("resHeading").textContent = "Отели: " + hc;
        rawOffers = [
            { id: "H1", name: "Grand Hotel devavia " + hc + " 5★", stars: "★★★★★", district: "Центр • Рейтинг 9.5", breakfast: true, freeCancel: true, room: "Делюкс", price: 13400, city: hc },
            { id: "H2", name: "Апарт-отель «Горизонт» " + hc + " 4★", stars: "★★★★", district: "Деловой центр • Рейтинг 8.9", breakfast: false, freeCancel: true, room: "Студия", price: 6200, city: hc }
        ];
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
            route: it.from + " → " + it.to,
            carrier: it.carrier,
            dep: it.dep,
            priceRub: it.price,
            buyUrl: it.buyUrl || ""
        });
        showToast("❤️ Рейс сохранён во вкладку «Билеты»!");
    }
    localStorage.setItem("devavia_favorites", JSON.stringify(state.favorites));
    applyFiltersAndDraw();
}

function applyFiltersAndDraw() {
    const box = document.getElementById("resultsContainer");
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
            list = list.filter(function(x) { return x.codeFrom === state.filters.airport || x.codeTo === state.filters.airport; });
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
    const classLabel = state.cabin === "biz" ? " • Бизнес-класс" : "";
    document.getElementById("resSub").textContent = "Найдено: " + list.length + (isLiveSearch ? " • Живой эфир API" : "") + classLabel;

    let minDirectPrice = Infinity;
    for (let m = 0; m < list.length; m++) {
        if (list[m].stops === 0 && list[m].price < minDirectPrice) minDirectPrice = list[m].price;
    }

    let html = "";
    for (let i = 0; i < list.length; i++) {
        const it = list[i];
        if (state.mode === "hotel") {
            html += '<div class="avs-card-wrap"><div class="avs-card" onclick="bookItem(' + i + ')">' +
                    '<div class="avs-top"><div><div class="avs-price">' + fmtPrice(it.price) + '</div>' +
                    '<div class="avs-bag-line"><strong>🏨 ' + it.name + '</strong> • ' + it.stars + '</div>' +
                    '<div class="avs-bag-line">📍 ' + it.district + '</div></div>' +
                    '<button class="btn btn-primary btn-sm">Забронировать</button></div></div></div>';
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
            html += '<div class="avs-top">';
            html += '<div>';
            html += '<div class="avs-price">' + fmtPrice(finalRub) + '</div>';
            html += '<div class="avs-scarcity">Осталось ' + seatsLeft + ' билета по этой цене</div>';
            html += '<div class="avs-bag-line">' + bagSubLine + '</div>';
            html += '</div>';
            html += '<div class="avs-actions">';
            html += '<span style="font-size:12px; font-weight:700; color:var(--text-muted); margin-right:4px;">' + cleanAirline + '</span>';
            html += '<button class="icon-circle-btn" onclick="toggleFavorite(' + i + ', event)" title="В избранное">' + heartIcon + '</button>';
            html += '<button class="icon-circle-btn" onclick="shareFlight(' + i + ', event)" title="Поделиться">📤</button>';
            html += '</div></div>';
            html += '<div class="avs-bottom">';
            html += '<div class="carrier-logo" title="' + cleanAirline + '">' + it.logo + '</div>';
            html += '<div>';
            html += '<div class="avs-time">' + it.dep + '</div>';
            html += '<div class="avs-city-date">' + it.from + (prettyDate ? '<br>' + prettyDate : '') + '</div>';
            html += '</div>';
            html += '<div class="avs-path-col">';
            html += '<div class="avs-path-top"><span>🛫</span><span>' + it.durText + ' в пути, ' + stopsLabel + '</span><span>🛬</span></div>';
            html += '<div class="avs-line"><div class="avs-line-fill"></div></div>';
            html += '<div class="avs-path-codes"><span>' + it.codeFrom + '</span><span>' + it.codeTo + '</span></div>';
            html += '</div>';
            html += '<div style="text-align:right;">';
            html += '<div class="avs-time">' + it.arr + '</div>';
            html += '<div class="avs-city-date">' + it.to + (prettyDate ? '<br>' + prettyDate : '') + '</div>';
            html += '</div>';
            html += '</div>' + extraNote + '</div></div>';
        }
    }
    box.innerHTML = html || '<div class="card-box" style="text-align:center; margin-top:16px;">По выбранным фильтрам рейсов нет. Попробуйте сбросить фильтры слева или выбрать «Все дни» на графике.</div>';
}

function shareFlight(idx, event) {
    if (event) event.stopPropagation();
    const it = filteredOffers[idx];
    if (!it) return;
    const text = "✈️ Рейс на devavia: " + it.from + " → " + it.to + " (" + it.carrier + "), вылет в " + it.dep + ", цена " + fmtPrice(calcFinalRub(it.price));
    if (navigator.share) {
        navigator.share({ title: "Билет на devavia", text: text }).catch(function() {});
    } else if (navigator.clipboard) {
        navigator.clipboard.writeText(text);
        showToast("📤 Информация о рейсе скопирована!");
    }
}

function bookItem(idx) {
    const offer = filteredOffers[idx];
    if (!offer) return;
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

        let html = '<div class="fd-topbar">';
        html += '<div style="display:flex; gap:8px; align-items:center;">';
        html += '<button class="btn btn-outline btn-sm" onclick="toggleFavorite(' + idx + ', event)">' + (isFav(offer) ? '❤️ В избранном' : '🤍 Добавить в избранное') + '</button>';
        html += '<button class="btn btn-outline btn-sm" onclick="shareFlight(' + idx + ', event)">📤 Поделиться</button>';
        html += '</div></div>';

        html += '<div class="fd-grid">';
        html += '<div>';
        html += '<div class="fd-card">';
        html += '<h3 style="font-size:17px; margin-bottom:10px;">Условия тарифа (' + (isBiz ? 'Бизнес-класс' : 'Эконом') + ' • ' + state.pax + ' пасс.)</h3>';
        html += '<div style="font-size:13px; display:flex; flex-direction:column; gap:7px;">';
        html += '<div><span style="color:var(--success); font-weight:700;">✓</span> ' + (isBiz ? 'Ручная кладь 2 шт. до 15 кг + Бизнес-зал' : 'Ручная кладь 1 шт. (до 10 кг, 40×30×20 см)') + '</div>';
        html += '<div id="fdBagStatus">' + (isBiz ? '<span style="color:var(--success); font-weight:700;">✓</span> Багаж 2 места до 32 кг включён' : '<span style="color:var(--text-muted);">✕</span> Багаж не включён (можно добавить справа)') + '</div>';
        html += '<div><span style="color:var(--success); font-weight:700;">✓</span> ' + (isBiz ? 'Бесплатный обмен и возврат билета' : 'Обмен и возврат по правилам авиакомпании') + '</div>';
        html += '</div>' + (visaRule ? ('<div class="visa-banner">' + visaRule + '</div>') : '') + '</div>';

        html += '<div class="fd-card">';
        html += '<div style="font-size:18px; font-weight:800; margin-bottom:2px;">' + offer.from + ' — ' + offer.to + '</div>';
        html += '<div style="font-size:12px; color:var(--text-muted); margin-bottom:14px;">' + offer.durText + ' в пути • ' + (offer.stops === 0 ? 'Прямой рейс' : '1 пересадка') + '</div>';

        html += '<div style="display:flex; align-items:center; justify-content:space-between; background:var(--bg-subtle); padding:10px 12px; border-radius:12px; border:1px solid var(--border);">';
        html += '<div style="display:flex; align-items:center; gap:10px;">';
        html += '<div class="carrier-logo" style="width:38px; height:38px; font-size:13px;">' + offer.logo + '</div>';
        html += '<div><div style="font-size:11px; color:var(--text-muted);">Авиакомпания</div><div style="font-weight:800; font-size:15px;">' + cleanAirline + '</div></div>';
        html += '</div>';
        html += '<span class="tag-pill">Рейс ' + offer.id + '</span>';
        html += '</div>';

        html += '<div class="fd-timeline">';
        html += '<div class="fd-point"><div class="fd-dot"></div>';
        html += '<div style="display:flex; gap:14px;"><div><strong style="font-size:16px;">' + offer.dep + '</strong><div style="font-size:11px; color:var(--text-muted);">' + datePart + '</div></div>';
        html += '<div><strong style="font-size:14px;">' + offer.from + '</strong><div style="font-size:12px; color:var(--text-muted);">Аэропорт вылета (' + offer.codeFrom + ')</div></div></div></div>';

        html += '<div class="fd-point"><div class="fd-dot"></div>';
        html += '<div style="display:flex; gap:14px;"><div><strong style="font-size:16px;">' + offer.arr + '</strong><div style="font-size:11px; color:var(--text-muted);">' + datePart + '</div></div>';
        html += '<div><strong style="font-size:14px;">' + offer.to + '</strong><div style="font-size:12px; color:var(--text-muted);">Аэропорт прилёта (' + offer.codeTo + ')</div></div></div></div>';
        html += '</div>';

        if (offer.aircraft && offer.aircraft.indexOf("Обратно:") !== -1) {
            html += '<div style="margin-top:12px; padding-top:10px; border-top:1px dashed var(--border); font-size:12px; color:var(--copper); font-weight:600;">🔄 ' + offer.aircraft + '</div>';
        }
        html += '</div></div>';

        html += '<div>';
        if (!isBiz) {
            html += '<label class="fd-bag-toggle">';
            html += '<div><div style="font-size:13px; font-weight:700;">Добавить багаж 23 кг</div><div style="font-size:12px; color:var(--copper); font-weight:600;">+' + fmtPrice(bagExtraRub) + '</div></div>';
            html += '<input type="checkbox" onchange="toggleDetailBag(this.checked, ' + baseTotalRub + ', ' + bagExtraRub + ')">';
            html += '</label>';
        }

        html += '<div class="fd-card" style="text-align:center;">';
        html += '<div style="font-size:12px; color:var(--text-muted); margin-bottom:4px;">Итого за ' + state.pax + ' пасс.</div>';
        html += '<div id="fdFinalPrice" style="font-size:28px; font-weight:800; margin-bottom:14px;">' + fmtPrice(baseTotalRub) + '</div>';
        html += '<button class="btn btn-primary" style="width:100%; font-size:15px; padding:13px;" onclick="proceedPartnerBuy(' + idx + ')">Купить билет ↗</button>';
        html += '<div style="font-size:11px; color:var(--text-muted); margin-top:10px;">Официальный партнёр devavia • Без скрытых комиссий</div>';
        html += '</div>';

        html += '<div class="fd-card" style="font-size:12px; color:var(--text-muted); line-height:1.4;">';
        html += '🛡️ <strong>Безопасное бронирование:</strong> оплата проходит напрямую на сайте авиакомпании или аккредитованного агентства.';
        html += '</div>';
        html += '</div>';

        html += '</div>';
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
        showToast("Билет оформлен! Доступен во вкладке «Билеты»");
    };

    const g1 = document.createElement("div"); g1.className = "form-group";
    g1.innerHTML = "<label>ФИО пассажира</label>";
    const i1 = document.createElement("input"); i1.id = "bPass"; i1.required = true; i1.placeholder = "Иванов Иван";
    if (state.user) i1.value = state.user.name;
    g1.appendChild(i1);

    const g2 = document.createElement("div"); g2.className = "form-group";
    g2.innerHTML = "<label>Номер паспорта</label>";
    const i2 = document.createElement("input"); i2.id = "bDoc"; i2.required = true; i2.placeholder = "4510 123456";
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
    document.getElementById("budgetValLabel").textContent = fmtPrice(state.maxBudgetRub);
    drawExploreCards();
}

async function renderExplore() {
    const grid = document.getElementById("exploreGrid");
    const fromCity = document.getElementById("fromCity").value || "Москва";
    document.getElementById("exploreOriginTitle").textContent = fromCity;
    document.getElementById("budgetValLabel").textContent = fmtPrice(state.maxBudgetRub);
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

function drawExploreCards() {
    const grid = document.getElementById("exploreGrid");
    const noVisaCountries = ["Турция", "Армения", "Грузия", "Азербайджан", "Узбекистан", "Казахстан", "ОАЭ", "Таиланд", "Сербия", "Россия"];
    const seaCountries = ["Турция", "ОАЭ", "Таиланд", "Россия"];
    const cisCountries = ["Армения", "Грузия", "Азербайджан", "Узбекистан", "Казахстан"];

    let list = exploreOffersCache.filter(function(o) {
        if (o.price > state.maxBudgetRub) return false;
        if (state.exploreTag === "novisa") return noVisaCountries.indexOf(o.country) !== -1;
        if (state.exploreTag === "sea") return seaCountries.indexOf(o.country) !== -1;
        if (state.exploreTag === "cis") return cisCountries.indexOf(o.country) !== -1;
        return true;
    });

    if (list.length > 0) {
        let html = "";
        for (let i = 0; i < list.length; i++) {
            const o = list[i];
            html += '<div class="dest-card" onclick="jumpToRoute(\'' + o.from + '\',\'' + o.to + '\',\'' + o.date + '\')">';
            html += '<div style="display:flex; justify-content:space-between; align-items:center;">';
            html += '<span class="tag-pill">' + o.country + '</span>';
            html += '<strong style="color:var(--copper); font-size:15px;">от ' + fmtPrice(o.price) + '</strong></div>';
            html += '<h3 style="margin:10px 0 4px;">' + o.from + ' → ' + o.to + '</h3>';
            html += '<p style="font-size:12px; color:var(--text-muted);">' + o.airline + ' • Вылет: ' + o.date + '</p></div>';
        }
        grid.innerHTML = html;
        return;
    }

    grid.innerHTML = '<div class="card-box" style="grid-column:1/-1; text-align:center;">По выбранному бюджету (' + fmtPrice(state.maxBudgetRub) + ') направлений не найдено. Увеличьте ползунок бюджета!</div>';
}

function jumpToRoute(f, t, dt) {
    state.isMulti = false;
    document.getElementById("toggleMultiBtn").textContent = "🔀 Сложный маршрут";
    document.getElementById("fromCity").value = f;
    document.getElementById("toCity").value = t;
    if (dt) document.getElementById("dateFrom").value = dt;
    openPage("search");
    switchMode("avia");
}

function renderTripsPage() {
    const alertBox = document.getElementById("alertsPageContainer");
    if (state.alerts.length > 0) {
        let aHtml = '<h3 style="font-size:17px; margin-bottom:10px;">🔔 Отслеживаемые цены (' + state.alerts.length + ')</h3>';
        for (let i = 0; i < state.alerts.length; i++) {
            const al = state.alerts[i];
            aHtml += '<div class="card-box" style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
                     '<div><strong>' + al.route + '</strong><div style="font-size:12px; color:var(--text-muted);">Добавлено: ' + al.date + ' • Текущая цена: ' + fmtPrice(al.current_price) + '</div></div>' +
                     '<span class="tag-pill">Цель: до ' + fmtPrice(al.target_price) + '</span></div>';
        }
        alertBox.innerHTML = aHtml;
    } else {
        alertBox.innerHTML = "";
    }

    const favBox = document.getElementById("favsPageContainer");
    if (state.favorites.length > 0) {
        let fHtml = '<h3 style="font-size:17px; margin-bottom:10px;">❤️ Сохранённые рейсы (' + state.favorites.length + ')</h3>';
        for (let i = 0; i < state.favorites.length; i++) {
            const fv = state.favorites[i];
            fHtml += '<div class="card-box" style="margin-bottom:10px; display:flex; justify-content:space-between; align-items:center; flex-wrap:wrap; gap:10px;">' +
                     '<div>
