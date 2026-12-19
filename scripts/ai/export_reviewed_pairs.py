"""Export administrator-reviewed VI→target narration pairs for fidelity evaluation.

Reads only current public releases whose Vietnamese source and target language
were both approved by an administrator at publication. Writes to gitignored
.runtime only; place identifiers are replaced by a one-way hash, and nothing is
written back to the database.

Uses the backend's normal database configuration (DATABASE_URL or
.runtime/local.env). Run it against a staging copy or a restored drill database
when production content should not leave the server.
"""

import argparse
import hashlib
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/backend"))


def reviewed_pairs(db, locales):
    from sqlalchemy import select

    from app.models import Poi, Release

    items = []
    releases = db.scalars(select(Release).join(Poi, Poi.id == Release.poi_id)
                          .where(Release.is_current.is_(True), Poi.status != "archived").order_by(Release.id))
    for release in releases:
        snapshot = release.snapshot
        review = snapshot.get("narration_review") or {}
        translations = snapshot.get("translations") or {}
        published = snapshot.get("published_language_codes")

        def approved(code):
            tr = translations.get(code) or {}
            return (bool((review.get(code) or {}).get("approved_current"))
                    and (published is None or code in published)
                    and bool(tr.get("title", "").strip() and tr.get("text", "").strip()))

        if not approved("vi"):
            continue
        references = {code: {"title": translations[code]["title"], "text": translations[code]["text"],
                             "reviewed": True}
                      for code in locales if code != "vi" and approved(code)}
        if references:
            items.append({
                "id": "reviewed-" + hashlib.sha256(release.poi_id.encode()).hexdigest()[:16],
                "release_revision": release.revision,
                "source": {"title": translations["vi"]["title"], "text": translations["vi"]["text"]},
                "references": references,
            })
    return items


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--languages", default="en")
    parser.add_argument("--output", type=Path, default=ROOT / ".runtime" / "reviewed-pairs.json")
    args = parser.parse_args()
    if not args.output.resolve().is_relative_to(ROOT / ".runtime"):
        parser.error("Exported content must remain in gitignored .runtime")
    from app.db import SessionLocal, engine

    with SessionLocal() as db:
        items = reviewed_pairs(db, args.languages.split(","))
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps({
        "exported_at": datetime.now(timezone.utc).isoformat(), "database": engine.url.get_backend_name(),
        "criteria": "current public release; VI and target approved by an administrator at publication",
        "items": items,
    }, ensure_ascii=False, indent=2), encoding="utf-8")
    counts = {code: sum(code in item["references"] for item in items) for code in args.languages.split(",")}
    print(f"Exported {len(items)} reviewed sources ({counts}) to {args.output.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
