# -*- coding: utf-8 -*-
"""账号重置 / 强制改密 / 会话失效回归测试（内存数据库，无网络请求）。

运行：python -m unittest discover -s scripts -p test_auth_reset.py -v
依赖：项目运行依赖，以及 httpx（FastAPI TestClient）。
"""
import os
import sqlite3
import unittest
from unittest.mock import patch

from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from server import auth, db
from server.routers import admin, auth as auth_routes

H = {"X-Requested-With": "fetch"}
DEFAULT_PWD = "gold123456"


class AuthResetTests(unittest.TestCase):
    def setUp(self):
        env_patch = patch.dict(os.environ, {"DEFAULT_RESET_PASSWORD": DEFAULT_PWD})
        env_patch.start()
        self.addCleanup(env_patch.stop)

        self.conn = sqlite3.connect(":memory:", check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self.addCleanup(self.conn.close)
        self.conn.executescript(db.SCHEMA)

        for uid, name, pwd, is_admin in (
            (1, "admin", "admin-pass-1", 1),
            (2, "bob", "bob-pass-1", 0),
        ):
            pwd_hash, salt = auth.hash_password(pwd)
            self.conn.execute(
                "INSERT INTO users(id, username, pwd_hash, salt, is_admin, created_at) "
                "VALUES(?,?,?,?,?, '2026-12-17')",
                (uid, name, pwd_hash, salt, is_admin),
            )
        self.conn.commit()

        conn_patch = patch.object(db, "get_conn", return_value=self.conn)
        conn_patch.start()
        self.addCleanup(conn_patch.stop)
        auth_routes._fails.clear()

        app = FastAPI()
        app.include_router(auth_routes.router)
        app.include_router(admin.router)

        @app.get("/api/_test/protected")
        def protected(user=Depends(auth.current_user)):
            return {"ok": True, "username": user["username"]}

        self.app = app
        self.admin = TestClient(app)
        self.bob = TestClient(app)
        self.addCleanup(self.admin.close)
        self.addCleanup(self.bob.close)

        r = self.admin.post("/api/auth/login", json={
            "username": "admin", "password": "admin-pass-1"}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        r = self.bob.post("/api/auth/login", json={
            "username": "bob", "password": "bob-pass-1"}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)

    def test_admin_reset_forces_change_and_invalidates_old_sessions(self):
        r = self.admin.get("/api/admin/users")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertEqual([u["username"] for u in r.json()], ["admin", "bob"])

        r = self.admin.post("/api/admin/users/2/reset-password", headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        data = r.json()
        self.assertEqual(data["default_password"], DEFAULT_PWD)
        self.assertFalse(data["self_reset"])

        row = db.fetch_one("SELECT must_change_password, auth_ver FROM users WHERE id=2")
        self.assertEqual(row["must_change_password"], 1)
        self.assertEqual(row["auth_ver"], 1)

        # 重置前登录的 Cookie 因 auth_ver 变化立即失效。
        r = self.bob.get("/api/_test/protected")
        self.assertEqual(r.status_code, 401, r.text)

        # 用默认密码重新登录后，普通接口在改密前不可用。
        r = self.bob.post("/api/auth/login", json={
            "username": "bob", "password": DEFAULT_PWD}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(r.json()["must_change_password"])

        r = self.bob.get("/api/_test/protected")
        self.assertEqual(r.status_code, 403, r.text)
        detail = r.json()["detail"]
        self.assertEqual(detail["code"], "PASSWORD_CHANGE_REQUIRED")

        r = self.bob.get("/api/auth/me")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(r.json()["must_change_password"])

        r = self.bob.post("/api/auth/change-password", json={
            "old_password": "wrong", "new_password": "new-pass-456"}, headers=H)
        self.assertEqual(r.status_code, 400, r.text)

        r = self.bob.post("/api/auth/change-password", json={
            "old_password": DEFAULT_PWD, "new_password": "new-pass-456"}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertFalse(r.json()["must_change_password"])

        r = self.bob.get("/api/_test/protected")
        self.assertEqual(r.status_code, 200, r.text)

        r = self.bob.post("/api/auth/logout", headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        r = self.bob.post("/api/auth/login", json={
            "username": "bob", "password": "new-pass-456"}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertFalse(r.json()["must_change_password"])

    def test_non_admin_cannot_list_users_or_reset(self):
        r = self.bob.get("/api/admin/users")
        self.assertEqual(r.status_code, 403, r.text)
        r = self.bob.post("/api/admin/users/1/reset-password", headers=H)
        self.assertEqual(r.status_code, 403, r.text)

    def test_admin_self_reset_keeps_only_password_change_access(self):
        r = self.admin.post("/api/admin/users/1/reset-password", headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(r.json()["self_reset"])

        r = self.admin.get("/api/auth/me")
        self.assertEqual(r.status_code, 200, r.text)
        self.assertTrue(r.json()["must_change_password"])
        r = self.admin.get("/api/_test/protected")
        self.assertEqual(r.status_code, 403, r.text)

        r = self.admin.post("/api/auth/change-password", json={
            "old_password": DEFAULT_PWD, "new_password": "admin-new-pass"}, headers=H)
        self.assertEqual(r.status_code, 200, r.text)
        r = self.admin.get("/api/_test/protected")
        self.assertEqual(r.status_code, 200, r.text)

    def test_old_database_is_migrated(self):
        conn = sqlite3.connect(":memory:", check_same_thread=False)
        conn.row_factory = sqlite3.Row
        self.addCleanup(conn.close)
        conn.execute(
            "CREATE TABLE users("
            "id INTEGER PRIMARY KEY AUTOINCREMENT,"
            "username TEXT UNIQUE NOT NULL,"
            "pwd_hash TEXT NOT NULL,"
            "salt TEXT NOT NULL,"
            "is_admin INTEGER NOT NULL DEFAULT 0,"
            "created_at TEXT NOT NULL)")
        conn.commit()
        with patch.object(db, "get_conn", return_value=conn):
            db.init_db()
        cols = {row[1] for row in conn.execute("PRAGMA table_info(users)")}
        self.assertIn("must_change_password", cols)
        self.assertIn("auth_ver", cols)


if __name__ == "__main__":
    unittest.main()
