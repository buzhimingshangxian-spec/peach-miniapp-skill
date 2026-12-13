"""Offline regression examples for issue #2. All monetary inputs are illustrative."""
import json
import sys
import unittest
from pathlib import Path

SKILL = Path(__file__).resolve().parents[1] / "peach-miniapp-delivery"
sys.path.insert(0, str(SKILL / "scripts"))
from budget import summarize


def monthly(**overrides):
    return dict({"price": "19.90", "unit": "month", "eligible": True,
                 "free_months": 0, "evidence": "ESTIMATE"}, **overrides)


def totals(**years):
    row = dict({"name": "服务", "required": True, "year1": monthly(), "year2": None}, **years)
    return summarize({"currency": "CNY", "budget_year1": 190, "items": [
        row, {"name": "域名", "required": True, "year1": [30, 30], "year2": [40, 40]}
    ]})


class BudgetTests(unittest.TestCase):
    def test_no_inferred_discount_or_renewal(self):
        result = totals()
        self.assertEqual(result["year1"]["rate_breakdown"]["服务"]["subtotal"], "238.80")
        self.assertEqual(result["year1"]["required_total"], ["268.80"] * 2)
        self.assertEqual(result["year1"]["status"], "LOWER_BOUND_OVER_LIMIT")
        self.assertIsNone(result["year2"]["required_total"])
        self.assertEqual(result["year2"]["known_required_subtotal"], ["40"] * 2)

    def test_free_period_and_independent_annual_renewal(self):
        result = totals(year1=monthly(free_months=2, free_from="2026-04-01", free_until="2026-06-01"),
                        year2={"price": "240", "unit": "year", "eligible": True})
        self.assertEqual(result["year1"]["rate_breakdown"]["服务"]["quantity"], 10)
        self.assertEqual(result["year1"]["required_total"], ["229.00"] * 2)
        self.assertEqual(result["year2"]["required_total"], ["280"] * 2)

    def test_unknown_prices_terms_or_eligibility(self):
        for rate in [monthly(eligible=None), monthly(eligible=False), monthly(price=None),
                     monthly(free_months=None), monthly(free_months=1), monthly(evidence="UNKNOWN"),
                     {"unit": "month", "price": 15, "eligible": True}]:
            with self.subTest(rate=rate):
                self.assertIsNone(totals(year2=rate)["year2"]["required_total"])
        self.assertIsNone(totals(evidence="UNKNOWN", year1={"unit":"year", "price":10,
                                                             "eligible":True})["year1"]["required_total"])

    def test_invalid_or_inconsistent_rates(self):
        for rate in [monthly(unit="day"), monthly(price=-1), monthly(price="NaN"), monthly(eligible=1),
                     monthly(free_months=13), monthly(free_months=1, unit="year"),
                     monthly(free_months=1, free_from="2026-01-01", free_until="2026-02-03"),
                     monthly(free_until="2026-02-01")]:
            with self.subTest(rate=rate), self.assertRaises(ValueError):
                totals(year1=rate)

    def test_three_years_require_complete_input(self):
        result = totals(year2=monthly(), year3=monthly())
        self.assertIsNone(result["three_year_required_total"])
        item = {"name":"服务", "required":True, "year1":monthly(), "year2":[100,120], "year3":[100,150]}
        result = summarize({"currency":"CNY", "items":[item]})
        self.assertEqual(result["three_year_required_total"], ["438.80","508.80"])

    def test_legacy_example_stays_incomplete(self):
        data = json.loads((SKILL / "assets/budget-example.json").read_text(encoding="utf-8"))
        result = summarize(data)
        self.assertEqual(result["year1"]["status"], "INCOMPLETE")
        self.assertEqual(result["year2"]["status"], "NO_LIMIT")
        self.assertIsNone(result["year1"]["required_total"])
        self.assertIsNone(result["year2"]["required_total"])
        self.assertNotIn("year3", result)


if __name__ == "__main__":
    unittest.main()
