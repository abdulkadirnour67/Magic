import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import sqlite3
import ssl
import time
from contextlib import closing
from email.headerregistry import Address
from email.message import EmailMessage
from http.cookies import CookieError, SimpleCookie
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path


ROOT = Path(__file__).resolve().parent
DATABASE = os.environ.get("MAGIC_DATABASE", str(ROOT / "magic.sqlite3"))
SESSION_AGE = 7 * 24 * 60 * 60
RESET_AGE = 30 * 60
CATEGORIES = {"Jaamacad", "Waxbarasho", "Shaqo", "Gym", "Kubad", "Shakhsi", "Nasasho"}
CLOCK = re.compile(r"(?:[01][0-9]|2[0-3]):[0-5][0-9]")
ASSETS = {
    "/": ("index.html", "text/html"),
    "/index.html": ("index.html", "text/html"),
    "/style.css": ("style.css", "text/css"),
    "/app.js": ("app.js", "text/javascript"),
    "/manifest.webmanifest": ("manifest.webmanifest", "application/manifest+json"),
    "/sw.js": ("sw.js", "text/javascript"),
    "/icons/magic-180.png": ("icons/magic-180.png", "image/png"),
    "/icons/magic-192.png": ("icons/magic-192.png", "image/png"),
    "/icons/magic-512.png": ("icons/magic-512.png", "image/png"),
}


def password_hash(password, salt):
    return hashlib.pbkdf2_hmac("sha256", password.encode(), salt, 600_000)


def display_name(value):
    name = " ".join(value.split()) if isinstance(value, str) else ""
    return name if 0 < len(name) <= 80 else ""


def send_reset_email(address, token):
    origin = os.environ.get("MAGIC_PUBLIC_URL", "http://127.0.0.1:8000").rstrip("/")
    message = EmailMessage()
    message["From"] = os.environ["MAGIC_SMTP_FROM"]
    message["To"] = Address(addr_spec=address)
    message["Subject"] = "Reset your Magic password"
    message.set_content(f"Open this link within 30 minutes to reset your Magic password:\n\n{origin}/#reset={token}\n\nIf you did not request this, you can ignore this email.")
    with smtplib.SMTP(os.environ["MAGIC_SMTP_HOST"], int(os.environ.get("MAGIC_SMTP_PORT", "587")), timeout=10) as smtp:
        smtp.starttls(context=ssl.create_default_context())
        if os.environ.get("MAGIC_SMTP_USER"):
            smtp.login(os.environ["MAGIC_SMTP_USER"], os.environ["MAGIC_SMTP_PASSWORD"])
        smtp.send_message(message)


def valid_schedule(tasks):
    if not isinstance(tasks, list) or len(tasks) > 500:
        return False
    ids = set()
    days = [[] for _ in range(7)]
    for task in tasks:
        if not isinstance(task, dict) or task.keys() != {"id", "title", "category", "day", "start", "end"}:
            return False
        task_id, title, category, day, start, end = (
            task[key] for key in ("id", "title", "category", "day", "start", "end")
        )
        if not all(isinstance(value, str) for value in (task_id, title, category, start, end)):
            return False
        if not 0 < len(task_id) <= 128 or task_id in ids or not 0 < len(title.strip()) <= 100:
            return False
        if type(day) is not int or not 0 <= day < 7 or category not in CATEGORIES:
            return False
        if not CLOCK.fullmatch(start) or not CLOCK.fullmatch(end) or start >= end:
            return False
        ids.add(task_id)
        days[day].append((start, end))
    for intervals in days:
        intervals.sort()
        if any(previous[1] > current[0] for previous, current in zip(intervals, intervals[1:])):
            return False
    return True


class Handler(BaseHTTPRequestHandler):
    def send_json(self, status, data, cookie=None):
        body = json.dumps(data).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        if cookie is not None:
            age = SESSION_AGE if cookie else 0
            secure = "; Secure" if os.environ.get("MAGIC_SECURE_COOKIE") == "1" else ""
            self.send_header("Set-Cookie", f"magic_session={cookie}; Path=/; Max-Age={age}; HttpOnly; SameSite=Strict{secure}")
        self.end_headers()
        self.wfile.write(body)

    def read_json(self):
        if self.headers.get_content_type() != "application/json":
            raise ValueError
        length = int(self.headers.get("Content-Length", "0"))
        if not 0 < length <= 1024 * 1024:
            raise ValueError
        data = json.loads(self.rfile.read(length))
        if not isinstance(data, dict):
            raise ValueError
        return data

    def session_hash(self):
        try:
            cookie = SimpleCookie(self.headers.get("Cookie", "")).get("magic_session")
            if cookie:
                return hashlib.sha256(cookie.value.encode()).hexdigest()
        except CookieError:
            pass
        return None

    def current_account(self, db):
        return db.execute(
            """SELECT accounts.id, email, tasks, revision, name FROM accounts
               JOIN sessions ON accounts.id = sessions.account_id
               WHERE token = ? AND expires > ?""",
            (self.session_hash(), int(time.time())),
        ).fetchone()

    def state(self, row):
        if row is None:
            return {"account": None, "tasks": None, "revision": None}
        account_id, email, tasks, revision, name = row
        return {"account": {"id": account_id, "email": email, "name": name}, "tasks": json.loads(tasks), "revision": revision}

    def do_GET(self):
        path = self.path.split("?", 1)[0]
        if path == "/api/session":
            with closing(sqlite3.connect(DATABASE)) as db:
                self.send_json(200, self.state(self.current_account(db)))
            return
        if path not in ASSETS:
            self.send_error(404)
            return
        filename, content_type = ASSETS[path]
        body = (ROOT / filename).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", content_type if content_type == "image/png" else content_type + "; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        if self.headers.get("Sec-Fetch-Site") == "cross-site":
            return self.send_json(403, {"error": "Open the planner to make this change."})
        try:
            data = self.read_json()
        except (ValueError, TimeoutError):
            return self.send_json(400, {"error": "Invalid request."})
        with closing(sqlite3.connect(DATABASE)) as db, db:
            if self.path in {"/api/sign-in", "/api/sign-up"}:
                self.authenticate(db, data, self.path == "/api/sign-up")
            elif self.path == "/api/sign-out":
                db.execute("DELETE FROM sessions WHERE token = ?", (self.session_hash(),))
                db.commit()
                self.send_json(200, self.state(None), cookie="")
            elif self.path == "/api/schedule":
                self.save_schedule(db, data)
            elif self.path == "/api/profile":
                self.save_profile(db, data)
            elif self.path == "/api/forgot-password":
                self.request_reset(db, data)
            elif self.path == "/api/reset-password":
                self.reset_password(db, data)
            else:
                self.send_json(404, {"error": "Unknown endpoint."})

    def authenticate(self, db, data, sign_up):
        email, password = data.get("email"), data.get("password")
        if not isinstance(email, str) or not isinstance(password, str):
            return self.send_json(400, {"error": "Enter your email and password."})
        email = email.strip().lower()
        if len(email) > 254 or not re.fullmatch(r"[^\s@]+@[^\s@]+", email) or not 0 < len(password) <= 256:
            return self.send_json(400, {"error": "Enter a valid email and password."})
        if sign_up:
            name = display_name(data.get("name"))
            if not name:
                return self.send_json(400, {"error": "Enter a name of up to 80 characters."})
            if len(password) < 8:
                return self.send_json(400, {"error": "Use at least 8 characters for your password."})
            salt = secrets.token_bytes(16)
            try:
                cursor = db.execute("INSERT INTO accounts(email, salt, digest, name) VALUES (?, ?, ?, ?)", (email, salt, password_hash(password, salt), name))
            except sqlite3.IntegrityError:
                return self.send_json(409, {"error": "This email already has an account. Sign in instead."})
            row = (cursor.lastrowid, email, "null", 0, name)
        else:
            entry = db.execute("SELECT id, email, tasks, revision, name, salt, digest FROM accounts WHERE email = ?", (email,)).fetchone()
            salt, digest = entry[5:] if entry else (bytes(16), bytes(32))
            if not hmac.compare_digest(password_hash(password, salt), digest) or entry is None:
                return self.send_json(401, {"error": "The email or password is incorrect."})
            db.execute("BEGIN IMMEDIATE")
            row = db.execute("SELECT id, email, tasks, revision, name FROM accounts WHERE id = ? AND digest = ?", (entry[0], digest)).fetchone()
            if row is None:
                return self.send_json(401, {"error": "The email or password is incorrect."})
        token = secrets.token_urlsafe(32)
        now = int(time.time())
        db.execute("DELETE FROM sessions WHERE token = ? OR expires <= ?", (self.session_hash(), now))
        db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (hashlib.sha256(token.encode()).hexdigest(), row[0], now + SESSION_AGE))
        db.commit()
        self.send_json(200, self.state(row), cookie=token)

    def save_profile(self, db, data):
        name = display_name(data.get("name"))
        if not name:
            return self.send_json(400, {"error": "Enter a name of up to 80 characters."})
        db.execute("BEGIN IMMEDIATE")
        row = self.current_account(db)
        if row is None or row[0] != data.get("accountId"):
            return self.send_json(401, {"error": "Your session changed. Reload before saving."})
        db.execute("UPDATE accounts SET name = ? WHERE id = ?", (name, row[0]))
        db.commit()
        self.send_json(200, {"name": name})

    def request_reset(self, db, data):
        email = data.get("email")
        if not isinstance(email, str) or len(email) > 254:
            return self.send_json(400, {"error": "Enter your account email."})
        if not all(os.environ.get(key) for key in ("MAGIC_SMTP_HOST", "MAGIC_SMTP_FROM")):
            return self.send_json(503, {"error": "Password reset email is currently unavailable."})
        if os.environ.get("MAGIC_SMTP_USER") and not os.environ.get("MAGIC_SMTP_PASSWORD"):
            return self.send_json(503, {"error": "Password reset email is currently unavailable."})
        now = int(time.time())
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT id, email FROM accounts WHERE email = ?", (email.strip().lower(),)).fetchone()
        if row:
            account_id, address = row
            recent = db.execute("SELECT 1 FROM password_resets WHERE account_id = ? AND expires > ?", (account_id, now + RESET_AGE - 60)).fetchone()
            if not recent:
                token = secrets.token_urlsafe(32)
                digest = hashlib.sha256(token.encode()).hexdigest()
                db.execute("DELETE FROM password_resets WHERE expires <= ?", (now,))
                db.execute("INSERT INTO password_resets VALUES (?, ?, ?)", (digest, account_id, now + RESET_AGE))
                db.commit()
                try:
                    send_reset_email(address, token)
                except (OSError, smtplib.SMTPException, ValueError):
                    db.execute("DELETE FROM password_resets WHERE token = ?", (digest,))
                    db.commit()
                    self.log_error("Password reset email delivery failed")
        self.send_json(200, {"message": "If an account matches that email, a reset link will be sent."})

    def reset_password(self, db, data):
        token, password = data.get("token"), data.get("password")
        if not isinstance(token, str) or not re.fullmatch(r"[A-Za-z0-9_-]{43}", token):
            return self.send_json(400, {"error": "This reset link is invalid or has expired."})
        if not isinstance(password, str) or not 8 <= len(password) <= 256:
            return self.send_json(400, {"error": "Use 8 to 256 characters for your password."})
        digest = hashlib.sha256(token.encode()).hexdigest()
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT account_id FROM password_resets WHERE token = ? AND expires > ?", (digest, int(time.time()))).fetchone()
        if not row:
            return self.send_json(400, {"error": "This reset link is invalid or has expired."})
        account_id = row[0]
        salt = secrets.token_bytes(16)
        db.execute("UPDATE accounts SET salt = ?, digest = ? WHERE id = ?", (salt, password_hash(password, salt), account_id))
        db.execute("DELETE FROM password_resets WHERE account_id = ?", (account_id,))
        db.execute("DELETE FROM sessions WHERE account_id = ?", (account_id,))
        db.commit()
        self.send_json(200, {"message": "Password changed. Sign in with your new password."})

    def save_schedule(self, db, data):
        tasks, revision, account_id = data.get("tasks"), data.get("revision"), data.get("accountId")
        if type(revision) is not int or type(account_id) is not int or not valid_schedule(tasks):
            return self.send_json(400, {"error": "Check the tasks and their times before saving."})
        db.execute("BEGIN IMMEDIATE")
        row = self.current_account(db)
        if row is None or row[0] != account_id:
            return self.send_json(401, {"error": "Your session changed. Reload before saving."})
        if row[3] != revision:
            return self.send_json(409, {"error": "This schedule changed in another tab. Reload before saving."})
        db.execute("UPDATE accounts SET tasks = ?, revision = revision + 1 WHERE id = ?", (json.dumps(tasks), account_id))
        db.commit()
        self.send_json(200, {"revision": revision + 1})


if __name__ == "__main__":
    with closing(sqlite3.connect(DATABASE)) as db:
        db.executescript("""
            CREATE TABLE IF NOT EXISTS accounts (
                id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL,
                salt BLOB NOT NULL, digest BLOB NOT NULL,
                tasks TEXT NOT NULL DEFAULT 'null', revision INTEGER NOT NULL DEFAULT 0,
                name TEXT NOT NULL DEFAULT ''
            );
            CREATE TABLE IF NOT EXISTS sessions (
                token TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
                expires INTEGER NOT NULL
            );
            CREATE TABLE IF NOT EXISTS password_resets (
                token TEXT PRIMARY KEY, account_id INTEGER NOT NULL REFERENCES accounts(id),
                expires INTEGER NOT NULL
            );
            CREATE INDEX IF NOT EXISTS password_resets_account ON password_resets(account_id);
        """)
        if "name" not in {column[1] for column in db.execute("PRAGMA table_info(accounts)")}:
            db.execute("ALTER TABLE accounts ADD COLUMN name TEXT NOT NULL DEFAULT ''")
            db.commit()
    host, port = os.environ.get("MAGIC_HOST", "127.0.0.1"), int(os.environ.get("MAGIC_PORT", "8000"))
    with ThreadingHTTPServer((host, port), Handler) as server:
        print(f"Magic is running at http://{host}:{port}", flush=True)
        server.serve_forever()
