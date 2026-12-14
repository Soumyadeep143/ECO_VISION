#!/usr/bin/env python3
"""Fail if a built artifact ships anything credential-shaped.

`vercel build --prod` does not apply .vercelignore, so the artifact is the only
thing worth checking: whatever is in it is what would ship. Filenames are a
convention; the patterns below match values.

Usage: python3 scripts/check_artifact.py [artifact-dir]   (default .vercel/output)
"""
from __future__ import annotations

import json
import os
import re
import sys
from pathlib import Path

SECRET_PATTERNS = {
    "google-api-key": re.compile(r"AIza[0-9A-Za-z_\-]{35}"),
    "openai-key": re.compile(r"\bsk-[A-Za-z0-9_-]{20,}"),
    "anthropic-key": re.compile(r"\bsk-ant-[A-Za-z0-9_\-]{20,}"),
    "github-token": re.compile(r"\b(gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})"),
    "aws-access-key": re.compile(r"\bAKIA[0-9A-Z]{16}\b"),
    "slack-token": re.compile(r"\bxox[baprs]-[A-Za-z0-9-]{10,}"),
    "jwt": re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}"),
    "private-key": re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----"),
    "postgres-uri": re.compile(r"postgres(?:ql)?://[^\s:@/]+:[^\s@/]{6,}@"),
    "supabase-service-role": re.compile(r"service_role[^\n]{0,40}eyJ[A-Za-z0-9_\-]{10,}"),
}
PLACEHOLDER = re.compile(r"(your[-_ ]?|example|placeholder|dummy|changeme|xxx+|<[^>]+>|\.\.\.|REDACTED)", re.I)
PUBLIC_PREFIXES = ("VITE_", "REACT_APP_", "NEXT_PUBLIC_")
TEXT_SUFFIXES = {".js", ".mjs", ".cjs", ".json", ".html", ".css", ".txt", ".map", ".svg", ".xml"}


def scan_text(text: str) -> list[tuple[str, str]]:
    hits = []
    for name, pattern in SECRET_PATTERNS.items():
        for match in pattern.finditer(text):
            line = text[max(0, match.start() - 80) : match.end() + 80]
            if PLACEHOLDER.search(match.group(0)) or PLACEHOLDER.search(line):
                continue
            hits.append((name, match.group(0)[:12] + "…"))
            break
    return hits


def env_files(repo: Path) -> list[Path]:
    """Every env file a build could read: examples, real ones, and the pulled set."""
    candidates = []
    for base in (repo, repo / "frontend", repo / ".vercel"):
        if not base.is_dir():
            continue
        for path in base.glob(".env*"):
            if path.is_file():
                candidates.append(path)
    return sorted(set(candidates))


def public_env_values(repo: Path) -> list[tuple[str, str, str]]:
    """Build-time-public variables and their values, from the environment and files."""
    found: list[tuple[str, str, str]] = []
    for name, value in os.environ.items():
        if name.startswith(PUBLIC_PREFIXES):
            found.append((name, value, "process environment"))
    for path in env_files(repo):
        for line in path.read_text(errors="ignore").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            name, value = line.split("=", 1)
            name = name.strip().removeprefix("export ").strip()
            if name.startswith(PUBLIC_PREFIXES):
                found.append((name, value.strip().strip('"').strip("'"), str(path)))
    return found


def main() -> int:
    root = Path(sys.argv[1] if len(sys.argv) > 1 else ".vercel/output")
    if not root.is_dir():
        print(f"FAIL: artifact directory {root} does not exist; run `vercel build --prod` first")
        return 2

    files = [path for path in root.rglob("*") if path.is_file()]
    env_shaped = [str(p.relative_to(root)) for p in files if p.name.startswith(".env") or p.suffix in {".env"}]
    cache_shaped = [str(p.relative_to(root)) for p in files if "__pycache__" in p.parts or p.suffix == ".pyc"]

    mapped = 0
    for candidate in ("config.json", "builds.json"):
        path = root / candidate
        if not path.exists():
            continue
        try:
            data = json.loads(path.read_text())
        except json.JSONDecodeError:
            continue
        mapped += len(re.findall(r'"filePathMap"', path.read_text()))
        del data

    findings: list[tuple[str, str, str]] = []
    for path in files:
        if path.suffix not in TEXT_SUFFIXES:
            continue
        try:
            text = path.read_text(errors="ignore")
        except OSError:
            continue
        for name, sample in scan_text(text):
            findings.append((str(path.relative_to(root)), name, sample))

    repo = Path(".")
    public_env = public_env_values(repo)
    public_vars = sorted({f"{name} ({where})" for name, value, where in public_env if scan_text(value)})
    print(f"public build-time variables found: {len(public_env)} {sorted({n for n, _, _ in public_env})}")

    print(f"artifact: {root}")
    print(f"files: {len(files)}")
    print(f"filePathMap entries: {mapped}")
    print(f"env-shaped files: {len(env_shaped)} {env_shaped[:5]}")
    print(f"cache-shaped files: {len(cache_shaped)} {cache_shaped[:5]}")
    print(f"public build-time variables holding a secret-shaped value: {len(public_vars)} {public_vars[:5]}")
    for path, name, sample in findings[:20]:
        print(f"  CREDENTIAL-SHAPED {name} in {path}: {sample}")
    print(f"credential-shaped matches: {len(findings)}")
    ok = not findings and not public_vars
    print("PASS" if ok else "FAIL")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
