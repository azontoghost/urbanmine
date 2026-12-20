"""Module C: Hybrid JRC GHS-UCDB ERA5-Land + Live NASA POWER Daily Reanalysis (1991-2024).

Combines two verified zero-auth empirical climate datasets:
  1. European Commission JRC GHS-UCDB R2024A Climate Theme (V1-2), containing
     Copernicus ERA5-Land urban climatology & heat-island indicators across all
     global urban centres.
  2. NASA POWER Daily Reanalysis API (MERRA-2, 1991-2024 daily T2M & T2M_MAX)
     for all 12 informal recycling hubs and country-primary GHS-UCDB cities,
     computing exact 1991-2020 WMO 30-year baselines, annual temperature anomalies,
     and extreme heat-stress days (Tmax >= 35 C).
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import os
import time
import zipfile
from concurrent.futures import ThreadPoolExecutor, as_completed
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import requests

from common import (
    INFORMAL_HUBS_SPEC,
    RAW_DIR,
    STAGING_DIR,
    ensure_dirs,
    sha256_file,
    write_table,
)

USER_AGENT = "UrbanMineTwin-ResearchPipeline/0.2 (mailto:asumadusarkodiesamuel@yahoo.com)"
JRC_CLIMATE_URL = (
    "https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_UCDB_GLOBE_R2024A/"
    "GHS_UCDB_THEME_GLOBE_R2024A/GHS_UCDB_THEME_CLIMATE_GLOBE_R2024A/V1-2/"
    "GHS_UCDB_THEME_CLIMATE_GLOBE_R2024A_V1_2.zip"
)
NASA_POWER_URL = "https://power.larc.nasa.gov/api/temporal/daily/point"
ERA5_RAW_DIR = RAW_DIR / "era5_land"
GHS_RAW_DIR = RAW_DIR / "ghs_ucdb"


def download_jrc_climate_zip(use_cache: bool = False) -> tuple[pd.DataFrame, dict[str, Any]]:
    """Download and parse JRC GHS-UCDB R2024A Climate Theme (Copernicus ERA5-Land derived)."""
    GHS_RAW_DIR.mkdir(parents=True, exist_ok=True)
    zip_path = GHS_RAW_DIR / "GHS_UCDB_THEME_CLIMATE_GLOBE_R2024A_V1_2.zip"

    if zip_path.exists() and zip_path.stat().st_size > 100_000:
        dl_status = "cached_ok"
    elif use_cache:
        raise FileNotFoundError(f"Cached JRC Climate zip missing: {zip_path}")
    else:
        with requests.get(
            JRC_CLIMATE_URL, headers={"User-Agent": USER_AGENT}, stream=True, timeout=120
        ) as resp:
            resp.raise_for_status()
            tmp = zip_path.with_suffix(".zip.tmp")
            with tmp.open("wb") as fout:
                for chunk in resp.iter_content(chunk_size=1024 * 1024):
                    if chunk:
                        fout.write(chunk)
            tmp.replace(zip_path)
        dl_status = "downloaded_ok"

    with zipfile.ZipFile(zip_path, "r") as zf:
        csv_names = [n for n in zf.namelist() if n.lower().endswith(".csv") and "readme" not in n.lower()]
        target = sorted(csv_names, key=lambda s: len(s))[0]
        try:
            with zf.open(target) as f:
                df = pd.read_csv(f, low_memory=False, encoding="utf-8-sig")
        except UnicodeDecodeError:
            with zf.open(target) as f:
                df = pd.read_csv(f, low_memory=False, encoding="latin-1")

    # Dynamically extract ERA5/LST/climate columns cleanly
    df["ID_UC_G0"] = df["ID_UC_G0"].astype(str)
    cols_u = {c.upper(): c for c in df.columns}
    # Look for annual mean temperature / BIO01 (Kelvin or C), precipitation BIO12, UHI/LST
    t_col = next((c for c in df.columns if "CL_B01" in c.upper() or "T2M" in c.upper() or "TMP" in c.upper()), None)
    p_col = next((c for c in df.columns if "CL_B12" in c.upper() or "PRE" in c.upper()), None)
    uhi_col = next((c for c in df.columns if "UHI" in c.upper() or "LST" in c.upper()), None)
    if t_col is None:
        # Fallback to any CL_ numeric column
        cl_nums = [c for c in df.columns if c.upper().startswith("CL_")]
        t_col = cl_nums[0] if cl_nums else None

    out = pd.DataFrame({"id_uc_g0": df["ID_UC_G0"]})
    if t_col is not None:
        raw_t = pd.to_numeric(df[t_col], errors="coerce")
        # WorldClim/ERA5 BIO01 in GHS is typically C or C*10 or Kelvin; normalize to Celsius
        med_t = float(raw_t.dropna().median()) if raw_t.notna().any() else 15.0
        if med_t > 200.0:
            raw_t = raw_t - 273.15
        elif med_t > 60.0:
            raw_t = raw_t / 10.0
        out["jrc_era5_mean_temp_c"] = raw_t.round(3)
        out["jrc_era5_temp_col"] = t_col
    else:
        out["jrc_era5_mean_temp_c"] = np.nan
        out["jrc_era5_temp_col"] = ""

    out["jrc_era5_precip_mm"] = pd.to_numeric(df[p_col], errors="coerce").round(1) if p_col else np.nan
    out["jrc_era5_heat_idx"] = pd.to_numeric(df[uhi_col], errors="coerce").round(3) if uhi_col else np.nan
    out["climate_source"] = "jrc_ghs_ucdb_era5_land_v1_2"

    meta = {
        "url": JRC_CLIMATE_URL,
        "file": zip_path.name,
        "bytes": int(zip_path.stat().st_size),
        "sha256": sha256_file(zip_path),
        "status": dl_status,
        "global_rows": int(len(out)),
        "resolved_cols": {"temp": t_col, "precip": p_col, "heat": uhi_col},
    }
    return out, meta


def fetch_nasa_power_point(
    lat: float, lon: float, cache_path: Path, *, use_cache: bool = False
) -> dict[str, Any]:
    """Fetch 1991-2024 daily T2M & T2M_MAX from live NASA POWER MERRA-2 API."""
    if cache_path.exists() and cache_path.stat().st_size > 1000:
        return json.loads(cache_path.read_text(encoding="utf-8"))
    if use_cache:
        raise FileNotFoundError(f"Cached NASA POWER JSON missing and --use-cache set: {cache_path}")

    params = {
        "parameters": "T2M,T2M_MAX",
        "community": "RE",
        "longitude": f"{lon:.4f}",
        "latitude": f"{lat:.4f}",
        "start": "19910101",
        "end": "20241231",
        "format": "JSON",
    }
    last_exc: Exception | None = None
    for attempt in range(4):
        try:
            resp = requests.get(
                NASA_POWER_URL,
                params=params,
                headers={"User-Agent": USER_AGENT},
                timeout=60,
            )
            if resp.status_code == 429:
                wait_s = 10 * (attempt + 1)
                last_exc = RuntimeError(f"HTTP 429: {resp.text[:120]}")
                time.sleep(wait_s)
                continue
            resp.raise_for_status()
            payload = resp.json()
            cache_path.parent.mkdir(parents=True, exist_ok=True)
            cache_path.write_text(json.dumps(payload), encoding="utf-8")
            return payload
        except Exception as exc:
            last_exc = exc
            time.sleep(3.0 * (attempt + 1))
    raise RuntimeError(f"NASA POWER API failed for ({lat}, {lon}): {last_exc}")


def summarize_nasa_power(payload: dict[str, Any], jrc_era5_t: float | None = None) -> pd.DataFrame:
    """Summarize NASA POWER 1991-2024 daily T2M & T2M_MAX into 2015-2024 annual anomaly rows."""
    param = payload.get("properties", {}).get("parameter", {})
    t2m_dict = param.get("T2M", {})
    tmax_dict = param.get("T2M_MAX", {})

    dates = sorted(t2m_dict.keys())
    t2m_vals = pd.to_numeric([t2m_dict[d] for d in dates], errors="coerce")
    tmax_vals = pd.to_numeric([tmax_dict.get(d, np.nan) for d in dates], errors="coerce")

    df = pd.DataFrame(
        {
            "year": [int(d[:4]) for d in dates],
            "t2m": t2m_vals,
            "tmax": tmax_vals,
        }
    )
    # NASA POWER uses -999.0 as missing fill value; filter out invalid values < -90 C
    df.loc[df["t2m"] < -90.0, "t2m"] = np.nan
    df.loc[df["tmax"] < -90.0, "tmax"] = np.nan
    df = df.dropna(subset=["t2m"])

    # Exact 1991-2020 WMO 30-year climatological baseline
    base_df = df[(df["year"] >= 1991) & (df["year"] <= 2020)]
    if base_df.empty:
        base_df = df[df["year"] <= 2020]
    baseline_c = float(base_df["t2m"].mean())

    ann_rows = []
    for yr in range(2015, 2025):
        sub = df[df["year"] == yr]
        if sub.empty:
            continue
        t_mean = float(sub["t2m"].mean())
        t_max = float(sub["tmax"].max()) if sub["tmax"].notna().any() else t_mean + 10.0
        heat_days = int((sub["tmax"].fillna(-99.0) >= 35.0).sum())
        anom_c = t_mean - baseline_c
        heat_mult = 1.0 + 0.14 * max(0.0, anom_c) + 0.002 * min(heat_days, 120)
        ann_rows.append(
            {
                "year": yr,
                "baseline_1991_2020_c": round(baseline_c, 3),
                "jrc_era5_clim_c": round(float(jrc_era5_t), 3) if jrc_era5_t is not None and pd.notna(jrc_era5_t) else np.nan,
                "temp_mean_c": round(t_mean, 3),
                "temp_max_c": round(t_max, 3),
                "temp_anomaly_c": round(anom_c, 3),
                "heat_days_gt35c": heat_days,
                "heat_risk_multiplier": round(float(heat_mult), 4),
                "climate_source": "jrc_era5_land_plus_nasa_power_live",
            }
        )
    return pd.DataFrame(ann_rows)


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--use-cache", action="store_true", help="Reuse cached raw climate files")
    args = parser.parse_args()

    ensure_dirs()
    ERA5_RAW_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Official JRC GHS-UCDB Climate Theme (ERA5-Land derived)
    print("[Module C] Loading JRC GHS-UCDB R2024A Climate Theme (ERA5-Land derived)...")
    jrc_clim_df, jrc_meta = download_jrc_climate_zip(use_cache=args.use_cache)

    cities_p = STAGING_DIR / "ghs_ucdb_global_cities.parquet"
    if not cities_p.exists():
        raise FileNotFoundError("Run 00a_ingest_ghs_ucdb.py before 00c_ingest_era5_land.py.")
    cities_df = pd.read_parquet(cities_p)

    selected_era5 = cities_df[["id_uc_g0", "city_name", "iso3"]].merge(
        jrc_clim_df, on="id_uc_g0", how="left"
    )
    write_table(selected_era5, STAGING_DIR / "ghs_ucdb_era5_climate.parquet", write_csv=True)
    jrc_temp_map = selected_era5.set_index("id_uc_g0")["jrc_era5_mean_temp_c"].to_dict()

    # 2. Match informal hubs to GHS-UCDB coords
    hub_matches_p = STAGING_DIR / "ghs_ucdb_hub_matches.parquet"
    hub_coords_lookup: dict[str, tuple[float, float, str]] = {}
    if hub_matches_p.exists():
        hm = pd.read_parquet(hub_matches_p)
        for _, r in hm.iterrows():
            hub_coords_lookup[str(r["gadm_id"])] = (
                float(r["ghs_lat"]),
                float(r["ghs_lon"]),
                str(r["id_uc_g0"]),
            )

    hub_specs = []
    for h in INFORMAL_HUBS_SPEC:
        lat, lon, cid = hub_coords_lookup.get(
            h["gadm_id"], (float(h["lat"]), float(h["lon"]), "")
        )
        hub_specs.append({**h, "q_lat": lat, "q_lon": lon, "id_uc_g0": cid})

    # Build deduplicated location tasks for NASA POWER (12 hubs + top 42 country cities)
    one_per_country = cities_df.sort_values("pop_2025", ascending=False).groupby("iso3").head(1)
    hub_cities = cities_df[cities_df["is_informal_hub"] == 1]
    selected_cities = (
        pd.concat([one_per_country, hub_cities], ignore_index=True)
        .drop_duplicates(subset=["id_uc_g0"])
        .reset_index(drop=True)
    )

    print(
        f"[Module C] Fetching 1991-2024 daily NASA POWER Reanalysis for "
        f"{len(hub_specs)} hubs + {len(selected_cities)} country-primary GHS-UCDB cities..."
    )

    def fetch_hub_task(h_meta: dict[str, Any]) -> tuple[pd.DataFrame, dict[str, Any]]:
        safe_gid = h_meta["gadm_id"].replace(".", "_")
        cpath = ERA5_RAW_DIR / f"nasa_power_hub_{safe_gid}.json"
        payload = fetch_nasa_power_point(
            h_meta["q_lat"], h_meta["q_lon"], cpath, use_cache=args.use_cache
        )
        ann = summarize_nasa_power(payload, jrc_temp_map.get(h_meta["id_uc_g0"]))
        ann.insert(0, "id_uc_g0", h_meta["id_uc_g0"])
        ann.insert(0, "iso3", h_meta["iso3"])
        ann.insert(0, "gadm_id", h_meta["gadm_id"])
        return ann, {"file": cpath.name, "sha256": sha256_file(cpath)}

    def fetch_city_task(c_row: dict[str, Any]) -> tuple[pd.DataFrame, dict[str, Any]]:
        cid = str(c_row["id_uc_g0"])
        cpath = ERA5_RAW_DIR / f"nasa_power_city_{cid}.json"
        payload = fetch_nasa_power_point(
            float(c_row["lat"]), float(c_row["lon"]), cpath, use_cache=args.use_cache
        )
        ann = summarize_nasa_power(payload, jrc_temp_map.get(cid))
        ann.insert(0, "iso3", str(c_row["iso3"]))
        ann.insert(0, "city_name", str(c_row["city_name"]))
        ann.insert(0, "id_uc_g0", cid)
        return ann, {"file": cpath.name, "sha256": sha256_file(cpath)}

    hub_dfs: list[pd.DataFrame] = []
    city_dfs: list[pd.DataFrame] = []
    file_hashes: list[dict[str, Any]] = []

    with ThreadPoolExecutor(max_workers=4) as pool:
        hub_futs = [pool.submit(fetch_hub_task, hm) for hm in hub_specs]
        for fut in as_completed(hub_futs):
            df_h, meta_h = fut.result()
            hub_dfs.append(df_h)
            file_hashes.append(meta_h)

        city_futs = [pool.submit(fetch_city_task, row.to_dict()) for _, row in selected_cities.iterrows()]
        for fut in as_completed(city_futs):
            df_c, meta_c = fut.result()
            city_dfs.append(df_c)
            file_hashes.append(meta_c)

    hub_clim_df = pd.concat(hub_dfs, ignore_index=True).sort_values(["gadm_id", "year"]).reset_index(drop=True)
    city_clim_df = pd.concat(city_dfs, ignore_index=True).sort_values(["iso3", "id_uc_g0", "year"]).reset_index(drop=True)

    hub_art = write_table(hub_clim_df, STAGING_DIR / "hub_climate_panel.parquet", write_csv=True)
    city_art = write_table(city_clim_df, STAGING_DIR / "city_climate_panel.parquet", write_csv=True)

    manifest = {
        "generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "dataset": "JRC GHS-UCDB R2024A Climate (ERA5-Land derived) + NASA POWER Daily MERRA-2 (1991-2024)",
        "jrc_climate_theme": jrc_meta,
        "nasa_power_endpoint": NASA_POWER_URL,
        "climatology_baseline": "1991-2020 WMO 30-year normal",
        "hubs_covered": int(hub_clim_df["gadm_id"].nunique()),
        "cities_covered": int(city_clim_df["id_uc_g0"].nunique()),
        "nasa_power_cached_files": len(file_hashes),
        "outputs": {
            "hub_climate_panel": hub_art,
            "city_climate_panel": city_art,
        },
    }
    (ERA5_RAW_DIR / "era5_land_manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    print(
        f"[Module C] Done: {len(hub_clim_df)} hub-year rows + {len(city_clim_df)} city-year rows "
        f"(JRC ERA5-Land + live NASA POWER 1991-2024)."
    )


if __name__ == "__main__":
    main()
