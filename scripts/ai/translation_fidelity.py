"""Fidelity signals for narration translations: names, numbers, length and meaning.

These are review aids for the administrator, not an acceptance decision. A
landmark name can be translated correctly ("Dinh Độc Lập" as "Independence
Palace"), so a missing name is flagged for review rather than rejected. Numbers
are compared as digit sequences, so "1.880" and "1,880" match; numbers written
out as words are recognised for English only. The reference score is only quality evidence
when the reference translation was reviewed by a person.
"""

import re
import unicodedata
from collections import Counter

FIDELITY_VERSION = "fidelity-v2"
_WORD = re.compile(r"[^\W\d_]+(?:-[^\W\d_]+)*")
_NUMBER = re.compile(r"\d+(?:[.,]\d+)*")


def fold(text: str) -> str:
    """Case- and diacritic-insensitive form, with đ treated as d."""
    decomposed = unicodedata.normalize("NFD", text.replace("đ", "d").replace("Đ", "D"))
    return "".join(c for c in decomposed if not unicodedata.combining(c)).casefold()


def proper_names(text: str) -> list[str]:
    """Runs of two or more capitalised words, e.g. street and landmark names."""
    names, run, last_end = [], [], None

    def flush():
        if len(run) >= 2:
            names.append(" ".join(run))
        run.clear()

    for match in _WORD.finditer(text):
        word = match.group()
        adjacent = last_end is not None and re.fullmatch(r"[  ]+", text[last_end:match.start()])
        if word[0].isupper():
            if run and not adjacent:
                flush()
            run.append(word)
        else:
            flush()
        last_end = match.end()
    flush()
    return list(dict.fromkeys(names))


def name_report(source: str, output: str, names: list[str] | None = None) -> dict:
    expected = names if names is not None else proper_names(source)
    folded = fold(output)
    exact = [name for name in expected if name in output]
    plain = [name for name in expected if name not in output and fold(name) in folded]
    missing = [name for name in expected if name not in exact and name not in plain]
    return {"total": len(expected), "exact": len(exact), "without_diacritics": len(plain), "missing": missing}


_EN_WORDS = {word: value for value, word in enumerate(
    "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen "
    "sixteen seventeen eighteen nineteen twenty".split())} | {
    "thirty": 30, "forty": 40, "fifty": 50, "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}


def numbers(text: str) -> Counter:
    return Counter(re.sub(r"[.,]", "", value) for value in _NUMBER.findall(text))


def number_report(source: str, output: str, locale: str = "") -> dict:
    expected, actual = numbers(source), numbers(output)
    missing = expected - actual
    if locale.split("-")[0] == "en" and missing:
        # "3 tầng" may correctly read "three floors". Words only satisfy a
        # missing digit; they never count as an invented number ("no one").
        words = Counter(str(_EN_WORDS[word]) for word in re.findall(r"[a-z]+", output.casefold()) if word in _EN_WORDS)
        missing -= words
    return {"total": sum(expected.values()), "missing": sorted(missing.elements()),
            "added": sorted((actual - expected).elements())}


def chrf(hypothesis: str, reference: str, order: int = 6, beta: float = 2.0) -> float:
    """Character n-gram F-score (chrF, whitespace ignored), 0-100."""
    hyp, ref = re.sub(r"\s+", "", hypothesis), re.sub(r"\s+", "", reference)
    precisions, recalls = [], []
    for n in range(1, order + 1):
        h = Counter(hyp[i:i + n] for i in range(len(hyp) - n + 1))
        r = Counter(ref[i:i + n] for i in range(len(ref) - n + 1))
        if not h or not r:
            continue
        overlap = sum((h & r).values())
        precisions.append(overlap / sum(h.values()))
        recalls.append(overlap / sum(r.values()))
    if not precisions:
        return 0.0
    p, r = sum(precisions) / len(precisions), sum(recalls) / len(recalls)
    if p + r == 0:
        return 0.0
    return round(100 * (1 + beta ** 2) * p * r / (beta ** 2 * p + r), 2)


def fidelity(source: str, output: str, *, names: list[str] | None = None, locale: str = "",
             reference: str | None = None, reference_reviewed: bool = False) -> dict:
    report = {
        "version": FIDELITY_VERSION,
        "names": name_report(source, output, names),
        "numbers": number_report(source, output, locale),
        "length_ratio": round(len(output) / len(source), 3) if source else None,
    }
    flags = []
    if report["names"]["missing"]:
        flags.append("names_missing")
    if report["numbers"]["missing"]:
        flags.append("numbers_missing")
    if report["numbers"]["added"]:
        flags.append("numbers_added")
    if reference is not None:
        report["reference"] = {"chrf": chrf(output, reference), "reviewed": reference_reviewed}
    report["flags"] = flags
    return report
