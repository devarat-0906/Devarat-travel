from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3
import requests
import random
import os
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

@app.get("/")
def serve_homepage():
    return FileResponse("index.html")

@app.get("/app.js")
def serve_app_js():
    return FileResponse("app.js", media_type="application/javascript")

def init_db():
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT,
            email TEXT UNIQUE,
            password TEXT
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS bookings (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            code TEXT,
            user_email TEXT,
            title TEXT,
            passenger TEXT,
            doc_num TEXT,
            price TEXT,
            created_at TEXT
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS analytics (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            event_type TEXT,
            route TEXT,
            created_at TEXT
        )
    """)
    cur.execute("""
        CREATE TABLE IF NOT EXISTS price_alerts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_email TEXT,
            route TEXT,
            target_price INTEGER,
            current_price INTEGER,
            created_at TEXT
        )
    """)
    conn.commit()
    conn.close()

init_db()

def log_event(event_type: str, route: str):
    try:
        conn = sqlite3.connect("devarat.db")
        cur = conn.cursor()
        cur.execute(
            "INSERT INTO analytics (event_type, route, created_at) VALUES (?, ?, ?)",
            (event_type, route, datetime.now().strftime("%d.%m.%Y %H:%M"))
        )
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

@app.post("/api/alerts")
def create_price_alert(data: AlertData):
    created_at = datetime.now().strftime("%d.%m.%Y")
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute(
        "INSERT INTO price_alerts (user_email, route, target_price, current_price, created_at) VALUES (?, ?, ?, ?, ?)",
        (data.user_email, data.route, data.target_price, data.current_price, created_at)
    )
    conn.commit()
    conn.close()
    return {"status": "ok", "created_at": created_at}

@app.get("/api/alerts/{user_email}")
def get_price_alerts(user_email: str):
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("SELECT id, route, target_price, current_price, created_at FROM price_alerts WHERE user_email = ? ORDER BY id DESC", (user_email,))
    rows = cur.fetchall()
    conn.close()
    return [{"id": r[0], "route": r[1], "target_price": r[2], "current_price": r[3], "date": r[4]} for r in rows]

@app.post("/api/track")
def track_click(data: TrackData):
    log_event(data.event_type, data.route)
    return {"status": "ok"}

@app.get("/api/stats")
def get_owner_stats():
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

@app.post("/api/register")
def register_user(data: AuthData):
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    try:
        cur.execute(
            "INSERT INTO users (name, email, password) VALUES (?, ?, ?)",
            (data.name or data.email.split("@")[0], data.email, data.password)
        )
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
    cur.execute(
        "INSERT INTO bookings (code, user_email, title, passenger, doc_num, price, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (code, item.user_email, item.title, item.passenger, item.doc_num, item.price, created_at)
    )
    conn.commit()
    conn.close()
    return {"status": "ok", "code": code, "created_at": created_at}

@app.get("/api/bookings/{user_email}")
def get_user_bookings(user_email: str):
    conn = sqlite3.connect("devarat.db")
    cur = conn.cursor()
    cur.execute("SELECT code, title, passenger, price, created_at FROM bookings WHERE user_email = ? ORDER BY id DESC", (user_email,))
    rows = cur.fetchall()
    conn.close()
    return [{"code": r[0], "title": r[1], "passenger": r[2], "price": r[3], "date": r[4]} for r in rows]

CITY_FALLBACK = {
    "москва": ("MOW", "Россия"), "санкт-петербург": ("LED", "Россия"), "сочи": ("AER", "Россия"),
    "казань": ("KZN", "Россия"), "калининград": ("KGD", "Россия"), "екатеринбург": ("SVX", "Россия"),
    "минеральные воды": ("MRV", "Россия"), "стамбул": ("IST", "Турция"), "анталия": ("AYT", "Турция"),
    "дубай": ("DXB", "ОАЭ"), "париж": ("PAR", "Франция"), "лондон": ("LON", "Великобритания"),
    "рим": ("ROM", "Италия"), "бангкок": ("BKK", "Таиланд"), "пхукет": ("HKT", "Таиланд"),
    "токио": ("TYO", "Япония"), "нью-йорк": ("NYC", "США"), "ереван": ("EVN", "Армения"),
    "алматы": ("ALA", "Казахстан"), "ташкент": ("TAS", "Узбекистан"), "белград": ("BEG", "Сербия"),
    "тбилиси": ("TBS", "Грузия"), "баку": ("GYD", "Азербайджан"), "пекин": ("PEK", "Китай")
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
        resp = requests.get(
            places_url,
            params={"term": city_name, "locale": "ru", "types[]": "city"},
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=5
        )
        data = resp.json()
        if data and len(data) > 0:
            return {
                "code": data[0].get("code", "MOW"),
                "name": data[0].get("name", city_name),
                "country": data[0].get("country_name", "")
            }
    except Exception:
        pass
    return {"code": "MOW", "name": city_name, "country": ""}

@app.get("/api/places")
def autocomplete_places(term: str):
    if len(term.strip()) < 2:
        return []
    try:
        places_url = "https://autocomplete." + "travelpayouts.com"
        resp = requests.get(
            places_url,
            params={"term": term, "locale": "ru", "types[]": ["city", "airport"]},
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=5
        )
        items = resp.json()[:8]
        return [
            {"name": x.get("name", ""), "code": x.get("code", ""), "country": x.get("country_name", "")}
            for x in items if x.get("name")
        ]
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
            "id": f_id,
            "logo": code,
            "carrier": f"{name} • {depart_date}",
            "aircraft": "Регулярный рейс",
            "badge": "Рекомендуемый",
            "dep": dep,
            "arr": arr,
            "durMin": d_min,
            "durText": d_txt,
            "stops": stops,
            "baggage": True,
            "baggageText": "Ручная кладь 10 кг • Багаж по тарифу",
            "price": price,
            "from": orig["name"],
            "to": dest["name"],
            "codeFrom": ap_from if orig["code"] == "MOW" else orig["code"],
            "termFrom": orig["country"],
            "codeTo": dest["code"],
            "termTo": dest["country"],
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
        params = {
            "origin": orig["code"],
            "destination": dest["code"],
            "departure_at": depart_date[:7],
            "currency": "rub",
            "sorting": "price",
            "limit": 20,
            "token": TRAVELPAYOUTS_TOKEN.strip()
        }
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

                dep_time = "10:00"
                arr_time = "14:00"
                dep_day = depart_date
                if len(dep_dt_str) >= 16:
                    dep_day = dep_dt_str[:10]
                    dep_time = dep_dt_str[11:16]
                    try:
                        dt_obj = datetime.strptime(dep_dt_str[:16], "%Y-%m-%dT%H:%M")
                        arr_obj = dt_obj + timedelta(minutes=dur_min)
                        arr_time = arr_obj.strftime("%H:%M")
                        if arr_obj.date() > dt_obj.date():
                            arr_time += " (+1)"
                    except Exception:
                        arr_time = "По расп."

                ret_info = ""
                if ret_dt_str and len(ret_dt_str) >= 16:
                    ret_info = f"Обратно: {ret_dt_str[:10]} в {ret_dt_str[11:16]}"

                airline_code = f.get("airline", "AV")
                airline_name = AIRLINES_NAMES.get(airline_code, f"Авиакомпания {airline_code}")
                flight_num = f"{airline_code}-{f.get('flight_number', 100 + idx)}"
                transfers = f.get("transfers", 0)
                raw_link = f.get("link", "")
                buy_url = ("https://www." + "aviasales.ru" + raw_link + "&marker=" + PARTNER_MARKER) if raw_link else ""

                results.append({
                    "id": flight_num,
                    "logo": airline_code,
                    "carrier": f"{airline_name} • {dep_day}",
                    "aircraft": ret_info if ret_info else "Регулярный рейс",
                    "badge": "Туда и обратно (Live)" if ret_info else ("Самый дешёвый (Live)" if idx == 0 else "Реальный тариф API"),
                    "dep": dep_time,
                    "arr": arr_time,
                    "durMin": dur_min,
                    "durText": f"{hours} ч {mins} мин",
                    "stops": transfers,
                    "baggage": True,
                    "baggageText": "Ручная кладь 10 кг • Багаж по тарифу",
                    "price": int(f.get("price", 15000)),
                    "from": orig["name"],
                    "to": dest["name"],
                    "codeFrom": f.get("origin_airport", orig["code"]),
                    "termFrom": orig["country"],
                    "codeTo": f.get("destination_airport", dest["code"]),
                    "termTo": dest["country"],
                    "buyUrl": buy_url
                })
            if len(results) > 0:
                return {"mode": "live", "origin": orig, "destination": dest, "flights": results}
    except Exception:
        pass

    return {"mode": "backup", "origin": orig, "destination": dest, "flights": build_backup_flights(orig, dest, depart_date)}

@app.get("/api/special-offers")
def get_special_offers(origin_city: str = "Москва"):
    orig = resolve_iata(origin_city)
    try:
        url = "https://api." + "travelpayouts.com" + "/v1/prices/" + "cheap"
        params = {"origin": orig["code"], "currency": "rub", "token": TRAVELPAYOUTS_TOKEN.strip()}
        r = requests.get(url, params=params, timeout=10).json()
        if r.get("success") and r.get("data"):
            offers = []
            dest_names = {
                "IST": ("Стамбул", "Турция"), "AYT": ("Анталья", "Турция"), "DXB": ("Дубай", "ОАЭ"),
                "EVN": ("Ереван", "Армения"), "AER": ("Сочи", "Россия"), "LED": ("Санкт-Петербург", "Россия"),
                "BKK": ("Бангкок", "Таиланд"), "HKT": ("Пхукет", "Таиланд"), "TAS": ("Ташкент", "Узбекистан"),
                "ALA": ("Алматы", "Казахстан"), "GYD": ("Баку", "Азербайджан"), "TBS": ("Тбилиси", "Грузия"),
                "BEG": ("Белград", "Сербия"), "KGD": ("Калининград", "Россия"), "MRV": ("Минеральные Воды", "Россия"),
                "KZN": ("Казань", "Россия"), "PEK": ("Пекин", "Китай"), "PVG": ("Шанхай", "Китай")
            }
            for dest_code, variants in r["data"].items():
                if dest_code in dest_names and variants:
                    first_key = list(variants.keys())[0]
                    info = variants[first_key]
                    city_ru, country_ru = dest_names[dest_code]
                    offers.append({
                        "from": orig["name"], "to": city_ru, "country": country_ru,
                        "price": int(info.get("price", 0)), "date": info.get("departure_at", "")[:10],
                        "airline": AIRLINES_NAMES.get(info.get("airline", ""), info.get("airline", ""))
                    })
            offers.sort(key=lambda x: x["price"])
            return {"origin": orig["name"], "offers": offers[:18]}
    except Exception:
        pass
    return {"origin": orig["name"], "offers": []}
