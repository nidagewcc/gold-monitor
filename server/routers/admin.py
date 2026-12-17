# -*- coding: utf-8 -*-
"""管理员：邀请码管理、日结价维护。"""
import secrets

from fastapi import APIRouter, Depends, HTTPException, Response

from app.timeutil import ts_text

from .. import auth, db
from ..schemas import InviteIn, SettleIn

router = APIRouter(prefix="/api", tags=["admin"])


# ---------- 用户与密码 ----------
@router.get("/admin/users")
def list_users(user=Depends(auth.require_admin)):
    rows = db.fetch_all(
        "SELECT id, username, is_admin, must_change_password, created_at "
        "FROM users ORDER BY id")
    for r in rows:
        r["is_admin"] = bool(r["is_admin"])
        r["must_change_password"] = bool(r["must_change_password"])
    return rows


@router.post("/admin/users/{uid}/reset-password")
def reset_user_password(uid: int, response: Response,
                        user=Depends(auth.require_admin)):
    target = db.fetch_one(
        "SELECT id, username, auth_ver FROM users WHERE id=?", (uid,))
    if not target:
        raise HTTPException(404, "用户不存在")
    try:
        default_pwd = auth.default_reset_password()
    except ValueError as e:
        raise HTTPException(500, str(e))

    pwd_hash, salt = auth.hash_password(default_pwd)
    ver = (target.get("auth_ver") or 0) + 1
    db.execute(
        "UPDATE users SET pwd_hash=?, salt=?, must_change_password=1, auth_ver=? "
        "WHERE id=?",
        (pwd_hash, salt, ver, uid),
    )
    self_reset = uid == user["id"]
    if self_reset:
        # 当前设备换成新会话，但在改密前只能访问 me/change-password；其他设备全部失效。
        auth.set_session(response, uid, ver)
    return {
        "ok": True,
        "username": target["username"],
        "default_password": default_pwd,
        "must_change_password": True,
        "self_reset": self_reset,
    }


# ---------- 邀请码 ----------
@router.get("/admin/invites")
def list_invites(user=Depends(auth.require_admin)):
    return db.fetch_all(
        "SELECT i.code, i.created_at, i.used_at, u.username AS used_by "
        "FROM invites i LEFT JOIN users u ON u.id=i.used_by "
        "ORDER BY i.created_at DESC")


@router.post("/admin/invites")
def create_invites(body: InviteIn, user=Depends(auth.require_admin)):
    n = max(1, min(20, int(body.count)))
    rows = []
    for _ in range(n):
        code = secrets.token_hex(4)
        rows.append((code, user["id"], ts_text()))
    db.executemany("INSERT OR IGNORE INTO invites(code, created_by, created_at) VALUES(?,?,?)", rows)
    return {"codes": [r[0] for r in rows]}


# ---------- 日结价（全局共享，读对所有用户开放，写仅管理员） ----------
@router.get("/settles")
def list_settles(from_: str = "", to: str = "", user=Depends(auth.current_user)):
    sql = "SELECT day, price, src FROM settles"
    args = []
    cond = []
    if from_:
        cond.append("day>=?")
        args.append(from_)
    if to:
        cond.append("day<=?")
        args.append(to)
    if cond:
        sql += " WHERE " + " AND ".join(cond)
    sql += " ORDER BY day"
    return db.fetch_all(sql, tuple(args))


@router.put("/settles/{day}")
def put_settle(day: str, body: SettleIn, user=Depends(auth.require_admin)):
    if body.price <= 0:
        raise HTTPException(400, "价格必须大于 0")
    db.execute(
        "INSERT INTO settles(day, price, src) VALUES(?,?, 'manual') "
        "ON CONFLICT(day) DO UPDATE SET price=excluded.price, src='manual'",
        (day.strip(), float(body.price)),
    )
    return db.fetch_one("SELECT day, price, src FROM settles WHERE day=?", (day.strip(),))
