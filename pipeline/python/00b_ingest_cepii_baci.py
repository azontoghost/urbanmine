"""Module B: Real CEPII BACI V202601 (HS22 + HS12) Bilateral E-Waste Trade Ingestion.

Streams CEPII BACI V202601 archives (HS22 for 2022-2024 with dedicated HS 8549
e-waste codes + HS12 for 2012-2021 continuity), harmonizes BACI integer country
codes via country_codes_V202601.csv to canonical ISO-3, maps HS-6 codes onto the
7 analytical UNU/HS clusters, imputes missing physical tonnage only where v > 0
from BACI-empirical HS6 median unit values, and writes compact Parquet output.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import re
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import requests

from common import (
    COUNTRY_PANEL_SPEC,
    RAW_DIR,
    STAGING_DIR,
    ensure_dirs,
    sha256_file,
    write_table,
)

USER_AGENT = "UrbanMineTwin-ResearchPipeline/0.2 (mailto:asumadusarkodiesamuel@yahoo.com)"
TIMEOUT_SEC = 300

BACI_RAW_DIR = RAW_DIR / "baci"

BACI_URLS: dict[str, str] = {
    "HS22": "https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS22_V202601.zip",
    "HS12": "https://www.cepii.fr/DATA_DOWNLOAD/baci/data/BACI_HS12_V202601.zip",
}

HS22_MAP: dict[str, str] = {
    "847130": "847130",
    "851713": "851713",
    "851714": "851713",
    "852872": "852872",
    "852852": "852872",
    "854911": "854810",
    "854912": "854810",
    "854913": "854810",
    "854914": "854810",
    "854919": "854810",
    "854921": "854921",
    "854929": "854921",
    "854931": "854999",
    "854939": "854999",
    "854991": "854999",
    "854999": "854999",
    "711291": "711299",
    "711299": "711299",
}

HS12_MAP: dict[str, str] = {
    "847130": "847130",
    "851712": "851713",
    "852872": "852872",
    "852851": "852872",
    "854810": "854810",
    "854890": "854921",
    "711291": "854999",
    "711299": "711299",
}

CANONICAL_HS_LABELS: dict[str, str] = {
    "847130": "Used Laptops & IT Assemblies",
    "851713": "Secondhand Telecom Handsets",
    "852872": "Used Monitors & Flat Displays",
    "854810": "Spent Cells & Lead Batteries",
    "854921": "HS-2022 E-Waste PCB Scrap",
    "854999": "HS-2022 Mixed Electronic Scrap",
    "711299": "Precious Metal Mixed Scrap",
}


def stream_download(url: str, dest: Path, *, use_cache: bool = False) -> dict[str, Any]:
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1_000_000:
        return {
            "url": url,
            "file": dest.name,
            "bytes": int(dest.stat().st_size),
            "sha256": sha256_file(dest),
            "status": "cached_ok",
        }
    if use_cache:
        raise FileNotFoundError(f"Cached BACI zip missing and --use-cache set: {dest}")

    h = hashlib.sha256()
    n_bytes = 0
    with requests.get(
        url, headers={"User-Agent": USER_AGENT}, stream=True, timeout=TIMEOUT_SEC
    ) as resp:
        resp.raise_for_status()
        tmp = dest.with_suffix(".zip.tmp")
        with tmp.open("wb") as fout:
            for chunk in resp.iter_content(chunk_size=4 * 1024 * 1024):
                if chunk:
                    fout.write(chunk)
                    h.update(chunk)
                    n_bytes += len(chunk)
        tmp.replace(dest)

    return {
        "url": url,
        "file": dest.name,
        "bytes": int(n_bytes),
        "sha256": h.hexdigest(),
        "status": "downloaded_ok",
    }


def load_baci_country_map(zf: zipfile.ZipFile, valid_iso3: set[str]) -> dict[int, str]:
    cc_files = [n for n in zf.namelist() if "country_codes" in n.lower() and n.lower().endswith(".csv")]
    if not cc_files:
        raise FileNotFoundError(f"country_codes CSV missing inside BACI zip: {zf.namelist()[:10]}")
    with zf.open(cc_files[0]) as f:
        cc_df = pd.read_csv(f, dtype=str)
    cc_df.columns = [c.strip().lower() for c in cc_df.columns]
    code_col = next(c for c in cc_df.columns if "code" in c)
    iso3_col = next(c for c in cc_df.columns if "iso3" in c)

    mapping: dict[int, str] = {}
    for _, r in cc_df.iterrows():
        raw_c = str(r[code_col]).strip()
        iso = str(r[iso3_col]).strip().upper()
        if raw_c.isdigit() and iso in valid_iso3:
            mapping[int(raw_c)] = iso
    return mapping


def parse_baci_zip(
    zip_path: Path,
    *,
    hs_map: dict[str, str],
    years_keep: set[int],
    valid_iso3: set[str],
    hs_revision: str,
) -> tuple[pd.DataFrame, dict[str, Any]]:
    chunks_kept: list[pd.DataFrame] = []
    raw_rows_scanned = 0
    filtered_rows = 0
    hs8549_rows = 0
    target_hs_set = set(hs_map.keys())

    with zipfile.ZipFile(zip_path, "r") as zf:
        code_to_iso = load_baci_country_map(zf, valid_iso3)
        valid_codes = set(code_to_iso.keys())

        data_files = sorted(
            [
                n
                for n in zf.namelist()
                if re.search(r"BACI_HS\d+_Y(\d{4})_", Path(n).name) and n.lower().endswith(".csv")
            ]
        )
        for member in data_files:
            m = re.search(r"_Y(\d{4})_", Path(member).name)
            if not m:
                continue
            yr = int(m.group(1))
            if yr not in years_keep:
                continue
            print(f"    scanning {Path(member).name} ({hs_revision}, year={yr})...")
            with zf.open(member) as f:
                for chunk in pd.read_csv(
                    f,
                    chunksize=600_000,
                    dtype={"t": "int32", "i": "int32", "j": "int32", "k": str},
                    na_values=["NA", "   NA", ""],
                ):
                    raw_rows_scanned += len(chunk)
                    chunk.columns = [c.strip().lower() for c in chunk.columns]
                    chunk["k_pad"] = chunk["k"].astype(str).str.strip().str.zfill(6)
                    sub = chunk[
                        chunk["k_pad"].isin(target_hs_set)
                        & chunk["i"].isin(valid_codes)
                        & chunk["j"].isin(valid_codes)
                        & (chunk["i"] != chunk["j"])
                    ].copy()
                    if sub.empty:
                        continue
                    sub["v_num"] = pd.to_numeric(sub["v"], errors="coerce").fillna(0.0)
                    sub["q_num"] = pd.to_numeric(sub["q"], errors="coerce")
                    sub = sub[(sub["v_num"] > 0) | (sub["q_num"].fillna(0.0) > 0)].copy()
                    if sub.empty:
                        continue
                    filtered_rows += len(sub)
                    if hs_revision == "HS22":
                        hs8549_rows += int(sub["k_pad"].str.startswith("8549").sum())

                    sub["origin_iso3"] = sub["i"].map(code_to_iso)
                    sub["dest_iso3"] = sub["j"].map(code_to_iso)
                    sub["canonical_hs6"] = sub["k_pad"].map(hs_map)
                    sub["is_native_8549"] = sub["k_pad"].str.startswith("8549").astype(int)
                    chunks_kept.append(
                        sub[
                            [
                                "origin_iso3",
                                "dest_iso3",
                                "t",
                                "canonical_hs6",
                                "k_pad",
                                "v_num",
                                "q_num",
                                "is_native_8549",
                            ]
                        ].rename(columns={"t": "year"})
                    )

    if not chunks_kept:
        return pd.DataFrame(), {
            "hs_revision": hs_revision,
            "raw_rows_scanned": raw_rows_scanned,
            "filtered_rows": 0,
            "hs8549_raw_rows": 0,
        }

    combined = pd.concat(chunks_kept, ignore_index=True)
    combined["hs_revision"] = hs_revision
    return combined, {
        "hs_revision": hs_revision,
        "raw_rows_scanned": int(raw_rows_scanned),
        "filtered_rows": int(filtered_rows),
        "hs8549_raw_rows": int(hs8549_rows),
    }


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--use-cache", action="store_true", help="Reuse cached raw ZIPs/Parquet if present")
    parser.add_argument("--keep-zips", action="store_true", help="Retain downloaded raw BACI ZIP files")
    args = parser.parse_args()

    ensure_dirs()
    BACI_RAW_DIR.mkdir(parents=True, exist_ok=True)
    valid_iso3 = {c["iso3"] for c in COUNTRY_PANEL_SPEC}
    pq_out = STAGING_DIR / "baci_ewaste_trade.parquet"

    if args.use_cache and pq_out.exists() and not any((BACI_RAW_DIR).glob("BACI_*.zip")):
        existing = pd.read_parquet(pq_out)
        print(f"[Module B] --use-cache: reusing staged {pq_out.name} ({len(existing):,} rows).")
        return

    print("[Module B] Ingesting live CEPII BACI V202601 (HS22 2022-2024 + HS12 2012-2021)...")
    dl_meta: dict[str, Any] = {}
    zip_paths: dict[str, Path] = {}
    for rev, url in BACI_URLS.items():
        zp = BACI_RAW_DIR / url.split("/")[-1]
        print(f"  -> Downloading/verifying {rev}: {zp.name}")
        dl_meta[rev] = stream_download(url, zp, use_cache=args.use_cache)
        zip_paths[rev] = zp
        print(f"     {dl_meta[rev]['status']} ({dl_meta[rev]['bytes'] / (1024*1024):.1f} MB, sha256={dl_meta[rev]['sha256'][:12]}...)")

    df_hs22, stats_hs22 = parse_baci_zip(
        zip_paths["HS22"],
        hs_map=HS22_MAP,
        years_keep={2022, 2023, 2024},
        valid_iso3=valid_iso3,
        hs_revision="HS22",
    )
    df_hs12, stats_hs12 = parse_baci_zip(
        zip_paths["HS12"],
        hs_map=HS12_MAP,
        years_keep=set(range(2012, 2022)),
        valid_iso3=valid_iso3,
        hs_revision="HS12",
    )

    all_raw = pd.concat([df_hs12, df_hs22], ignore_index=True)
    if all_raw.empty:
        raise RuntimeError("CEPII BACI extraction yielded 0 bilateral e-waste rows!")

    # Compute empirical median unit value (USD per tonne) per canonical HS6 from valid non-null quantities
    valid_q = all_raw[all_raw["q_num"].notna() & (all_raw["q_num"] > 0.01) & (all_raw["v_num"] > 0)].copy()
    valid_q["usd_per_t"] = (valid_q["v_num"] * 1000.0) / valid_q["q_num"]
    med_unit_val = valid_q.groupby("canonical_hs6")["usd_per_t"].median().to_dict()
    fallback_uv = float(valid_q["usd_per_t"].median()) if not valid_q.empty else 6500.0

    missing_q_mask = all_raw["q_num"].isna() | (all_raw["q_num"] <= 0.0)
    qty_imputed_count = int(missing_q_mask.sum())
    uv_series = all_raw["canonical_hs6"].map(lambda h: med_unit_val.get(h, fallback_uv))
    all_raw["tonnes_clean"] = np.where(
        missing_q_mask,
        (all_raw["v_num"] * 1000.0) / np.maximum(100.0, uv_series),
        all_raw["q_num"],
    )
    all_raw["trade_value_usd"] = all_raw["v_num"] * 1000.0
    all_raw["qty_imputed_flag"] = missing_q_mask.astype(int)

    agg = (
        all_raw.groupby(["origin_iso3", "dest_iso3", "year", "canonical_hs6", "hs_revision"], as_index=False)
        .agg(
            observed_tonnes=("tonnes_clean", "sum"),
            trade_value_usd=("trade_value_usd", "sum"),
            qty_imputed_rows=("qty_imputed_flag", "sum"),
            hs8549_native_rows=("is_native_8549", "sum"),
        )
        .rename(columns={"canonical_hs6": "hs6"})
    )
    agg["hs_label"] = agg["hs6"].map(CANONICAL_HS_LABELS)
    agg["data_source"] = "cepii_baci_v202601_live"
    agg = agg.sort_values(["year", "origin_iso3", "dest_iso3", "hs6"]).reset_index(drop=True)

    art = write_table(agg, pq_out, write_csv=True)

    manifest = {
        "generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "dataset": "CEPII BACI V202601 (HS12 + HS22)",
        "citation": "Gaulier, G. & Zignago, S. (2010, updated V202601). BACI: International Trade Database at the Product-Level. CEPII.",
        "downloads": dl_meta,
        "parsing_stats": {
            "HS12": stats_hs12,
            "HS22": stats_hs22,
            "total_aggregated_rows": int(len(agg)),
            "unique_directed_country_pairs": int(agg[["origin_iso3", "dest_iso3"]].drop_duplicates().shape[0]),
            "qty_imputed_subrows": qty_imputed_count,
            "median_usd_per_tonne_by_hs6": {k: round(float(v), 2) for k, v in med_unit_val.items()},
        },
        "output": art,
    }
    (BACI_RAW_DIR / "baci_manifest.json").write_text(json.dumps(manifest, indent=2), encoding="utf-8")

    # Optionally clean huge ZIPs after manifest + SHA-256 + Parquet are safely persisted
    if not args.keep_zips:
        for zp in zip_paths.values():
            if zp.exists():
                zp.unlink()

    print(
        f"[Module B] Done: {len(agg):,} bilateral e-waste rows (2012-2024) across "
        f"{manifest['parsing_stats']['unique_directed_country_pairs']} country pairs, "
        f"HS-8549 native subrows={stats_hs22['hs8549_raw_rows']:,}."
    )


if __name__ == "__main__":
    main()
