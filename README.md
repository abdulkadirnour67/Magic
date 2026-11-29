# Magic

Run `python server.py` and open http://127.0.0.1:8000.

## Install on a phone

Serve the Python app at an HTTPS URL that your phone can reach. Set `MAGIC_SECURE_COOKIE=1` when serving through HTTPS.

- Android Chrome: open Magic and tap **Install Magic** if it appears, or use the browser menu to install the app.
- iPhone Safari: open Magic, tap **Share → Add to Home Screen**, and enable **Open as Web App** if offered.

Sign-in and schedules use the live server. The installed app shows a connection message when it opens offline.

## Password reset email

Set these environment variables before starting the server. Use a mail provider that supports SMTP with STARTTLS.

| Variable | Value |
| --- | --- |
| `MAGIC_SMTP_HOST` | SMTP server hostname |
| `MAGIC_SMTP_PORT` | STARTTLS port, defaults to `587` |
| `MAGIC_SMTP_FROM` | Sender address authorized by your mail provider |
| `MAGIC_SMTP_USER` | SMTP username if authentication is required |
| `MAGIC_SMTP_PASSWORD` | SMTP credential if authentication is required |
| `MAGIC_PUBLIC_URL` | Base URL recipients can open, defaults to `http://127.0.0.1:8000` for local testing |

Users request a reset link from **Sign in → Forgot password?**. An unused link expires after 30 minutes. A successful reset signs the account out on all devices.
