from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
import sqlite3
import requests
import random
from datetime import datetime

app = FastAPI(title="devarat Global Travel API")
@app.get("/")
def serve_homepage():
    return FileResponse("index.html")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# Вставьте сюда бесплатный токен из личного кабинета Travelpayouts.com
TRAVELPAYOUTS_TOKEN = "0b29de16bc497816e12d5cbf9a99ebe2"

# ================= БАЗА ДАННЫХ (SQLITE) =================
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
    conn.commit()
    conn.close()

init_db()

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

# ================= АВТОРИЗАЦИЯ И БРОНИ =================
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
    code = f"DVR-{random.randint(100000, 999999)}"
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

# ================= ОПРЕДЕЛЕНИЕ IATA-КОДА ЛЮБОГО ГОРОДА МИРА =================
import os

# Вставьте ваш API ключ (0b29de...) вместо текста ниже:
TRAVELPAYOUTS_TOKEN = os.getenv("TRAVELPAYOUTS_TOKEN", "0b29de16bc497816e12d5cbf9a99ebe2")
PARTNER_MARKER = "824231"

CITY_FALLBACK = {
    "москва": ("MOW", "Россия"),
    "санкт-петербург": ("LED", "Россия"),
    "сочи": ("AER", "Россия"),
    "казань": ("KZN", "Россия"),
    "калининград": ("KGD", "Россия"),
    "екатеринбург": ("SVX", "Россия"),
    "минеральные воды": ("MRV", "Россия"),
    "стамбул": ("IST", "Турция"),
    "анталия": ("AYT", "Турция"),
    "дубай": ("DXB", "ОАЭ"),
    "париж": ("PAR", "Франция"),
    "лондон": ("LON", "Великобритания"),
    "рим": ("ROM", "Италия"),
    "бангкок": ("BKK", "Таиланд"),
    "пхукет": ("HKT", "Таиланд"),
    "токио": ("TYO", "Япония"),
    "нью-йорк": ("NYC", "США"),
    "ереван": ("EVN", "Армения"),
    "алматы": ("ALA", "Казахстан"),
    "ташкент": ("TAS", "Узбекистан"),
    "белград": ("BEG", "Сербия")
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
    try:
        places_url = "https://autocomplete." + "travelpayouts.com"
        resp = requests.get(
            places_url,
            params={"term": term, "locale": "ru", "types[]": "city"},
            headers={"User-Agent": "Mozilla/5.0"},
            timeout=5
        )
        return resp.json()[:7]
    except Exception:
        return []

@app.get("/api/flights")
def search_global_flights(origin_city: str, destination_city: str, depart_date: str):
    orig = resolve_iata(origin_city)
    dest = resolve_iata(destination_city)

    if TRAVELPAYOUTS_TOKEN and TRAVELPAYOUTS_TOKEN != "ВАШ_ТОКЕН_TRAVELPAYOUTS":
        try:
            api_url = "https://api." + "travelpayouts.com" + "/aviasales/v3/" + "prices_for_dates"
            params = {
                "origin": orig["code"],
                "destination": dest["code"],
                "departure_at": depart_date,
                "currency": "rub",
                "sorting": "price",
                "limit": 15,
                "token": TRAVELPAYOUTS_TOKEN.strip()
            }
            r = requests.get(api_url, params=params, timeout=10).json()
            if r.get("success") and r.get("data"):
                results = []
                for idx, f in enumerate(r["data"]):
                    dep_dt = f.get("departure_at", "")
                    dep_time = dep_dt[11:16] if len(dep_dt) >= 16 else "10:00"
                    dur_min = f.get("duration", 240)
                    hours, mins = divmod(dur_min, 60)
                    airline = f.get("airline", "IATA")
                    flight_num = f"{airline}-{f.get('flight_number', 100 + idx)}"
                    transfers = f.get("transfers", 0)
                    raw_link = f.get("link", "")
                    buy_url = f"https://aviasales.ru{raw_link}&marker={PARTNER_MARKER}" if raw_link else ""

                    results.append({
                        "id": flight_num,
                        "logo": airline,
                        "carrier": f"Авиакомпания {airline}",
                        "aircraft": "Регулярный рейс",
                        "badge": "Реальный тариф API" if idx > 0 else "Самый дешёвый (Live)",
                        "dep": dep_time,
                        "arr": "По расписанию",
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
                return {"mode": "live", "origin": orig, "destination": dest, "flights": results}
        except Exception as e:
            print("Ошибка запроса к Travelpayouts:", e)

    # Резервный блок (если по выбранной дате нет кэша в API)
    is_international = orig["country"] != dest["country"]
    if is_international:
        carriers = [
            ("TK", "Turkish Airlines", "Boeing 777-300ER", 34500, 1),
            ("EK", "Emirates", "Airbus A380-800", 52900, 1),
            ("QR", "Qatar Airways", "Boeing 787 Dreamliner", 48200, 1),
            ("SU", "Аэрофлот", "Airbus A330-300", 39800, 0),
            ("JU", "Air Serbia", "Airbus A320", 31900, 1)
        ]
    else:
        carriers = [
            ("SU", "Аэрофлот", "Airbus A321neo", 7850, 0),
            ("DP", "Победа", "Boeing 737-800", 4890, 0),
            ("S7", "S7 Airlines", "Airbus A320", 8290, 0),
            ("U6", "Уральские авиалинии", "Airbus A321", 5640, 1)
        ]

    demo_flights = []
    times = [("08:40", "13:15", 275), ("14:20", "21:45", 445), ("19:10", "01:30 (+1)", 380), ("23:45", "06:10 (+1)", 385)]
    for i, (code, name, plane, base_price, stops) in enumerate(carriers):
        dep, arr, dur = times[i % len(times)]
        h, m = divmod(dur, 60)
        demo_flights.append({
            "id": f"{code}-{random.randint(100, 999)}",
            "logo": code,
            "carrier": name,
            "aircraft": plane,
            "badge": "Прямой рейс" if stops == 0 else "Стыковочный рейс",
            "dep": dep,
            "arr": arr,
            "durMin": dur,
            "durText": f"{h} ч {m} мин",
            "stops": stops,
            "baggage": code != "DP",
            "baggageText": "Ручная кладь 10 кг + Багаж 23 кг" if code != "DP" else "Только ручная кладь",
            "price": base_price + random.randint(-400, 1200),
            "from": orig["name"],
            "to": dest["name"],
            "codeFrom": orig["code"],
            "termFrom": orig["country"] or orig["name"],
            "codeTo": dest["code"],
            "termTo": dest["country"] or dest["name"],
            "buyUrl": ""
        })

    return {"mode": "global_demo", "origin": orig, "destination": dest, "flights": demo_flights}

# ================= ГЛОБАЛЬНЫЙ ПОИСК РЕАЛЬНЫХ АВИАБИЛЕТОВ =================
@app.get("/api/flights")
def search_global_flights(origin_city: str, destination_city: str, depart_date: str):
    orig = resolve_iata(origin_city)
    dest = resolve_iata(destination_city)

    # 1. Если указан реальный токен Travelpayouts — берем настоящие живые рейсы со всего мира
    if TRAVELPAYOUTS_TOKEN and TRAVELPAYOUTS_TOKEN != "ВАШ_ТОКЕН_TRAVELPAYOUTS":
        try:
            url = "https://travelpayouts.com"
            params = {
                "origin": orig["code"],
                "destination": dest["code"],
                "departure_at": depart_date,
                "currency": "rub",
                "sorting": "price",
                "limit": 15,
                "token": TRAVELPAYOUTS_TOKEN
            }
            r = requests.get(url, params=params, timeout=10).json()
            if r.get("success") and r.get("data"):
                results = []
                for idx, f in enumerate(r["data"]):
                    dep_dt = f.get("departure_at", "")
                    dep_time = dep_dt[11:16] if len(dep_dt) >= 16 else "10:00"
                    dur_min = f.get("duration", 240)
                    hours, mins = divmod(dur_min, 60)
                    airline = f.get("airline", "IATA")
                    flight_num = f"{airline}-{f.get('flight_number', 100 + idx)}"
                    transfers = f.get("transfers", 0)

                    results.append({
                        "id": flight_num,
                        "logo": airline,
                        "carrier": f"Авиакомпания {airline}",
                        "aircraft": "Международный / регулярный рейс",
                        "badge": "Реальный тариф API" if idx > 0 else "Самый дешёвый (Live)",
                        "dep": dep_time,
                        "arr": "По расписанию",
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
                        "termTo": dest["country"]
                    })
                return {"mode": "live", "origin": orig, "destination": dest, "flights": results}
        except Exception as e:
            print("Ошибка запроса к Travelpayouts:", e)

    # 2. Резервный генератор международных и внутренних рейсов для любого города мира
    is_international = orig["country"] != dest["country"]
    if is_international:
        carriers = [
            ("TK", "Turkish Airlines", "Boeing 777-300ER", 34500, 1),
            ("EK", "Emirates", "Airbus A380-800", 52900, 1),
            ("QR", "Qatar Airways", "Boeing 787 Dreamliner", 48200, 1),
            ("SU", "Аэрофлот", "Airbus A330-300", 39800, 0),
            ("JU", "Air Serbia", "Airbus A320", 31900, 1)
        ]
    else:
        carriers = [
            ("SU", "Аэрофлот", "Airbus A321neo", 7850, 0),
            ("DP", "Победа", "Boeing 737-800", 4890, 0),
            ("S7", "S7 Airlines", "Airbus A320", 8290, 0),
            ("U6", "Уральские авиалинии", "Airbus A321", 5640, 1)
        ]

    demo_flights = []
    times = [("08:40", "13:15", 275), ("14:20", "21:45", 445), ("19:10", "01:30 (+1)", 380), ("23:45", "06:10 (+1)", 385)]
    for i, (code, name, plane, base_price, stops) in enumerate(carriers):
        dep, arr, dur = times[i % len(times)]
        h, m = divmod(dur, 60)
        demo_flights.append({
            "id": f"{code}-{random.randint(100, 999)}",
            "logo": code,
            "carrier": name,
            "aircraft": plane,
            "badge": "Прямой рейс" if stops == 0 else "Стыковочный рейс",
            "dep": dep,
            "arr": arr,
            "durMin": dur,
            "durText": f"{h} ч {m} мин",
            "stops": stops,
            "baggage": code != "DP",
            "baggageText": "Ручная кладь 10 кг + Багаж 23 кг" if code != "DP" else "Только ручная кладь",
            "price": base_price + random.randint(-400, 1200),
            "from": orig["name"],
            "to": dest["name"],
            "codeFrom": orig["code"],
            "termFrom": orig["country"] or orig["name"],
            "codeTo": dest["code"],
            "termTo": dest["country"] or dest["name"]
        })

    return {"mode": "global_demo", "origin": orig, "destination": dest, "flights": demo_flights}
