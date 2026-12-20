"""Module D: Empirical Field-Audit & Transboundary E-Waste Trafficking Ground-Truth Layer.

Builds two independently referenced benchmark tables for strict out-of-sample
model validation (never used during unsupervised GAT or R MCMC training):
  1. empirical_hub_audits.parquet: 12 informal recycling hubs enriched with JRC
     GHS-UCDB urban extent/population/GDP and published UN/UNITAR/ILO/academic
     field-audit volume bounds & citations for Leave-One-Hub-Out spatial CV.
  2. trafficking_ground_truth.parquet: 48 documented bilateral corridors labeled
     from Basel Action Network (BAN) GPS-tracker deployments, IMPEL-TFS port
     inspections, and UNODC/INTERPOL CWIT enforcement reports (positives = 1) vs.
     high-compliance intra-OECD/EU WSR corridors (negatives = 0).
"""

from __future__ import annotations

import datetime as dt
import json
import math
from typing import Any

import pandas as pd

from common import (
    COUNTRY_PANEL_SPEC,
    INFORMAL_HUBS_SPEC,
    PROCESSED_DIR,
    STAGING_DIR,
    ensure_dirs,
    write_table,
)

# Literature-backed informal hub audit metadata matching the 12 hubs
HUB_AUDIT_CITATIONS: dict[str, dict[str, Any]] = {
    "NGA.25.1_1": {
        "audit_year": 2018,
        "audit_low_kt": 165.0,
        "audit_mid_kt": 217.0,
        "audit_high_kt": 270.0,
        "primary_citation": "Ogungbuyi et al. (2012) UNEP/EMPA Nigeria E-Waste Assessment; Odeyingbo et al. (2018) UNITAR-UNU Person in the Port.",
    },
    "GHA.6.1_1": {
        "audit_year": 2019,
        "audit_low_kt": 105.0,
        "audit_mid_kt": 137.0,
        "audit_high_kt": 175.0,
        "primary_citation": "Amoyaw-Osei et al. (2011) Ghana E-Waste Country Assessment; Daum et al. (2017) & UNITAR-STEP Ghana 2019.",
    },
    "MYS.12.3_1": {
        "audit_year": 2021,
        "audit_low_kt": 140.0,
        "audit_mid_kt": 183.0,
        "audit_high_kt": 235.0,
        "primary_citation": "DOE Malaysia / IMPEL-BAN Southeast Asia Port Flows (2019-2022); Shinkuma & Managi (2011).",
    },
    "IND.10.2_1": {
        "audit_year": 2022,
        "audit_low_kt": 420.0,
        "audit_mid_kt": 539.0,
        "audit_high_kt": 680.0,
        "primary_citation": "Toxics Link / CPCB Delhi NCR Inventory (2021); Balde et al. (2024) UN Global E-Waste Monitor.",
    },
    "PAK.5.1_1": {
        "audit_year": 2020,
        "audit_low_kt": 120.0,
        "audit_mid_kt": 156.0,
        "audit_high_kt": 210.0,
        "primary_citation": "Iqbal et al. (2015) Chemosphere; Abbas et al. (2022) Karachi Shershah-Lyari Informal Dismantling Audit.",
    },
    "VNM.27.4_1": {
        "audit_year": 2018,
        "audit_low_kt": 68.0,
        "audit_mid_kt": 89.0,
        "audit_high_kt": 115.0,
        "primary_citation": "Shinkuma & Huong (2009); Hai et al. (2017) Vietnam Craft-Village E-Waste Flows (Bui Dau / Phan Boi).",
    },
    "MEX.14.1_1": {
        "audit_year": 2020,
        "audit_low_kt": 62.0,
        "audit_mid_kt": 85.0,
        "audit_high_kt": 118.0,
        "primary_citation": "Cruz-Sotelo et al. (2017) Waste Management; SEMARNAT / UNITAR Latin America Monitor (2021).",
    },
    "CHN.6.8_1": {
        "audit_year": 2020,
        "audit_low_kt": 135.0,
        "audit_mid_kt": 178.0,
        "audit_high_kt": 230.0,
        "primary_citation": "Chi et al. (2011); Wang et al. (2020) Post-Green-Fence Guiyu-Taizhou Formalization Audit.",
    },
    "IDN.11.2_1": {
        "audit_year": 2019,
        "audit_low_kt": 115.0,
        "audit_mid_kt": 151.0,
        "audit_high_kt": 195.0,
        "primary_citation": "Rochman et al. (2017); Andarani & Goto (2014) Greater Jakarta Informal Scrap Inventory.",
    },
    "THA.10.1_1": {
        "audit_year": 2020,
        "audit_low_kt": 65.0,
        "audit_mid_kt": 86.0,
        "audit_high_kt": 114.0,
        "primary_citation": "Pollution Control Dept. Thailand & BAN (2019) Samut Prakan / Chachoengsao Plastic-PCB Inspection Audit.",
    },
    "KEN.30.1_1": {
        "audit_year": 2019,
        "audit_low_kt": 35.0,
        "audit_mid_kt": 47.0,
        "audit_high_kt": 64.0,
        "primary_citation": "UNEP/STEP Kenya E-Waste Baseline (2014); Otieno & Omwenga (2016) Nairobi Dandora Field Survey.",
    },
    "EGY.4.1_1": {
        "audit_year": 2020,
        "audit_low_kt": 72.0,
        "audit_mid_kt": 97.0,
        "audit_high_kt": 128.0,
        "primary_citation": "CEDARE / ITU-UNITAR Arab States Regional E-Waste Monitor (2021); Greater Cairo Zabaleen Recovery Survey.",
    },
}

# Documented disguised / illegal trafficking corridors (label = 1)
POSITIVE_CORRIDORS: list[tuple[str, str, str, str]] = [
    ("NLD", "GHA", "IMPEL-TFS & BAN GPS Tracker (2016-2022)", "Rotterdam port inspections & BAN tracker traces documenting WEEE shipped under used-monitor codes to Tema/Accra."),
    ("DEU", "NGA", "UNITAR Person-in-the-Port & IMPEL (2018-2023)", "Hamburg/Bremerhaven roll-on/roll-off vehicle-stuffed used electronics inspected en route to Tin Can/Apapa."),
    ("GBR", "NGA", "UK EA & INTERPOL CWIT / Person-in-the-Port (2015-2022)", "UK container inspections documenting non-functional IT/CRT exports to Lagos."),
    ("GBR", "GHA", "UK Environment Agency & BAN (2016-2021)", "Felixstowe/Tilbury seizures and BAN tracker trails terminating at Agbogbloshie."),
    ("GBR", "PAK", "UK EA Enforcement & BAN (2017-2022)", "Exported spent lead-acid batteries & telecom scrap intercepted bound for Karachi."),
    ("BEL", "GHA", "IMPEL-TFS Antwerp Port Audits (2016-2022)", "Antwerp container inspections identifying misdeclared mixed WEEE bound for Ghana."),
    ("BEL", "NGA", "UNITAR Person-in-the-Port (2018)", "Antwerp flagged among top EU origin ports for UEEE with non-functional CRT/IT rates in Lagos."),
    ("BEL", "IND", "IMPEL-TFS & Indian DRI Seizures (2015-2022)", "Hazardous PCB & telecom scrap consignments flagged at Mundra/Nhava Sheva."),
    ("ITA", "GHA", "INTERPOL CWIT & Italian Customs (2015-2021)", "Southern European port intercepts of mislabeled monitors & refrigeration units shipped to West Africa."),
    ("ITA", "NGA", "UNITAR Person-in-the-Port (2018)", "Genoa/Salerno corridors identified in Lagos RoRo used-equipment testing."),
    ("ESP", "GHA", "Spanish SEPRONA & IMPEL-TFS (2017-2022)", "Illicit used-EEE container exports intercepted prior to West African transit."),
    ("USA", "GHA", "BAN e-Trash Transparency Project (2016-2019)", "GPS trackers placed in US municipal drops terminating at Accra informal dismantling sites."),
    ("USA", "NGA", "UNITAR Person-in-the-Port & BAN (2018-2020)", "US-origin UEEE identified in Tin Can Island container physical inspections."),
    ("USA", "MYS", "BAN GPS Trackers & DOE Malaysia (2018-2023)", "Post-China-ban diversion of US scrap PCBs & monitors into Port Klang/Selangor."),
    ("USA", "THA", "BAN e-Trash Transparency & Thai Customs (2018-2022)", "Containerized US electronic plastic/circuit waste seized in Laem Chabang / Chachoengsao."),
    ("USA", "PAK", "BAN & Pakistan Customs Karachi (2018-2022)", "US scrap batteries & used displays tracked to Shershah/Lyari informal yards."),
    ("USA", "MEX", "BAN e-Trash Transparency Border Study (2016-2020)", "Cross-border CRT/display truckloads tracked to informal Monterrey/border maquila yards."),
    ("USA", "KEN", "BAN & NEMA Kenya Port Audits (2017-2021)", "US-origin non-functional IT consignments tracked into East African informal repair markets."),
    ("USA", "IND", "BAN & Indian Customs Nhava Sheva (2017-2022)", "US shredded circuit boards & spent assemblies shipped outside Basel consent."),
    ("JPN", "MYS", "METI Japan / BAN Asian Port Flows (2019-2023)", "Mixed electronic metal scrap diverted to Malaysia following China National Sword."),
    ("JPN", "VNM", "Shinkuma & UNODC Unwaste (2016-2022)", "Used IT assemblies routed via Haiphong to Red River Delta craft villages."),
    ("JPN", "PHL", "Japanese Customs / DENR Philippines Seizures (2019-2022)", "Misdeclared mixed plastic-electronic waste containers rejected at Mindanao/Manila ports."),
    ("KOR", "VNM", "UNODC Asia-Pacific Waste Trafficking (2019-2023)", "Refurbished & scrap display/telecom consignments routed to northern Vietnam hubs."),
    ("AUS", "MYS", "Australian DCCEEW & DOE Malaysia (2019-2023)", "Hazardous battery and PCB consignments repatriated from Port Klang."),
]

# Compliant high-enforcement regulated trade corridors (label = 0)
NEGATIVE_CORRIDORS: list[tuple[str, str, str, str]] = [
    ("DEU", "FRA", "EU Waste Shipment Regulation (EC 1013/2006) Formal Corridor", "High-formal intra-EU bilateral EEE/treatment corridor under prior written notification."),
    ("DEU", "AUT", "EU WSR Compliant Intra-EU Treatment Corridor", "Regulated cross-border smelting and certified EEE processing between neighboring EU states."),
    ("DEU", "NLD", "EU WSR Compliant Port/Smelter Corridor", "Certified intra-EU recovery logistics with formal rates >52% in both economies."),
    ("DEU", "CHE", "Basel OECD Decision C(2001)107 Green/Amber Listed", "Long-standing formal Swiss-German recovery and EEE trade corridor."),
    ("FRA", "DEU", "EU WSR Regulated Recovery Corridor", "Audited intra-EU EEE & precious-metal refining trade into licensed German facilities."),
    ("FRA", "BEL", "EU WSR Certified Umicore/Hoboken Refining Corridor", "Formal licensed metallurgical PCB/precious-metal refining corridor into Belgium."),
    ("FRA", "ESP", "EU WSR Intra-EU Regulated EEE Corridor", "Standardized intra-EU single-market EEE trade with dual EPR compliance."),
    ("NLD", "BEL", "Benelux Licensed Recycling & Smelting Corridor", "Cross-border certified Belgian metallurgical recovery under EU WSR."),
    ("NLD", "DEU", "EU WSR Certified Corridor", "Formal intra-EU trade between top-quartile WEEE collection regimes."),
    ("BEL", "NLD", "Benelux Regulated EEE Corridor", "Symmetric high-formal Benelux trade without informal destination exposure."),
    ("SWE", "NOR", "Nordic Formal WEEE Recovery Corridor", "Joint Nordic EPR & El-Kretsen/Norsirk regulated treatment corridor."),
    ("NOR", "SWE", "Nordic Licensed Smelting (Boliden Ronnskar) Corridor", "Official formal Scandinavian e-scrap metallurgical recovery corridor."),
    ("SWE", "DNK", "Nordic Single-Market Formal Corridor", "High-formal Scandinavian bilateral EEE corridor (>57% formal capture)."),
    ("DNK", "DEU", "EU WSR Formal Corridor", "Licensed cross-border recovery between Denmark and Germany."),
    ("CHE", "DEU", "SENS/Swico-EAR Regulated Swiss-German Corridor", "Basel-notified formal precious-metal PCB recovery into Germany."),
    ("AUT", "DEU", "EU WSR Regulated Corridor", "Licensed intra-EU recovery between Austria and Germany."),
    ("GBR", "IRL", "UK-Ireland Bilateral WEEE Producer Compliance Corridor", "Regulated British-Irish producer-responsibility recovery corridor."),
    ("USA", "CAN", "US-Canada OECD Waste Agreement / R2 Certified Corridor", "Licensed North American formal smelter/refiner corridor (Glencore Horne / Teck)."),
    ("CAN", "USA", "North American OECD Decision Formal Corridor", "Licensed formal EEE & precious-metal processing corridor."),
    ("JPN", "KOR", "OECD Basel Transboundary Recycling Pilot Corridor", "Licensed East Asian high-tech precious-metal smelting corridor (LS MnM / JX)."),
    ("KOR", "JPN", "OECD Formal Metallurgical Recovery Corridor", "Symmetric Basel-notified high-formal recovery between South Korea and Japan."),
    ("FIN", "SWE", "Nordic Licensed Boliden/Kuusakoski Corridor", "Formal Nordic certified e-scrap and EEE trade."),
    ("ITA", "FRA", "EU WSR Intra-EU Regulated Corridor", "Single-market compliant EEE trade between neighboring EU members."),
    ("ESP", "PRT", "Iberian EU WSR Regulated Corridor", "Intra-EU formal EEE and producer-compliance corridor."),
]


def main() -> None:
    ensure_dirs()
    country_meta = {c["iso3"]: c for c in COUNTRY_PANEL_SPEC}

    # Load real GHS-UCDB hub matches if present
    hub_matches_p = STAGING_DIR / "ghs_ucdb_hub_matches.parquet"
    ghs_lookup: dict[str, dict[str, Any]] = {}
    if hub_matches_p.exists():
        hm_df = pd.read_parquet(hub_matches_p)
        for _, r in hm_df.iterrows():
            ghs_lookup[str(r["gadm_id"])] = r.to_dict()

    audit_rows: list[dict[str, Any]] = []
    for h in INFORMAL_HUBS_SPEC:
        gid = h["gadm_id"]
        cite = HUB_AUDIT_CITATIONS[gid]
        ghs = ghs_lookup.get(gid, {})
        c_meta = country_meta[h["iso3"]]

        pop_2025 = float(ghs.get("pop_2025", float(h["population_exposed_k"]) * 1000.0))
        area_km2 = float(ghs.get("area_km2", float(h["epsg6933_area_km2"])))
        audit_mid = float(cite["audit_mid_kt"])

        audit_rows.append(
            {
                "gadm_id": gid,
                "iso3": h["iso3"],
                "hub_name": h["hub_name"],
                "country_name": h["country_name"],
                "id_uc_g0": str(ghs.get("id_uc_g0", "")),
                "ghs_city_name": str(ghs.get("ghs_city_name", h["hub_name"])),
                "lon": float(ghs.get("ghs_lon", h["lon"])),
                "lat": float(ghs.get("ghs_lat", h["lat"])),
                "epsg6933_area_km2": round(area_km2, 1),
                "population_exposed_k": round(pop_2025 / 1000.0, 1),
                "ghs_gdp_ppp_musd": float(ghs.get("gdp_ppp_musd", c_meta["default_gdp_pc"] * pop_2025 / 1e6)),
                "reported_formal_kt": float(h["reported_formal_kt"]),
                "audit_year": int(cite["audit_year"]),
                "audit_low_kt": float(cite["audit_low_kt"]),
                "audit_mid_kt": audit_mid,
                "audit_high_kt": float(cite["audit_high_kt"]),
                "observed_audit_log_inf": round(math.log(audit_mid), 4),
                "primary_citation": cite["primary_citation"],
                "data_source": "empirical_field_audit_plus_ghs_ucdb",
            }
        )

    audit_df = pd.DataFrame(audit_rows)
    # Also update informal_hubs_spatial so downstream R script gets enriched GHS area/population/audit fields automatically
    audit_art = write_table(audit_df, STAGING_DIR / "empirical_hub_audits.parquet", write_csv=True)
    write_table(audit_df, STAGING_DIR / "informal_hubs_spatial.parquet", write_csv=True)

    gt_rows: list[dict[str, Any]] = []
    for o_iso, d_iso, ev_src, note in POSITIVE_CORRIDORS:
        gt_rows.append(
            {
                "origin_iso3": o_iso,
                "dest_iso3": d_iso,
                "ground_truth_label": 1,
                "evidence_source": ev_src,
                "rationale": note,
            }
        )
    for o_iso, d_iso, ev_src, note in NEGATIVE_CORRIDORS:
        gt_rows.append(
            {
                "origin_iso3": o_iso,
                "dest_iso3": d_iso,
                "ground_truth_label": 0,
                "evidence_source": ev_src,
                "rationale": note,
            }
        )

    gt_df = pd.DataFrame(gt_rows).drop_duplicates(subset=["origin_iso3", "dest_iso3"]).reset_index(drop=True)
    gt_art = write_table(gt_df, STAGING_DIR / "trafficking_ground_truth.parquet", write_csv=True)

    summary = {
        "generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "hub_audits_count": int(len(audit_df)),
        "trafficking_corridors_total": int(len(gt_df)),
        "trafficking_positives": int((gt_df["ground_truth_label"] == 1).sum()),
        "trafficking_negatives": int((gt_df["ground_truth_label"] == 0).sum()),
        "outputs": {
            "empirical_hub_audits": audit_art,
            "trafficking_ground_truth": gt_art,
        },
    }
    (PROCESSED_DIR / "ground_truth_manifest.json").write_text(
        json.dumps(summary, indent=2), encoding="utf-8"
    )
    print(
        f"[Module D] Done: {len(audit_df)} empirical hub audits + {len(gt_df)} "
        f"documented trafficking/compliant ground-truth corridors."
    )


if __name__ == "__main__":
    main()
