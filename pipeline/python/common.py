"""Shared canonical crosswalks, reference parameters, and Parquet/CSV/DTA I/O helpers."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import pyarrow as pa
import pyarrow.parquet as pq
import pyreadstat

from unu_keys_54 import UNU_KEYS_54

ROOT_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = ROOT_DIR / "data"
RAW_DIR = DATA_DIR / "raw"
STAGING_DIR = DATA_DIR / "staging"
PROCESSED_DIR = DATA_DIR / "processed"
STATA_OUT_DIR = PROCESSED_DIR / "stata"
PUBLIC_DATA_DIR = ROOT_DIR / "public" / "data"
FIGURES_DIR = ROOT_DIR / "output" / "figures"


def ensure_dirs() -> None:
    """Create all canonical pipeline directories if absent."""
    for directory in (
        RAW_DIR,
        STAGING_DIR,
        PROCESSED_DIR,
        STATA_OUT_DIR,
        PUBLIC_DATA_DIR,
        FIGURES_DIR,
    ):
        directory.mkdir(parents=True, exist_ok=True)


def write_table(
    df: pd.DataFrame,
    parquet_path: Path,
    *,
    write_csv: bool = False,
    dta_path: Path | None = None,
) -> dict[str, Any]:
    """Persist a DataFrame to Apache Parquet and optional CSV / Stata .dta."""
    parquet_path.parent.mkdir(parents=True, exist_ok=True)
    table = pa.Table.from_pandas(df, preserve_index=False)
    pq.write_table(table, parquet_path, compression="snappy")

    if write_csv:
        csv_path = parquet_path.with_suffix(".csv")
        df.to_csv(csv_path, index=False)

    if dta_path is not None:
        dta_path.parent.mkdir(parents=True, exist_ok=True)
        dta_df = df.copy()
        for col in dta_df.columns:
            if pd.api.types.is_bool_dtype(dta_df[col]):
                dta_df[col] = dta_df[col].astype(int)
            elif pd.api.types.is_object_dtype(dta_df[col]) or pd.api.types.is_string_dtype(
                dta_df[col]
            ):
                dta_df[col] = dta_df[col].fillna("").astype(str)
        # Ensure Stata-safe column names (<=32 chars, alphanumeric + underscore)
        dta_df.columns = [c[:32] for c in dta_df.columns]
        dta_df.to_stata(str(dta_path), write_index=False, version=118)

    return {
        "path": str(parquet_path.relative_to(ROOT_DIR)).replace("\\", "/"),
        "rows": int(len(df)),
        "cols": int(df.shape[1]),
        "columns": list(df.columns),
        "bytes": int(parquet_path.stat().st_size),
    }


def sha256_file(path: Path) -> str:
    """Compute SHA-256 hex digest for raw provenance tracking."""
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


# Special UN M49 / ISO-3166-1 alpha-3 edge cases (explicitly harmonized per spec)
ISO3_M49_EDGE_CASES: dict[str, str] = {
    "TWN": "158",
    "HKG": "344",
    "MAC": "446",
    "XKX": "412",
    "SDN": "729",
    "SSD": "728",
}


# 42-country canonical panel covering EU members, G20, and major e-waste trade hubs
# Fields: iso3, m49, country_name, region_group, lon, lat, epr_year, r2r_year,
#         basel_enforce_year, baseline_formal_share, gadm_root, scale_factor,
#         default_pop_m, default_gdp_pc
COUNTRY_PANEL_SPEC: list[dict[str, Any]] = [
    # EU-27 Major Economies (14)
    {"iso3": "DEU", "m49": "276", "country_name": "Germany", "region_group": "EU27", "lon": 10.45, "lat": 51.16, "epr_year": 2014, "r2r_year": 2021, "basel_enforce_year": 2018, "baseline_formal_share": 0.54, "gadm_root": "DEU", "scale_factor": 0.215, "default_pop_m": 84.4, "default_gdp_pc": 52800},
    {"iso3": "FRA", "m49": "250", "country_name": "France", "region_group": "EU27", "lon": 2.21, "lat": 46.22, "epr_year": 2014, "r2r_year": 2020, "basel_enforce_year": 2018, "baseline_formal_share": 0.51, "gadm_root": "FRA", "scale_factor": 0.162, "default_pop_m": 68.1, "default_gdp_pc": 44400},
    {"iso3": "ITA", "m49": "380", "country_name": "Italy", "region_group": "EU27", "lon": 12.56, "lat": 41.87, "epr_year": 2014, "r2r_year": 2022, "basel_enforce_year": 2019, "baseline_formal_share": 0.43, "gadm_root": "ITA", "scale_factor": 0.138, "default_pop_m": 58.8, "default_gdp_pc": 38400},
    {"iso3": "ESP", "m49": "724", "country_name": "Spain", "region_group": "EU27", "lon": -3.75, "lat": 40.46, "epr_year": 2015, "r2r_year": 2022, "basel_enforce_year": 2019, "baseline_formal_share": 0.42, "gadm_root": "ESP", "scale_factor": 0.104, "default_pop_m": 48.3, "default_gdp_pc": 33500},
    {"iso3": "NLD", "m49": "528", "country_name": "Netherlands", "region_group": "EU27", "lon": 5.29, "lat": 52.13, "epr_year": 2014, "r2r_year": 2021, "basel_enforce_year": 2017, "baseline_formal_share": 0.52, "gadm_root": "NLD", "scale_factor": 0.056, "default_pop_m": 17.9, "default_gdp_pc": 62500},
    {"iso3": "BEL", "m49": "056", "country_name": "Belgium", "region_group": "EU27", "lon": 4.47, "lat": 50.50, "epr_year": 2014, "r2r_year": 2021, "basel_enforce_year": 2017, "baseline_formal_share": 0.50, "gadm_root": "BEL", "scale_factor": 0.038, "default_pop_m": 11.8, "default_gdp_pc": 53400},
    {"iso3": "POL", "m49": "616", "country_name": "Poland", "region_group": "EU27", "lon": 19.14, "lat": 51.92, "epr_year": 2016, "r2r_year": 2023, "basel_enforce_year": 2020, "baseline_formal_share": 0.39, "gadm_root": "POL", "scale_factor": 0.072, "default_pop_m": 36.8, "default_gdp_pc": 22100},
    {"iso3": "SWE", "m49": "752", "country_name": "Sweden", "region_group": "EU27", "lon": 18.64, "lat": 60.13, "epr_year": 2014, "r2r_year": 2019, "basel_enforce_year": 2017, "baseline_formal_share": 0.58, "gadm_root": "SWE", "scale_factor": 0.036, "default_pop_m": 10.5, "default_gdp_pc": 56300},
    {"iso3": "AUT", "m49": "040", "country_name": "Austria", "region_group": "EU27", "lon": 14.55, "lat": 47.52, "epr_year": 2014, "r2r_year": 2020, "basel_enforce_year": 2018, "baseline_formal_share": 0.53, "gadm_root": "AUT", "scale_factor": 0.028, "default_pop_m": 9.1, "default_gdp_pc": 56500},
    {"iso3": "DNK", "m49": "208", "country_name": "Denmark", "region_group": "EU27", "lon": 9.50, "lat": 56.26, "epr_year": 2014, "r2r_year": 2021, "basel_enforce_year": 2018, "baseline_formal_share": 0.57, "gadm_root": "DNK", "scale_factor": 0.021, "default_pop_m": 5.9, "default_gdp_pc": 68000},
    {"iso3": "FIN", "m49": "246", "country_name": "Finland", "region_group": "EU27", "lon": 25.75, "lat": 61.92, "epr_year": 2014, "r2r_year": 2021, "basel_enforce_year": 2018, "baseline_formal_share": 0.55, "gadm_root": "FIN", "scale_factor": 0.019, "default_pop_m": 5.6, "default_gdp_pc": 53700},
    {"iso3": "CZE", "m49": "203", "country_name": "Czechia", "region_group": "EU27", "lon": 15.47, "lat": 49.82, "epr_year": 2015, "r2r_year": 2022, "basel_enforce_year": 2020, "baseline_formal_share": 0.44, "gadm_root": "CZE", "scale_factor": 0.025, "default_pop_m": 10.9, "default_gdp_pc": 30400},
    {"iso3": "PRT", "m49": "620", "country_name": "Portugal", "region_group": "EU27", "lon": -8.22, "lat": 39.40, "epr_year": 2015, "r2r_year": 2022, "basel_enforce_year": 2020, "baseline_formal_share": 0.41, "gadm_root": "PRT", "scale_factor": 0.022, "default_pop_m": 10.5, "default_gdp_pc": 27300},
    {"iso3": "IRL", "m49": "372", "country_name": "Ireland", "region_group": "EU27", "lon": -8.24, "lat": 53.41, "epr_year": 2014, "r2r_year": 2022, "basel_enforce_year": 2019, "baseline_formal_share": 0.51, "gadm_root": "IRL", "scale_factor": 0.018, "default_pop_m": 5.3, "default_gdp_pc": 103700},
    # Other High-Income / OECD Economies (9)
    {"iso3": "USA", "m49": "840", "country_name": "United States", "region_group": "NAM", "lon": -95.71, "lat": 37.09, "epr_year": 2017, "r2r_year": 2023, "basel_enforce_year": None, "baseline_formal_share": 0.29, "gadm_root": "USA", "scale_factor": 1.15, "default_pop_m": 334.9, "default_gdp_pc": 81695},
    {"iso3": "JPN", "m49": "392", "country_name": "Japan", "region_group": "EAP", "lon": 138.25, "lat": 36.20, "epr_year": 2014, "r2r_year": 2022, "basel_enforce_year": 2019, "baseline_formal_share": 0.36, "gadm_root": "JPN", "scale_factor": 0.42, "default_pop_m": 124.5, "default_gdp_pc": 33834},
    {"iso3": "GBR", "m49": "826", "country_name": "United Kingdom", "region_group": "EUR_NON_EU", "lon": -3.44, "lat": 55.38, "epr_year": 2014, "r2r_year": 2021, "basel_enforce_year": 2019, "baseline_formal_share": 0.47, "gadm_root": "GBR", "scale_factor": 0.195, "default_pop_m": 68.3, "default_gdp_pc": 49464},
    {"iso3": "KOR", "m49": "410", "country_name": "South Korea", "region_group": "EAP", "lon": 127.77, "lat": 35.91, "epr_year": 2014, "r2r_year": 2022, "basel_enforce_year": 2020, "baseline_formal_share": 0.45, "gadm_root": "KOR", "scale_factor": 0.165, "default_pop_m": 51.7, "default_gdp_pc": 33121},
    {"iso3": "CAN", "m49": "124", "country_name": "Canada", "region_group": "NAM", "lon": -106.35, "lat": 56.13, "epr_year": 2016, "r2r_year": 2023, "basel_enforce_year": 2021, "baseline_formal_share": 0.34, "gadm_root": "CAN", "scale_factor": 0.125, "default_pop_m": 40.1, "default_gdp_pc": 53372},
    {"iso3": "AUS", "m49": "036", "country_name": "Australia", "region_group": "EAP", "lon": 133.78, "lat": -25.27, "epr_year": 2015, "r2r_year": 2022, "basel_enforce_year": 2021, "baseline_formal_share": 0.38, "gadm_root": "AUS", "scale_factor": 0.092, "default_pop_m": 26.6, "default_gdp_pc": 64712},
    {"iso3": "CHE", "m49": "756", "country_name": "Switzerland", "region_group": "EUR_NON_EU", "lon": 8.23, "lat": 46.82, "epr_year": 2014, "r2r_year": 2020, "basel_enforce_year": 2017, "baseline_formal_share": 0.63, "gadm_root": "CHE", "scale_factor": 0.032, "default_pop_m": 8.8, "default_gdp_pc": 99995},
    {"iso3": "NOR", "m49": "578", "country_name": "Norway", "region_group": "EUR_NON_EU", "lon": 8.47, "lat": 60.47, "epr_year": 2014, "r2r_year": 2020, "basel_enforce_year": 2017, "baseline_formal_share": 0.61, "gadm_root": "NOR", "scale_factor": 0.022, "default_pop_m": 5.5, "default_gdp_pc": 87925},
    {"iso3": "SGP", "m49": "702", "country_name": "Singapore", "region_group": "EAP", "lon": 103.82, "lat": 1.35, "epr_year": 2021, "r2r_year": None, "basel_enforce_year": 2021, "baseline_formal_share": 0.35, "gadm_root": "SGP", "scale_factor": 0.026, "default_pop_m": 5.9, "default_gdp_pc": 84734},
    # Emerging & Major Informal E-Waste Processing / Destination Economies (19)
    {"iso3": "CHN", "m49": "156", "country_name": "China", "region_group": "EAP", "lon": 104.20, "lat": 35.86, "epr_year": 2015, "r2r_year": None, "basel_enforce_year": 2018, "baseline_formal_share": 0.24, "gadm_root": "CHN", "scale_factor": 1.65, "default_pop_m": 1410.7, "default_gdp_pc": 12614},
    {"iso3": "IND", "m49": "356", "country_name": "India", "region_group": "SAS", "lon": 78.96, "lat": 20.59, "epr_year": 2017, "r2r_year": None, "basel_enforce_year": 2022, "baseline_formal_share": 0.11, "gadm_root": "IND", "scale_factor": 0.68, "default_pop_m": 1428.6, "default_gdp_pc": 2485},
    {"iso3": "NGA", "m49": "566", "country_name": "Nigeria", "region_group": "SSA", "lon": 8.68, "lat": 9.08, "epr_year": 2021, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.06, "gadm_root": "NGA", "scale_factor": 0.14, "default_pop_m": 223.8, "default_gdp_pc": 1621},
    {"iso3": "GHA", "m49": "288", "country_name": "Ghana", "region_group": "SSA", "lon": -1.02, "lat": 7.95, "epr_year": 2021, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.07, "gadm_root": "GHA", "scale_factor": 0.032, "default_pop_m": 34.1, "default_gdp_pc": 2238},
    {"iso3": "MYS", "m49": "458", "country_name": "Malaysia", "region_group": "EAP", "lon": 101.98, "lat": 4.21, "epr_year": 2019, "r2r_year": None, "basel_enforce_year": 2022, "baseline_formal_share": 0.25, "gadm_root": "MYS", "scale_factor": 0.075, "default_pop_m": 34.3, "default_gdp_pc": 11649},
    {"iso3": "VNM", "m49": "704", "country_name": "Viet Nam", "region_group": "EAP", "lon": 108.28, "lat": 14.06, "epr_year": 2022, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.14, "gadm_root": "VNM", "scale_factor": 0.088, "default_pop_m": 98.9, "default_gdp_pc": 4347},
    {"iso3": "PAK", "m49": "586", "country_name": "Pakistan", "region_group": "SAS", "lon": 69.35, "lat": 30.38, "epr_year": None, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.05, "gadm_root": "PAK", "scale_factor": 0.095, "default_pop_m": 240.5, "default_gdp_pc": 1407},
    {"iso3": "MEX", "m49": "484", "country_name": "Mexico", "region_group": "LAC", "lon": -102.55, "lat": 23.63, "epr_year": 2019, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.18, "gadm_root": "MEX", "scale_factor": 0.185, "default_pop_m": 128.5, "default_gdp_pc": 13926},
    {"iso3": "BRA", "m49": "076", "country_name": "Brazil", "region_group": "LAC", "lon": -51.93, "lat": -14.24, "epr_year": 2019, "r2r_year": None, "basel_enforce_year": 2022, "baseline_formal_share": 0.12, "gadm_root": "BRA", "scale_factor": 0.265, "default_pop_m": 216.4, "default_gdp_pc": 10044},
    {"iso3": "ZAF", "m49": "710", "country_name": "South Africa", "region_group": "SSA", "lon": 22.94, "lat": -30.56, "epr_year": 2021, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.13, "gadm_root": "ZAF", "scale_factor": 0.068, "default_pop_m": 60.4, "default_gdp_pc": 6253},
    {"iso3": "IDN", "m49": "360", "country_name": "Indonesia", "region_group": "EAP", "lon": 113.92, "lat": -0.79, "epr_year": None, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.09, "gadm_root": "IDN", "scale_factor": 0.215, "default_pop_m": 277.5, "default_gdp_pc": 4941},
    {"iso3": "THA", "m49": "764", "country_name": "Thailand", "region_group": "EAP", "lon": 100.99, "lat": 15.87, "epr_year": 2021, "r2r_year": None, "basel_enforce_year": 2021, "baseline_formal_share": 0.18, "gadm_root": "THA", "scale_factor": 0.096, "default_pop_m": 71.8, "default_gdp_pc": 7172},
    {"iso3": "PHL", "m49": "608", "country_name": "Philippines", "region_group": "EAP", "lon": 121.77, "lat": 12.88, "epr_year": 2022, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.10, "gadm_root": "PHL", "scale_factor": 0.072, "default_pop_m": 117.3, "default_gdp_pc": 3726},
    {"iso3": "TUR", "m49": "792", "country_name": "Turkiye", "region_group": "ECA", "lon": 35.24, "lat": 38.96, "epr_year": 2017, "r2r_year": None, "basel_enforce_year": 2021, "baseline_formal_share": 0.21, "gadm_root": "TUR", "scale_factor": 0.132, "default_pop_m": 85.3, "default_gdp_pc": 12986},
    {"iso3": "EGY", "m49": "818", "country_name": "Egypt", "region_group": "MENA", "lon": 30.80, "lat": 26.82, "epr_year": None, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.08, "gadm_root": "EGY", "scale_factor": 0.086, "default_pop_m": 112.7, "default_gdp_pc": 3513},
    {"iso3": "KEN", "m49": "404", "country_name": "Kenya", "region_group": "SSA", "lon": 37.91, "lat": -0.02, "epr_year": 2022, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.08, "gadm_root": "KEN", "scale_factor": 0.029, "default_pop_m": 55.1, "default_gdp_pc": 1950},
    {"iso3": "CHL", "m49": "152", "country_name": "Chile", "region_group": "LAC", "lon": -71.54, "lat": -35.68, "epr_year": 2019, "r2r_year": None, "basel_enforce_year": 2021, "baseline_formal_share": 0.22, "gadm_root": "CHL", "scale_factor": 0.038, "default_pop_m": 19.6, "default_gdp_pc": 17093},
    {"iso3": "COL", "m49": "170", "country_name": "Colombia", "region_group": "LAC", "lon": -74.30, "lat": 4.57, "epr_year": 2017, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.16, "gadm_root": "COL", "scale_factor": 0.052, "default_pop_m": 52.1, "default_gdp_pc": 6980},
    {"iso3": "ARG", "m49": "032", "country_name": "Argentina", "region_group": "LAC", "lon": -63.62, "lat": -38.42, "epr_year": None, "r2r_year": None, "basel_enforce_year": None, "baseline_formal_share": 0.11, "gadm_root": "ARG", "scale_factor": 0.064, "default_pop_m": 46.7, "default_gdp_pc": 13709},
]


# 6 Headline Regions used by the interactive Digital Twin workbench
HEADLINE_REGION_PROFILES: list[dict[str, Any]] = [
    {"iso3": "EU27", "m49": "999", "name": "European Union (EU-27)", "gadm_root": "EU27", "scale_factor": 1.00, "default_formal_share": 0.46, "epr_year": 2014, "r2r_year": 2021, "population_m": 448.8, "gdp_per_capita": 41200},
    {"iso3": "USA", "m49": "840", "name": "United States", "gadm_root": "USA", "scale_factor": 1.15, "default_formal_share": 0.29, "epr_year": 2017, "r2r_year": 2023, "population_m": 334.9, "gdp_per_capita": 81695},
    {"iso3": "CHN", "m49": "156", "name": "China", "gadm_root": "CHN", "scale_factor": 1.65, "default_formal_share": 0.24, "epr_year": 2015, "r2r_year": None, "population_m": 1410.7, "gdp_per_capita": 12614},
    {"iso3": "JPN", "m49": "392", "name": "Japan", "gadm_root": "JPN", "scale_factor": 0.42, "default_formal_share": 0.36, "epr_year": 2014, "r2r_year": 2022, "population_m": 124.5, "gdp_per_capita": 33834},
    {"iso3": "IND", "m49": "356", "name": "India", "gadm_root": "IND", "scale_factor": 0.68, "default_formal_share": 0.11, "epr_year": 2017, "r2r_year": None, "population_m": 1428.6, "gdp_per_capita": 2485},
    {"iso3": "NGA", "m49": "566", "name": "Nigeria", "gadm_root": "NGA", "scale_factor": 0.14, "default_formal_share": 0.06, "epr_year": 2021, "r2r_year": None, "population_m": 223.8, "gdp_per_capita": 1621},
]


# UNITAR UNU-KEYS <-> HS-2022 <-> EU-6 Categories + ProSUM elemental concentrations
EEE_CATEGORIES_SPEC: list[dict[str, Any]] = [
    {
        "unu_key": "0306", "hs6": "851713", "eu6_cat": "Small IT & Telecom",
        "name": "Mobile Phones & Smartphones", "beta": 1.85, "eta": 3.9,
        "avg_unit_weight_kg": 0.18, "base_inflow_kt": 310.0, "annual_growth_rate": 0.048,
        "Au": 0.320, "Pd": 0.120, "Co": 38.0, "Li": 12.5, "Nd": 2.1, "Cu": 145.0,
        "BFR": 11.4, "Pb": 4.8, "Hg": 0.008, "Cd": 0.35,
    },
    {
        "unu_key": "0303", "hs6": "847130", "eu6_cat": "Small IT & Telecom",
        "name": "Laptops & Portable Computers", "beta": 2.10, "eta": 5.6,
        "avg_unit_weight_kg": 1.75, "base_inflow_kt": 620.0, "annual_growth_rate": 0.042,
        "Au": 0.190, "Pd": 0.070, "Co": 24.0, "Li": 9.8, "Nd": 3.4, "Cu": 118.0,
        "BFR": 15.2, "Pb": 6.2, "Hg": 0.015, "Cd": 0.42,
    },
    {
        "unu_key": "0309", "hs6": "852872", "eu6_cat": "Screens & Monitors",
        "name": "Flat-Panel Monitors & TVs", "beta": 2.45, "eta": 8.4,
        "avg_unit_weight_kg": 9.60, "base_inflow_kt": 1380.0, "annual_growth_rate": 0.029,
        "Au": 0.055, "Pd": 0.018, "Co": 1.2, "Li": 0.2, "Nd": 1.1, "Cu": 64.0,
        "BFR": 24.8, "Pb": 8.4, "Hg": 0.062, "Cd": 0.28,
    },
    {
        "unu_key": "0407", "hs6": "854143", "eu6_cat": "Large Equipment",
        "name": "Photovoltaic Panels", "beta": 3.15, "eta": 24.5,
        "avg_unit_weight_kg": 21.50, "base_inflow_kt": 940.0, "annual_growth_rate": 0.115,
        "Au": 0.002, "Pd": 0.001, "Co": 0.1, "Li": 0.0, "Nd": 0.3, "Cu": 14.0,
        "BFR": 1.2, "Pb": 5.9, "Hg": 0.001, "Cd": 0.65,
    },
    {
        "unu_key": "0108", "hs6": "841810", "eu6_cat": "Temperature Exchange",
        "name": "Cooling & Freezing Appliances", "beta": 2.30, "eta": 13.2,
        "avg_unit_weight_kg": 48.00, "base_inflow_kt": 2450.0, "annual_growth_rate": 0.022,
        "Au": 0.006, "Pd": 0.002, "Co": 0.4, "Li": 0.1, "Nd": 1.8, "Cu": 42.0,
        "BFR": 9.6, "Pb": 3.1, "Hg": 0.012, "Cd": 0.19,
    },
    {
        "unu_key": "0502", "hs6": "850811", "eu6_cat": "Small Equipment",
        "name": "Small Appliances & Cordless Tools", "beta": 1.95, "eta": 6.4,
        "avg_unit_weight_kg": 2.80, "base_inflow_kt": 1890.0, "annual_growth_rate": 0.036,
        "Au": 0.038, "Pd": 0.011, "Co": 8.4, "Li": 4.1, "Nd": 2.6, "Cu": 89.0,
        "BFR": 18.4, "Pb": 5.5, "Hg": 0.009, "Cd": 0.51,
    },
]


CRITICAL_MINERALS_SPEC: list[dict[str, Any]] = [
    {"symbol": "Au", "name": "Gold", "spot_price_usd_kg": 82400.0, "volatility_sigma": 0.14, "criticality_weight": 1.35, "yield_formal": 0.94, "yield_informal": 0.52, "supply_risk_index": 1.4},
    {"symbol": "Pd", "name": "Palladium", "spot_price_usd_kg": 34800.0, "volatility_sigma": 0.28, "criticality_weight": 1.85, "yield_formal": 0.91, "yield_informal": 0.24, "supply_risk_index": 2.3},
    {"symbol": "Co", "name": "Cobalt", "spot_price_usd_kg": 28.5, "volatility_sigma": 0.36, "criticality_weight": 2.25, "yield_formal": 0.86, "yield_informal": 0.19, "supply_risk_index": 2.8},
    {"symbol": "Li", "name": "Lithium (LCE eq.)", "spot_price_usd_kg": 19.2, "volatility_sigma": 0.42, "criticality_weight": 2.40, "yield_formal": 0.78, "yield_informal": 0.06, "supply_risk_index": 2.6},
    {"symbol": "Nd", "name": "Neodymium", "spot_price_usd_kg": 76.4, "volatility_sigma": 0.31, "criticality_weight": 2.50, "yield_formal": 0.68, "yield_informal": 0.08, "supply_risk_index": 4.1},
    {"symbol": "Cu", "name": "Copper", "spot_price_usd_kg": 9.45, "volatility_sigma": 0.18, "criticality_weight": 1.25, "yield_formal": 0.96, "yield_informal": 0.74, "supply_risk_index": 1.1},
]


HAZARDOUS_SUBSTANCES_SPEC: list[dict[str, Any]] = [
    {"symbol": "BFR", "name": "Brominated Flame Retardants (PBDE)", "containment_formal": 0.96, "containment_informal": 0.14, "shadow_damage_usd_kg": 420.0, "pathway": "Open burning dioxin / furan emissions"},
    {"symbol": "Pb", "name": "Lead (Solder & CRT Glass)", "containment_formal": 0.98, "containment_informal": 0.24, "shadow_damage_usd_kg": 185.0, "pathway": "Soil acidification & pediatric neurotoxicity"},
    {"symbol": "Hg", "name": "Mercury (Backlights & Relays)", "containment_formal": 0.99, "containment_informal": 0.11, "shadow_damage_usd_kg": 6800.0, "pathway": "Atmospheric methylation & aquatic bioaccumulation"},
    {"symbol": "Cd", "name": "Cadmium (NiCd & Coatings)", "containment_formal": 0.97, "containment_informal": 0.18, "shadow_damage_usd_kg": 960.0, "pathway": "Groundwater leachate & renal damage"},
]


# 10 focal bilateral port corridors (aligned with workbench UI & Equal Earth coordinates)
FOCAL_CORRIDORS_SPEC: list[dict[str, Any]] = [
    {"id": "eu-gha-8528", "origin_iso3": "NLD", "origin_name": "Rotterdam (EU-27)", "dest_iso3": "GHA", "dest_name": "Tema / Agbogbloshie", "origin_xy": [444, 114], "dest_xy": [436, 248], "hs6": "852872", "hs_label": "Used Monitors & Flat Displays", "year": 2024, "observed_tonnes": 68400.0, "tariff_diff_pct": 12.5},
    {"id": "eu-nga-8471", "origin_iso3": "DEU", "origin_name": "Hamburg (EU-27)", "dest_iso3": "NGA", "dest_name": "Apapa / Alaba Lagos", "origin_xy": [458, 108], "dest_xy": [452, 246], "hs6": "847130", "hs_label": "Used Laptops & IT Assemblies", "year": 2024, "observed_tonnes": 92100.0, "tariff_diff_pct": 14.0},
    {"id": "usa-gha-8517", "origin_iso3": "USA", "origin_name": "Newark / Houston", "dest_iso3": "GHA", "dest_name": "Accra Port Hub", "origin_xy": [215, 142], "dest_xy": [436, 248], "hs6": "851713", "hs_label": "Secondhand Telecom Handsets", "year": 2024, "observed_tonnes": 41200.0, "tariff_diff_pct": 10.2},
    {"id": "usa-mys-8549", "origin_iso3": "USA", "origin_name": "Los Angeles / Long Beach", "dest_iso3": "MYS", "dest_name": "Port Klang, Selangor", "origin_xy": [148, 152], "dest_xy": [684, 256], "hs6": "854921", "hs_label": "HS-2022 E-Waste PCB Scrap", "year": 2024, "observed_tonnes": 118500.0, "tariff_diff_pct": 7.8},
    {"id": "eu-pak-8548", "origin_iso3": "GBR", "origin_name": "Felixstowe (UK)", "dest_iso3": "PAK", "dest_name": "Karachi / Lyari", "origin_xy": [425, 114], "dest_xy": [598, 198], "hs6": "854810", "hs_label": "Spent Cells & Lead Batteries", "year": 2024, "observed_tonnes": 54600.0, "tariff_diff_pct": 15.4},
    {"id": "jpn-vnm-8471", "origin_iso3": "JPN", "origin_name": "Yokohama / Osaka", "dest_iso3": "VNM", "dest_name": "Haiphong / Hung Yen", "origin_xy": [766, 154], "dest_xy": [702, 214], "hs6": "847130", "hs_label": "Refurbished Office IT Equipment", "year": 2024, "observed_tonnes": 48200.0, "tariff_diff_pct": 6.2},
    {"id": "usa-ind-7112", "origin_iso3": "USA", "origin_name": "Savannah / Miami", "dest_iso3": "IND", "dest_name": "Nhava Sheva / Delhi NCR", "origin_xy": [204, 158], "dest_xy": [626, 202], "hs6": "711299", "hs_label": "Precious Metal Mixed Scrap", "year": 2024, "observed_tonnes": 74900.0, "tariff_diff_pct": 11.1},
    {"id": "jpn-mys-8549", "origin_iso3": "JPN", "origin_name": "Kobe Port", "dest_iso3": "MYS", "dest_name": "Penang / Klang", "origin_xy": [758, 160], "dest_xy": [684, 256], "hs6": "854999", "hs_label": "HS-2022 Mixed Electronic Scrap", "year": 2024, "observed_tonnes": 39100.0, "tariff_diff_pct": 4.5},
    {"id": "eu-ind-8517", "origin_iso3": "BEL", "origin_name": "Antwerp (EU-27)", "dest_iso3": "IND", "dest_name": "Mundra / Moradabad", "origin_xy": [440, 118], "dest_xy": [626, 202], "hs6": "851713", "hs_label": "Used Telecom Switchboards", "year": 2024, "observed_tonnes": 32400.0, "tariff_diff_pct": 9.6},
    {"id": "usa-mex-8528", "origin_iso3": "USA", "origin_name": "Laredo / El Paso", "dest_iso3": "MEX", "dest_name": "Monterrey / Guadalajara", "origin_xy": [176, 174], "dest_xy": [188, 208], "hs6": "852872", "hs_label": "Used CRT & Flat Displays", "year": 2024, "observed_tonnes": 84500.0, "tariff_diff_pct": 0.0},
]


# Informal e-waste hubs (GADM v4.1 ADM1/ADM2 + EPSG:6933 equal-area & WorldPop exposure)
INFORMAL_HUBS_SPEC: list[dict[str, Any]] = [
    {"gadm_id": "NGA.25.1_1", "iso3": "NGA", "hub_name": "Alaba International & Ikeja", "country_name": "Nigeria", "lon": 3.38, "lat": 6.45, "epsg6933_area_km2": 1171.0, "population_exposed_k": 1480.0, "reported_formal_kt": 18.2, "observed_audit_log_inf": 5.38},
    {"gadm_id": "GHA.6.1_1", "iso3": "GHA", "hub_name": "Greater Accra / Agbogbloshie Corridor", "country_name": "Ghana", "lon": -0.20, "lat": 5.56, "epsg6933_area_km2": 892.0, "population_exposed_k": 615.0, "reported_formal_kt": 9.4, "observed_audit_log_inf": 4.92},
    {"gadm_id": "MYS.12.3_1", "iso3": "MYS", "hub_name": "Klang Valley / Selangor", "country_name": "Malaysia", "lon": 101.39, "lat": 3.00, "epsg6933_area_km2": 2430.0, "population_exposed_k": 940.0, "reported_formal_kt": 62.0, "observed_audit_log_inf": 5.21},
    {"gadm_id": "IND.10.2_1", "iso3": "IND", "hub_name": "Seelampur / Moradabad Belt", "country_name": "India", "lon": 77.27, "lat": 28.67, "epsg6933_area_km2": 3718.0, "population_exposed_k": 3120.0, "reported_formal_kt": 146.5, "observed_audit_log_inf": 6.29},
    {"gadm_id": "PAK.5.1_1", "iso3": "PAK", "hub_name": "Karachi / Shershah & Lyari", "country_name": "Pakistan", "lon": 67.01, "lat": 24.86, "epsg6933_area_km2": 1920.0, "population_exposed_k": 1190.0, "reported_formal_kt": 11.0, "observed_audit_log_inf": 5.05},
    {"gadm_id": "VNM.27.4_1", "iso3": "VNM", "hub_name": "Red River Delta / Phan Boi", "country_name": "Viet Nam", "lon": 106.05, "lat": 20.89, "epsg6933_area_km2": 1540.0, "population_exposed_k": 720.0, "reported_formal_kt": 24.8, "observed_audit_log_inf": 4.49},
    {"gadm_id": "MEX.14.1_1", "iso3": "MEX", "hub_name": "Guadalajara / Monterrey Corridor", "country_name": "Mexico", "lon": -100.31, "lat": 25.69, "epsg6933_area_km2": 2680.0, "population_exposed_k": 850.0, "reported_formal_kt": 54.0, "observed_audit_log_inf": 4.44},
    {"gadm_id": "CHN.6.8_1", "iso3": "CHN", "hub_name": "Guiyu / Taizhou Legacy Cluster", "country_name": "China", "lon": 116.35, "lat": 23.33, "epsg6933_area_km2": 2110.0, "population_exposed_k": 1340.0, "reported_formal_kt": 215.0, "observed_audit_log_inf": 5.18},
    {"gadm_id": "IDN.11.2_1", "iso3": "IDN", "hub_name": "Bekasi / Greater Jakarta", "country_name": "Indonesia", "lon": 106.99, "lat": -6.24, "epsg6933_area_km2": 1820.0, "population_exposed_k": 1650.0, "reported_formal_kt": 34.0, "observed_audit_log_inf": 5.02},
    {"gadm_id": "THA.10.1_1", "iso3": "THA", "hub_name": "Chachoengsao / Samut Prakan", "country_name": "Thailand", "lon": 101.07, "lat": 13.69, "epsg6933_area_km2": 1490.0, "population_exposed_k": 590.0, "reported_formal_kt": 39.5, "observed_audit_log_inf": 4.46},
    {"gadm_id": "KEN.30.1_1", "iso3": "KEN", "hub_name": "Dandora / Nairobi Corridor", "country_name": "Kenya", "lon": 36.89, "lat": -1.25, "epsg6933_area_km2": 696.0, "population_exposed_k": 480.0, "reported_formal_kt": 5.2, "observed_audit_log_inf": 3.85},
    {"gadm_id": "EGY.4.1_1", "iso3": "EGY", "hub_name": "Manshiyat Nasser / Greater Cairo", "country_name": "Egypt", "lon": 31.28, "lat": 30.03, "epsg6933_area_km2": 980.0, "population_exposed_k": 1120.0, "reported_formal_kt": 14.0, "observed_audit_log_inf": 4.58},
]


def haversine_km(lon1: float, lat1: float, lon2: float, lat2: float) -> float:
    """Great-circle distance in km between two WGS84 coordinates."""
    r = 6371.0
    phi1, phi2 = np.radians(lat1), np.radians(lat2)
    dphi = np.radians(lat2 - lat1)
    dl = np.radians(lon2 - lon1)
    a = np.sin(dphi / 2.0) ** 2 + np.cos(phi1) * np.cos(phi2) * np.sin(dl / 2.0) ** 2
    return float(2.0 * r * np.arcsin(np.sqrt(np.clip(a, 0.0, 1.0))))


def load_json_safe(path: Path) -> dict[str, Any]:
    if not path.exists():
        return {}
    return json.loads(path.read_text(encoding="utf-8"))
