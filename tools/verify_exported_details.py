"""Check saved job descriptions against the same day's original material."""
import argparse
from collections import Counter
from datetime import date
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def indexed_details(path, errors, label):
    rows = json.loads(path.read_bytes())
    if not isinstance(rows, list):
        raise ValueError("unexpected material format")
    result = {}
    for row in rows:
        if not isinstance(row, dict):
            raise ValueError("unexpected job format")
        key, detail = row.get("job_id"), row.get("detail")
        if not isinstance(key, str) or not key.strip():
            errors[f"{label}_missing_id"] += 1
            continue
        if key in result:
            errors[f"{label}_duplicate_id"] += 1
        if not isinstance(detail, str) or not detail.strip():
            errors[f"{label}_empty_detail"] += 1
        result[key] = detail
    return result


def verify(root, day, pool_path=None, export_path=None):
    errors = Counter()
    reports = root / "reports"
    pool = pool_path or reports / f"{day}.candidates.json"
    export = export_path or reports / f"{day}.json"
    original = indexed_details(pool, errors, "pool")
    exported = indexed_details(export, errors, "export")
    for key, text in exported.items():
        if key not in original:
            errors["missing_from_pool"] += 1
        elif original[key] != text:
            errors["changed_description"] += 1
    state = "mismatch" if errors else "matched" if exported else "empty_export"
    return {"date": day, "status": state, "pool": len(original), "exported": len(exported), "errors": dict(errors)}


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--date", type=date.fromisoformat, required=True)
    parser.add_argument("--pool", type=Path, help="Override the prepared candidate JSON path")
    parser.add_argument("--export", type=Path, help="Override the published JSON path")
    args = parser.parse_args()
    day = args.date.isoformat()
    try:
        outcome = verify(ROOT, day, args.pool, args.export)
    except (OSError, ValueError, UnicodeError) as error:
        outcome = {"date": day, "status": "unverified", "reason": type(error).__name__}
    print(json.dumps(outcome, ensure_ascii=False))
    raise SystemExit(0 if outcome["status"] == "matched" else 2)
