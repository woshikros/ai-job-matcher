"""Local, date-scoped collection evidence. Contains no candidate facts."""
import json
from pathlib import Path
from .runtime_files import atomic_json


def read_record(path):
    try:
        value = json.loads(path.read_text(encoding="utf-8"))
        return value if isinstance(value, dict) else {}
    except (OSError, ValueError):
        return {}


def outcome(summary):
    if summary.get("stopped") or summary.get("not_read") or summary.get("collection_error"):
        return "中断"
    return "完成，有单岗缺失" if summary.get("failures") or summary.get("missing_urls") or summary.get("unavailable") else "完成"


def save_summary(path, summary):
    previous = read_record(path)
    first = previous.get("first_attempt") or {
        "status":outcome(previous or summary), "error":(previous or summary).get("summary","")}
    atomic_json(path, {**summary, "first_attempt":first})


def annotate_attempts(day, rows):
    if not day:
        return rows
    folder = Path("data/collection-cache") / day
    annotated = []
    for row in rows:
        source = row.get("source")
        summary = read_record(folder / f"{source}-collection-summary.json") if source in {"liepin", "zhilian"} else {}
        if summary:
            row = {**row, "first_attempt": summary.get("first_attempt", {}),
                   "outcome": outcome(summary), "summary": summary.get("summary", "")}
        annotated.append(dict(row))
    return annotated
