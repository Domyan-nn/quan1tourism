import importlib.util
import json
import sys
from pathlib import Path

from conftest import login
from test_tours import place

SCRIPTS = Path(__file__).parents[3] / "scripts" / "ai"
sys.path.insert(0, str(SCRIPTS))
import translation_fidelity as fidelity_module  # noqa: E402


def script(name):
    spec = importlib.util.spec_from_file_location(name, SCRIPTS / f"{name}.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module


def test_proper_names_come_from_multiword_capitalised_runs():
    corpus = json.loads((Path(__file__).parents[3] / "tests/fixtures/translation-corpus.json").read_text("utf-8"))
    text = next(source["text"] for source in corpus["sources"] if source["id"] == "names")
    names = fidelity_module.proper_names(text)
    for expected in ["Phạm Ngọc Thạch", "Nguyễn Văn Chiêm", "Hai Bà Trưng", "Dinh Độc Lập", "Bến Bạch Đằng"]:
        assert expected in names
    # A capitalised word that only starts a sentence is not a name.
    assert not any(name.startswith(("Trung tâm", "Khách")) for name in names)


def test_names_numbers_and_flags():
    source = "Điểm hẹn ở số 25 đường Lê Thánh Tôn, gần Nguyễn Huệ. Hành lang rộng 2,5 mét, dựng năm 1.925."
    output = "The meeting point is at 25 Le Thanh Ton Street. The hall is 2.5 metres wide, built in 1,925 and 1998."
    report = fidelity_module.fidelity(source, output, names=["Lê Thánh Tôn", "Nguyễn Huệ"])
    assert report["names"] == {"total": 2, "exact": 0, "without_diacritics": 1, "missing": ["Nguyễn Huệ"]}
    assert report["numbers"] == {"total": 3, "missing": [], "added": ["1998"]}
    assert report["flags"] == ["names_missing", "numbers_added"]
    assert "reference" not in report


def test_english_number_words_satisfy_missing_digits_but_never_add():
    source = "Khu này có 3 tầng, 12 phòng và hành lang rộng 2,5 mét."
    output = "It has three floors, twelve rooms and a corridor 2. 5 metres wide. No one is there."
    report = fidelity_module.number_report(source, output, "en")
    # The broken decimal is a real defect; spelled-out counts are not.
    assert report == {"total": 3, "missing": ["25"], "added": ["2", "5"]}
    assert fidelity_module.number_report(source, output, "fr")["missing"] == ["12", "25", "3"]


def test_chrf_orders_closer_translations_higher():
    reference = "The park has riverside paths for pedestrians and benches for visitors."
    assert fidelity_module.chrf(reference, reference) == 100
    close = fidelity_module.chrf("The park has riverside walkways and benches for visitors.", reference)
    far = fidelity_module.chrf("Opening hours are not listed.", reference)
    assert 100 > close > far >= 0
    scored = fidelity_module.fidelity("Công viên.", "The park.", reference="The park.", reference_reviewed=True)
    assert scored["reference"] == {"chrf": 100.0, "reviewed": True}


def test_automatic_criteria_require_validator_numbers_and_names():
    evaluate = script("evaluate_fidelity")
    good = {"status": "passed", "timings": {"generation_seconds": 4},
            "fidelity": {"names": {"total": 2, "exact": 1, "without_diacritics": 1, "missing": []},
                         "numbers": {"missing": [], "added": []}}}
    assert evaluate.summarize([good])["meets_automatic_criteria"] is True
    invented = {**good, "fidelity": {**good["fidelity"], "numbers": {"missing": [], "added": ["1998"]}}}
    assert evaluate.summarize([good, invented])["meets_automatic_criteria"] is False
    lost = {**good, "fidelity": {**good["fidelity"], "names": {"total": 10, "exact": 5, "without_diacritics": 0,
                                                             "missing": ["x"] * 5}}}
    assert evaluate.summarize([lost])["names_kept_rate"] == 0.5
    assert evaluate.summarize([lost])["meets_automatic_criteria"] is False
    rejected = {"status": "rejected", "timings": {"generation_seconds": 3}, "issue_codes": ["source_copy"]}
    summary = evaluate.summarize([good, rejected])
    assert (summary["validator_passed"], summary["meets_automatic_criteria"]) == (1, False)


def test_export_includes_only_publicly_approved_pairs(env):
    client, factory, _ = env
    login(client, "admin")
    # French has no approved text, so only English becomes a reference.
    approved = place(client, "Đã duyệt")
    place(client, "Bản nháp", published=False)
    exporter = script("export_reviewed_pairs")
    with factory() as db:
        items = exporter.reviewed_pairs(db, ["en", "fr"])
    assert len(items) == 1
    item = items[0]
    assert item["id"].startswith("reviewed-") and approved["id"] not in json.dumps(item)
    assert item["source"]["text"] == "Nội dung kiểm thử."
    assert item["references"] == {"en": {"title": "English", "text": "Test narration.", "reviewed": True}}
