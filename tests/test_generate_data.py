"""Tests for the deterministic synthetic dataset generator."""
import json
import sys
import tempfile
import unittest
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

from generate_data import generate, write  # noqa: E402

BROWSING = {"page_view", "search", "add_to_cart"}


def is_invalid(e):
    a = e["attributes"]
    return a["is_bot"] or a["is_test"] or int(e["quantity"]) <= 0


def read_ndjson(path):
    with open(path, encoding="utf-8") as f:
        return [json.loads(line) for line in f if line.strip()]


def read_written(out):
    out = Path(out)
    events = []
    for part in sorted((out / "events").glob("events_part_*.json")):
        events.extend(read_ndjson(part))
    return {
        "products": read_ndjson(out / "products" / "products.json"),
        "events": events,
        "corrections": read_ndjson(out / "corrections" / "corrections.json"),
    }


def busiest_dates(events):
    counts = Counter(e["event_ts"][:10] for e in events)
    return counts.most_common()


def top_products(events):
    revenue = defaultdict(float)
    for e in events:
        if e["event_type"] == "purchase":
            revenue[e["product_id"]] += int(e["quantity"]) * float(e["price"])
    return sorted(revenue.items(), key=lambda kv: -kv[1])


class GenerateDataTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.data = generate(42)
        cls.valid = [e for e in cls.data["events"] if not is_invalid(e)]

    def test_counts(self):
        self.assertEqual(len(self.data["products"]), 12)
        self.assertEqual(
            [p["product_id"] for p in self.data["products"]],
            [f"p{i:02d}" for i in range(1, 13)],
        )
        self.assertEqual(len(self.data["events"]), 1212)
        self.assertEqual(len(self.data["corrections"]), 15)

    def test_invalid_rows(self):
        events = self.data["events"]
        bots = {e["event_id"] for e in events if e["attributes"]["is_bot"]}
        tests = {e["event_id"] for e in events if e["attributes"]["is_test"]}
        neg = {e["event_id"] for e in events if int(e["quantity"]) < 0}
        self.assertEqual((len(bots), len(tests), len(neg)), (4, 4, 4))
        self.assertFalse(bots & tests or bots & neg or tests & neg)
        self.assertEqual(len(self.valid), 1200)
        self.assertEqual(len({e["event_id"] for e in self.valid}), 1200)
        for e in self.valid:
            self.assertTrue(e["session_id"] and e["event_ts"])
            self.assertGreater(int(e["quantity"]), 0)
            self.assertGreaterEqual(float(e["price"]), 0)
            self.assertGreaterEqual(float(e["latency_ms"]), 0)

    def test_sessions(self):
        sessions = defaultdict(list)
        for e in self.valid:
            sessions[e["session_id"]].append(e)
        self.assertEqual(len(sessions), 300)
        for sid, evs in sessions.items():
            self.assertTrue(any(e["event_type"] in BROWSING for e in evs), sid)
            # region/device/channel are constant within a session
            for field in ("region", "device", "channel", "customer_id"):
                self.assertEqual(len({e[field] for e in evs}), 1, (sid, field))
        buyers = {s for s, evs in sessions.items()
                  if any(e["event_type"] == "purchase" for e in evs)}
        self.assertTrue(0.30 <= len(buyers) / 300 <= 0.50, len(buyers))

    def test_conversion_rises_with_add_to_cart(self):
        sessions = defaultdict(list)
        for e in self.valid:
            sessions[e["session_id"]].append(e["event_type"])
        low, high = [], []
        for types in sessions.values():
            carts = types.count("add_to_cart")
            (high if carts >= 2 else low).append("purchase" in types)
        self.assertGreater(sum(high) / len(high), sum(low) / len(low) + 0.3)

    def test_products_resolve(self):
        ids = {p["product_id"] for p in self.data["products"]}
        for e in self.data["events"] + self.data["corrections"]:
            self.assertIn(e["product_id"], ids)

    def test_corrections(self):
        by_id = {e["event_id"]: e for e in self.valid}
        corr = self.data["corrections"]
        updates = [c for c in corr if not c["event_id"].startswith("late")]
        late = [c for c in corr if c["event_id"].startswith("late")]
        self.assertEqual((len(updates), len(late)), (8, 7))
        self.assertEqual(len({c["event_id"] for c in updates}), 8)
        for c in updates:
            orig = by_id[c["event_id"]]
            self.assertEqual(orig["event_type"], "purchase")
            self.assertEqual(int(c["quantity"]), int(orig["quantity"]) + 1)
            self.assertEqual({k: v for k, v in c.items() if k != "quantity"},
                             {k: v for k, v in orig.items() if k != "quantity"})
        self.assertEqual([c["event_id"] for c in late],
                         [f"late_{i:02d}" for i in range(1, 8)])
        valid_sessions = {e["session_id"] for e in self.valid}
        self.assertEqual(len({c["session_id"] for c in late}), 7)
        for c in late:
            self.assertEqual(c["event_type"], "purchase")
            self.assertNotIn(c["session_id"], valid_sessions)
            self.assertTrue("2026-10-01" <= c["event_ts"][:10] <= "2026-10-07")
            self.assertFalse(is_invalid(c))
        # no other id (events or invalid rows) starts with "late"
        for e in self.data["events"]:
            self.assertFalse(e["event_id"].startswith("late"))

    def test_unique_answers(self):
        corr = self.data["corrections"]
        replaced = {c["event_id"] for c in corr}
        after = [e for e in self.valid if e["event_id"] not in replaced] + corr
        self.assertEqual(len(after), 1207)
        for label, events in (("before", self.valid), ("after", after)):
            dates = busiest_dates(events)
            self.assertGreater(dates[0][1], dates[1][1], f"{label}: date tie")
            top = top_products(events)
            self.assertGreaterEqual(len(top), 4)
            self.assertGreater(top[2][1], top[3][1], f"{label}: top-3 tie at 3/4")
            self.assertGreater(top[0][1], top[1][1], f"{label}: tie at 1/2")
            self.assertGreater(top[1][1], top[2][1], f"{label}: tie at 2/3")

    def test_deterministic(self):
        self.assertEqual(generate(42), generate(42))

    def test_written_files_match(self):
        with tempfile.TemporaryDirectory() as tmp:
            write(self.data, Path(tmp))
            self.assertEqual(read_written(tmp), self.data)
            parts = sorted((Path(tmp) / "events").glob("events_part_*.json"))
            self.assertEqual([len(read_ndjson(p)) for p in parts], [404, 404, 404])
            # committed data/ equals a fresh write, byte for byte
            for path in sorted(Path(tmp).rglob("*.json")):
                committed = ROOT / "data" / path.relative_to(tmp)
                self.assertEqual(committed.read_bytes(), path.read_bytes(), committed)
        self.assertEqual(read_written(ROOT / "data"), self.data)


if __name__ == "__main__":
    unittest.main()
