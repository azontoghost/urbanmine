"""Complete 54-category UNITAR UNU-KEYS taxonomy with Weibull lifespan parameters
(beta_i, eta_i), HS-2022 crosswalks, EU-6 classifications, and ProSUM elemental
critical-mineral (kg/t) and hazardous substance (kg/t) concentrations.
"""

from __future__ import annotations

from typing import Any

# Base EU-6 elemental archetypes (kg/tonne of e-waste) refined per individual UNU-KEY
_EU6_DEFAULTS: dict[str, dict[str, float]] = {
    "Temperature Exchange": {"Au": 0.006, "Pd": 0.002, "Co": 0.4, "Li": 0.1, "Nd": 1.8, "Cu": 42.0, "BFR": 9.6, "Pb": 3.1, "Hg": 0.012, "Cd": 0.19},
    "Screens & Monitors": {"Au": 0.055, "Pd": 0.018, "Co": 1.2, "Li": 0.2, "Nd": 1.1, "Cu": 64.0, "BFR": 24.8, "Pb": 8.4, "Hg": 0.062, "Cd": 0.28},
    "Lamps": {"Au": 0.004, "Pd": 0.001, "Co": 0.2, "Li": 0.05, "Nd": 0.6, "Cu": 18.0, "BFR": 3.4, "Pb": 4.2, "Hg": 0.420, "Cd": 0.14},
    "Large Equipment": {"Au": 0.009, "Pd": 0.003, "Co": 0.5, "Li": 0.15, "Nd": 1.4, "Cu": 36.0, "BFR": 6.8, "Pb": 3.6, "Hg": 0.004, "Cd": 0.24},
    "Small Equipment": {"Au": 0.034, "Pd": 0.010, "Co": 6.2, "Li": 2.9, "Nd": 2.3, "Cu": 84.0, "BFR": 17.5, "Pb": 5.2, "Hg": 0.008, "Cd": 0.46},
    "Small IT & Telecom": {"Au": 0.210, "Pd": 0.075, "Co": 24.5, "Li": 9.6, "Nd": 2.8, "Cu": 122.0, "BFR": 14.8, "Pb": 5.6, "Hg": 0.012, "Cd": 0.38},
}


def _k(
    unu_key: str,
    hs6: str,
    eu6_cat: str,
    name: str,
    beta: float,
    eta: float,
    weight: float,
    base_kt: float,
    growth: float,
    **overrides: float,
) -> dict[str, Any]:
    comp = dict(_EU6_DEFAULTS[eu6_cat])
    comp.update(overrides)
    return {
        "unu_key": unu_key,
        "hs6": hs6,
        "eu6_cat": eu6_cat,
        "name": name,
        "beta": beta,
        "eta": eta,
        "avg_unit_weight_kg": weight,
        "base_inflow_kt": base_kt,
        "annual_growth_rate": growth,
        **comp,
    }


# Exact 54 UNITAR UNU-KEYS (0001 - 0602)
UNU_KEYS_54: list[dict[str, Any]] = [
    # 00xx: Central Heating & Large Infrastructure (Large Equipment)
    _k("0001", "840310", "Large Equipment", "Central Heating (Household Boilers)", 2.65, 16.8, 38.0, 290.0, 0.018),
    _k("0002", "854143", "Large Equipment", "Photovoltaic Panels", 3.15, 24.5, 21.5, 940.0, 0.115, Au=0.002, Pd=0.001, Co=0.1, Li=0.0, Nd=0.3, Cu=14.0, BFR=1.2, Pb=5.9, Hg=0.001, Cd=0.65),
    # 01xx: Large Household & Temperature Exchange
    _k("0101", "841850", "Large Equipment", "Professional Heating & Ventilation", 2.50, 15.2, 62.0, 210.0, 0.021),
    _k("0102", "842211", "Large Equipment", "Dishwashers", 2.40, 11.8, 43.5, 420.0, 0.020),
    _k("0103", "851660", "Large Equipment", "Kitchen Ovens & Cookers", 2.35, 13.4, 46.0, 480.0, 0.019),
    _k("0104", "845011", "Large Equipment", "Washing Machines", 2.45, 11.4, 68.0, 760.0, 0.022),
    _k("0105", "845121", "Large Equipment", "Tumble Dryers", 2.35, 12.1, 41.0, 310.0, 0.024),
    _k("0106", "851610", "Large Equipment", "Household Heating & Water Heaters", 2.25, 12.6, 26.0, 360.0, 0.021),
    _k("0108", "841810", "Temperature Exchange", "Fridges & Cooling Appliances", 2.30, 13.2, 48.0, 1250.0, 0.022, Au=0.006, Pd=0.002, Co=0.4, Li=0.1, Nd=1.8, Cu=42.0, BFR=9.6, Pb=3.1, Hg=0.012, Cd=0.19),
    _k("0109", "841840", "Temperature Exchange", "Freezers", 2.40, 14.5, 45.0, 440.0, 0.018),
    _k("0111", "841510", "Temperature Exchange", "Air Conditioners & Heat Pumps", 2.20, 11.9, 34.0, 560.0, 0.044, Nd=2.8, Cu=68.0),
    _k("0112", "841869", "Temperature Exchange", "Other Cooling Equipment", 2.25, 12.4, 38.0, 200.0, 0.025),
    _k("0113", "841989", "Large Equipment", "Professional Heating & Catering", 2.30, 13.8, 55.0, 180.0, 0.019),
    _k("0114", "851650", "Small Equipment", "Microwaves", 2.05, 8.9, 14.5, 290.0, 0.016, Cu=52.0),
    # 02xx: Small Household Appliances
    _k("0201", "850980", "Small Equipment", "Other Small Household Appliances", 1.90, 6.2, 2.2, 340.0, 0.031),
    _k("0202", "851679", "Small Equipment", "Food Preparation Appliances", 1.95, 7.1, 2.4, 310.0, 0.028),
    _k("0203", "851671", "Small Equipment", "Coffee Machines & Hot Water", 2.00, 5.4, 3.1, 240.0, 0.032),
    _k("0204", "850811", "Small Equipment", "Vacuum Cleaners", 1.95, 6.4, 4.8, 390.0, 0.034, Co=8.4, Li=4.1, Nd=2.6, Cu=89.0, BFR=18.4, Pb=5.5, Hg=0.009, Cd=0.51),
    _k("0205", "851010", "Small Equipment", "Personal Care (Shavers, Hair Dryers)", 1.85, 4.9, 0.85, 175.0, 0.030, Co=6.8, Li=3.2),
    # 03xx: IT, Telecom & Screens
    _k("0301", "847190", "Small IT & Telecom", "Small IT Accessories (Keyboards, Mice)", 1.80, 4.5, 0.45, 190.0, 0.029, Au=0.09, Pd=0.03, Co=3.5, Li=1.4),
    _k("0302", "847141", "Small IT & Telecom", "Desktop PCs & Workstations", 2.15, 6.7, 8.4, 310.0, 0.015, Au=0.22, Pd=0.08, Co=2.1, Li=0.4, Nd=4.2, Cu=138.0),
    _k("0303", "847130", "Small IT & Telecom", "Laptops & Portable Computers", 2.10, 5.6, 1.75, 430.0, 0.042, Au=0.19, Pd=0.07, Co=24.0, Li=9.8, Nd=3.4, Cu=118.0, BFR=15.2, Pb=6.2, Hg=0.015, Cd=0.42),
    _k("0304", "844332", "Small IT & Telecom", "Printers, Scanners & Multifunction", 2.05, 6.3, 7.6, 260.0, 0.012, Au=0.06, Pd=0.02, Co=0.8, Li=0.1),
    _k("0305", "851762", "Small IT & Telecom", "Telecom Routers & Gateways", 2.00, 5.8, 0.95, 145.0, 0.046, Au=0.25, Pd=0.09, Cu=142.0),
    _k("0306", "851713", "Small IT & Telecom", "Mobile Phones & Smartphones", 1.85, 3.9, 0.18, 310.0, 0.048, Au=0.32, Pd=0.12, Co=38.0, Li=12.5, Nd=2.1, Cu=145.0, BFR=11.4, Pb=4.8, Hg=0.008, Cd=0.35),
    _k("0307", "847150", "Large Equipment", "Professional IT Servers & Storage", 2.35, 7.2, 24.0, 215.0, 0.058, Au=0.36, Pd=0.14, Co=4.8, Li=1.2, Nd=4.9, Cu=155.0),
    _k("0308", "852842", "Screens & Monitors", "CRT Monitors (Legacy)", 2.60, 9.8, 13.5, 45.0, -0.065, Pb=68.0, BFR=28.0),
    _k("0309", "852872", "Screens & Monitors", "Flat-Panel Monitors & LCD/OLED TVs", 2.45, 8.4, 9.6, 980.0, 0.029, Au=0.055, Pd=0.018, Co=1.2, Li=0.2, Nd=1.1, Cu=64.0, BFR=24.8, Pb=8.4, Hg=0.062, Cd=0.28),
    # 04xx: Consumer Electronics & Entertainment
    _k("0401", "851821", "Small Equipment", "Small Consumer Electronics & Audio", 1.95, 7.0, 1.4, 215.0, 0.027, Nd=3.8),
    _k("0402", "851830", "Small Equipment", "Portable Audio, Headphones & Wearables", 1.80, 4.6, 0.32, 125.0, 0.062, Co=18.5, Li=7.4, Nd=4.1),
    _k("0403", "851981", "Small Equipment", "Music Instruments & Amplifiers", 2.15, 9.4, 5.2, 95.0, 0.019),
    _k("0404", "852190", "Small Equipment", "Video Players, Set-Top Boxes & Recorders", 2.10, 7.6, 2.3, 145.0, -0.015),
    _k("0405", "851822", "Small Equipment", "Speakers & Hi-Fi Systems", 2.20, 10.2, 6.4, 155.0, 0.020, Nd=5.4),
    _k("0406", "900653", "Small Equipment", "Digital Cameras & Camcorders", 2.00, 6.9, 0.62, 68.0, -0.012, Co=14.0, Li=5.6),
    _k("0407", "852871", "Screens & Monitors", "CRT TVs (Legacy)", 2.65, 11.2, 22.0, 65.0, -0.075, Pb=74.0, BFR=26.5),
    _k("0408", "950450", "Small Equipment", "Gaming Consoles", 2.10, 6.8, 3.2, 115.0, 0.038, Au=0.14, Pd=0.04, Cu=112.0),
    # 05xx: Lighting Equipment (Lamps & Luminaires)
    _k("0501", "940542", "Small Equipment", "Small Household Luminaires", 2.05, 8.6, 1.6, 240.0, 0.025),
    _k("0502", "853922", "Lamps", "Compact Fluorescent Lamps (CFL)", 1.95, 4.8, 0.11, 52.0, -0.045, Hg=0.950),
    _k("0503", "853931", "Lamps", "Linear Fluorescent Tubes", 2.10, 6.2, 0.24, 78.0, -0.038, Hg=1.150),
    _k("0504", "853932", "Lamps", "High-Intensity Discharge Lamps", 2.15, 7.4, 0.45, 24.0, -0.022, Hg=0.820),
    _k("0505", "853952", "Lamps", "LED Lamps & Retrofit Bulbs", 2.05, 7.9, 0.14, 135.0, 0.095, Hg=0.002, Au=0.012, Cu=38.0),
    _k("0506", "940511", "Large Equipment", "Household & Commercial Luminaires", 2.25, 11.4, 4.2, 290.0, 0.026),
    _k("0507", "940549", "Large Equipment", "Professional Lighting Fixtures", 2.30, 12.1, 6.8, 175.0, 0.028),
    # 06xx: Tools, Leisure & Medical/Monitoring
    _k("0601", "846721", "Small Equipment", "Cordless Power Tools & Garden Drills", 2.00, 6.8, 2.7, 320.0, 0.041, Co=14.2, Li=6.8, Nd=3.6, Cu=102.0),
    _k("0602", "846729", "Large Equipment", "Large Workshop & Construction Tools", 2.35, 11.6, 18.5, 195.0, 0.023),
    # 07xx: Toys, Sports & Mobility
    _k("0701", "950300", "Small Equipment", "Electronic Toys & Drones", 1.75, 4.2, 0.85, 145.0, 0.042, Co=9.5, Li=4.5),
    _k("0702", "871160", "Large Equipment", "E-Bikes, E-Scooters & Micromobility", 2.20, 6.5, 19.5, 210.0, 0.125, Co=22.0, Li=16.5, Nd=5.2, Cu=94.0),
    _k("0703", "950691", "Large Equipment", "Fitness & Sports Electronics", 2.25, 9.8, 28.0, 110.0, 0.032),
    # 08xx: Medical Devices
    _k("0801", "901890", "Small Equipment", "Household Medical & Diagnostic Devices", 2.15, 7.2, 0.75, 72.0, 0.044, Au=0.08, Co=7.5, Li=3.6),
    _k("0802", "902214", "Large Equipment", "Hospital Imaging & Lab Equipment", 2.55, 12.8, 85.0, 135.0, 0.031, Au=0.18, Pd=0.06, Nd=4.5),
    # 09xx: Monitoring & Control Instruments
    _k("0901", "903289", "Small Equipment", "Smart Thermostats, Meters & Sensors", 2.20, 9.5, 0.65, 118.0, 0.052, Au=0.11, Co=4.2, Li=2.1),
    _k("0902", "903089", "Large Equipment", "Industrial Control & Automation Panels", 2.50, 13.5, 32.0, 165.0, 0.029, Au=0.15, Pd=0.05, Cu=110.0),
    # 10xx: Automatic Dispensers & EV Charging
    _k("1001", "847681", "Large Equipment", "Vending & Ticket Dispensers", 2.40, 11.9, 140.0, 82.0, 0.016),
    _k("1002", "850440", "Large Equipment", "EV Chargers & Grid Power Inverters", 2.45, 11.2, 26.0, 185.0, 0.145, Au=0.04, Nd=3.2, Cu=135.0, Co=2.5, Li=1.0),
]

assert len(UNU_KEYS_54) == 54, f"Expected 54 UNU-KEYS, got {len(UNU_KEYS_54)}"
