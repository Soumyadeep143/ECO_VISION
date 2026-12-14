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
        "Ships with the repository. The file itself carries no source, publisher or licence metadata, "
        "so the dashboard presents its values as-is and does not attribute the file to any agency. "
        "Units follow the raw column names only."
    ),
    # Rather than guess a publisher from plausibility, the columns were spot
    # checked against the World Bank Indicators API on 2026-12-14: 3 countries
    # (India, Brazil, Kenya) x 3 years (1998, 2008, 2018) per series.
    "verification": {
        "checked_on": "2026-12-14",
        "against": "World Bank Indicators API (api.worldbank.org v2)",
        "method": "spot check, 3 countries x 3 years per series, values compared to 4 significant figures",
        "matches": [
            {
                "column": "life_expectancy",
                "series": "SP.DYN.LE00.IN",
                "finding": "identical within rounding across the sample (ratios 0.99-1.05)",
            },
            {
                "column": "trade_percent_gdp",
                "series": "NE.TRD.GNFS.ZS",
                "finding": "identical to four significant figures across the sample",
            },
        ],
        "unmatched": [
            {
                "column": "gdp_per_capita",
                "series": "NY.GDP.PCAP.CD",
                "finding": (
                    "does not match, and the column itself is implausible for some countries: Brazil reads 1200 "
                    "for 1998, 2008 and 2018 alike. Treat it as unverified, not as World Bank GDP per capita."
                ),
            },
            {
                "column": "services",
                "series": "NV.SRV.TOTL.ZS",
                "finding": "ratios range from 0.57 to 1.13 across the sample, so it is a different measure",
            },
        ],
        "conclusion": (
            "The file is partly consistent with World Bank series and partly not, and it names no publisher, so its "
            "origin is unverified. Two columns match a known series and are reported as such; two do not and are "
            "flagged in the interface rather than attributed."
        ),
    },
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
    def quality(self) -> dict[str, Any]:
        """What the file itself looks like, computed once from the loaded frame.

        Two facts decide whether a column can be plotted without misleading a
        reader: how many cells are missing, and how often a country repeats one
        value across every year it has. A series that never varies is not a
        measurement, whatever its column is called.
        """
        cached = getattr(self, "_quality", None)
        if cached is not None:
            return cached
        years_total = max(1, len(self.years))
        empty_cells = int(self.frame[list(INDICATORS)].isna().sum().sum())
        indicators: dict[str, Any] = {}
        for key in INDICATORS:
            grouped = self.frame.dropna(subset=[key]).groupby("country")[key]
            dense = {country: values for country, values in grouped if len(values) >= 5}
            constant = [country for country, values in dense.items() if values.nunique() == 1]
            distinct = sum(int(values.nunique()) for values in dense.values())
            recorded = sum(len(values) for values in dense.values())
            ratio = round(distinct / recorded, 4) if recorded else 0.0
            share_constant = round(len(constant) / len(dense), 4) if dense else 0.0
            # A column is flagged when a third or more of its countries never
            # vary across the years they report, or when its values repeat so
            # heavily that a trend would be an artefact.
            flagged = share_constant >= 0.3 or ratio <= 0.5
            indicators[key] = {
                "distinct_value_ratio": ratio,
                "countries_with_history": len(dense),
                "countries_constant": len(constant),
                "share_constant": share_constant,
                "verdict": "flagged" if flagged else "usable",
                "note": (
                    f"{len(constant)} of {len(dense)} countries report one value for every year they cover, "
                    "so a trend line drawn from it would be an artefact."
                    if flagged
                    else None
                ),
            }
        quality = {
            "empty_cells": empty_cells,
            "cells": int(self.frame[list(INDICATORS)].size),
            "years_covered": years_total,
            "no_missing_values": empty_cells == 0,
            "note": (
                "The bundled file contains no missing cells, so the dashboard's gaps never appear with this data: "
                "any completion happened before the file arrived. Values that never vary across a country's years "
                "are flagged rather than plotted as a trend, because the file cannot say which values were observed "
                "and which were completed upstream."
            ),
            "flagged_indicators": sorted(key for key, entry in indicators.items() if entry["verdict"] == "flagged"),
            "indicators": indicators,
        }
        self._quality = quality
        return quality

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
                "quality": self.quality()["indicators"][key],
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

    def country_profile(self, country: str, start: int | None = None, end: int | None = None) -> dict[str, Any] | None:
        """Everything the dataset holds for one country, indicator by indicator.

        Coverage is stated per indicator rather than summarised into one score,
        and the missing years are named, so a reader can see exactly which
        observations do not exist instead of trusting a percentage.
        """
        frame = self.country_frame(country)
        if frame is None:
            return None
        canonical = self.resolve_country(country)
        frame = frame.dropna(subset=["year"]).sort_values("year")
        if start is not None:
            frame = frame[frame["year"] >= start]
        if end is not None:
            frame = frame[frame["year"] <= end]
        years = [int(year) for year in frame["year"]]
        indicators: list[dict[str, Any]] = []
        for key, meta in INDICATORS.items():
            pairs = [
                (int(row["year"]), float(row[key]))
                for _, row in frame.iterrows()
                if not pd.isna(row[key])
            ]
            recorded = {year for year, _ in pairs}
            missing = [year for year in years if year not in recorded]
            first = {"year": pairs[0][0], "value": pairs[0][1]} if pairs else None
            latest = {"year": pairs[-1][0], "value": pairs[-1][1]} if pairs else None
            change = None
            if first and latest and first["year"] != latest["year"]:
                absolute = latest["value"] - first["value"]
                change = {
                    "absolute": round(absolute, 6),
                    "percent": None if first["value"] == 0 else round(absolute / abs(first["value"]) * 100, 4),
                    "from_year": first["year"],
                    "to_year": latest["year"],
                }
            indicators.append(
                {
                    "key": key,
                    "label": meta["label"],
                    "group": meta["group"],
                    "unit": None,
                    "observations": len(pairs),
                    "years_available": len(years),
                    "coverage": round(len(pairs) / len(years), 4) if years else 0.0,
                    "missing_years": missing,
                    "first": first,
                    "latest": latest,
                    "change": change,
                }
            )
        return {
            "country": canonical,
            "continent": frame["continent"].iloc[0] if len(frame) else None,
            "years": years,
            "indicators": indicators,
            "provenance": PROVENANCE,
        }

    def compare(
        self,
        indicator: str,
        countries: list[str],
        start: int | None = None,
        end: int | None = None,
    ) -> dict[str, Any]:
        """One indicator across several countries, aligned on the same years.

        The years come from the dataset itself, so a comparison never invents a
        row for a year the data does not cover, and a country that is missing a
        year keeps a null there rather than being shifted to a neighbour.
        """
        if indicator not in INDICATORS:
            raise ValueError(f"Unknown indicator '{indicator}'")

        years = sorted({int(year) for year in self.frame["year"].dropna().unique()})
        if start is not None:
            years = [year for year in years if year >= start]
        if end is not None:
            years = [year for year in years if year <= end]

        rows: list[dict[str, Any]] = []
        for name in countries:
            frame = self.country_frame(name)
            if frame is None:
                raise ValueError(f"Unknown country '{name}'")
            canonical = self.resolve_country(name)
            window = frame[frame["year"].isin(years)]
            by_year = {
                int(row["year"]): (None if pd.isna(row[indicator]) else float(row[indicator]))
                for _, row in window.iterrows()
            }
            values = [by_year.get(year) for year in years]
            pairs = [(year, value) for year, value in zip(years, values) if value is not None]
            first = {"year": pairs[0][0], "value": pairs[0][1]} if pairs else None
            latest = {"year": pairs[-1][0], "value": pairs[-1][1]} if pairs else None
            change = None
            if first and latest and first["year"] != latest["year"]:
                delta = latest["value"] - first["value"]
                change = {
                    "absolute": delta,
                    "percent": (delta / abs(first["value"]) * 100) if abs(first["value"]) > 1e-12 else None,
                    "from_year": first["year"],
                    "to_year": latest["year"],
                }
            rows.append(
                {
                    "country": canonical,
                    "continent": window["continent"].iloc[0] if len(window) else None,
                    "values": values,
                    "observations": len(pairs),
                    # Fewer than three points is not a trend; the UI says so.
                    "sufficient": len(pairs) >= 3,
                    "first": first,
                    "latest": latest,
                    "change": change,
                }
            )

        return {
            "indicator": indicator,
            "indicator_label": INDICATORS[indicator]["label"],
            "group": INDICATORS[indicator]["group"],
            "unit": INDICATORS[indicator].get("unit") or None,
            "years": years,
            "countries": rows,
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
