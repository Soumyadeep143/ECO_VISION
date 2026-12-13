"""Deterministic, computed observations about a series.

Everything in this module is arithmetic over the selected rows: no language
model is involved, so these statements can be reproduced from the data.
"""
from __future__ import annotations

from typing import Any

import numpy as np


def describe(years: list[int], values: list[float], label: str) -> dict[str, Any]:
    pairs = [(y, v) for y, v in zip(years, values) if v is not None]
    if len(pairs) < 2:
        return {"indicator": label, "facts": [], "summary": "Not enough observations to describe a trend."}

    ys = np.array([p[0] for p in pairs], dtype=float)
    vs = np.array([p[1] for p in pairs], dtype=float)
    first_year, first_value = pairs[0]
    last_year, last_value = pairs[-1]
    change = last_value - first_value
    pct = (change / abs(first_value) * 100) if abs(first_value) > 1e-12 else None
    span = last_year - first_year
    cagr = None
    if span > 0 and first_value > 0 and last_value > 0:
        cagr = (pow(last_value / first_value, 1 / span) - 1) * 100

    slope = float(np.polyfit(ys, vs, 1)[0])
    peak_index = int(np.argmax(vs))
    trough_index = int(np.argmin(vs))

    yoy = np.diff(vs)
    biggest_rise = int(np.argmax(yoy)) if yoy.size else None
    biggest_fall = int(np.argmin(yoy)) if yoy.size else None

    facts = [
        {
            "label": "Change over the selected range",
            "value": f"{change:,.3f}",
            "detail": f"{first_value:,.3f} in {first_year} to {last_value:,.3f} in {last_year}"
            + (f" ({pct:+.1f}%)" if pct is not None else ""),
        },
        {
            "label": "Average yearly change",
            "value": f"{slope:+,.4f}/yr",
            "detail": "Least-squares slope of the observed points" + (f", compound {cagr:+.2f}%/yr" if cagr is not None else ""),
        },
        {
            "label": "Highest observed",
            "value": f"{vs[peak_index]:,.3f}",
            "detail": f"in {int(ys[peak_index])}",
        },
        {
            "label": "Lowest observed",
            "value": f"{vs[trough_index]:,.3f}",
            "detail": f"in {int(ys[trough_index])}",
        },
    ]

    if yoy.size:
        rise_i = int(biggest_rise)
        fall_i = int(biggest_fall)
        facts.append(
            {
                "label": "Largest single-year rise",
                "value": f"{yoy[rise_i]:+,.3f}",
                "detail": f"{int(ys[rise_i])} to {int(ys[rise_i + 1])}",
            }
        )
        facts.append(
            {
                "label": "Largest single-year fall",
                "value": f"{yoy[fall_i]:+,.3f}",
                "detail": f"{int(ys[fall_i])} to {int(ys[fall_i + 1])}",
            }
        )

    direction = "rising" if slope > 0 else ("falling" if slope < 0 else "flat")
    summary = (
        f"{label} is {direction} across {int(ys[0])}-{int(ys[-1])}, "
        f"averaging {slope:+,.4f} per year over {len(pairs)} observations."
    )
    return {"indicator": label, "facts": facts, "summary": summary}
