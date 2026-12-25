"""Canonical class naming: Playgroup/Nursery/Prep, then Grade 1..12.

Legacy "Class N" (and grade/class variants) map to "Grade N" everywhere so
dropdowns never show Grade 5 and Class 5 as two different classes.
"""
import re

CANONICAL_CLASSES = ["Playgroup", "Nursery", "Prep"] + [
    f"Grade {n}" for n in range(1, 13)
]
_ORDER = {name: i for i, name in enumerate(CANONICAL_CLASSES)}
_NUMERIC = re.compile(r"^(?:class|grade)\s*[-_]?\s*(\d{1,2})$", re.I)
_EARLY = {"playgroup": "Playgroup", "play group": "Playgroup",
          "nursery": "Nursery", "prep": "Prep", "pre-primary": "Prep"}


def canonical_class_name(name):
    if name is None:
        return name
    text = " ".join(str(name).strip().split())
    if not text:
        return text
    m = _NUMERIC.match(text)
    if m:
        return f"Grade {int(m.group(1))}"
    return _EARLY.get(text.lower(), text)


def class_aliases(name):
    """All stored spellings that mean the same class as `name`."""
    canon = canonical_class_name(name)
    aliases = {canon, str(name).strip()}
    m = _NUMERIC.match(canon or "")
    if m:
        n = int(m.group(1))
        aliases |= {f"Grade {n}", f"Class {n}", f"grade {n}", f"class {n}"}
    return sorted(a for a in aliases if a)


def class_order_key(name):
    canon = canonical_class_name(name)
    return (_ORDER.get(canon, 100), canon.lower())


def dedupe_classes(names):
    seen, out = set(), []
    for name in names:
        canon = canonical_class_name(name)
        if canon and canon not in seen:
            seen.add(canon); out.append(canon)
    return out
