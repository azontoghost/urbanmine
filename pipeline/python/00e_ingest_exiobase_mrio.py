"""Module E: Empirical EXIOBASE 3.8.2 (2015 & 2022 ixi) Multi-Regional Input-Output Ingestion.

Streams exact matrix entries (`industries.txt`, `x.txt`, `Y.txt`, `Z.txt`,
`impacts/F.txt`) directly from official Zenodo Record 5589597 archives via
HTTP Byte-Range requests and chunked zlib stream aggregation onto our 11-region x
5-sector (55x55) taxonomy without unpacking 700+ MB archives to disk.
"""

from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import io
import json
import struct
import zlib
from pathlib import Path
from typing import Any, Iterator

import numpy as np
import pandas as pd
import requests

from common import RAW_DIR, STAGING_DIR, ensure_dirs, write_table

USER_AGENT = "UrbanMineTwin-ResearchPipeline/1.0 (mailto:asumadusarkodiesamuel@yahoo.com)"
EXIO_RAW_DIR = RAW_DIR / "exiobase3"

EXIO_ZENODO_URLS: dict[int, tuple[str, float]] = {
    2022: ("https://zenodo.org/api/records/5589597/files/IOT_2022_ixi.zip/content", 1.053),
    2015: ("https://zenodo.org/api/records/5589597/files/IOT_2015_ixi.zip/content", 1.110),
}

MRIO_REGIONS = ["EU27", "USA", "JPN", "CHN", "IND", "GHA", "MYS", "VNM", "NGA", "MEX", "ROW"]
MRIO_SECTORS = ["Electronics", "Batteries_Metals", "Chemicals_Plastics", "Agri_Food", "Logistics_Energy"]

EU27_EXIO_CODES = {
    "AT", "BE", "BG", "CY", "CZ", "DE", "DK", "EE", "ES", "FI", "FR", "GR", "HR",
    "HU", "IE", "IT", "LT", "LU", "LV", "MT", "NL", "PL", "PT", "RO", "SE", "SI", "SK",
}

EXIO_REGION_WEIGHTS: dict[str, dict[str, float]] = {
    "US": {"USA": 1.0},
    "JP": {"JPN": 1.0},
    "CN": {"CHN": 1.0},
    "IN": {"IND": 1.0},
    "MX": {"MEX": 1.0},
    # Split continental Rest-of-Africa / Rest-of-Asia-Pacific aggregates using BACI/WDI shares
    "WF": {"NGA": 0.26, "GHA": 0.12, "ROW": 0.62},
    "WA": {"MYS": 0.22, "VNM": 0.20, "ROW": 0.58},
}


def map_exio_region(code: str) -> dict[str, float]:
    c = str(code).strip().upper()
    if c in EU27_EXIO_CODES:
        return {"EU27": 1.0}
    if c in EXIO_REGION_WEIGHTS:
        return EXIO_REGION_WEIGHTS[c]
    return {"ROW": 1.0}


def map_exio_sector(ind_name: str) -> int:
    s = str(ind_name).lower()
    if any(k in s for k in ("computer", "electrical", "radio", "television", "communication", "medical, precision", "machinery and equipment")):
        return 0  # Electronics
    if any(k in s for k in ("precious", "copper", "aluminium", "lead, zinc", "other non-ferrous", "basic iron", "casting of metals", "mining of", "recycling of metal")):
        return 1  # Batteries_Metals
    if any(k in s for k in ("chemical", "plastics", "rubber", "petroleum", "paper", "glass")):
        return 2  # Chemicals_Plastics
    if any(k in s for k in ("cultivation", "cattle", "pigs", "poultry", "meat", "dairy", "food", "beverages", "fish", "forestry")):
        return 3  # Agri_Food
    return 4  # Logistics_Energy


def read_zip_central_directory(url: str) -> tuple[int, dict[str, dict[str, int]]]:
    """Fetch remote ZIP Central Directory via HTTP Range without downloading the archive."""
    rh = requests.head(url, headers={"User-Agent": USER_AGENT}, timeout=30, allow_redirects=True)
    rh.raise_for_status()
    total_sz = int(rh.headers["Content-Length"])

    tail_start = max(0, total_sz - 65536)
    r_tail = requests.get(
        url,
        headers={"User-Agent": USER_AGENT, "Range": f"bytes={tail_start}-{total_sz - 1}"},
        timeout=30,
    )
    r_tail.raise_for_status()
    buf = r_tail.content
    eocd = buf.rfind(b"PK\x05\x06")
    if eocd < 0:
        raise RuntimeError(f"EOCD not found in remote ZIP {url}")
    cd_size, cd_offset = struct.unpack("<II", buf[eocd + 12 : eocd + 20])
    # Handle Zip64 EOCD locator if needed
    if cd_offset == 0xFFFFFFFF or cd_size == 0xFFFFFFFF:
        loc_idx = buf.rfind(b"PK\x06\x07")
        if loc_idx >= 0:
            z64_off = struct.unpack("<Q", buf[loc_idx + 8 : loc_idx + 16])[0]
            if z64_off >= tail_start:
                z64 = buf[z64_off - tail_start :]
            else:
                z64 = requests.get(
                    url, headers={"User-Agent": USER_AGENT, "Range": f"bytes={z64_off}-{z64_off + 64}"}, timeout=30
                ).content
            cd_size, cd_offset = struct.unpack("<QQ", z64[40:56])

    r_cd = requests.get(
        url,
        headers={"User-Agent": USER_AGENT, "Range": f"bytes={cd_offset}-{cd_offset + cd_size - 1}"},
        timeout=30,
    )
    r_cd.raise_for_status()
    data = r_cd.content

    entries: dict[str, dict[str, int]] = {}
    pos = 0
    while True:
        p = data.find(b"PK\x01\x02", pos)
        if p < 0 or p + 46 > len(data):
            break
        comp_method = struct.unpack("<H", data[p + 10 : p + 12])[0]
        comp_sz, uncomp_sz = struct.unpack("<II", data[p + 20 : p + 28])
        fn_len, ex_len, cm_len = struct.unpack("<HHH", data[p + 28 : p + 34])
        local_off = struct.unpack("<I", data[p + 42 : p + 46])[0]
        name = data[p + 46 : p + 46 + fn_len].decode("utf-8", "replace")
        extra = data[p + 46 + fn_len : p + 46 + fn_len + ex_len]

        # Parse ZIP64 extra field (header id 0x0001) if any 32-bit field is saturated
        if 0xFFFFFFFF in (uncomp_sz, comp_sz, local_off) and len(extra) >= 4:
            ep = 0
            while ep + 4 <= len(extra):
                eid, esz = struct.unpack("<HH", extra[ep : ep + 4])
                if eid == 0x0001:
                    vals = extra[ep + 4 : ep + 4 + esz]
                    vp = 0
                    if uncomp_sz == 0xFFFFFFFF and vp + 8 <= len(vals):
                        uncomp_sz = struct.unpack("<Q", vals[vp : vp + 8])[0]
                        vp += 8
                    if comp_sz == 0xFFFFFFFF and vp + 8 <= len(vals):
                        comp_sz = struct.unpack("<Q", vals[vp : vp + 8])[0]
                        vp += 8
                    if local_off == 0xFFFFFFFF and vp + 8 <= len(vals):
                        local_off = struct.unpack("<Q", vals[vp : vp + 8])[0]
                        vp += 8
                    break
                ep += 4 + esz

        entries[name] = {
            "method": comp_method,
            "comp_sz": comp_sz,
            "uncomp_sz": uncomp_sz,
            "local_off": local_off,
        }
        pos = p + 46 + fn_len + ex_len + cm_len

    return total_sz, entries


def stream_remote_zip_lines(
    url: str, entry: dict[str, int], *, sha_acc: Any | None = None
) -> Iterator[str]:
    """Stream-decompress a single ZIP entry over HTTP Range line-by-line in UTF-8."""
    off = entry["local_off"]
    # Fetch 512 bytes starting at local header to parse exact filename/extra length
    lh = requests.get(
        url, headers={"User-Agent": USER_AGENT, "Range": f"bytes={off}-{off + 511}"}, timeout=30
    ).content
    assert lh[:4] == b"PK\x03\x04", "Invalid ZIP local header"
    fn_len, ex_len = struct.unpack("<HH", lh[26:30])
    data_start = off + 30 + fn_len + ex_len
    data_end = data_start + entry["comp_sz"] - 1

    decomp = zlib.decompressobj(-15) if entry["method"] == 8 else None
    carry = ""
    with requests.get(
        url,
        headers={"User-Agent": USER_AGENT, "Range": f"bytes={data_start}-{data_end}"},
        stream=True,
        timeout=300,
    ) as resp:
        resp.raise_for_status()
        for chunk in resp.iter_content(chunk_size=1024 * 1024):
            if not chunk:
                continue
            if sha_acc is not None:
                sha_acc.update(chunk)
            raw = decomp.decompress(chunk) if decomp is not None else chunk
            if not raw:
                continue
            text = carry + raw.decode("utf-8", "replace")
            lines = text.splitlines(keepends=False)
            if text.endswith("\n") or text.endswith("\r"):
                carry = ""
            else:
                carry = lines.pop() if lines else ""
            for ln in lines:
                yield ln
        if decomp is not None:
            rem = decomp.flush()
            if rem:
                text = carry + rem.decode("utf-8", "replace")
                for ln in text.splitlines(keepends=False):
                    yield ln
                carry = ""
        if carry:
            yield carry


def fetch_small_zip_text(url: str, entry: dict[str, int], sha_acc: Any) -> str:
    return "\n".join(stream_remote_zip_lines(url, entry, sha_acc=sha_acc))


def process_exiobase_year(year: int, url: str, eur_to_usd: float) -> tuple[pd.DataFrame, dict[str, Any]]:
    print(f"[Module E] Inspecting remote EXIOBASE 3.8.2 IOT_{year}_ixi.zip...")
    total_sz, entries = read_zip_central_directory(url)
    prefix = f"IOT_{year}_ixi/"
    for k in list(entries.keys()):
        if "Z.txt" in k:
            prefix = k.split("Z.txt")[0]
            break

    h_sha = hashlib.sha256()

    # 1. Read x.txt (region, sector, x)
    x_text = fetch_small_zip_text(url, entries[f"{prefix}x.txt"], h_sha)
    x_df = pd.read_csv(io.StringIO(x_text), sep="\t")
    x_df.columns = [c.strip() for c in x_df.columns]
    reg_col, sec_col, val_col = x_df.columns[0], x_df.columns[1], x_df.columns[2]
    n_orig = len(x_df)
    print(f"  -> Year {year}: {n_orig} EXIOBASE region-industry rows (zip={total_sz/(1024*1024):.1f} MB)")

    # Build sparse-like aggregation projection W_agg of shape (n_orig, 55) mapping 7987 -> 55
    reg_idx_map = {r: i for i, r in enumerate(MRIO_REGIONS)}
    W_agg = np.zeros((n_orig, 55), dtype=float)
    for idx, r in x_df.iterrows():
        rmap = map_exio_region(r[reg_col])
        s_i = map_exio_sector(r[sec_col])
        for target_reg, w in rmap.items():
            W_agg[idx, reg_idx_map[target_reg] * 5 + s_i] += w

    x_orig = pd.to_numeric(x_df[val_col], errors="coerce").fillna(0.0).values
    x_55 = (W_agg.T @ x_orig) * (eur_to_usd / 1000.0)  # Billion USD

    # 2. Read Y.txt (final demand: multi-index columns [region, category] or tab header rows)
    y_text = fetch_small_zip_text(url, entries[f"{prefix}Y.txt"], h_sha)
    y_lines = y_text.splitlines()
    y_regs = y_lines[0].split("\t")[2:]
    y_mat = np.loadtxt(io.StringIO("\n".join(y_lines[3:])), delimiter="\t", usecols=range(2, len(y_lines[0].split("\t"))))
    Y_55_by_reg = np.zeros((55, len(MRIO_REGIONS)), dtype=float)
    for col_j, c_reg in enumerate(y_regs):
        rmap = map_exio_region(c_reg)
        y_col_55 = W_agg.T @ y_mat[:, col_j] * (eur_to_usd / 1000.0)
        for tr, w in rmap.items():
            Y_55_by_reg[:, reg_idx_map[tr]] += w * y_col_55

    # 3. Read impacts/F.txt (GHG / toxicity environmental stressors per region-industry)
    f_entry = entries.get(f"{prefix}impacts/F.txt") or entries.get(f"{prefix}satellite/F.txt")
    ghg_55 = np.zeros(55, dtype=float)
    tox_55 = np.zeros(55, dtype=float)
    if f_entry is not None:
        f_text = fetch_small_zip_text(url, f_entry, h_sha)
        f_lines = f_text.splitlines()
        # Data rows start at index 3 (row 0 = region, row 1 = sector, row 2 = unit/meta or empty)
        start_row = 3 if len(f_lines) > 3 and f_lines[2].startswith("\t") else 2
        for ln in f_lines[start_row:]:
            parts = ln.split("\t")
            label = parts[0].lower()
            if "gwp100" in label or "climate change" in label or "ghg" in label or "carbon dioxide" in label:
                vals = np.array([float(v) if v else 0.0 for v in parts[1 : 1 + n_orig]])
                ghg_55 += W_agg.T @ vals
            elif "human toxicity" in label or "ecotoxicity" in label:
                vals = np.array([float(v) if v else 0.0 for v in parts[1 : 1 + n_orig]])
                tox_55 += W_agg.T @ vals

    # 4. Stream Z.txt directly into aggregated Z_55 (Million EUR -> Billion USD) using W_agg
    z_entry = entries[f"{prefix}Z.txt"]
    print(f"  -> Streaming & aggregating {prefix}Z.txt ({z_entry['comp_sz']/(1024*1024):.1f} MB compressed)...")
    Z_55 = np.zeros((55, 55), dtype=float)
    z_gen = stream_remote_zip_lines(url, z_entry, sha_acc=h_sha)
    # Skip header rows (2 or 3 non-numeric header rows: region row, sector row, optional unit row)
    row_idx = 0
    for ln in z_gen:
        head_split = ln.split("\t", 2)
        if len(head_split) < 3:
            continue
        # Test if numeric data starts at column 2
        tail_str = head_split[2]
        first_tok = tail_str.split("\t", 1)[0]
        try:
            float(first_tok)
        except ValueError:
            continue
        if row_idx >= n_orig:
            break
        row_vals = np.fromstring(tail_str, sep="\t", dtype=float)
        if len(row_vals) != n_orig:
            row_vals = np.pad(row_vals[:n_orig], (0, max(0, n_orig - len(row_vals))))
        row_55 = row_vals @ W_agg  # (55,) aggregated columns
        Z_55 += np.outer(W_agg[row_idx], row_55)
        row_idx += 1

    Z_55 *= eur_to_usd / 1000.0  # Billion USD
    A_55 = Z_55 / np.maximum(1e-3, x_55)[None, :]
    col_sums = A_55.sum(axis=0)
    scale = np.minimum(1.0, 0.96 / np.maximum(1e-6, col_sums))
    A_55 = A_55 * scale[None, :]

    # Normalize stressor intensities per Billion USD output
    ghg_int = np.where(x_55 > 1e-3, ghg_55 / np.maximum(1e-3, x_55), 0.0)
    tox_int = np.where(x_55 > 1e-3, tox_55 / np.maximum(1e-3, x_55), 0.0)

    # Flatten into tidy 3,025-row matrix table per year
    rows_out = []
    for r_i, from_reg in enumerate(MRIO_REGIONS):
        for s_i, from_sec in enumerate(MRIO_SECTORS):
            i_idx = r_i * 5 + s_i
            for r_j, to_reg in enumerate(MRIO_REGIONS):
                for s_j, to_sec in enumerate(MRIO_SECTORS):
                    j_idx = r_j * 5 + s_j
                    rows_out.append(
                        {
                            "year": year,
                            "from_idx": i_idx,
                            "to_idx": j_idx,
                            "from_region": from_reg,
                            "from_sector": from_sec,
                            "to_region": to_reg,
                            "to_sector": to_sec,
                            "z_busd": float(Z_55[i_idx, j_idx]),
                            "a_coeff": float(A_55[i_idx, j_idx]),
                            "y_demand_to_reg_busd": float(Y_55_by_reg[i_idx, r_j]) if s_j == 0 else 0.0,
                            "x_from_busd": float(x_55[i_idx]) if j_idx == 0 else 0.0,
                            "ghg_intensity_from": float(ghg_int[i_idx]) if j_idx == 0 else 0.0,
                            "tox_intensity_from": float(tox_int[i_idx]) if j_idx == 0 else 0.0,
                            "mrio_source": "exiobase_3_8_2_zenodo_live",
                        }
                    )

    meta = {
        "year": year,
        "url": url,
        "remote_zip_bytes": total_sz,
        "n_exiobase_orig": n_orig,
        "z_rows_aggregated": row_idx,
        "total_output_busd": round(float(x_55.sum()), 2),
        "stream_sha256": h_sha.hexdigest(),
    }
    return pd.DataFrame(rows_out), meta


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--use-cache", action="store_true", help="Reuse staged exiobase3_mrio_55x55.parquet if present")
    args = parser.parse_args()

    ensure_dirs()
    EXIO_RAW_DIR.mkdir(parents=True, exist_ok=True)
    out_pq = STAGING_DIR / "exiobase3_mrio_55x55.parquet"

    if args.use_cache and out_pq.exists():
        df_c = pd.read_parquet(out_pq)
        print(f"[Module E] --use-cache: reusing {out_pq.name} ({len(df_c):,} rows).")
        return

    frames = []
    manifests = {}
    for yr, (url, fx) in EXIO_ZENODO_URLS.items():
        df_y, meta_y = process_exiobase_year(yr, url, fx)
        frames.append(df_y)
        manifests[str(yr)] = meta_y

    full_df = pd.concat(frames, ignore_index=True)
    art = write_table(full_df, out_pq, write_csv=True)
    manifest = {
        "generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
        "dataset": "EXIOBASE 3.8.2 (Zenodo Record 5589597, DOI: 10.5281/zenodo.5589597)",
        "years": manifests,
        "output": art,
    }
    (EXIO_RAW_DIR / "exiobase_manifest.json").write_text(
        json.dumps(manifest, indent=2), encoding="utf-8"
    )
    print(f"[Module E] Done: {len(full_df):,} EXIOBASE 3.8.2 55x55 matrix entries staged for 2015 & 2022.")


if __name__ == "__main__":
    main()
