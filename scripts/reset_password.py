# -*- coding: utf-8 -*-
"""查看账号 / 把指定账号重置为默认临时密码（服务器命令行兜底）。

用法（在项目根目录）：
    python scripts/reset_password.py --list
    python scripts/reset_password.py --user bigsure

Docker 部署：
    docker compose exec gold-monitor python scripts/reset_password.py --list
    docker compose exec gold-monitor python scripts/reset_password.py --user bigsure

重置后该账号所有旧登录状态失效，下次登录必须修改密码。
默认密码可用环境变量 DEFAULT_RESET_PASSWORD 覆盖。
"""
import argparse
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from server import auth, db  # noqa: E402


def list_users():
    rows = db.fetch_all(
        "SELECT id, username, is_admin, must_change_password, created_at "
        "FROM users ORDER BY id")
    if not rows:
        print("数据库中还没有用户。")
        return
    print(f"{'ID':>4}  {'用户名':<24} {'角色':<6} {'状态':<8} 创建时间")
    for r in rows:
        role = "管理员" if r["is_admin"] else "普通用户"
        state = "待改密" if r["must_change_password"] else "正常"
        print(f"{r['id']:>4}  {r['username']:<24} {role:<6} {state:<8} {r['created_at']}")


def reset_user(username):
    row = db.fetch_one("SELECT id, username FROM users WHERE username=?", (username,))
    if not row:
        print(f"用户名不存在：{username}")
        print("可先执行 --list 查看所有账号。")
        return 1
    try:
        password = auth.default_reset_password()
    except ValueError as e:
        print(f"配置错误：{e}")
        return 1

    pwd_hash, salt = auth.hash_password(password)
    db.execute(
        "UPDATE users SET pwd_hash=?, salt=?, must_change_password=1, "
        "auth_ver=auth_ver+1 WHERE id=?",
        (pwd_hash, salt, row["id"]),
    )
    print(f"已重置账号 {row['username']}（id={row['id']}）")
    print(f"默认临时密码：{password}")
    print("该账号所有旧登录状态已失效；下次登录后必须修改密码。")
    return 0


def main():
    ap = argparse.ArgumentParser(description="查看账号 / 重置默认密码")
    group = ap.add_mutually_exclusive_group(required=True)
    group.add_argument("--list", action="store_true", help="列出所有账号")
    group.add_argument("--user", help="要重置的用户名")
    args = ap.parse_args()

    db.init_db()
    if args.list:
        list_users()
        return 0
    return reset_user(args.user.strip())


if __name__ == "__main__":
    sys.exit(main())
