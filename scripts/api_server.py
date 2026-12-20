"""Optional Local Live Recompute & Polars SQL Inspection Sidecar Server (Flask).
Run: python scripts/api_server.py
"""

from __future__ import annotations

import os
import re
import shutil
import subprocess
import sys
from pathlib import Path

import polars as pl
from flask import Flask, jsonify, request

ROOT_DIR = Path(__file__).resolve().parents[1]
PROCESSED_DIR = ROOT_DIR / "data" / "processed"
STAGING_DIR = ROOT_DIR / "data" / "staging"
PUBLIC_BUNDLE = ROOT_DIR / "public" / "data" / "pipeline_bundle.json"

app = Flask(__name__)


@app.after_request
def add_cors_headers(response):
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type"
    response.headers["Access-Control-Allow-Methods"] = "GET,POST,OPTIONS"
    return response


def _list_parquet_tables() -> dict[str, Path]:
    tables: dict[str, Path] = {}
    for directory in (STAGING_DIR, PROCESSED_DIR):
        if directory.exists():
            for p in sorted(directory.glob("*.parquet")):
                tables[p.stem] = p
    return tables


@app.get("/api/health")
def api_health():
    r_exe = r"C:\Program Files\R\R-4.5.2\bin\Rscript.exe"
    stata_exe = r"C:\Program Files\Stata17\StataMP-64.exe"
    return jsonify(
        {
            "status": "ok",
            "python": sys.version.split()[0],
            "rAvailable": os.path.exists(r_exe) or shutil.which("Rscript") is not None,
            "stataAvailable": os.path.exists(stata_exe) or shutil.which("StataMP-64") is not None,
            "bundleExists": PUBLIC_BUNDLE.exists(),
            "bundleBytes": PUBLIC_BUNDLE.stat().st_size if PUBLIC_BUNDLE.exists() else 0,
            "tablesCount": len(_list_parquet_tables()),
        }
    )


@app.get("/api/tables")
def api_tables():
    tables = _list_parquet_tables()
    out = []
    for name, p in tables.items():
        df = pl.read_parquet(p)
        out.append({"name": name, "rows": df.height, "cols": df.width, "columns": df.columns})
    return jsonify({"tables": out})


@app.post("/api/query")
def api_query():
    payload = request.get_json(silent=True) or {}
    sql = str(payload.get("sql", "")).strip()
    if not sql:
        return jsonify({"error": "Missing SQL query"}), 400

    # Strict read-only guard: allow single SELECT statement only
    norm = re.sub(r"\s+", " ", sql).strip()
    if not re.match(r"^SELECT\b", norm, flags=re.IGNORECASE):
        return jsonify({"error": "Only read-only SELECT queries are permitted."}), 400
    if re.search(r";|\b(INSERT|UPDATE|DELETE|DROP|ALTER|CREATE|ATTACH|COPY)\b", norm, flags=re.IGNORECASE):
        return jsonify({"error": "Disallowed SQL statement or keyword."}), 400

    tables = _list_parquet_tables()
    ctx = pl.SQLContext({name: pl.scan_parquet(path) for name, path in tables.items()})
    try:
        res = ctx.execute(norm).collect().head(100)
        return jsonify({"columns": res.columns, "rows": res.to_dicts(), "rowCount": res.height})
    except Exception as exc:
        return jsonify({"error": f"Query error: {exc}"}), 400


@app.post("/api/recompute")
def api_recompute():
    payload = request.get_json(silent=True) or {}
    mode = str(payload.get("scope", "python"))
    scripts = [
        ROOT_DIR / "pipeline" / "python" / "01_weibull_urban_mining.py",
        ROOT_DIR / "pipeline" / "python" / "02_trade_leakage_gnn.py",
        ROOT_DIR / "pipeline" / "python" / "03_mrio_valorization.py",
        ROOT_DIR / "pipeline" / "python" / "05_export_workbench_bundle.py",
    ]
    if mode == "full":
        ps_runner = ROOT_DIR / "scripts" / "run_pipeline.ps1"
        proc = subprocess.run(
            ["powershell", "-ExecutionPolicy", "Bypass", "-File", str(ps_runner), "-SkipIngest"],
            cwd=str(ROOT_DIR),
            capture_output=True,
            text=True,
            timeout=240,
        )
        return jsonify(
            {
                "ok": proc.returncode == 0,
                "scope": "full",
                "stdout": proc.stdout[-1500:],
                "stderr": proc.stderr[-800:],
            }
        ), (200 if proc.returncode == 0 else 500)

    logs = []
    for sp in scripts:
        proc = subprocess.run([sys.executable, str(sp)], cwd=str(ROOT_DIR), capture_output=True, text=True, timeout=120)
        logs.append({"script": sp.name, "rc": proc.returncode, "out": proc.stdout.strip()})
        if proc.returncode != 0:
            return jsonify({"ok": False, "logs": logs, "error": proc.stderr[-800:]}), 500
    return jsonify({"ok": True, "scope": "python", "logs": logs})


if __name__ == "__main__":
    port = int(os.getenv("URBANMINE_SIDECAR_PORT", "5055"))
    app.run(host="127.0.0.1", port=port, debug=False)
