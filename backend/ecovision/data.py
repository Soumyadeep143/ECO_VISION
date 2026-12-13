"""Dataset loading, validation and query helpers.

The CSV shipped in this repository is the single source of truth for every
number the dashboard shows. Nothing here invents, interpolates or estimates a
reading: a missing cell stays missing and is reported as missing.
"""
from __future__ import annotations

import threading
from pathlib import Path
from typing import Any

import pandas as pd

# Column name -> presentation metadata. `unit` is deliberately left empty for
# columns whose unit the dataset does not document.
INDICATORS: dict[str, dict[str, Any]] = {
    "co2_pcap_cons": {"label": "CO2 per capita", "group": "Emissions", "environmental": True},
    "co2_consump": {"label": "CO2 (aggregate)", "group": "Emissions", "environmental": True},
    "pv_est": {"label": "Solar PV estimate", "group": "Energy", "environmental": True},
    "gdp": {"label": "GDP", "group": "Economy", "environmental": False},
    "gdp_per_capita": {"label": "GDP per capita", "group": "Economy", "environmental": False},
    "inflation": {"label": "Inflation", "group": "Economy", "environmental": False},
    "services": {"label": "Services", "group": "Economy", "environmental": False},
    "service_workers_percent": {"label": "Service workers (%)", "group": "Economy", "environmental": False},
    "trade_percent_gdp": {"label": "Trade (% of GDP)", "group": "Economy", "environmental": False},
    "life_expectancy": {"label": "Life expectancy", "group": "Society", "environmental": False},
    "lex": {"label": "Life expectancy at birth", "group": "Society", "environmental": False},
    "hdi_index": {"label": "HDI index", "group": "Society", "environmental": False},
    "hdi_full": {"label": "HDI (full)", "group": "Society", "environmental": False},
}

REQUIRED_COLUMNS = ["country", "continent", "year", *INDICATORS]

PROVENANCE = {
    "name": "ECO_VISION bundled dataset",
    "file": "backend/datasets/gdpdataset_cleaned.csv",
    "coverage": "1998-2018, 219 countries",
    "note": (
        "Ships with the repository. The file carries no source, publisher or licence metadata, "
        "so the dashboard presents its values as-is and does not attribute them to any agency. "
        "Units follow the raw column names only."
    ),
}


class DatasetError(RuntimeError):
    pass


class Dataset:
    """Immutable in-memory view over the CSV."""

    def __init__(self, path: Path):
        self.path = path
        self.frame: pd.DataFrame = pd.DataFrame()
        self._by_country: dict[str, pd.DataFrame] = {}
        self._canonical: dict[str, str] = {}
        self.years: list[int] = []
        self.countries: list[str] = []
        self.continents: list[str] = []
        self.warnings: list[str] = []

    def load(self) -> "Dataset":
        if not self.path.exists():
            raise DatasetError(f"Dataset not found at {self.path}")
        frame = pd.read_csv(self.path)
        missing = [c for c in REQUIRED_COLUMNS if c not in frame.columns]
        if missing:
            raise DatasetError(f"Dataset is missing required columns: {', '.join(missing)}")

        frame = frame[REQUIRED_COLUMNS].copy()
        frame["country"] = frame["country"].astype(str).str.strip()
        frame["continent"] = frame["continent"].astype(str).str.strip()
        frame["year"] = pd.to_numeric(frame["year"], errors="coerce")
        frame = frame.dropna(subset=["country", "year"])
        frame["year"] = frame["year"].astype(int)
        for col in INDICATORS:
            frame[col] = pd.to_numeric(frame[col], errors="coerce")

        duplicates = int(frame.duplicated(subset=["country", "year"]).sum())
        if duplicates:
            self.warnings.append(f"{duplicates} duplicate country-year rows collapsed to the last value")
            frame = frame.drop_duplicates(subset=["country", "year"], keep="last")

        frame = frame.sort_values(["country", "year"]).reset_index(drop=True)

        self.frame = frame
        self.years = sorted(frame["year"].unique().tolist())
        self.countries = sorted(frame["country"].unique().tolist())
        self.continents = sorted(frame["continent"].unique().tolist())
        self._canonical = {c.lower(): c for c in self.countries}
        self._by_country = {
            name: group.reset_index(drop=True) for name, group in frame.groupby("country", sort=False)
        }
        return self

    # -- lookups ---------------------------------------------------------
    def resolve_country(self, raw: str | None) -> str | None:
        if not raw:
            return None
        return self._canonical.get(str(raw).strip().lower())

    def country_frame(self, country: str) -> pd.DataFrame | None:
        canonical = self.resolve_country(country)
        if canonical is None:
            return None
        return self._by_country.get(canonical)

    # -- payloads --------------------------------------------------------
    def meta(self) -> dict[str, Any]:
        stats = {}
        for key in INDICATORS:
            column = self.frame[key].dropna()
            stats[key] = {
                **INDICATORS[key],
                "key": key,
                # The bundled file documents no unit for any column. Rather than
                # invent one, the API says so and the UI repeats it.
                "unit": INDICATORS[key].get("unit") or None,
                "unit_note": None
                if INDICATORS[key].get("unit")
                else "The source file documents no unit for this column; the values are shown exactly as recorded.",
                "observations": int(column.size),
                "min": float(column.min()) if column.size else None,
                "max": float(column.max()) if column.size else None,
                "countries": int(self.frame.loc[self.frame[key].notna(), "country"].nunique()),
            }
        return {
            "countries": self.countries,
            "continents": self.continents,
            "indicators": list(stats.values()),
            "years": {"min": self.years[0], "max": self.years[-1], "all": self.years},
            "dataset": {
                **PROVENANCE,
                "rows": int(len(self.frame)),
                "country_count": len(self.countries),
                "warnings": self.warnings,
            },
        }

    def series(self, country: str, indicators: list[str], start: int | None = None, end: int | None = None):
        frame = self.country_frame(country)
        canonical = self.resolve_country(country)
        if frame is None:
            return None
        if start is not None:
            frame = frame[frame["year"] >= start]
        if end is not None:
            frame = frame[frame["year"] <= end]
        frame = frame.dropna(subset=["year"]).sort_values("year")
        return {
            "country": canonical,
            "continent": frame["continent"].iloc[0] if len(frame) else None,
            "years": frame["year"].astype(int).tolist(),
            "series": {key: [None if pd.isna(v) else float(v) for v in frame[key]] for key in indicators},
            "counts": {key: int(frame[key].notna().sum()) for key in indicators},
        }

    def snapshot(self, indicator: str, year: int) -> dict[str, Any]:
        frame = self.frame[self.frame["year"] == year]
        rows = []
        missing = []
        for country, group in frame.groupby("country", sort=True):
            value = group[indicator].iloc[0]
            if pd.isna(value):
                missing.append(country)
                continue
            rows.append({"country": country, "continent": group["continent"].iloc[0], "value": float(value)})
        values = [r["value"] for r in rows]
        return {
            "indicator": indicator,
            "year": year,
            "rows": rows,
            "missing": missing,
            "value_range": {"min": min(values), "max": max(values)} if values else None,
        }

    def rank(self, indicator: str, year: int, continent: str | None = None, limit: int = 15, order: str = "desc"):
        snap = self.snapshot(indicator, year)
        rows = snap["rows"]
        if continent:
            wanted = continent.strip().lower()
            rows = [r for r in rows if r["continent"].lower() == wanted]
        rows.sort(key=lambda r: r["value"], reverse=(order != "asc"))
        total = len(rows)
        limited = rows[: max(1, limit)]
        for index, row in enumerate(limited, start=1):
            row["rank"] = index
        return {"indicator": indicator, "year": year, "continent": continent, "order": order, "total": total, "rows": limited}

    def coverage(self, country: str, indicator: str) -> int:
        frame = self.country_frame(country)
        if frame is None:
            return 0
        return int(frame[indicator].notna().sum())


_LOCK = threading.Lock()
_INSTANCE: Dataset | None = None


def get_dataset(path: Path | None = None) -> Dataset:
    global _INSTANCE
    if _INSTANCE is None:
        with _LOCK:
            if _INSTANCE is None:
                _INSTANCE = Dataset(path or _default_path()).load()
    return _INSTANCE


def _default_path() -> Path:
    from . import config

    return config.DATASET_PATH


def reset_dataset() -> None:
    """Testing hook."""
    global _INSTANCE
    with _LOCK:
        _INSTANCE = None
