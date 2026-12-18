from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3
import requests
import random
import os
import csv
import io
from datetime import datetime, timedelta

app = FastAPI(title="devavia Global Travel API")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

TRAVELPAYOUTS_TOKEN = os.getenv("TRAVELPAYOUTS_TOKEN", "0b29de16bc497816e12d5cbf9a99ebe2")
PARTNER_MARKER = "824231"
ADMIN_PASS = os.getenv("ADMIN_PASS", "devavia2026")

@app.get("/")
def serve_homepage():
    return FileResponse("index.html")

@app.get("/index.html")
def serve_index_html():
    return FileResponse("index.html")

@app.get("/explore.html")
def serve_explore_html():
    return FileResponse("explore.html")

@app.get("/trips.html")
def serve_trips_html():
    return FileResponse("trips.html")

@app.get("/help.html")
def serve_help_html():
    return FileResponse("help.html")

@app.get("/profile.html")
def serve_profile_html():
    return FileResponse("profile.html")
    
    @app.get("/results.html")
def serve_results_html():
    return FileResponse("results.html")

@app.get("/style.css")
def serve_style_css():
    return FileResponse("style.css", media_type="text/css")

@app.get("/app.js")
def serve_app_js():
    return FileResponse("app.js", media_type="application/javascript")

@app.get("/api/ping")
def ping_server():
    return {"status": "alive", "time": datetime.now().isoformat()}

@app.get("/manifest.json")
def serve_manifest():
    icon_svg = "data:image/svg+xml,%3Csvg xmlns='http://w3.org' viewBox='0 0 120 110'%3E%3Crect width='120' height='110' rx='24' fill='%23121215'/%3E%3Cpath d='M66 10V45C62 39 54 36 46 36C29.4 36 16 49.4 16 66C16 74.8 19.8 82.7 25.8 88.2L32.5 81.5C28.3 77.6 25.5 72.1 25.5 66C25.5 54.7 34.7 45.5 46 45.5C57.3 45.5 66.5 54.7 66.5 66L98 97.5L105 90.5L75.5 61V17L66 10Z' fill='%23D98A54'/%3E%3Cpath d='M32 88L53 60L64 74L71 66L88 88H76L69 78L62 86L53 73L41 88H32Z' fill='%23D98A54'/%3E%3C/svg%3E"
    return JSONResponse({
        "name": "devavia — Поиск авиабилетов и отелей",
        "short_name": "devavia",
        "start_url": "/",
        "display": "standalone",
        "background_color": "#09090B",
        "theme_color": "#C87A45",
        "icons": [
            {"src": icon_svg, "sizes": "192x192", "type": "image/svg+xml"},
            {"src": icon_svg, "sizes": "512x512", "type": "image/svg+xml"}
        ]
    })

@app.get("/sw.js")
def serve_service_worker():
    sw_code = """
self.addEventListener('install', function(e) { self.skipWaiting(); });
self.addEventListener('activate', function(e) { e.waitUntil(self.clients.claim()); });
self.addEventListener('fetch', function(e) {
    e.respondWith(fetch(e.request).catch(function() { return caches.match(e.request); }));
});
"""
    return Response(content=sw_code.strip(), media_type="application/javascript")

def init_db():
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("CREATE TABLE IF NOT EXISTS users (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT, email TEXT UNIQUE, password TEXT)")
    cur.execute("CREATE TABLE IF NOT EXISTS bookings (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT, user_email TEXT, title TEXT, passenger TEXT, doc_num TEXT, price TEXT, created_at TEXT)")
    cur.execute("CREATE TABLE IF NOT EXISTS analytics (id INTEGER PRIMARY KEY AUTOINCREMENT, event_type TEXT, route TEXT, created_at TEXT)")
    cur.execute("CREATE TABLE IF NOT EXISTS price_alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, user_email TEXT, route TEXT, target_price INTEGER, current_price INTEGER, created_at TEXT)")
    conn.commit()
    conn.close()

init_db()

def log_event(event_type: str, route: str):
    try:
        conn = sqlite3.connect("devarat.db")
        cur = conn.cursor()
        cur.execute("INSERT INTO analytics (event_type, route, created_at) VALUES (?, ?, ?)", (event_type, route, datetime.now().strftime("%d.%m.%Y %H:%M")))
        conn.commit()
        conn.close()
    except Exception:
        pass

class AuthData(BaseModel):
    name: str = ""
    email: str
    password: str

class BookingData(BaseModel):
    user_email: str
    title: str
    passenger: str
    doc_num: str
    price: str

class TrackData(BaseModel):
    event_type: str
    route: str

class AlertData(BaseModel):
    user_email: str
    route: str
    target_price: int
    current_price: int

class AiChatRequest(BaseModel):
    message: str
    origin_city: str = "Москва"

@app.post("/api/alerts")
def create_price_alert(data: AlertData):
    created_at = datetime.now().strftime("%d.%m.%Y")
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("INSERT INTO price_alerts (user_email, route, target_price, current_price, created_at) VALUES (?, ?, ?, ?, ?)", (data.user_email, data.route, data.target_price, data.current_price, created_at))
    conn.commit()
    conn.close()
    return {"status": "ok", "created_at": created_at}

@app.post("/api/track")
def track_click(data: TrackData):
    log_event(data.event_type, data.route)
    return {"status": "ok"}

@app.get("/api/stats")
def get_owner_stats(password: str = ""):
    if password != ADMIN_PASS:
        raise HTTPException(status_code=403, detail="Неверный пароль владельца")
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("SELECT COUNT(*) FROM users")
    users_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM bookings")
    bookings_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM analytics WHERE event_type = 'search'")
    searches_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM analytics WHERE event_type = 'partner_click'")
    clicks_count = cur.fetchone()[0]
    cur.execute("SELECT COUNT(*) FROM price_alerts")
    alerts_count = cur.fetchone()[0]
    cur.execute("SELECT route, COUNT(*) as cnt FROM analytics WHERE event_type = 'search' GROUP BY route ORDER BY cnt DESC LIMIT 5")
    top_routes = [{"route": r[0], "count": r[1]} for r in cur.fetchall()]
    conn.close()
    return {
        "users": users_count,
        "bookings": bookings_count,
        "searches": searches_count,
        "partner_clicks": clicks_count,
        "alerts": alerts_count,
        "top_routes": top_routes
    }

@app.get("/api/stats/export")
def export_stats_csv(password: str = ""):
    if password != ADMIN_PASS:
        raise HTTPException(status_code=403, detail="Неверный пароль владельца")
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("SELECT id, event_type, route, created_at FROM analytics ORDER BY id DESC LIMIT 1000")
    rows = cur.fetchall()
    conn.close()

    output = io.StringIO()
    writer = csv.writer(output, delimiter=";")
    writer.writerow(["ID", "Тип события", "Маршрут / Объект", "Дата и время"])
    for r in rows:
        writer.writerow(r)
    csv_bytes = ("\ufeff" + output.getvalue()).encode("utf-8")
    return Response(
        content=csv_bytes,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=devavia_analytics.csv"}
    )

@app.post("/api/register")
def register_user(data: AuthData):
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    try:
        cur.execute("INSERT INTO users (name, email, password) VALUES (?, ?, ?)", (data.name or data.email.split("@")[0], data.email, data.password))
        conn.commit()
        return {"status": "ok", "name": data.name or data.email.split("@")[0], "email": data.email}
    except sqlite3.IntegrityError:
        raise HTTPException(status_code=400, detail="Этот Email уже зарегистрирован")
    finally:
        conn.close()

@app.post("/api/login")
def login_user(data: AuthData):
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("SELECT name, email FROM users WHERE email = ? AND password = ?", (data.email, data.password))
    row = cur.fetchone()
    conn.close()
    if not row:
        raise HTTPException(status_code=401, detail="Неверный email или пароль")
    return {"status": "ok", "name": row[0], "email": row[1]}

@app.post("/api/book")
def create_booking(item: BookingData):
    code = f"DVA-{random.randint(100000, 999999)}"
    created_at = datetime.now().strftime("%d.%m.%Y %H:%M")
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("INSERT INTO bookings (code, user_email, title, passenger, doc_num, price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)", (code, item.user_email, item.title, item.passenger, item.doc_num, item.price, created_at))
    conn.commit()
    conn.close()
    return {"status": "ok", "code": code, "created_at": created_at}

CITY_FALLBACK = {
    "москва": ("MOW", "Россия"), "санкт-петербург": ("LED", "Россия"), "сочи": ("AER", "Россия"),
    "казань": ("KZN", "Россия"), "калининград": ("KGD", "Россия"), "екатеринбург": ("SVX", "Россия"),
    "минеральные воды": ("MRV", "Россия"), "стамбул": ("IST", "Турция"), "анталия": ("AYT", "Турция"),
    "анталья": ("AYT", "Турция"), "дубай": ("DXB", "ОАЭ"), "париж": ("PAR", "Франция"),
    "лондон": ("LON", "Великобритания"), "рим": ("ROM", "Италия"), "бангкок": ("BKK", "Таиланд"),
    "пхукет": ("HKT", "Таиланд"), "токио": ("TYO", "Япония"), "нью-йорк": ("NYC", "США"),
    "ереван": ("EVN", "Армения"), "алматы": ("ALA", "Казахстан"), "ташкент": ("TAS", "Узбекистан"),
    "белград": ("BEG", "Сербия"), "тбилиси": ("TBS", "Грузия"), "баку": ("GYD", "Азербайджан"),
    "пекин": ("PEK", "Китай")
}

CITY_COORDS = {
    "IST": ("Стамбул", "Турция", 41.0082, 28.9784), "AYT": ("Анталья", "Турция", 36.8969, 30.7133),
    "DXB": ("Дубай", "ОАЭ", 25.2048, 55.2708), "EVN": ("Ереван", "Армения", 40.1872, 44.5152),
    "AER": ("Сочи", "Россия", 43.5855, 39.7231), "LED": ("Санкт-Петербург", "Россия", 59.9343, 30.3351),
    "BKK": ("Бангкок", "Таиланд", 13.7563, 100.5018), "HKT": ("Пхукет", "Таиланд", 7.8804, 98.3923),
    "TAS": ("Ташкент", "Узбекистан", 41.2995, 69.2401), "ALA": ("Алматы", "Казахстан", 43.2220, 76.8512),
    "GYD": ("Баку", "Азербайджан", 40.4093, 49.8671), "TBS": ("Тбилиси", "Грузия", 41.7151, 44.8271),
    "BEG": ("Белград", "Сербия", 44.7866, 20.4489), "KGD": ("Калининград", "Россия", 54.7104, 20.4522),
    "MRV": ("Минеральные Воды", "Россия", 44.2104, 43.1353), "KZN": ("Казань", "Россия", 55.8304, 49.0661),
    "PEK": ("Пекин", "Китай", 39.9042, 116.4074), "PVG": ("Шанхай", "Китай", 31.2304, 121.4737)
}

AIRLINES_NAMES = {
    "SU": "Аэрофлот", "DP": "Победа", "S7": "S7 Airlines", "U6": "Уральские авиалинии",
    "UT": "Utair", "FV": "Россия", "N4": "Nordwind Airlines", "WZ": "Red Wings",
    "5N": "Smartavia", "TK": "Turkish Airlines", "PC": "Pegasus Airlines", "EK": "Emirates",
    "FZ": "flydubai", "QR": "Qatar Airways", "EY": "Etihad Airways", "3F": "FlyOne Armenia",
    "A4": "Азимут", "HY": "Uzbekistan Airways", "KC": "Air Astana", "B2": "Белавиа",
    "JU": "Air Serbia", "CA": "Air China", "MU": "China Eastern", "CZ": "China Southern",
    "HU": "Hainan Airlines", "TG": "Thai Airways"
}

def resolve_iata(city_name: str) -> dict:
    clean = city_name.strip().lower()
    if clean in CITY_FALLBACK:
        code, country = CITY_FALLBACK[clean]
        return {"code": code, "name": city_name.strip(), "country": country}
    try:
        places_url = "https://autocomplete." + "travelpayouts.com"
        resp = requests.get(places_url, params={"term": city_name, "locale": "ru", "types[]": "city"}, headers={"User-Agent": "Mozilla/5.0"}, timeout=5)
        data = resp.json()
        if data and len(data) > 0:
            return {"code": data[0].get("code", "MOW"), "name": data[0].get("name", city_name), "country": data[0].get("country_name", "")}
    except Exception:
        pass
    return {"code": "MOW", "name": city_name, "country": ""}

@app.get("/api/places")
def autocomplete_places(term: str):
    if len(term.strip()) < 2:
        return []
    try:
        places_url = "https://autocomplete." + "travelpayouts.com"
        resp = requests.get(places_url, params={"term": term, "locale": "ru", "types[]": ["city", "airport"]}, headers={"User-Agent": "Mozilla/5.0"}, timeout=5)
        items = resp.json()[:8]
        return [{"name": x.get("name", ""), "code": x.get("code", ""), "country": x.get("country_name", "")} for x in items if x.get("name")]
    except Exception:
        return []

def build_backup_flights(orig: dict, dest: dict, depart_date: str):
    base_list = [
        ("3F-518", "3F", "FlyOne Armenia", "07:40", "11:10", 210, "3 ч 30 мин", 0, 8450, "VKO"),
        ("SU-1862", "SU", "Аэрофлот", "11:25", "14:50", 205, "3 ч 25 мин", 0, 11890, "SVO"),
        ("A4-7021", "A4", "Азимут", "15:10", "18:45", 215, "3 ч 35 мин", 0, 9620, "VKO"),
        ("S7-3745", "S7", "S7 Airlines", "19:30", "01:15 (+1)", 345, "5 ч 45 мин", 1, 7990, "DME")
    ]
    out = []
    for f_id, code, name, dep, arr, d_min, d_txt, stops, price, ap_from in base_list:
        out.append({
            "id": f_id, "logo": code, "carrier": f"{name} • {depart_date}",
            "aircraft": "Регулярный рейс", "badge": "Рекомендуемый",
            "dep": dep, "arr": arr, "durMin": d_min, "durText": d_txt,
            "stops": stops, "baggage": True, "baggageText": "Ручная кладь 10 кг • Багаж по тарифу",
            "price": price, "from": orig["name"], "to": dest["name"],
            "codeFrom": ap_from if orig["code"] == "MOW" else orig["code"],
            "termFrom": orig["country"], "codeTo": dest["code"], "termTo": dest["country"],
            "buyUrl": f"https://aviasales.ru{orig['code']}{depart_date[8:10]}{depart_date[5:7]}{dest['code']}1?marker={PARTNER_MARKER}"
        })
    return out

@app.get("/api/flights")
def search_global_flights(origin_city: str, destination_city: str, depart_date: str, return_date: str = ""):
    orig = resolve_iata(origin_city)
    dest = resolve_iata(destination_city)
    log_event("search", f"{orig['name']} → {dest['name']}")

    try:
        api_url = "https://api." + "travelpayouts.com" + "/aviasales/v3/" + "prices_for_dates"
        params = {"origin": orig["code"], "destination": dest["code"], "departure_at": depart_date[:7], "currency": "rub", "sorting": "price", "limit": 20, "token": TRAVELPAYOUTS_TOKEN.strip()}
        if return_date and len(return_date) >= 7:
            params["return_at"] = return_date[:7]
        r = requests.get(api_url, params=params, timeout=10).json()
        if r.get("success") and r.get("data"):
            results = []
            for idx, f in enumerate(r["data"]):
                dep_dt_str = f.get("departure_at", "")
                ret_dt_str = f.get("return_at", "")
                dur_min = int(f.get("duration_to") or f.get("duration") or 240)
                hours, mins = divmod(dur_min, 60)
                dep_time, arr_time, dep_day = "10:00", "14:00", depart_date
                if len(dep_dt_str) >= 16:
                    dep_day = dep_dt_str[:10]
                    dep_time = dep_dt_str[11:16]
                    try:
                        dt_obj = datetime.strptime(dep_dt_str[:16], "%Y-%m-%dT%H:%M")
                        arr_obj = dt_obj + timedelta(minutes=dur_min)
                        arr_time = arr_obj.strftime("%H:%M") + (" (+1)" if arr_obj.date() > dt_obj.date() else "")
                    except Exception:
                        arr_time = "По расп."
                ret_info = f"Обратно: {ret_dt_str[:10]} в {ret_dt_str[11:16]}" if (ret_dt_str and len(ret_dt_str) >= 16) else ""
                airline_code = f.get("airline", "AV")
                airline_name = AIRLINES_NAMES.get(airline_code, f"Авиакомпания {airline_code}")
                flight_num = f"{airline_code}-{f.get('flight_number', 100 + idx)}"
                raw_link = f.get("link", "")
                buy_url = ("https://www." + "aviasales.ru" + raw_link + "&marker=" + PARTNER_MARKER) if raw_link else ""
                results.append({
                    "id": flight_num, "logo": airline_code, "carrier": f"{airline_name} • {dep_day}",
                    "aircraft": ret_info if ret_info else "Регулярный рейс",
                    "badge": "Туда и обратно (Live)" if ret_info else ("Самый дешёвый (Live)" if idx == 0 else "Реальный тариф API"),
                    "dep": dep_time, "arr": arr_time, "durMin": dur_min, "durText": f"{hours} ч {mins} мин",
                    "stops": f.get("transfers", 0), "baggage": True, "baggageText": "Ручная кладь 10 кг • Багаж по тарифу",
                    "price": int(f.get("price", 15000)), "from": orig["name"], "to": dest["name"],
                    "codeFrom": f.get("origin_airport", orig["code"]), "termFrom": orig["country"],
                    "codeTo": f.get("destination_airport", dest["code"]), "termTo": dest["country"], "buyUrl": buy_url
                })
            if len(results) > 0:
                return {"mode": "live", "origin": orig, "destination": dest, "flights": results}
    except Exception:
        pass
    return {"mode": "backup", "origin": orig, "destination": dest, "flights": build_backup_flights(orig, dest, depart_date)}

@app.get("/api/hotels")
def search_real_hotels(city: str, check_in: str, check_out: str, adults: int = 2):
    log_event("search", f"Отель: {city}")
    try:
        dt_in = datetime.strptime(check_in[:10], "%Y-%m-%d")
        dt_out = datetime.strptime(check_out[:10], "%Y-%m-%d")
        nights = max(1, (dt_out - dt_in).days)
    except Exception:
        nights = 3

    try:
        cache_url = "https://engine." + "hotellook.com"
        params = {"location": city, "checkIn": check_in[:10], "checkOut": check_out[:10], "adults": adults, "currency": "rub", "limit": 12, "token": TRAVELPAYOUTS_TOKEN.strip()}
        r = requests.get(cache_url, params=params, timeout=10).json()
        if isinstance(r, list) and len(r) > 0:
            hotels = []
            for idx, h in enumerate(r):
                h_id = h.get("hotelId", 1000 + idx)
                stars_cnt = int(h.get("stars", 4))
                price_total = int(h.get("priceFrom", 8000))
                per_night = max(1500, price_total // nights)
                photo_url = f"https://hotellook.com{h_id}_1/640/420.auto"
                book_url = f"https://hotellook.com{requests.utils.quote(city)}&checkIn={check_in[:10]}&checkOut={check_out[:10]}&adults={adults}&hotelId={h_id}&marker={PARTNER_MARKER}"
                hotels.append({
                    "id": f"HL-{h_id}", "name": h.get("hotelName", f"Отель {city}"),
                    "stars": "★" * max(1, min(5, stars_cnt)), "starsNum": stars_cnt,
                    "district": f"{city} • {nights} ноч. ({per_night} ₽/ночь)",
                    "breakfast": (idx % 2 == 0), "freeCancel": True, "price": price_total,
                    "city": city, "photo": photo_url, "buyUrl": book_url
                })
            return {"mode": "live", "hotels": hotels}
    except Exception:
        pass

    fallback_hotels = [
        {"id": "H1", "name": f"Grand Plaza {city} 5★", "stars": "★★★★★", "starsNum": 5, "district": f"Центр города • {nights} ноч. • Рейтинг 9.4", "breakfast": True, "freeCancel": True, "price": 6800 * nights, "city": city, "photo": "", "buyUrl": f"https://hotellook.com{requests.utils.quote(city)}&checkIn={check_in[:10]}&checkOut={check_out[:10]}&adults={adults}&marker={PARTNER_MARKER}"},
        {"id": "H2", "name": f"Boutique Hotel «Горизонт» {city} 4★", "stars": "★★★★", "starsNum": 4, "district": f"Исторический центр • {nights} ноч. • Рейтинг 8.9", "breakfast": False, "freeCancel": True, "price": 4100 * nights, "city": city, "photo": "", "buyUrl": f"https://hotellook.com{requests.utils.quote(city)}&checkIn={check_in[:10]}&checkOut={check_out[:10]}&adults={adults}&marker={PARTNER_MARKER}"}
    ]
    return {"mode": "backup", "hotels": fallback_hotels}

@app.get("/api/special-offers")
def get_special_offers(origin_city: str = "Москва"):
    orig = resolve_iata(origin_city)
    try:
        url = "https://api." + "travelpayouts.com" + "/v1/prices/" + "cheap"
        params = {"origin": orig["code"], "currency": "rub", "token": TRAVELPAYOUTS_TOKEN.strip()}
        r = requests.get(url, params=params, timeout=10).json()
        if r.get("success") and r.get("data"):
            offers = []
            for dest_code, variants in r["data"].items():
                if dest_code in CITY_COORDS and variants:
                    first_key = list(variants.keys())[0]
                    info = variants[first_key]
                    city_ru, country_ru, lat, lon = CITY_COORDS[dest_code]
                    offers.append({
                        "from": orig["name"], "to": city_ru, "country": country_ru,
                        "lat": lat, "lon": lon,
                        "price": int(info.get("price", 0)), "date": info.get("departure_at", "")[:10],
                        "airline": AIRLINES_NAMES.get(info.get("airline", ""), info.get("airline", ""))
                    })
            offers.sort(key=lambda x: x["price"])
            return {"origin": orig["name"], "offers": offers[:18]}
    except Exception:
        pass
    return {"origin": orig["name"], "offers": []}

@app.get("/api/flight-status")
def check_flight_status(flight_num: str, city: str = "Стамбул"):
    code_clean = flight_num.strip().upper()
    prefix = code_clean.split("-")[0][:2] if "-" in code_clean else code_clean[:2]
    airline_name = AIRLINES_NAMES.get(prefix, "Регулярная авиакомпания")

    dest_info = resolve_iata(city)
    lat, lon = 41.01, 28.97
    for c_code, c_data in CITY_COORDS.items():
        if c_code == dest_info["code"] or c_data[0].lower() == city.strip().lower():
            lat, lon = c_data[2], c_data[3]
            break

    temp_str = "+19°C, ясно"
    try:
        w_url = f"https://open-meteo.com{lat}&longitude={lon}&current_weather=true"
        w_res = requests.get(w_url, timeout=5).json()
        cw = w_res.get("current_weather", {})
        if "temperature" in cw:
            t_val = round(cw["temperature"])
            sign = "+" if t_val > 0 else ""
            temp_str = f"{sign}{t_val}°C • ветер {round(cw.get('windspeed', 5))} км/ч"
    except Exception:
        pass

    return {
        "flight": code_clean or "SU-1862",
        "airline": airline_name,
        "status": "По расписанию • Регистрация открыта",
        "terminal": "Терминал C • Выход 14",
        "city": city,
        "weather": temp_str
    }

@app.get("/api/ai-trip")
def build_ai_trip(query: str, origin_city: str = "Москва", budget: int = 65000):
    q = query.lower()
    target_city = "Стамбул"
    reason = "Оптимальное соотношение цены перелёта, отелей и безвизового въезда."
    if any(w in q for w in ["море", "пляж", "купаться", "солнце", "жар"]):
        if budget >= 85000:
            target_city = "Дубай"
            reason = "Тёплое море круглый год, высокий сервис и прямой перелёт без визы."
        elif budget >= 55000:
            target_city = "Анталья"
            reason = "Средиземное море, отели «Всё включено» и быстрый прямой рейс."
        else:
            target_city = "Сочи"
            reason = "Морское побережье без загранпаспорта и в рамках вашего бюджета."
    elif any(w in q for w in ["горы", "хинкали", "вино", "кавказ", "снг"]):
        target_city = "Ереван"
        reason = "Вкусная кухня, вид на Арарат, без визы и всего 3.5 часа в полёте."
    elif any(w in q for w in ["европ", "шопинг", "архитектур", "выходн"]):
        target_city = "Белград"
        reason = "Европейская атмосфера, прогулки и свободный безвизовый въезд."

    dep_date = (datetime.now() + timedelta(days=10)).strftime("%Y-%m-%d")
    ret_date = (datetime.now() + timedelta(days=15)).strftime("%Y-%m-%d")

    flights_res = search_global_flights(origin_city, target_city, dep_date, ret_date)
    best_flight = flights_res["flights"][0] if flights_res.get("flights") else None

    hotels_res = search_real_hotels(target_city, dep_date, ret_date, 2)
    best_hotel = hotels_res["hotels"][0] if hotels_res.get("hotels") else None

    f_price = best_flight["price"] if best_flight else 15000
    h_price = best_hotel["price"] if best_hotel else 22000

    return {
        "destination": target_city,
        "reason": reason,
        "dates": f"{dep_date} — {ret_date} (5 ночей)",
        "total_price": f_price + h_price,
        "flight": best_flight,
        "hotel": best_hotel
    }

AI_CITY_GUIDES = {
    "стамбул": {
        "city": "Стамбул",
        "cards": "Карты РФ (МИР, Visa/MC) не работают. Берите наличные доллары/евро или карту UnionPay (РСХБ/АТБ) или Letim.",
        "transfer": "Из нового аэропорта IST ходит метро M11 до Gayrettepe и автобусы Havaist (около 200–250 лир).",
        "plan": "День 1: Айя-София, Голубая мечеть и Цистерна Базилика. День 2: Прогулка по Босфору, Галатская башня и улица Истикляль. День 3: Дворец Долмабахче и азиатский район Кадыкёй."
    },
    "ереван": {
        "city": "Ереван",
        "cards": "Карты МИР принимают в банкоматах ВТБ Армения, удобнее всего расплачиваться наличными драмами или международной картой.",
        "transfer": "Из аэропорта Звартноц в центр круглосуточно ходит автобус №201 или такси Яндекс Go (около 1500–2500 драм).",
        "plan": "День 1: Площадь Республики, Каскад и Северный проспект. День 2: Храм Гарни и монастырь Гегард. День 3: Озеро Севан и дегустация на коньячном заводе."
    },
    "дубай": {
        "city": "Дубай",
        "cards": "Карты МИР не работают. Работают карты UnionPay (РСХБ/АТБ) и наличные доллары (обмен на дирхамы в моллах).",
        "transfer": "Красная ветка метро прямо из терминалов 1 и 3 аэропорта DXB (около 8–10 дирхам) или такси Careem.",
        "plan": "День 1: Бурдж-Халифа, Dubai Mall и поющие фонтаны. День 2: Пляж JBR, колесо обозрения Ain Dubai и прогулка по Dubai Marina. День 3: Старый город Дейра, рынок специй и сафари в пустыне."
    },
    "сочи": {
        "city": "Сочи",
        "cards": "Работают любые российские банковские карты, СБП и наличные рубли.",
        "transfer": "Ласточка из аэропорта Адлер до центра Сочи или Красной Поляны (35–45 минут), автобус №105 или Яндекс Go.",
        "plan": "День 1: Олимпийский парк и Имеретинская набережная. День 2: Подъём на Роза Пик (2320 м) в Красной Поляне. День 3: Парк Дендрарий и морская прогулка из порта."
    },
    "тбилиси": {
        "city": "Тбилиси",
        "cards": "Российские карты не работают. Берите наличные доллары/евро или карту зарубежного банка.",
        "transfer": "Автобус №337 из аэропорта прямо до площади Свободы и проспекта Руставели (1 лари) или такси Bolt / Яндекс Go.",
        "plan": "День 1: Старый город, серные бани Абанотубани и крепость Нарикала. День 2: Поездка в Мцхету и монастырь Джвари. День 3: Проспект Руставели, фуникулёр Мтацминда и ужин с хинкали."
    }
}

@app.post("/api/ai-chat")
def ai_travel_assistant(req: AiChatRequest):
    msg = req.message.strip()
    msg_low = msg.lower()
    log_event("search", f"AI-чат: {msg[:35]}")

    groq_key = os.getenv("GROQ_API_KEY", "").strip()
    if groq_key:
        try:
            sys_prompt = (
                "Ты — встроенный ИИ-помощник сервиса поиска авиабилетов и отелей devavia. "
                f"Город вылета пользователя: {req.origin_city}. Отвечай кратко, дружелюбно, по делу на русском языке, "
                "используя списки. В конце ответа, если уместно, предложи конкретный город для перелёта."
            )
            resp = requests.post(
                "https://groq.com",
                headers={"Authorization": f"Bearer {groq_key}", "Content-Type": "application/json"},
                json={
                    "model": "llama-3.3-70b-versatile",
                    "messages": [
                        {"role": "system", "content": sys_prompt},
                        {"role": "user", "content": msg}
                    ],
                    "temperature": 0.6,
                    "max_tokens": 550
                },
                timeout=12
            ).json()
            ai_text = resp.get("choices", [{}])[0].get("message", {}).get("content", "")
            if ai_text:
                found_city = ""
                for k, v in AI_CITY_GUIDES.items():
                    if k in ai_text.lower() or k in msg_low:
                        found_city = v["city"]
                        break
                return {"reply": ai_text, "suggested_city": found_city, "origin": req.origin_city}
        except Exception:
            pass

    matched_guide = None
    for key, info in AI_CITY_GUIDES.items():
        if key in msg_low:
            matched_guide = info
            break

    if matched_guide:
        c = matched_guide["city"]
        reply_lines = [
            f"✈️ **Гид devavia AI по направлению {c}:**",
            f"💳 **Оплата и карты:** {matched_guide['cards']}",
            f"🚕 **Трансфер из аэропорта:** {matched_guide['transfer']}",
            f"🗺 **План поездки:** {matched_guide['plan']}"
        ]
        return {"reply": "\n\n".join(reply_lines), "suggested_city": c, "origin": req.origin_city}

    if any(w in msg_low for w in ["море", "пляж", "отдохнуть", "куда полететь", "посоветуй", "бюджет"]):
        reply = (
            f"🌍 **Подборка идей вылета из г. {req.origin_city} от devavia AI:**\n\n"
            "1. **Стамбул (Турция)** — без визы, прямой перелёт ~4.5 часа.\n"
            "2. **Ереван (Армения)** — можно по внутреннему паспорту РФ, вкусная кухня, перелёт ~3.5 часа.\n"
            "3. **Сочи (Россия)** — море и горы круглый год, без загранпаспорта.\n"
            "4. **Дубай (ОАЭ)** — пляжный отдых высшего уровня, бесплатная виза по прилёте.\n\n"
            "Нажмите на любую кнопку ниже, чтобы сразу проверить актуальные цены на билеты!"
        )
        return {"reply": reply, "suggested_city": "Стамбул", "origin": req.origin_city}

    reply = (
        "🤖 Я — **devavia AI**, ваш личный помощник по путешествиям!\n\n"
        "Спросите меня о чём угодно, например:\n"
        "• *«Составь маршрут по Стамбулу на 3 дня»*\n"
        "• *«Какие карты работают в Дубае и как добраться из аэропорта?»*\n"
        "• *«Куда слетать на море без визы недорого?»*"
    )
    return {"reply": reply, "suggested_city": "Ереван", "origin": req.origin_city}
