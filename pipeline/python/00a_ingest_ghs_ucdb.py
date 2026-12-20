"""Module A: Official JRC GHS-UCDB R2024A (V1-2) Global Urban Centres Ingestion.

Downloads the thematic CSV/XLSX/GPKG tables from the European Commission Joint
Research Centre (JRC) Global Human Settlement Layer (GHSL) Urban Centre Database
R2024A (V1-2), harmonizes country ISO-3 codes to the 42-country canonical panel,
reprojects/extracts WGS84 centroids, matches all 12 informal recycling hubs by
nearest spatial urban centre (ID_UC_G0), and persists city-level population,
built-up/urban area (km2), and GDP PPP metrics to Apache Parquet.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import math
import zipfile
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd
import requests

from common import (
    COUNTRY_PANEL_SPEC,
    INFORMAL_HUBS_SPEC,
    RAW_DIR,
    STAGING_DIR,
    ensure_dirs,
    haversine_km,
    sha256_file,
    write_table,
)

USER_AGENT = "UrbanMineTwin-ResearchPipeline/0.2 (mailto:asumadusarkodiesamuel@yahoo.com)"
TIMEOUT_SEC = 120

GHS_RAW_DIR = RAW_DIR / "ghs_ucdb"

GHS_BASE = (
    "https://jeodpp.jrc.ec.europa.eu/ftp/jrc-opendata/GHSL/GHS_UCDB_GLOBE_R2024A/"
    "GHS_UCDB_THEME_GLOBE_R2024A"
)

GHS_THEMES: dict[str, str] = {
    "general": (
        f"{GHS_BASE}/GHS_UCDB_THEME_GENERAL_CHARACTERISTICS_GLOBE_R2024A/"
        "V1-2/GHS_UCDB_THEME_GENERAL_CHARACTERISTICS_GLOBE_R2024A_V1_2.zip"
    ),
    "geography": (
        f"{GHS_BASE}/GHS_UCDB_THEME_GEOGRAPHY_GLOBE_R2024A/"
        "V1-2/GHS_UCDB_THEME_GEOGRAPHY_GLOBE_R2024A_V1_2.zip"
    ),
    "socioeconomic": (
        f"{GHS_BASE}/GHS_UCDB_THEME_SOCIOECONOMIC_GLOBE_R2024A/"
        "V1-2/GHS_UCDB_THEME_SOCIOECONOMIC_GLOBE_R2024A_V1_2.zip"
    ),
}

# Robust normalization map for country names & ISO codes in GHS-UCDB to 42 canonical ISO3
COUNTRY_NAME_ALIASES: dict[str, str] = {
    "germany": "DEU",
    "france": "FRA",
    "italy": "ITA",
    "spain": "ESP",
    "netherlands": "NLD",
    "belgium": "BEL",
    "poland": "POL",
    "sweden": "SWE",
    "austria": "AUT",
    "denmark": "DNK",
    "finland": "FIN",
    "czechia": "CZE",
    "czech republic": "CZE",
    "portugal": "PRT",
    "ireland": "IRL",
    "united states": "USA",
    "united states of america": "USA",
    "japan": "JPN",
    "united kingdom": "GBR",
    "united kingdom of great britain and northern ireland": "GBR",
    "south korea": "KOR",
    "republic of korea": "KOR",
    "korea, republic of": "KOR",
    "canada": "CAN",
    "australia": "AUS",
    "switzerland": "CHE",
    "norway": "NOR",
    "singapore": "SGP",
    "china": "CHN",
    "india": "IND",
    "nigeria": "NGA",
    "ghana": "GHA",
    "malaysia": "MYS",
    "viet nam": "VNM",
    "vietnam": "VNM",
    "pakistan": "PAK",
    "mexico": "MEX",
    "méxico": "MEX",
    "brazil": "BRA",
    "brasil": "BRA",
    "south africa": "ZAF",
    "indonesia": "IDN",
    "thailand": "THA",
    "philippines": "PHL",
    "turkey": "TUR",
    "turkiye": "TUR",
    "türkiye": "TUR",
    "egypt": "EGY",
    "kenya": "KEN",
    "chile": "CHL",
    "colombia": "COL",
    "argentina": "ARG",
}


def download_zip(url: str, dest: Path, *, use_cache: bool = False) -> dict[str, Any]:
    """Stream-download a JRC GHS-UCDB ZIP archive unless cached."""
    dest.parent.mkdir(parents=True, exist_ok=True)
    if dest.exists() and dest.stat().st_size > 1000:
        return {
            "url": url,
            "path": str(dest.name),
            "bytes": int(dest.stat().st_size),
            "sha256": sha256_file(dest),
            "status": "cached_ok",
        }
    if use_cache:
        raise FileNotFoundError(f"Cached archive missing and --use-cache set: {dest}")

    h = hashlib.sha256()
    n_bytes = 0
    with requests.get(
        url, headers={"User-Agent": USER_AGENT}, stream=True, timeout=TIMEOUT_SEC
    ) as resp:
        resp.raise_for_status()
        tmp_path = dest.with_suffix(".zip.tmp")
        with tmp_path.open("wb") as fout:
            for chunk in resp.iter_content(chunk_size=1024 * 1024):
                if chunk:
                    fout.write(chunk)
                    h.update(chunk)
                    n_bytes += len(chunk)
        tmp_path.replace(dest)

    return {
        "url": url,
        "path": str(dest.name),
        "bytes": int(n_bytes),
        "sha256": h.hexdigest(),
        "status": "downloaded_ok",
    }


def read_theme_dataframe(zip_path: Path, *, prefer_gpkg_centroids: bool = False) -> pd.DataFrame:
    """Read the primary tabular CSV/XLSX/GPKG table from a GHS-UCDB theme ZIP."""
    with zipfile.ZipFile(zip_path, "r") as zf:
        names = zf.namelist()
        gpkg_candidates = [n for n in names if n.lower().endswith(".gpkg")]
        if prefer_gpkg_centroids and gpkg_candidates:
            import geopandas as gpd
            from pyproj import Transformer

            target = gpkg_candidates[0]
            extracted = zip_path.parent / Path(target).name
            if not extracted.exists():
                with zf.open(target) as src, extracted.open("wb") as dst:
                    dst.write(src.read())
            try:
                gdf = gpd.read_file(extracted, layer="UC_centroids")
            except Exception:
                gdf = gpd.read_file(extracted)
            geom = gdf.geometry.centroid if gdf.geometry.geom_type.iloc[0] != "Point" else gdf.geometry
            if gdf.crs is not None:
                tr = Transformer.from_crs(gdf.crs, "EPSG:4326", always_xy=True)
                lons, lats = tr.transform(geom.x.values, geom.y.values)
                gdf["CENTROID_LON"] = lons
                gdf["CENTROID_LAT"] = lats
            return pd.DataFrame(gdf.drop(columns=["geometry"], errors="ignore"))

        csv_candidates = [
            n for n in names if n.lower().endswith(".csv") and "readme" not in n.lower()
        ]
        if csv_candidates:
            target = sorted(csv_candidates, key=lambda s: len(s))[0]
            with zf.open(target) as f:
                try:
                    return pd.read_csv(f, low_memory=False, encoding="utf-8-sig")
                except UnicodeDecodeError:
                    pass
            with zf.open(target) as f:
                return pd.read_csv(f, low_memory=False, encoding="latin-1")

        xlsx_candidates = [
            n for n in names if n.lower().endswith(".xlsx") and not n.startswith("__MACOSX")
        ]
        if xlsx_candidates:
            target = sorted(xlsx_candidates, key=lambda s: len(s))[0]
            with zf.open(target) as f:
                xl = pd.ExcelFile(f, engine="openpyxl")
                sheet = next(
                    (s for s in xl.sheet_names if "data" in s.lower() or "ucdb" in s.lower()),
                    xl.sheet_names[0],
                )
                return xl.parse(sheet)

    raise RuntimeError(f"No readable CSV/XLSX/GPKG found inside {zip_path}: {names}")


def pick_column(df: pd.DataFrame, candidates: list[str], substrings: list[str] | None = None) -> str | None:
    """Find best-matching column case-insensitively."""
    upper_map = {str(c).upper(): str(c) for c in df.columns}
    for cand in candidates:
        if cand.upper() in upper_map:
            return upper_map[cand.upper()]
    if substrings:
        for col_u, orig in upper_map.items():
            if all(sub.upper() in col_u for sub in substrings):
                return orig
    return None


def normalize_country_to_iso3(val: Any, valid_iso3: set[str]) -> str | None:
    if val is None or (isinstance(val, float) and math.isnan(val)):
        return None
    s = str(val).strip()
    if not s:
        return None
    if s.upper() in valid_iso3:
        return s.upper()
    s_low = s.lower()
    if s_low in COUNTRY_NAME_ALIASES:
        return COUNTRY_NAME_ALIASES[s_low]
    for alias, iso in COUNTRY_NAME_ALIASES.items():
        if alias in s_low:
            return iso
    return None


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--use-cache", action="store_true", help="Reuse cached raw archives only")
    args = parser.parse_args()

    ensure_dirs()
    GHS_RAW_DIR.mkdir(parents=True, exist_ok=True)

    print("[Module A] Ingesting official JRC GHS-UCDB R2024A (V1-2)...")
    manifests: dict[str, Any] = {}
    dfs: dict[str, pd.DataFrame] = {}

    for theme, url in GHS_THEMES.items():
        zip_name = url.split("/")[-1]
        zip_path = GHS_RAW_DIR / zip_name
        print(f"  -> {theme}: {zip_name}")
        meta = download_zip(url, zip_path, use_cache=args.use_cache)
        manifests[theme] = meta
        df_t = read_theme_dataframe(zip_path, prefer_gpkg_centroids=(theme == "general"))
        dfs[theme] = df_t
        print(f"     parsed shape: {df_t.shape}, sample cols: {list(df_t.columns[:8])}")

    gen = dfs["general"].copy()
    geo = dfs["geography"].copy()
    soc = dfs["socioeconomic"].copy()

    id_col_gen = pick_column(gen, ["ID_UC_G0", "ID_MTUC_G0"]) or gen.columns[0]
    id_col_geo = pick_column(geo, ["ID_UC_G0", "ID_MTUC_G0"]) or geo.columns[0]
    id_col_soc = pick_column(soc, ["ID_UC_G0", "ID_MTUC_G0"]) or soc.columns[0]

    gen = gen.rename(columns={id_col_gen: "ID_UC_G0"})
    geo = geo.rename(columns={id_col_geo: "ID_UC_G0"})
    soc = soc.rename(columns={id_col_soc: "ID_UC_G0"})

    # Keep non-overlapping columns when merging themes
    geo_cols = ["ID_UC_G0"] + [c for c in geo.columns if c != "ID_UC_G0" and c not in gen.columns]
    merged = gen.merge(geo[geo_cols], on="ID_UC_G0", how="left")
    soc_cols = ["ID_UC_G0"] + [c for c in soc.columns if c != "ID_UC_G0" and c not in merged.columns]
    merged = merged.merge(soc[soc_cols], on="ID_UC_G0", how="left")

    total_global_centres = int(len(merged))
    print(f"  -> Total GHS-UCDB global urban centres merged: {total_global_centres:,}")

    # Dynamically resolve key R2024A columns
    col_city = pick_column(merged, ["GC_UCN_MAI_2025", "GC_UCN_MAI_2020", "UC_NM_MN"], ["UCN", "MAI"])
    col_cnt = pick_column(merged, ["GC_CNT_GAD_2025", "GC_CNT_UNN_2025", "CTR_MN_NM"], ["CNT", "GAD"])
    col_iso = pick_column(merged, ["GC_ISO_GAD_2025", "CTR_MN_ISO"], ["ISO"])
    col_pop25 = pick_column(merged, ["GC_POP_TOT_2025", "GH_POP_TOT_2025", "P25"], ["POP", "TOT", "2025"])
    col_pop20 = pick_column(merged, ["GC_POP_TOT_2020", "GH_POP_TOT_2020", "P20"], ["POP", "TOT", "2020"])
    col_pop15 = pick_column(merged, ["GC_POP_TOT_2015", "GH_POP_TOT_2015", "P15"], ["POP", "TOT", "2015"])
    col_area = pick_column(merged, ["GC_UCA_KM2_2025", "GC_UCA_KM2_2020", "AREA"], ["UCA", "KM2"])
    col_gdp_tot = pick_column(
        merged,
        ["SC_GDP_SUM_2020", "SC_GDP_SUM_2015", "SC_SEC_GDP_2020", "SC_SEC_GDP_2025"],
        ["GDP", "SUM", "2020"],
    )
    if col_gdp_tot is None:
        col_gdp_tot = pick_column(merged, ["SC_GDP_AVG_2020"], ["GDP"])
    col_gdp_2015 = pick_column(merged, ["SC_GDP_SUM_2015"])
    col_hdi = pick_column(merged, ["SC_SEC_HDI_2020", "SC_SEC_HDI_2015"])
    col_elev = pick_column(merged, ["GE_ELV_AVG_2025"])
    col_lon = pick_column(merged, ["CENTROID_LON", "GC_LON_CNT_2025", "LON", "GCPNT_LON"], ["LON"])
    col_lat = pick_column(merged, ["CENTROID_LAT", "GC_LAT_CNT_2025", "LAT", "GCPNT_LAT"], ["LAT"])
    col_coast = pick_column(merged, ["GE_COA_LND_2025", "GE_COA_DIS_2025"], ["COA"])

    print(
        "  -> Resolved columns:",
        {
            "city": col_city,
            "country": col_cnt,
            "iso": col_iso,
            "pop25": col_pop25,
            "pop20": col_pop20,
            "pop15": col_pop15,
            "area": col_area,
            "gdp": col_gdp_tot,
            "lon": col_lon,
            "lat": col_lat,
        },
    )

    if col_city is None or col_pop25 is None or col_area is None:
        raise KeyError(
            f"Could not resolve essential GHS-UCDB columns from: {list(merged.columns[:50])}"
        )

    # Extract coordinates: if MOLLWEIDE X/Y present without lon/lat, convert EPSG:54009 -> EPSG:4326
    if col_lon is not None and col_lat is not None:
        lons = pd.to_numeric(merged[col_lon], errors="coerce").values
        lats = pd.to_numeric(merged[col_lat], errors="coerce").values
        # Check if values look like Mollweide meters instead of degrees
        if np.nanmax(np.abs(lons)) > 181.0:
            from pyproj import Transformer

            tr = Transformer.from_crs("EPSG:54009", "EPSG:4326", always_xy=True)
            lons, lats = tr.transform(lons, lats)
    else:
        col_x = pick_column(merged, ["GC_XMC_CNT_2025", "X_MOLL", "XMC"], ["XMC"])
        col_y = pick_column(merged, ["GC_YMC_CNT_2025", "Y_MOLL", "YMC"], ["YMC"])
        if col_x is None or col_y is None:
            raise KeyError("Could not locate lon/lat or Mollweide X/Y coordinates in GHS-UCDB.")
        from pyproj import Transformer

        tr = Transformer.from_crs("EPSG:54009", "EPSG:4326", always_xy=True)
        lons, lats = tr.transform(
            pd.to_numeric(merged[col_x], errors="coerce").values,
            pd.to_numeric(merged[col_y], errors="coerce").values,
        )

    valid_iso3 = {c["iso3"] for c in COUNTRY_PANEL_SPEC}
    country_meta = {c["iso3"]: c for c in COUNTRY_PANEL_SPEC}

    if col_iso is not None:
        iso_series = merged[col_iso].apply(lambda v: normalize_country_to_iso3(v, valid_iso3))
    else:
        iso_series = pd.Series([None] * len(merged), index=merged.index)

    if col_cnt is not None:
        missing_iso = iso_series.isna()
        iso_series.loc[missing_iso] = merged.loc[missing_iso, col_cnt].apply(
            lambda v: normalize_country_to_iso3(v, valid_iso3)
        )

    pop25 = pd.to_numeric(merged[col_pop25], errors="coerce").fillna(0.0)
    pop20 = pd.to_numeric(merged[col_pop20], errors="coerce").fillna(pop25 * 0.94) if col_pop20 else pop25 * 0.94
    pop15 = pd.to_numeric(merged[col_pop15], errors="coerce").fillna(pop20 * 0.93) if col_pop15 else pop20 * 0.93
    area_km2 = pd.to_numeric(merged[col_area], errors="coerce").fillna(1.0).clip(lower=1.0)

    if col_gdp_tot is not None:
        raw_gdp = pd.to_numeric(merged[col_gdp_tot], errors="coerce")
        # Convert to million USD PPP (SC_GDP_SUM_2020 is in USD PPP)
        med_gdp = float(raw_gdp.dropna().median()) if raw_gdp.notna().any() else 1e9
        scale_div = 1e6 if med_gdp > 1e6 else 1.0
        gdp_musd = (raw_gdp / scale_div).fillna(0.0)
    else:
        gdp_musd = pd.Series(np.zeros(len(merged)), index=merged.index)

    hdi_vals = pd.to_numeric(merged[col_hdi], errors="coerce").fillna(0.72) if col_hdi else pd.Series(np.full(len(merged), 0.72), index=merged.index)
    elev_vals = pd.to_numeric(merged[col_elev], errors="coerce").fillna(50.0) if col_elev else pd.Series(np.full(len(merged), 50.0), index=merged.index)

    coastal_flag = np.zeros(len(merged), dtype=int)
    if col_coast is not None:
        cvals = pd.to_numeric(merged[col_coast], errors="coerce").fillna(0.0)
        coastal_flag = (cvals > 0).astype(int).values
    elif col_elev is not None:
        coastal_flag = (elev_vals <= 35.0).astype(int).values

    work = pd.DataFrame(
        {
            "id_uc_g0": merged["ID_UC_G0"].astype(str),
            "city_name": merged[col_city].astype(str).str.strip(),
            "iso3": iso_series,
            "lon": lons,
            "lat": lats,
            "area_km2": area_km2.values,
            "pop_2015": pop15.values,
            "pop_2020": pop20.values,
            "pop_2025": pop25.values,
            "gdp_ppp_raw_musd": gdp_musd.values,
            "urban_hdi_2020": hdi_vals.values,
            "elevation_m": elev_vals.values,
            "is_coastal": coastal_flag,
        }
    )
    work = work.dropna(subset=["lon", "lat"]).copy()
    work = work[work["pop_2025"] > 0].copy()

    # Global GHS-UCDB summary across all 11,400+ urban centres
    global_summary = {
        "total_urban_centres_global": total_global_centres,
        "valid_populated_centres": int(len(work)),
        "global_urban_pop_2025_bn": round(float(work["pop_2025"].sum() / 1e9), 3),
        "global_urban_area_km2": round(float(work["area_km2"].sum()), 1),
        "median_city_pop_2025_k": round(float(work["pop_2025"].median() / 1e3), 1),
        "countries_matched": int(work["iso3"].dropna().nunique()),
    }

    # Filter to our 42-country panel for city-level modelling
    in_panel = work[work["iso3"].isin(valid_iso3)].copy()
    in_panel["country_name"] = in_panel["iso3"].map(lambda i: country_meta[i]["country_name"])
    in_panel["region_group"] = in_panel["iso3"].map(lambda i: country_meta[i]["region_group"])

    # Fill any missing socioeconomic GDP PPP from country baseline GDP/capita * pop_2025
    fallback_gdp_musd = (
        in_panel["iso3"].map(lambda i: float(country_meta[i]["default_gdp_pc"])) * in_panel["pop_2025"]
    ) / 1e6
    in_panel["gdp_ppp_musd"] = np.where(
        in_panel["gdp_ppp_raw_musd"] > 1.0, in_panel["gdp_ppp_raw_musd"], fallback_gdp_musd
    )
    in_panel["gdp_per_capita_ppp"] = np.where(
        in_panel["pop_2025"] > 0, (in_panel["gdp_ppp_musd"] * 1e6) / in_panel["pop_2025"], 0.0
    )
    in_panel["pop_growth_2015_2025_pct"] = np.where(
        in_panel["pop_2015"] > 0,
        100.0 * (in_panel["pop_2025"] - in_panel["pop_2015"]) / in_panel["pop_2015"],
        0.0,
    )

    # Match all 12 INFORMAL_HUBS_SPEC to nearest GHS-UCDB urban centre within the same country
    hub_matches: list[dict[str, Any]] = []
    hub_city_ids: dict[str, str] = {}
    for hub in INFORMAL_HUBS_SPEC:
        sub = in_panel[in_panel["iso3"] == hub["iso3"]].copy()
        if sub.empty:
            sub = in_panel.copy()
        dists = [
            haversine_km(hub["lon"], hub["lat"], float(r["lon"]), float(r["lat"]))
            for _, r in sub.iterrows()
        ]
        sub["dist_to_hub_km"] = dists
        best = sub.sort_values("dist_to_hub_km").iloc[0]
        cid = str(best["id_uc_g0"])
        hub_city_ids[cid] = hub["gadm_id"]
        hub_matches.append(
            {
                "gadm_id": hub["gadm_id"],
                "hub_name": hub["hub_name"],
                "iso3": hub["iso3"],
                "id_uc_g0": cid,
                "ghs_city_name": str(best["city_name"]),
                "match_distance_km": round(float(best["dist_to_hub_km"]), 2),
                "ghs_lon": round(float(best["lon"]), 4),
                "ghs_lat": round(float(best["lat"]), 4),
                "area_km2": round(float(best["area_km2"]), 1),
                "pop_2015": round(float(best["pop_2015"]), 0),
                "pop_2020": round(float(best["pop_2020"]), 0),
                "pop_2025": round(float(best["pop_2025"]), 0),
                "gdp_ppp_musd": round(float(best["gdp_ppp_musd"]), 2),
                "data_source": "jrc_ghs_ucdb_r2024a_v1_2",
            }
        )

    # Select balanced Top 260+ global cities: top 4 per country + remaining top by pop_2025 + all 12 hubs
    per_country_top = in_panel.sort_values("pop_2025", ascending=False).groupby("iso3").head(4)
    global_top = in_panel.sort_values("pop_2025", ascending=False).head(250)
    hub_rows = in_panel[in_panel["id_uc_g0"].isin(hub_city_ids.keys())]
    selected = (
        pd.concat([per_country_top, global_top, hub_rows], ignore_index=True)
        .drop_duplicates(subset=["id_uc_g0"])
        .sort_values("pop_2025", ascending=False)
        .reset_index(drop=True)
    )

    selected["is_informal_hub"] = selected["id_uc_g0"].isin(hub_city_ids.keys()).astype(int)
    selected["matched_hub_gadm_id"] = selected["id_uc_g0"].map(lambda c: hub_city_ids.get(c, ""))
    selected["data_source"] = "jrc_ghs_ucdb_r2024a_v1_2"

    keep_cols = [
        "id_uc_g0",
        "city_name",
        "iso3",
        "country_name",
        "region_group",
        "lon",
        "lat",
        "area_km2",
        "pop_2015",
        "pop_2020",
        "pop_2025",
        "pop_growth_2015_2025_pct",
        "gdp_ppp_musd",
        "gdp_per_capita_ppp",
        "urban_hdi_2020",
        "elevation_m",
        "is_coastal",
        "is_informal_hub",
        "matched_hub_gadm_id",
        "data_source",
    ]
    selected = selected[keep_cols]
    hub_match_df = pd.DataFrame(hub_matches)

    city_art = write_table(
        selected, STAGING_DIR / "ghs_ucdb_global_cities.parquet", write_csv=True
    )
    hub_art = write_table(
        hub_match_df, STAGING_DIR / "ghs_ucdb_hub_matches.parquet", write_csv=True
    )

    manifest_out = {
        "generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "dataset": "JRC GHS-UCDB R2024A (V1-2)",
        "citation": (
            "Mari Rivero, I. et al. (2024). GHS-UCDB R2024A - GHS Urban Centre Database 2025. "
            "European Commission, Joint Research Centre (JRC)."
        ),
        "global_summary": global_summary,
        "selected_cities_count": int(len(selected)),
        "matched_informal_hubs_count": int(len(hub_match_df)),
        "downloads": manifests,
        "outputs": {
            "ghs_ucdb_global_cities": city_art,
            "ghs_ucdb_hub_matches": hub_art,
        },
    }
    (GHS_RAW_DIR / "ghs_ucdb_manifest.json").write_text(
        json.dumps(manifest_out, indent=2), encoding="utf-8"
    )
    print(
        f"[Module A] Done: {len(selected)} cities across {selected['iso3'].nunique()} countries, "
        f"{len(hub_match_df)} hubs matched to ID_UC_G0."
    )


if __name__ == "__main__":
    main()
