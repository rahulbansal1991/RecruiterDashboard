# Recruiter Weekly Target Dashboard

A lightweight local web app to track weekly recruiter performance. Runs entirely on your machine — no cloud, no login.

## Quick Start

```bash
# 1. Install dependencies (one-time)
pip3 install flask openpyxl

# 2. Launch the app
cd "/Users/rahul/Desktop/Recruiter Dashboard"
python3 app.py

# 3. Browser opens automatically at http://localhost:5001
```

> Press `Ctrl+C` in the terminal to stop the server.

## Launch with Sample Data

```bash
python3 app.py --seed
```

Inserts Rahul / Amit / Neha for the current and previous week so you can explore all features immediately.

## Features

- **Auto week detection** — current ISO week shown on load (e.g. Week 20 · May 11–17)
- **Add/Edit/Delete** recruiter performance entries
- **KPI Cards** — Total Recruiters, Target, Achieved, Pending, Best Performer, Avg %
- **Bar Chart** — Target vs Achieved per recruiter
- **Doughnut Chart** — Achieved vs Pending overall
- **Progress Bars** — Individual completion %
- **Color coding** — Green ≥100% · Yellow ≥75% · Red <75%
- **Week selector** — Browse historical weeks
- **Sortable table** — Click column headers
- **Export** — CSV and Excel (xlsx)

## Data Storage

All data lives in `recruiter_dashboard.db` (SQLite) in this folder. It's created automatically on first run and persists between restarts.

## File Structure

```
app.py                  Flask backend
database.py             Database logic & week helpers
requirements.txt        Dependencies
templates/index.html    Dashboard UI
static/css/style.css    Styles
static/js/app.js        Frontend logic
recruiter_dashboard.db  Data (auto-created)
```
