"""盈亏月份查询回归测试（内存数据库，无外部行情请求）。

运行：python -m unittest discover -s scripts -p test_daily_pl.py -v
依赖：项目运行依赖，以及 httpx（FastAPI TestClient）。
"""
import sqlite3
import unittest
from datetime import datetime, timedelta
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from server import auth, db
from server.routers import market, pl


class DailyPlMonthTests(unittest.TestCase):
    def setUp(self):
        conn = sqlite3.connect(":memory:", check_same_thread=False)
        conn.row_factory = sqlite3.Row
        self.addCleanup(conn.close)
        conn.executescript(db.SCHEMA)
        conn.execute(
            "INSERT INTO users(id, username, pwd_hash, salt, created_at) "
            "VALUES(1, 'test', '', '', '2025-12-01')")
        conn.execute("INSERT INTO positions(user_id, grams, cost) VALUES(1, 10, 90)")
        conn.executemany(
            "INSERT INTO settles(day, price) VALUES(?, ?)",
            [("2025-12-30", 98), ("2025-12-31", 99),
             ("2026-10-30", 100), ("2026-11-02", 102), ("2026-11-03", 101),
             ("2026-12-01", 110), ("2026-12-02", 112)])
        conn.commit()
        connection_patch = patch.object(db, "get_conn", return_value=conn)
        connection_patch.start()
        self.addCleanup(connection_patch.stop)
        for name, value in [
            ("now_cn", datetime(2026, 12, 15, 23, 0)),
            ("today_str", "2026-12-15"),
            ("_est_daily", []),
        ]:
            patcher = patch.object(pl, name, return_value=value)
            mock = patcher.start()
            self.addCleanup(patcher.stop)
            if name == "_est_daily":
                self.est_daily = mock

        app = FastAPI()
        app.include_router(pl.router)
        app.dependency_overrides[auth.current_user] = lambda: {"id": 1}
        self.client = TestClient(app)
        self.addCleanup(self.client.close)

    def request_month(self, frm, to):
        response = self.client.get("/api/daily_pl", params={"from": frm, "to": to})
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["from"], frm)
        self.assertEqual(data["to"], to)
        return data

    def test_previous_month_returns_only_requested_month_and_total(self):
        data = self.request_month("2026-11-01", "2026-11-30")
        self.assertEqual([r["date"] for r in data["rows"]],
                         ["2026-11-02", "2026-11-03"])
        self.assertEqual([r["pl"] for r in data["rows"]], [20, -10])
        self.assertEqual(data["summary"]["total_pl"], 10)
        self.est_daily.assert_called_once_with("20261017", "20261130")

    def test_previous_year_is_queryable(self):
        data = self.request_month("2025-12-01", "2025-12-31")
        self.assertEqual([r["date"] for r in data["rows"]], ["2025-12-31"])
        self.assertEqual(data["summary"]["total_pl"], 10)

    def test_current_month_still_works(self):
        data = self.request_month("2026-12-01", "2026-12-31")
        self.assertEqual([r["date"] for r in data["rows"]],
                         ["2026-12-01", "2026-12-02"])
        self.assertEqual(data["summary"]["total_pl"], 110)

    def test_default_range_remains_current_month_to_today(self):
        response = self.client.get("/api/daily_pl")
        self.assertEqual(response.status_code, 200)
        data = response.json()
        self.assertEqual(data["from"], "2026-12-01")
        self.assertEqual(data["to"], "2026-12-15")
        self.assertEqual(data["summary"]["total_pl"], 110)

    def test_complete_local_settles_skip_external_estimates(self):
        day = datetime(2026, 10, 17)
        while day <= datetime(2026, 11, 30):
            if day.weekday() < 5:
                db.execute("INSERT OR IGNORE INTO settles(day, price) VALUES(?, 100)",
                           (day.strftime("%Y-%m-%d"),))
            day += timedelta(days=1)
        data = self.request_month("2026-11-01", "2026-11-30")
        self.est_daily.assert_not_called()
        self.assertEqual(data["summary"]["days"], 21)
        self.assertEqual([r["pl"] for r in data["rows"][:2]], [20, -10])
        self.assertTrue(all(not r["est"] for r in data["rows"]))

    def test_future_month_skips_external_estimates(self):
        data = self.request_month("2027-01-01", "2027-01-31")
        self.est_daily.assert_not_called()
        self.assertEqual(data["rows"], [])


class EstimateCacheTests(unittest.TestCase):
    def setUp(self):
        cache_patch = patch.object(market, "_cache", {})
        cache_patch.start()
        self.addCleanup(cache_patch.stop)
        today_patch = patch.object(pl, "today_str", return_value="2026-12-15")
        today_patch.start()
        self.addCleanup(today_patch.stop)
        prices = [[day, price, price, price, price] for day, price in [
            ("2025-12-31", 99), ("2026-01-02", 100),
            ("2026-10-30", 100), ("2026-11-02", 102),
            ("2026-11-03", 101), ("2026-12-01", 110), ("2026-12-14", 112)]]
        fetch_patch = patch.object(pl.eastmoney, "fetch_em_daily", return_value=prices)
        self.fetch = fetch_patch.start()
        self.addCleanup(fetch_patch.stop)

    def test_switching_months_reuses_year_cache_and_filters_rows(self):
        november = pl._est_daily("20261017", "20261130")
        december = pl._est_daily("20261116", "20261215")
        self.fetch.assert_called_once_with("20251217", "20261215")
        self.assertEqual([r[0] for r in november],
                         ["2026-10-30", "2026-11-02", "2026-11-03"])
        self.assertEqual([r[0] for r in december], ["2026-12-01", "2026-12-14"])

    def test_january_keeps_previous_year_baseline(self):
        rows = pl._est_daily("20251217", "20260131")
        self.fetch.assert_called_once_with("20251217", "20261215")
        self.assertEqual([r[0] for r in rows], ["2025-12-31", "2026-01-02"])

    def test_past_year_fetch_stops_at_year_end(self):
        rows = pl._est_daily("20251201", "20251231")
        self.fetch.assert_called_once_with("20241217", "20251231")
        self.assertEqual([r[0] for r in rows], ["2025-12-31"])

    def test_multi_year_range_preserves_requested_start(self):
        rows = pl._est_daily("20241201", "20261130")
        self.fetch.assert_called_once_with("20241201", "20261215")
        self.assertEqual(rows[0][0], "2025-12-31")
        self.assertEqual(rows[-1][0], "2026-11-03")

    def test_upstream_failure_falls_back_to_cached_prices(self):
        expected = pl._est_daily("20261017", "20261130")
        self.fetch.side_effect = ConnectionError("upstream unavailable")
        # 强制缓存过期，确认刷新失败仍能使用旧行情。
        with patch.object(market.time, "time", return_value=10**12):
            self.assertEqual(pl._est_daily("20261017", "20261130"), expected)
        self.assertEqual(self.fetch.call_count, 2)

    def test_upstream_failure_without_cache_returns_empty(self):
        self.fetch.side_effect = ConnectionError("upstream unavailable")
        self.assertEqual(pl._est_daily("20261017", "20261130"), [])


if __name__ == "__main__":
    unittest.main()
