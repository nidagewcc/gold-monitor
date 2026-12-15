# -*- coding: utf-8 -*-
"""每日盈亏：日结价 + 交易明细逐日重算（支付宝口径）。"""
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, Query

from app import eastmoney, tiers
from app.constants import EM_KLINE_TTL
from app.portfolio import daily_pl_rows
from app.timeutil import now_cn, today_str

from .. import auth, db
from ..engine import engine
from .market import _cached

router = APIRouter(prefix="/api", tags=["pl"])


def _est_daily(beg, end):
    """按年复用黄金9999日K，返回请求区间内的估算价；失败时降级为空。"""
    if beg > end:
        return []
    # 同一年各月共用行情请求；多取年初前 15 天，为一月提供昨收基准。
    # 超过一年的自定义区间仍保留其实际起点。
    year = int(end[:4])
    year_beg = (datetime(year, 1, 1) - timedelta(days=15)).strftime("%Y%m%d")
    fetch_beg = min(beg, year_beg)
    today = today_str().replace("-", "")
    fetch_end = min(f"{year}1231", today)
    ttl = 86400 if year < int(today[:4]) else EM_KLINE_TTL
    try:
        rows = _cached(f"plk:{fetch_beg}:{fetch_end}", ttl,
                       lambda: eastmoney.fetch_em_daily(fetch_beg, fetch_end))
        # 预取的其他月份不参与本次重算，保持原有盈亏计算区间。
        return [r for r in rows if beg <= r[0].replace("-", "") <= end]
    except Exception:
        return []


def _needs_estimates(settles, beg, end):
    """本地覆盖整个计算区间的工作日时，无需等待外部估算行情。"""
    day = beg
    while day <= end:
        if day.weekday() < 5 and day.strftime("%Y-%m-%d") not in settles:
            return True
        day += timedelta(days=1)
    return False


@router.get("/daily_pl")
def daily_pl(from_: str = Query("", alias="from"), to: str = "",
             user=Depends(auth.current_user)):
    now = now_cn()
    today = today_str()
    to = (to or today)[:10]
    frm = (from_ or now.replace(day=1).strftime("%Y-%m-%d"))[:10]

    settles = {r["day"]: float(r["price"]) for r in
               db.fetch_all("SELECT day, price FROM settles")}
    trades = db.fetch_all(
        "SELECT date, grams, amount, kind FROM trades WHERE user_id=? ORDER BY date, id",
        (user["id"],))
    pos = db.fetch_one("SELECT grams FROM positions WHERE user_id=?", (user["id"],))
    grams = float(pos["grams"]) if pos else 0.0

    # 估算区间：请求区间前 15 天 ~ 请求结束日（最多到今天）。
    try:
        beg_dt = datetime.strptime(frm, "%Y-%m-%d") - timedelta(days=15)
    except ValueError:
        beg_dt = datetime.now() - timedelta(days=180)
    end_dt = datetime.strptime(to if to <= today else today, "%Y-%m-%d")
    est = (_est_daily(beg_dt.strftime("%Y%m%d"), end_dt.strftime("%Y%m%d"))
           if _needs_estimates(settles, beg_dt, end_dt) else [])

    live = None
    hm = now.strftime("%H:%M")
    if frm <= today <= to and now.weekday() < 5 and tiers.in_trade_session(hm):
        snap = engine.latest or {}
        live = (snap.get("prices") or {}).get("jicun_sell")

    rows_map = daily_pl_rows(settles, est, trades, grams,
                             live_sell=live, today=today, now_hm=hm)
    rows = [rows_map[d] for d in sorted(rows_map) if frm <= d <= to]

    total = sum(r["pl"] for r in rows)
    best = max(rows, key=lambda r: r["pl"], default=None)
    worst = min(rows, key=lambda r: r["pl"], default=None)
    return {
        "from": frm,
        "to": to,
        "today": today,
        "rows": rows,
        "has_settle": bool(settles),
        "summary": {
            "total_pl": total,
            "days": len(rows),
            "best": {"date": best["date"], "pl": best["pl"]} if best else None,
            "worst": {"date": worst["date"], "pl": worst["pl"]} if worst else None,
        },
    }
