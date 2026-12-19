"""Run the worker translation path on a corpus and score fidelity per language.

Local-only evidence: connects to an existing loopback Ollama, never creates
application jobs or data, and writes raw outputs to gitignored .runtime only.

Automatic criteria for considering a language for wider (batch) use:
  * every case passes the existing translation validator;
  * no number is lost or invented in any case;
  * at least 90% of expected proper names are kept (exact or without diacritics).
Meeting them is necessary, not sufficient: an administrator still reviews
meaning, names that were legitimately translated, and every publication.

Use --references with human-reviewed translations (scripts/ai/export_reviewed_pairs.py)
to add a chrF meaning score against the reviewed text.
"""

import argparse
import hashlib
import json
import os
import statistics
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import urlopen

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / "services/backend"))
sys.path.insert(0, str(Path(__file__).resolve().parent))
os.environ["QUAN1_IGNORE_LOCAL_ENV"] = "1"
from app.narration_generation import GenerationFailure, PROMPT_VERSION, generate_translation  # noqa: E402
from app.translation_validation import LANGUAGES, VALIDATOR_VERSION, language_code  # noqa: E402
from app.wikipedia import OLLAMA_BASE_URL, OLLAMA_MODEL  # noqa: E402
from translation_fidelity import FIDELITY_VERSION, fidelity  # noqa: E402

NAME_THRESHOLD = 0.9


def evaluate(source, locale, timeout, references):
    payload = {"locale": locale, "language_name": LANGUAGES[language_code(locale)], "source": {
        "source_locale": "vi", "source_title": source["title"], "source_text": source["text"]}}
    os.environ["AI_GENERATION_TIMEOUT_SECONDS"] = str(timeout)
    started = time.monotonic()
    row = {"source_id": source["id"], "target_locale": locale}
    try:
        output = generate_translation(payload, options={"seed": 42})
        text = output["translation"]["text"]
        reference = (references.get(source["id"]) or {}).get(locale)
        row.update(status="passed", timings=output["timings"], output=output["translation"],
                   fidelity=fidelity(source["text"], text, names=source.get("names"), locale=locale,
                                     reference=reference["text"] if reference else None,
                                     reference_reviewed=bool(reference and reference.get("reviewed"))))
    except GenerationFailure as failure:
        row.update(status="rejected", issue_codes=failure.codes, timings=failure.timings)
    except Exception as exc:  # Timeouts and transport failures are evidence, not crashes.
        row.update(status="error", error=type(exc).__name__)
    row["total_seconds"] = round(time.monotonic() - started, 3)
    return row


def summarize(rows):
    passed = [row for row in rows if row["status"] == "passed"]
    names_total = sum(row["fidelity"]["names"]["total"] for row in passed)
    names_kept = sum(row["fidelity"]["names"]["exact"] + row["fidelity"]["names"]["without_diacritics"]
                     for row in passed)
    numbers_ok = all(not row["fidelity"]["numbers"]["missing"] and not row["fidelity"]["numbers"]["added"]
                     for row in passed)
    reviewed = [row["fidelity"]["reference"]["chrf"] for row in passed
                if row["fidelity"].get("reference", {}).get("reviewed")]
    names_rate = round(names_kept / names_total, 3) if names_total else None
    return {
        "cases": len(rows), "validator_passed": len(passed),
        "names_kept_rate": names_rate,
        "numbers_preserved": numbers_ok if passed else None,
        "median_generation_seconds": statistics.median(
            [row["timings"].get("generation_seconds", 0) for row in rows if row.get("timings")]) if rows else None,
        "reviewed_reference_chrf_mean": round(statistics.mean(reviewed), 2) if reviewed else None,
        "meets_automatic_criteria": bool(rows) and len(passed) == len(rows) and numbers_ok
            and (names_rate is None or names_rate >= NAME_THRESHOLD),
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--corpus", type=Path, default=ROOT / "tests/fixtures/translation-fidelity-corpus.json")
    parser.add_argument("--languages", default="en")
    parser.add_argument("--references", type=Path, help="Reviewed translations exported to .runtime")
    parser.add_argument("--timeout", type=int, default=120)
    parser.add_argument("--output", type=Path,
                        default=ROOT / ".runtime" / f"translation-fidelity-{datetime.now(timezone.utc):%Y%m%d-%H%M%S}.json")
    args = parser.parse_args()
    if not args.output.resolve().is_relative_to(ROOT / ".runtime"):
        parser.error("Raw outputs must remain in gitignored .runtime")
    parsed = urlsplit(OLLAMA_BASE_URL)
    if parsed.hostname not in {"127.0.0.1", "localhost", "::1"} or parsed.username or parsed.password:
        parser.error("Evaluation only connects to an existing loopback Ollama; no models are downloaded")
    if not 30 <= args.timeout <= 300:
        parser.error("Use a bounded timeout between 30 and 300 seconds")
    locales = args.languages.split(",")
    if any(language_code(code) is None for code in locales):
        parser.error("Unsupported detector language")
    corpus = json.loads(args.corpus.read_text(encoding="utf-8"))
    references = {}
    if args.references:
        # Reviewed pairs are evaluated alongside the synthetic corpus.
        exported = json.loads(args.references.read_text(encoding="utf-8")).get("items", [])
        references = {item["id"]: item["references"] for item in exported}
        corpus = {**corpus, "sources": corpus["sources"] + [
            {"id": item["id"], "title": item["source"]["title"], "text": item["source"]["text"]} for item in exported]}
    report = {"timestamp": datetime.now(timezone.utc).isoformat(), "model": OLLAMA_MODEL,
              "prompt_version": PROMPT_VERSION, "validator_version": VALIDATOR_VERSION,
              "fidelity_version": FIDELITY_VERSION,
              "corpus_sha256": hashlib.sha256(args.corpus.read_bytes()).hexdigest(),
              "corpus_version": corpus.get("version"), "manual_quality_approved": False,
              "application_data_modified": False, "rows": [], "summary": {}}
    try:
        with urlopen(OLLAMA_BASE_URL + "/api/tags", timeout=5) as response:
            model = next(m for m in json.load(response)["models"] if m["name"] == OLLAMA_MODEL)
        report["model_digest"] = model["digest"]
    except Exception:
        print(f"Ollama or model {OLLAMA_MODEL} is unavailable; nothing was evaluated.")
        return 1
    args.output.parent.mkdir(parents=True, exist_ok=True)
    for locale in locales:
        for source in corpus["sources"]:
            row = evaluate(source, locale, args.timeout, references)
            report["rows"].append(row)
            args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
            flags = row.get("fidelity", {}).get("flags", row.get("issue_codes", [row.get("error")]))
            print(json.dumps({"source": source["id"], "locale": locale, "status": row["status"],
                              "seconds": row["total_seconds"], "flags": flags}), flush=True)
        report["summary"][locale] = summarize([row for row in report["rows"] if row["target_locale"] == locale])
    args.output.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
    print(json.dumps({"model": OLLAMA_MODEL, "summary": report["summary"],
                      "evidence": str(args.output.relative_to(ROOT))}, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    sys.exit(main())
