#!/usr/bin/env python3
"""Regenerate the bundled question manifest from source pools.

Sources: tools/questions.json (50) + hidden/pool-extra.json (82).
Outputs: app/src/main/assets/questions.json + questions.js (100).
0.10.85: only 100 default questions ship; the other 32 are not
provided. Selection is country round-robin (every country keeps
its first question before any country gets a second) with
farthest-point spread inside each country, so all 62 countries
and their province spread survive the cut.

0.10.61 hardening: a missing pool-extra.json used to be treated as
empty, silently dropping 82 of 132 questions on regeneration.
Now every guard failure aborts before anything is written:
both sources present, exact expected counts, unique ids, required
fields, coordinate ranges, https remote/descurl, non-empty author.
Writes are atomic (tmp + replace).

Usage:
  build_assets.py           regenerate questions manifest only
  build_assets.py --check   validate + verify assets match sources
  build_assets.py --icons   also regenerate launcher icons
"""
import hashlib
import json
import math
import os
import pathlib
import re
import sys

# 0.10.89 P1-13: root derives from this script's location (or
# PROJECT_ROOT), never a hard-coded personal HOME path, so a clean
# checkout rebuilds the same manifest anywhere.
root = pathlib.Path(os.environ.get(
    "PROJECT_ROOT",
    pathlib.Path(__file__).resolve().parents[1]))
KEEP = ["id", "country", "country_cn", "lat", "lon", "w", "h",
        "author", "license", "year", "remote", "descurl", "country_code"]
# 0.10.70 metadata schema v2 (gameplay plan H1): optional fields are
# kept and validated when a source pool carries them; absent fields
# stay absent (unknown), never fabricated. Every generated question
# is stamped schema_version=2 + review_status (default unreviewed).
META_KEEP = ["difficulty", "scene_type", "clue_tags", "clue_count",
             "quality_score", "review_status", "region_code",
             "is_featured"]
SCENE_TYPES = {"urban", "suburban", "rural", "highway", "coastal",
               "mountain", "industrial", "landmark"}
CLUE_TAGS = {"language", "road_marking", "license_plate", "signage",
             "architecture", "vegetation", "road_side",
             "traffic_side", "utility_pole"}
EXPECTED_BASE = 50
EXPECTED_EXTRA = 82
SHIP_LIMIT = 100  # 0.10.85 default pool cap, rest not provided


def load_pool():
    base_path = root / "tools/questions.json"
    extra_path = root / "hidden/pool-extra.json"
    if not extra_path.exists():
        sys.exit(f"FATAL: {extra_path} missing -- refusing to drop "
                 f"{EXPECTED_EXTRA} questions")
    base = json.loads(base_path.read_text())
    extra = json.loads(extra_path.read_text())
    if len(base) != EXPECTED_BASE or len(extra) != EXPECTED_EXTRA:
        sys.exit(f"FATAL: pool sizes {len(base)}+{len(extra)} != "
                 f"{EXPECTED_BASE}+{EXPECTED_EXTRA}; update EXPECTED_* "
                 "only with a deliberate pool change")
    data = []
    for i, x in enumerate(base + extra):
        d = {k: x.get(k) for k in KEEP}
        for k in META_KEEP:
            if x.get(k) is not None:
                d[k] = x[k]
        d["schema_version"] = 2
        d.setdefault("review_status", "unreviewed")
        if not d.get("id"):
            d["id"] = ("c%d" % i) if i < len(base) else ("x%d" % (i - len(base)))
        data.append(d)
    return select_ship_pool(data)


def select_ship_pool(data):
    """100 of 132: country round-robin + in-country farthest-point
    order (geographic spread first), deterministic."""
    by_country = {}
    for d in data:
        by_country.setdefault(d["country_code"], []).append(d)
    for code, rows in by_country.items():
        ordered = [rows[0]]
        rest = rows[1:]
        while rest:
            def spread(r):
                return min((r["lat"] - o["lat"]) ** 2 +
                           (r["lon"] - o["lon"]) ** 2 for o in ordered)
            nxt = max(rest, key=spread)
            ordered.append(nxt)
            rest.remove(nxt)
        by_country[code] = ordered
    out, rnd = [], 0
    while len(out) < SHIP_LIMIT:
        progressed = False
        for rows in by_country.values():
            if rnd < len(rows) and len(out) < SHIP_LIMIT:
                out.append(rows[rnd])
                progressed = True
        if not progressed:
            break
        rnd += 1
    assert len(out) == SHIP_LIMIT, f"ship pool {len(out)} != {SHIP_LIMIT}"
    assert len({d["country_code"] for d in out}) == len(by_country), \
        "ship pool lost a country in the cut"
    return out


def validate(data):
    ids = [d["id"] for d in data]
    if len(set(ids)) != len(ids):
        sys.exit("FATAL: duplicate question ids")
    for d in data:
        for k in KEEP:
            if d.get(k) in (None, ""):
                sys.exit(f"FATAL: question {d.get('id')} missing {k}")
        if not (-85 <= d["lat"] <= 85 and -180 <= d["lon"] <= 180):
            sys.exit(f"FATAL: question {d['id']} coordinates out of range")
        if not str(d["remote"]).startswith("https://"):
            sys.exit(f"FATAL: question {d['id']} remote not https")
        if not str(d["descurl"]).startswith("https://"):
            sys.exit(f"FATAL: question {d['id']} descurl not https")
        # 0.10.89 shape gates the runtime sanitizer would enforce
        # anyway; failing here beats shipping a question JS drops
        if not re.fullmatch(r"[A-Z]{2,3}", str(d["country_code"])):
            sys.exit(f"FATAL: question {d['id']} country_code shape")
        if not (isinstance(d["w"], (int, float)) and d["w"] > 0
                and isinstance(d["h"], (int, float)) and d["h"] > 0):
            sys.exit(f"FATAL: question {d['id']} w/h not positive")
        if not (isinstance(d["year"], int) and 2000 <= d["year"] <= 2100):
            sys.exit(f"FATAL: question {d['id']} year out of range")
        # 0.10.70 schema v2 validation: present-but-bad metadata
        # aborts the regeneration instead of shipping junk fields
        if d.get("schema_version") != 2:
            sys.exit(f"FATAL: question {d['id']} schema_version != 2")
        if d.get("review_status") not in ("unreviewed", "verified",
                                          "rejected"):
            sys.exit(f"FATAL: question {d['id']} bad review_status")
        if "difficulty" in d and d["difficulty"] not in (1, 2, 3, 4, 5):
            sys.exit(f"FATAL: question {d['id']} difficulty not 1-5")
        if "scene_type" in d and d["scene_type"] not in SCENE_TYPES:
            sys.exit(f"FATAL: question {d['id']} bad scene_type")
        if "clue_tags" in d and (not isinstance(d["clue_tags"], list)
                                 or not set(d["clue_tags"]) <= CLUE_TAGS):
            sys.exit(f"FATAL: question {d['id']} bad clue_tags")
        if "clue_count" in d and not (isinstance(d["clue_count"], int)
                                      and d["clue_count"] >= 0):
            sys.exit(f"FATAL: question {d['id']} bad clue_count")
        if "quality_score" in d and not (
                isinstance(d["quality_score"], (int, float))
                and 0 <= d["quality_score"] <= 100):
            sys.exit(f"FATAL: question {d['id']} quality_score range")
        if "is_featured" in d and not isinstance(d["is_featured"], bool):
            sys.exit(f"FATAL: question {d['id']} is_featured not bool")
    return data


def build_manifest(data):
    """0.10.89 P1-13: reproducible-build manifest -- counts, id-set
    hash, country distribution, metadata coverage, input hashes,
    near-duplicate pairs. No coordinates, no URLs, no secrets."""
    def sha(text):
        return hashlib.sha256(text.encode()).hexdigest()
    countries = {}
    for d in data:
        countries[d["country_code"]] = \
            countries.get(d["country_code"], 0) + 1
    meta_cov = {k: sum(1 for d in data if d.get(k) is not None)
                for k in META_KEEP}
    near_pairs = 0
    for i, a in enumerate(data):
        for b in data[i + 1:]:
            # ~100m: 0.0009 deg lat, lon scaled by cos(lat)
            if abs(a["lat"] - b["lat"]) <= 0.0009 and \
                    abs(a["lon"] - b["lon"]) * max(
                        0.2, math.cos(math.radians(a["lat"]))) <= 0.0009:
                near_pairs += 1
    inputs = {}
    for rel in ("tools/questions.json", "hidden/pool-extra.json"):
        f = root / rel
        inputs[rel] = sha(f.read_text()) if f.exists() else None
    return {
        "questions": len(data),
        "countries": len(countries),
        "ids_sha256": sha("\n".join(sorted(d["id"] for d in data))),
        "country_distribution": dict(sorted(countries.items())),
        "metadata_coverage": meta_cov,
        "near_duplicate_pairs_100m": near_pairs,
        "inputs_sha256": inputs,
    }


def write_atomic(path, text):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(text)
    tmp.replace(path)


def main():
    check = "--check" in sys.argv
    icons = "--icons" in sys.argv
    data = validate(load_pool())
    manifest = json.dumps(data, ensure_ascii=False, indent=1)
    build_info = json.dumps(build_manifest(data), ensure_ascii=False,
                            indent=1, sort_keys=True) + "\n"
    assets = root / "app/src/main/assets"
    assert "questions.js" in (assets / "index.html").read_text()
    if check:
        if (assets / "questions.json").read_text() != manifest or \
                (assets / "questions.js").read_text() != \
                "window.TG_QUESTIONS=" + manifest + ";\n":
            sys.exit("FATAL: assets manifest differs from source pools; "
                     "run build_assets.py to regenerate")
        info_path = root / "tools/questions-manifest.json"
        if not info_path.exists() or \
                info_path.read_text() != build_info:
            sys.exit("FATAL: tools/questions-manifest.json differs; "
                     "run build_assets.py to regenerate")
        print(f"check ok: {len(data)} questions, assets match sources")
        return
    write_atomic(assets / "questions.json", manifest)
    write_atomic(assets / "questions.js",
                 "window.TG_QUESTIONS=" + manifest + ";\n")
    write_atomic(root / "tools/questions-manifest.json", build_info)
    print("questions ok", len(data))
    if icons:
        from PIL import Image
        im = Image.open(root / "icon-source.webp").convert("RGB")
        W, H = im.size
        bg = im.getpixel((W // 2, 40))
        full = im.copy()
        px = full.load()
        r = int(W * 0.185)
        for y in range(H):
            for x in range(W):
                cx = min(max(x, r), W - 1 - r)
                cy = min(max(y, r), H - 1 - r)
                if (x - cx) ** 2 + (y - cy) ** 2 > r * r:
                    px[x, y] = bg
        full.resize((512, 512)).save(assets / "icon.png")
        full.resize((512, 512)).save(
            root / "app/src/main/res/drawable-nodpi/ic_launcher_image.png")
        crop = int(W * 0.84)
        x0 = (W - crop) // 2
        y0 = int(H * 0.51 - crop / 2)
        pin = im.crop((x0, y0, x0 + crop, y0 + crop)).resize((432, 432)).convert("RGBA")
        out = []
        for R, G, B, A in pin.getdata():
            lum = (R + G + B) / 3
            a = 0 if lum < 90 else 255 if lum > 190 else int((lum - 90) * 255 / 100)
            out.append((255, 255, 255, a))
        pin.putdata(out)
        pin.save(root / "app/src/main/res/drawable-nodpi/ic_launcher_foreground.png")
        print("icons ok")


if __name__ == "__main__":
    main()
