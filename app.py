import sys
import os
import threading
import webbrowser
import time
from flask import Flask, jsonify, render_template, request, Response
import database as db


def resource_path(relative):
    """Locate bundled resource — works both in PyInstaller .app and plain Python."""
    base = getattr(sys, '_MEIPASS', os.path.dirname(os.path.abspath(__file__)))
    return os.path.join(base, relative)


app = Flask(__name__,
            template_folder=resource_path('templates'),
            static_folder=resource_path('static'))


# ── Page ─────────────────────────────────────────────────────────

@app.route("/")
def index():
    return render_template("index.html")


# ── Week ─────────────────────────────────────────────────────────

@app.route("/api/week/current")
def current_week():
    return jsonify(db.get_week_info())


@app.route("/api/weeks/available")
def available_weeks():
    return jsonify(db.get_available_weeks())


# ── Recruiters ────────────────────────────────────────────────────

@app.route("/api/recruiters", methods=["GET"])
def get_recruiters():
    return jsonify(db.get_all_recruiters())


@app.route("/api/recruiters", methods=["POST"])
def create_recruiter():
    data = request.get_json(silent=True) or {}
    name = (data.get("name") or "").strip()
    if not name:
        return jsonify({"error": "name is required"}), 400
    try:
        result = db.add_recruiter(name)
        return jsonify(result), 201
    except Exception as e:
        if "UNIQUE" in str(e):
            return jsonify({"error": f"Recruiter '{name}' already exists"}), 409
        return jsonify({"error": str(e)}), 500


@app.route("/api/recruiters/<int:rid>", methods=["DELETE"])
def delete_recruiter(rid):
    db.delete_recruiter(rid)
    return jsonify({"deleted": True})


# ── Performance ───────────────────────────────────────────────────

@app.route("/api/performance", methods=["GET"])
def get_performance():
    try:
        iso_year = int(request.args["iso_year"])
        iso_week = int(request.args["iso_week"])
    except (KeyError, ValueError):
        return jsonify({"error": "iso_year and iso_week query params required"}), 400
    return jsonify(db.get_performance(iso_year, iso_week))


@app.route("/api/performance", methods=["POST"])
def create_performance():
    data = request.get_json(silent=True) or {}
    required = ["recruiter_id", "iso_year", "iso_week", "weekly_target", "achieved"]
    missing = [f for f in required if data.get(f) is None]
    if missing:
        return jsonify({"error": f"Missing fields: {missing}"}), 400
    try:
        result = db.add_performance(
            int(data["recruiter_id"]),
            int(data["iso_year"]),
            int(data["iso_week"]),
            int(data["weekly_target"]),
            int(data["achieved"]),
            int(data.get("female_profiles_shared") or 0),
        )
        return jsonify(result), 201
    except Exception as e:
        if "UNIQUE" in str(e):
            return jsonify({"error": "Entry already exists for this recruiter and week. Use the ✏ edit button in the table row to update it."}), 409
        if "CHECK" in str(e):
            return jsonify({"error": "Target must be ≥ 1 and achieved must be ≥ 0"}), 400
        return jsonify({"error": str(e)}), 500


@app.route("/api/performance/<int:eid>", methods=["PUT"])
def update_performance(eid):
    data = request.get_json(silent=True) or {}
    weekly_target = data.get("weekly_target")
    achieved = data.get("achieved")
    female_profiles_shared = data.get("female_profiles_shared")
    if weekly_target is None and achieved is None and female_profiles_shared is None:
        return jsonify({"error": "Provide weekly_target, achieved, or female_profiles_shared to update"}), 400
    try:
        result = db.update_performance(
            eid,
            int(weekly_target) if weekly_target is not None else None,
            int(achieved) if achieved is not None else None,
            int(female_profiles_shared) if female_profiles_shared is not None else None,
        )
        if result is None:
            return jsonify({"error": "Entry not found"}), 404
        return jsonify(result)
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route("/api/performance/<int:eid>", methods=["DELETE"])
def delete_performance(eid):
    db.delete_performance(eid)
    return jsonify({"deleted": True})


# ── KPIs ─────────────────────────────────────────────────────────

@app.route("/api/kpis")
def get_kpis():
    try:
        iso_year = int(request.args["iso_year"])
        iso_week = int(request.args["iso_week"])
    except (KeyError, ValueError):
        return jsonify({"error": "iso_year and iso_week query params required"}), 400
    return jsonify(db.get_kpis(iso_year, iso_week))


# ── Export ────────────────────────────────────────────────────────

@app.route("/api/export/csv")
def export_csv():
    try:
        iso_year = int(request.args["iso_year"])
        iso_week = int(request.args["iso_week"])
    except (KeyError, ValueError):
        return jsonify({"error": "iso_year and iso_week required"}), 400

    week_info = db.get_week_info(iso_year, iso_week)
    rows = db.get_performance(iso_year, iso_week)

    lines = ["Recruiter,Week,Year,Target,Achieved,Pending,Achievement %"]
    for r in rows:
        lines.append(
            f"{r['recruiter_name']},{week_info['label']},{iso_year},"
            f"{r['weekly_target']},{r['achieved']},{r['pending']},{r['achievement_pct']}%"
        )

    csv_content = "\n".join(lines)
    filename = f"week{iso_week}_{iso_year}.csv"
    return Response(
        csv_content,
        mimetype="text/csv",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


@app.route("/api/export/excel")
def export_excel():
    try:
        import openpyxl
        from openpyxl.styles import Font, PatternFill, Alignment
    except ImportError:
        return jsonify({"error": "openpyxl not installed. Run: pip3 install openpyxl"}), 501

    try:
        iso_year = int(request.args["iso_year"])
        iso_week = int(request.args["iso_week"])
    except (KeyError, ValueError):
        return jsonify({"error": "iso_year and iso_week required"}), 400

    week_info = db.get_week_info(iso_year, iso_week)
    rows = db.get_performance(iso_year, iso_week)

    wb = openpyxl.Workbook()
    ws = wb.active
    ws.title = f"Week {iso_week}"

    headers = ["Recruiter", "Week", "Year", "Target", "Achieved", "Pending", "Achievement %"]
    header_fill = PatternFill(start_color="1e3a5f", end_color="1e3a5f", fill_type="solid")
    header_font = Font(color="FFFFFF", bold=True)

    for col, h in enumerate(headers, 1):
        cell = ws.cell(row=1, column=col, value=h)
        cell.fill = header_fill
        cell.font = header_font
        cell.alignment = Alignment(horizontal="center")

    tier_fills = {
        "green":  PatternFill(start_color="f0fdf4", end_color="f0fdf4", fill_type="solid"),
        "yellow": PatternFill(start_color="fefce8", end_color="fefce8", fill_type="solid"),
        "red":    PatternFill(start_color="fef2f2", end_color="fef2f2", fill_type="solid"),
    }

    for row_idx, r in enumerate(rows, 2):
        values = [
            r["recruiter_name"], week_info["label"], iso_year,
            r["weekly_target"], r["achieved"], r["pending"],
            f"{r['achievement_pct']}%",
        ]
        fill = tier_fills.get(r["color_tier"])
        for col, val in enumerate(values, 1):
            cell = ws.cell(row=row_idx, column=col, value=val)
            if fill:
                cell.fill = fill

    for col in ws.columns:
        max_len = max(len(str(c.value or "")) for c in col)
        ws.column_dimensions[col[0].column_letter].width = max_len + 4

    import io
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)

    filename = f"week{iso_week}_{iso_year}.xlsx"
    return Response(
        buf.read(),
        mimetype="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f"attachment; filename={filename}"},
    )


# ── Main ─────────────────────────────────────────────────────────

def open_browser():
    time.sleep(0.8)
    webbrowser.open("http://localhost:5001")


if __name__ == "__main__":
    db.init_db()
    if "--seed" in sys.argv:
        db.seed_sample_data()
    print("Starting Recruiter Dashboard at http://localhost:5001")
    threading.Thread(target=open_browser, daemon=True).start()
    app.run(debug=False, port=5001)
