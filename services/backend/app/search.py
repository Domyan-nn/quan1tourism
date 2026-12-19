"""Accent-insensitive search values persisted alongside editable content."""

import unicodedata


def normalized(value: str) -> str:
    return "".join(c for c in unicodedata.normalize("NFD", value.lower().replace("đ", "d"))
                   if not unicodedata.combining(c))


def _joined(parts) -> str:
    return normalized(" ".join(part.strip() for part in parts if part and part.strip()))


def poi_search_text(name: str | None, address: str | None) -> str:
    return _joined([name, address])


def release_search_text(snapshot: dict | None) -> str:
    snapshot = snapshot or {}
    titles = (tr.get("title", "") for tr in (snapshot.get("translations") or {}).values())
    return _joined([snapshot.get("name"), snapshot.get("address"), *titles])
