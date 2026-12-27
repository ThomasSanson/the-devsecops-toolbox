"""Remove repository credentials from native SARIF reports before publication."""

import json
import os
import sys
from pathlib import Path
from urllib.parse import urlsplit


def sanitize_report(report):
    document = json.loads(report.read_text(encoding="utf-8"))
    changed = False
    for run in document.get("runs", []):
        for source in run.get("versionControlProvenance", []):
            uri = source.get("repositoryUri")
            # A project without a Git remote gets a null address: nothing to clean.
            if not isinstance(uri, str):
                continue
            parts = urlsplit(uri)
            if "@" in parts.netloc:
                source["repositoryUri"] = parts._replace(
                    netloc=parts.netloc.rsplit("@", 1)[-1]
                ).geturl()
                changed = True
    if changed:
        report.write_text(
            json.dumps(document, ensure_ascii=False, indent=2) + "\n",
            encoding="utf-8",
        )


def refuse_walk_error(error):
    raise error


def main():
    reports = 0
    try:
        for directory, folders, files in os.walk(
            os.environ["REPORT_OUTPUT_FOLDER"], onerror=refuse_walk_error
        ):
            for name in folders + files:
                entry = Path(directory, name)
                if entry.is_symlink() or (
                    name.endswith(".sarif") and not entry.is_file()
                ):
                    raise ValueError("Reports must contain regular files.")
            for name in files:
                if name.endswith(".sarif"):
                    sanitize_report(Path(directory, name))
                    reports += 1
    except (OSError, ValueError, TypeError, AttributeError):
        print("SARIF cleanup failed; raw reports remain private.", file=sys.stderr)
        return 1
    print(f"Sanitized repository provenance in {reports} SARIF report(s).")
    return 0


if __name__ == "__main__":
    sys.exit(main())
