"""
TS Brand Tailor — single-page, offline-first tailor app.

The whole app is ONE page (templates/index.html + static/js/app.js).
All data lives in the browser (IndexedDB) so the app works without internet.
When internet is available, the page syncs with Firestore through /api/sync.
"""
import os
from flask import Flask, render_template, request, jsonify, send_from_directory, redirect, make_response
from dotenv import load_dotenv

load_dotenv()
import firebase_db

app = Flask(__name__)
app.secret_key = os.getenv("SECRET_KEY", "tailor_craft_default_secret_key_2026")

SHOP_NAME = os.getenv("SHOP_NAME", "TS Brand Tailor")
STATIC_DIR = os.path.join(app.root_path, "static")


@app.route("/")
def index():
    """The one and only page."""
    return render_template("index.html", shop_name=SHOP_NAME)


# Old page addresses (bookmarks) all open the single page now.
@app.route("/orders")
@app.route("/orders/new")
@app.route("/orders/<path:_rest>")
@app.route("/customers")
@app.route("/customers/<path:_rest>")
@app.route("/reports")
@app.route("/hello")
@app.route("/login")
@app.route("/logout")
@app.route("/firebase-error")
def old_pages(_rest=None):
    return redirect("/")


# ------------------------------------------------------------------------------
# Offline / install support (PWA)
# ------------------------------------------------------------------------------

@app.route("/sw.js")
def service_worker():
    """Service worker must be served from the site root so it controls the whole app."""
    resp = make_response(send_from_directory(os.path.join(STATIC_DIR, "js"), "sw.js"))
    resp.headers["Content-Type"] = "application/javascript"
    resp.headers["Cache-Control"] = "no-cache"
    resp.headers["Service-Worker-Allowed"] = "/"
    return resp


@app.route("/manifest.webmanifest")
def manifest():
    resp = make_response(send_from_directory(STATIC_DIR, "manifest.webmanifest"))
    resp.headers["Content-Type"] = "application/manifest+json"
    return resp


# ------------------------------------------------------------------------------
# Sync API: the page sends its local changes and receives everything new
# ------------------------------------------------------------------------------

@app.route("/api/health")
def api_health():
    return jsonify({"ok": True, "firebase": bool(firebase_db.is_initialized)})


@app.route("/api/sync", methods=["POST"])
def api_sync():
    """
    Body:  {"since": "<server_time from last sync or null>",
            "changes": {"customers": [...], "orders": [...]}}
    Reply: {"server_time": "...", "customers": [...], "orders": [...]}
    Deleted records are kept with deleted=true so other devices also learn about the delete.
    """
    if not firebase_db.is_initialized and not firebase_db.init_firebase():
        return jsonify({"ok": False, "error": firebase_db.init_error or "Firebase not connected"}), 503

    body = request.get_json(silent=True) or {}
    since = body.get("since") or None
    changes = body.get("changes") or {}

    try:
        stamp = firebase_db.server_now()
        written = {}
        for col in firebase_db.SYNC_COLLECTIONS:
            recs = changes.get(col) or []
            if not isinstance(recs, list):
                return jsonify({"ok": False, "error": f"{col} must be a list"}), 400
            written[col] = firebase_db.upsert_documents(col, recs, stamp)

        next_since = firebase_db.server_now()
        result = {"ok": True, "server_time": next_since, "written": written}
        for col in firebase_db.SYNC_COLLECTIONS:
            result[col] = firebase_db.get_changed_since(col, since)
        return jsonify(result)
    except Exception as e:  # report the problem to the page; it keeps the changes and retries later
        return jsonify({"ok": False, "error": str(e)}), 500


if __name__ == "__main__":
    app.run(debug=True, port=5000)
