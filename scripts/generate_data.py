#!/usr/bin/env python3
"""Generate the deterministic synthetic dataset for the lakehouse lab.

Produces three NDJSON datasets (one JSON object per line):

* products     - 12 products, the shared dimension table
* events       - 1,212 raw web-shop events (1,200 clean + 12 rows that cleaning drops)
* corrections  - 15 late changes: 8 updates to existing purchases + 7 late inserts

Usage: python3 scripts/generate_data.py --out data [--seed 42]
"""
import argparse
import copy
import json
import random
from datetime import datetime, timedelta, timezone
from pathlib import Path

# (product_id, name, category, family, list price)
PRODUCTS = [
    ("p01", "Wireless Headphones", "electronics", "audio", 89.00),
    ("p02", "Bluetooth Speaker", "electronics", "audio", 49.99),
    ("p03", "Mechanical Keyboard", "electronics", "accessories", 119.50),
    ("p04", "Espresso Maker", "home", "kitchen", 159.00),
    ("p05", "Chef Knife Set", "home", "kitchen", 74.90),
    ("p06", "Desk Lamp", "home", "lighting", 29.95),
    ("p07", "Trail Backpack", "outdoor", "hiking", 64.00),
    ("p08", "Two-Person Tent", "outdoor", "camping", 199.00),
    ("p09", "Camping Stove", "outdoor", "camping", 39.90),
    ("p10", "Data Engineering Handbook", "books", "technical", 44.50),
    ("p11", "SQL Cookbook", "books", "technical", 34.00),
    ("p12", "Mystery Novel", "books", "fiction", 12.99),
]
PRICE = {p[0]: f"{p[4]:.2f}" for p in PRODUCTS}
PRODUCT_IDS = [p[0] for p in PRODUCTS]
# Purchase popularity differs by product so the revenue ranking is clear.
PURCHASE_WEIGHTS = [8, 4, 6, 9, 3, 2, 3, 5, 2, 7, 3, 1]

REGIONS = ["north", "south", "east", "west", "central"]
DEVICES = ["mobile", "desktop", "tablet"]
CHANNELS = ["web", "app", "email", "social"]
REFERRERS = ["google", "direct", "newsletter", "partner", "social"]
CAMPAIGNS = ["spring_sale", "autumn_launch", "back_to_school", None, None]
LANGUAGES = ["en-US", "en-GB", "de-DE", "fr-FR", "es-ES", "ro-RO"]

N_SESSIONS = 300
N_CLEAN_EVENTS = 1200
N_CUSTOMERS = 150
START_DAY = datetime(2026, 10, 1, tzinfo=timezone.utc)
# Oct 1..7; Oct 3 is clearly the busiest day.
DAY_WEIGHTS = [12, 13, 22, 13, 12, 14, 14]
# Number of add_to_cart events per session, and the purchase probability given that count.
CART_COUNTS = [0, 1, 2, 3]
CART_WEIGHTS = [35, 30, 22, 13]
CONVERT_PROB = {0: 0.0, 1: 0.30, 2: 0.65, 3: 0.90}


def _ts(dt):
    return dt.strftime("%Y-%m-%dT%H:%M:%SZ")


def _event(session, dt, event_type, product_id, quantity, rng, *, is_bot=False, is_test=False):
    """Build one event with keys in schema order. event_id is assigned later."""
    return {
        "event_id": None,
        "event_ts": _ts(dt),
        "customer_id": session["customer_id"],
        "session_id": session["session_id"],
        "event_type": event_type,
        "product_id": product_id,
        "quantity": str(quantity),
        "price": PRICE[product_id],
        "device": session["device"],
        "channel": session["channel"],
        "region": session["region"],
        "latency_ms": f"{rng.uniform(20, 900):.1f}",
        "attributes": {
            "referrer": rng.choice(REFERRERS),
            "campaign": rng.choice(CAMPAIGNS),
            "browser_language": rng.choice(LANGUAGES),
            "is_bot": is_bot,
            "is_test": is_test,
        },
    }


def _new_session(session_id, rng, *, day=None, latest_hour=22):
    if day is None:
        day = rng.choices(range(7), weights=DAY_WEIGHTS)[0]
    start = START_DAY + timedelta(
        days=day, seconds=rng.randrange(0, latest_hour * 3600 + 1)
    )
    return {
        "session_id": session_id,
        "customer_id": f"c{rng.randint(1, N_CUSTOMERS):03d}",
        "region": rng.choice(REGIONS),
        "device": rng.choice(DEVICES),
        "channel": rng.choice(CHANNELS),
        "start": start,
    }


def _plan_sessions(rng):
    """Decide each clean session's shape: page views, searches, carts, purchase."""
    plans = []
    for i in range(1, N_SESSIONS + 1):
        carts = rng.choices(CART_COUNTS, weights=CART_WEIGHTS)[0]
        plans.append({
            "session": _new_session(f"s{i:03d}", rng),
            "page_views": rng.choice([1, 2]),
            "searches": rng.choice([0, 0, 1]),
            "carts": carts,
            "converts": rng.random() < CONVERT_PROB[carts],
        })
    # Pad with extra page views so the clean event total is exactly 1,200.
    total = sum(p["page_views"] + p["searches"] + p["carts"] + 2 * p["converts"]
                for p in plans)
    assert total <= N_CLEAN_EVENTS, total
    for _ in range(N_CLEAN_EVENTS - total):
        rng.choice(plans)["page_views"] += 1
    return plans


def _session_events(plan, rng):
    s = plan["session"]
    browsing = (["page_view"] * plan["page_views"] + ["search"] * plan["searches"]
                + ["add_to_cart"] * plan["carts"])
    rng.shuffle(browsing)
    types = browsing + (["checkout", "purchase"] if plan["converts"] else [])
    events, dt, cart_product = [], s["start"], None
    for event_type in types:
        dt += timedelta(seconds=rng.randint(10, 180))
        if event_type == "add_to_cart":
            cart_product = rng.choices(PRODUCT_IDS, weights=PURCHASE_WEIGHTS)[0]
            product = cart_product
        elif event_type in ("checkout", "purchase"):
            product = cart_product  # buys the last product added to the cart
        else:
            product = rng.choice(PRODUCT_IDS)
        qty = rng.choices([1, 2, 3], weights=[6, 3, 1])[0] if event_type == "purchase" else 1
        events.append(_event(s, dt, event_type, product, qty, rng))
    return events


def _invalid_events(rng):
    """12 rows that cleaning must drop: 4 bots, 4 test rows, 4 negative quantities."""
    rows = []
    for kind in ["bot"] * 4 + ["test"] * 4 + ["negative"] * 4:
        n = len(rows) + 1
        s = _new_session(f"s9{n:02d}", rng)
        event_type = rng.choice(["purchase", "page_view", "add_to_cart"])
        qty = -1 if kind == "negative" else rng.randint(1, 3)
        rows.append(_event(s, s["start"], event_type, rng.choice(PRODUCT_IDS), qty, rng,
                           is_bot=(kind == "bot"), is_test=(kind == "test")))
    return rows


def _corrections(events, rng):
    purchases = [e for e in events
                 if e["event_type"] == "purchase" and e["session_id"] <= "s300"
                 and not (e["attributes"]["is_bot"] or e["attributes"]["is_test"])
                 and int(e["quantity"]) > 0]
    updates = []
    for e in sorted(rng.sample(purchases, 8), key=lambda e: e["event_id"]):
        fixed = copy.deepcopy(e)
        fixed["quantity"] = str(int(e["quantity"]) + 1)
        updates.append(fixed)
    late = []
    for i in range(1, 8):
        s = _new_session(f"s_late_{i:02d}", rng, day=rng.randrange(7))
        row = _event(s, s["start"], "purchase", rng.choice(PRODUCT_IDS),
                     rng.randint(1, 2), rng)
        row["event_id"] = f"late_{i:02d}"
        late.append(row)
    return updates + late


def generate(seed=42):
    rng = random.Random(seed)
    products = [
        {"product_id": pid, "product_name": name, "category": cat, "product_family": fam}
        for pid, name, cat, fam, _ in PRODUCTS
    ]
    events = _invalid_events(rng)
    for plan in _plan_sessions(rng):
        events.extend(_session_events(plan, rng))
    events.sort(key=lambda e: (e["event_ts"], e["session_id"]))
    for i, e in enumerate(events, 1):
        e["event_id"] = f"e{i:04d}"
    return {"products": products, "events": events,
            "corrections": _corrections(events, rng)}


def _write_ndjson(path, rows):
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8", newline="\n") as f:
        for row in rows:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


def write(data, out_dir):
    out_dir = Path(out_dir)
    _write_ndjson(out_dir / "products" / "products.json", data["products"])
    events = data["events"]
    third = len(events) // 3
    for n in range(3):
        _write_ndjson(out_dir / "events" / f"events_part_{n + 1:02d}.json",
                      events[n * third:(n + 1) * third])
    _write_ndjson(out_dir / "corrections" / "corrections.json", data["corrections"])


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--out", type=Path, default=Path("data"))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()
    data = generate(args.seed)
    write(data, args.out)
    print(f"Wrote {len(data['products'])} products, {len(data['events'])} events, "
          f"{len(data['corrections'])} corrections to {args.out}/")


if __name__ == "__main__":
    main()
