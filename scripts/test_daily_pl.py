"""盈亏月份查询回归测试（内存数据库，无外部行情请求）。

运行：python -m unittest discover -s scripts -p test_daily_pl.py -v
依赖：项目运行依赖，以及 httpx（FastAPI TestClient）。
"""
import sqlite3
import unittest
from datetime import datetime
from unittest.mock import patch

from fastapi import FastAPI
from fastapi.testclient import TestClient

from server import auth, db
from server.routers import pl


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


if __name__ == "__main__":
    unittest.main()
