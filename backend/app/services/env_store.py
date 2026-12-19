"""Liest und schreibt die lokale .env-Datei, ohne Kommentare oder unbekannte Zeilen zu verlieren."""

from __future__ import annotations

import os
import re
import shutil
import tempfile
from pathlib import Path

_KEY_RE = re.compile(r"^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=")
_PLAIN_RE = re.compile(r"^[^\s#\"'`$\\]*$")
_HEADER = "# Von Media DNA verwaltet (Einstellungen im Dashboard). Diese Datei nie einchecken.\n"


def format_env_value(value: str) -> str:
    """Formatiert einen Wert so, dass python-dotenv (pydantic-settings) ihn unveraendert zuruecklaesst."""
    if "\n" in value or "\r" in value or "\x00" in value:
        raise ValueError("Werte duerfen keine Zeilenumbrueche enthalten.")
    if value == "" or _PLAIN_RE.match(value):
        return value
    if "'" not in value:
        return f"'{value}'"
    escaped = value.replace("\\", "\\\\").replace('"', '\\"')
    return f'"{escaped}"'


def _newline(text: str) -> str:
    return "\r\n" if "\r\n" in text else "\n"


def update_env_file(path: Path, updates: dict[str, str | None]) -> None:
    """`None` entfernt den Schluessel, ein String setzt ihn. Alle anderen Zeilen bleiben unveraendert."""
    existed = path.exists()
    text = path.read_bytes().decode("utf-8-sig") if existed else ""  # Bytes: Zeilenenden nicht umwandeln
    nl = _newline(text)
    lines = text.splitlines()

    pending = dict(updates)
    out: list[str] = []
    for line in lines:
        m = _KEY_RE.match(line)
        key = m.group(1) if m else None
        if key is not None and key in pending:
            new = pending.pop(key)
            if new is not None:
                out.append(f"{key}={format_env_value(new)}")
            continue
        out.append(line)

    for key, new in pending.items():
        if new is not None:
            out.append(f"{key}={format_env_value(new)}")

    if not existed:
        out.insert(0, _HEADER.rstrip("\n"))

    body = nl.join(out) + nl
    path.parent.mkdir(parents=True, exist_ok=True)
    if existed:
        shutil.copy2(path, path.with_name(path.name + ".bak"))

    fd, tmp_name = tempfile.mkstemp(prefix=".env.", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="") as fh:
            fh.write(body)
        os.replace(tmp_name, path)
    except Exception:
        try:
            os.unlink(tmp_name)
        except OSError:
            pass
        raise
