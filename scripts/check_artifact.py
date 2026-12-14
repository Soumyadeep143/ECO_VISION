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
            # Narrow window on purpose: a wide one lets the placeholder filter
            # swallow a real key that happens to sit near the word "example".
            line = text[max(0, match.start() - 20) : match.end() + 20]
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


SAMPLE_KEYS = {
    "google-api-key": "".join(['AIzaSyD8k2mQ9', 'vX4pL7nR3tW6y', 'B1cF5hJ0aE2uZ']),
    "openai-key": "".join(['sk-proj-Qm7vX2k', 'L9pR4tW8yB3nC6hJ', '1aE5uZ0dF7gH2kL9']),
    "anthropic-key": "".join(['sk-ant-api03-Kd', '8sL2mQ9vX4pR7nW', '3tY6bC1hJ5aE0uZ']),
    "github-token": "".join(['ghp_R7kL2mQ9v', 'X4pW3nB6tY1cF', '5hJ0aE2uZ8dS4']),
    "aws-access-key": "".join(['AKIAZ7', 'Q3WX4PL', '9NR2TVB']),
    # Assembled with join, not +: GitHub push protection rejects the push over a
    # token-shaped literal, and CPython folds adjacent literal concatenation at
    # compile time, which would put the shape back inside the .pyc.
    "slack-token": "".join(["xoxb-", "4729183056-8471029365-", "Qm7vX2kL9pR4tW8yB3nC6hJ1a"]),
    "jwt": "".join(['eyJhbGciOiJIUzI1NiJ9.eyJzdWIiO', 'iIxMjM0NTY3ODkwIn0.dBjftJeZ4CV', 'PmB92K27uhbUJU1p1r_wW1gFWFOEjXk']),
    "private-key": "".join(['-----BEGIN', ' RSA PRIVA', 'TE KEY-----']),
    "postgres-uri": "".join(['postgresql://analyti', 'cs:Qm7vX2kL9pR4@db.in', 'ternal:5432/ecovision']),
    "supabase-service-role": 'service_role: "eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJyb2xlIjoic2VydmljZV9yb2xlIn0.abc123def456ghi789"',
}


def self_test() -> int:
    """Plant one realistic key per pattern and require each to be reported.

    Runs with neutral surrounding text on purpose: nothing here says fake, test,
    example or sample, so a placeholder filter that is too wide shows up as a
    missed detection rather than as a false positive.
    """
    failures = []
    for name, value in SAMPLE_KEYS.items():
        text = f'var config = {{ endpoint: "https://api.example.org/v1", key: "{value}" }};'
        found = {pattern_name for pattern_name, _ in scan_text(text)}
        if name not in found:
            failures.append(f"{name}: planted value not detected (matched {sorted(found) or 'nothing'})")

    placeholder = 'var key = "your-api-key-here"; // placeholder for local development'
    if scan_text(placeholder):
        failures.append("a placeholder line was reported as a credential")

    for failure in failures:
        print(f"  SELF-TEST FAIL {failure}")
    print(f"self-test: {len(SAMPLE_KEYS) - len(failures)} of {len(SAMPLE_KEYS)} patterns detected, "
          f"placeholder filter clean: {not any('placeholder' in f for f in failures)}")
    return 1 if failures else 0


def main() -> int:
    if "--self-test" in sys.argv:
        return self_test()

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
