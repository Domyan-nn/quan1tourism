"""Atomic, database-backed windows shared by web/native and API workers."""

import hashlib
import time

from fastapi import HTTPException
from sqlalchemy import case, delete
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert
from sqlalchemy.orm import Session

from .models import RateLimit


def consume(request, db, action="login", limit=10, seconds=300):
    # Only the trusted ASGI client address; never trust arbitrary forwarded headers.
    host = request.client.host if request.client else "local"
    key = hashlib.sha256(f"{action}:{host}".encode()).hexdigest()
    current = int(time.time())
    # A separate committed transaction keeps failed/rolled-back login attempts.
    with Session(db.get_bind()) as bucket:
        insert = sqlite_insert if bucket.bind.dialect.name == "sqlite" else pg_insert
        expired = RateLimit.window_start <= current - seconds
        statement = insert(RateLimit).values(key=key, window_start=current, attempts=1)
        count = bucket.scalar(statement.on_conflict_do_update(index_elements=["key"], set_={
            "window_start": case((expired, current), else_=RateLimit.window_start),
            "attempts": case((expired, 1), else_=RateLimit.attempts + 1),
        }, where=expired | (RateLimit.attempts < limit)).returning(RateLimit.attempts))
        bucket.execute(delete(RateLimit).where(RateLimit.window_start < current - 86400))
        bucket.commit()
    if count is None:
        raise HTTPException(429, "Bạn đã thử nhiều lần. Vui lòng thử lại sau 5 phút.")
    return key


def reset(db, key):
    with Session(db.get_bind()) as bucket:
        bucket.execute(delete(RateLimit).where(RateLimit.key == key))
        bucket.commit()
