"""Downloadable reports: CSV, PNG and PDF, all carrying provenance."""
from __future__ import annotations

from datetime import datetime, timezone
from io import BytesIO

import pandas as pd
from typing import Any
from xml.sax.saxutils import escape

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
from reportlab.lib import colors  # noqa: E402
from reportlab.lib.pagesizes import A4  # noqa: E402
from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle  # noqa: E402
from reportlab.lib.units import mm  # noqa: E402
from reportlab.platypus import Image as RLImage  # noqa: E402
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle  # noqa: E402

from .data import PROVENANCE, get_dataset  # noqa: E402

INK = "#0E1A14"
MUTED = "#5B6B63"
ACCENT = "#1F7A54"
GRID = "#DCE5DF"


def _timestamp() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")


def compare_csv_bytes(
    indicator: str, countries: list[str], start: int | None, end: int | None
) -> tuple[bytes, str]:
    """One row per year, one column per country, built from the same compare data
    the interface shows so the file and the screen cannot disagree."""
    dataset = get_dataset()
    payload = dataset.compare(indicator, countries, start, end)
    frame = pd.DataFrame({"year": payload["years"]})
    for row in payload["countries"]:
        frame[row["country"]] = row["values"]
    buffer = BytesIO()
    frame.to_csv(buffer, index=False)
    span = f"_{start}-{end}" if start and end else ""
    return buffer.getvalue(), f"ecovision_compare_{indicator}{span}.csv"


def csv_bytes(country: str, indicators: list[str], start: int | None, end: int | None) -> tuple[bytes, str]:
    dataset = get_dataset()
    frame = dataset.country_frame(country)
    if frame is None:
        raise ValueError(f"No dataset rows for '{country}'")
    if start is not None:
        frame = frame[frame["year"] >= start]
    if end is not None:
        frame = frame[frame["year"] <= end]
    columns = ["year", *indicators]
    buffer = BytesIO()
    frame[columns].to_csv(buffer, index=False)
    slug = country.replace(" ", "_")
    if start and end:
        name = f"ecovision_{slug}_{start}-{end}.csv"
    elif start:
        name = f"ecovision_{slug}_from{start}.csv"
    elif end:
        name = f"ecovision_{slug}_to{end}.csv"
    else:
        name = f"ecovision_{slug}.csv"
    return buffer.getvalue(), name



def _flag_state(indicator: str) -> tuple[bool, str | None]:
    """Whether this column is flagged, and the sentence to print if it is."""
    quality = get_dataset().quality()["indicators"].get(indicator)
    if not quality or quality["verdict"] != "flagged":
        return False, None
    note = (
        f"Flagged column: {quality['countries_constant']} of {quality['countries_with_history']} countries "
        "report one value for every year they cover, so the recorded values are plotted without a trend line."
    )
    return True, note

def _figure(
    country: str,
    indicator: str,
    years: list[int],
    values: list[float],
    label: str,
    flagged: bool = False,
    flagged_note: str | None = None,
):
    """One exported chart.

    A flagged column is drawn as its recorded points and nothing else: an export
    that carried a fitted line would undo the refusal the interface makes, and
    the reader of a PDF has no chart tooltip to correct them.
    """
    fig, ax = plt.subplots(figsize=(8, 3.4), dpi=170)
    fig.patch.set_facecolor("white")
    ax.set_facecolor("white")
    if flagged:
        ax.plot(years, values, color=ACCENT, linestyle="none", marker="o", markersize=4.0)
    else:
        ax.plot(years, values, color=ACCENT, linewidth=2.0, marker="o", markersize=3.5)
        ax.fill_between(years, values, min(values), color=ACCENT, alpha=0.12)

    ax.set_title(f"{label} - {country}", loc="left", fontsize=12, color=INK, fontweight="bold")
    ax.set_xlabel("Year", color=MUTED, fontsize=9)
    ax.set_ylabel(label, color=MUTED, fontsize=9)
    ax.tick_params(colors=MUTED, labelsize=8)
    for spine in ("top", "right"):
        ax.spines[spine].set_visible(False)
    for spine in ("left", "bottom"):
        ax.spines[spine].set_color(GRID)
    ax.grid(axis="y", color=GRID, linewidth=0.6, alpha=0.8)
    fig.text(0.01, 0.01, f"Source: {PROVENANCE['file']} - exported {_timestamp()}", fontsize=6.5, color=MUTED)
    if flagged:
        # Below the plot rather than over the title: a caveat that collides with
        # the heading is a caveat nobody reads.
        fig.text(
            0.01,
            0.06,
            flagged_note or "Flagged column: recorded values only, no trend line.",
            fontsize=6.8,
            color=MUTED,
        )
    fig.tight_layout(rect=(0, 0.1 if flagged else 0.04, 1, 1))
    return fig


def png_bytes(country: str, indicator: str, start: int | None, end: int | None) -> tuple[bytes, str]:
    dataset = get_dataset()
    frame = dataset.country_frame(country)
    if frame is None:
        raise ValueError(f"No dataset rows for '{country}'")
    if start is not None:
        frame = frame[frame["year"] >= start]
    if end is not None:
        frame = frame[frame["year"] <= end]
    frame = frame.dropna(subset=[indicator])
    if frame.empty:
        raise ValueError(f"No observations of {indicator} for {country} in that range")
    label = dataset.meta()["indicators"]
    label = next(i["label"] for i in label if i["key"] == indicator)
    flagged, note = _flag_state(indicator)
    fig = _figure(
        country,
        indicator,
        frame["year"].tolist(),
        frame[indicator].astype(float).tolist(),
        label,
        flagged=flagged,
        flagged_note=note,
    )
    buffer = BytesIO()
    fig.savefig(buffer, format="png", bbox_inches="tight")
    plt.close(fig)
    return buffer.getvalue(), f"ecovision_{country.replace(' ', '_')}_{indicator}.png"


def pdf_bytes(payload: dict[str, Any]) -> tuple[bytes, str]:
    country = payload["country"]
    indicators: list[str] = payload["indicators"]
    dataset = get_dataset()
    series = payload["series"]
    styles = getSampleStyleSheet()
    body = ParagraphStyle("body", parent=styles["BodyText"], fontSize=9.5, leading=13, textColor=colors.HexColor(INK))
    small = ParagraphStyle("small", parent=body, fontSize=8, leading=11, textColor=colors.HexColor(MUTED))

    story: list[Any] = []
    story.append(Paragraph(f"EcoVision report: {escape(country)}", styles["Title"]))
    story.append(Paragraph(f"Generated {_timestamp()} from the bundled dataset", small))
    story.append(Spacer(1, 6 * mm))

    provenance = (
        f"<b>Data source.</b> {escape(PROVENANCE['file'])} - coverage {escape(PROVENANCE['coverage'])}. "
        f"{escape(PROVENANCE['note'])}"
    )
    story.append(Paragraph(provenance, small))
    story.append(Spacer(1, 4 * mm))

    labels = {i["key"]: i["label"] for i in dataset.meta()["indicators"]}
    rows = [["Indicator", "First", "Last", "Change", "Years"]]
    for key in indicators:
        values = series["series"].get(key, [])
        pairs = [(y, v) for y, v in zip(series["years"], values) if v is not None]
        if not pairs:
            rows.append([labels.get(key, key), "-", "-", "no observations", "0"])
            continue
        first_y, first_v = pairs[0]
        last_y, last_v = pairs[-1]
        change = last_v - first_v
        pct = f" ({change / abs(first_v) * 100:+.1f}%)" if abs(first_v) > 1e-12 else ""
        rows.append([labels.get(key, key), f"{first_v:,.3f}", f"{last_v:,.3f}", f"{change:+,.3f}{pct}", f"{first_y}-{last_y}"])

    table = Table(rows, colWidths=[55 * mm, 25 * mm, 25 * mm, 45 * mm, 25 * mm])
    table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#EAF1EC")),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.HexColor(INK)),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8.5),
                ("GRID", (0, 0), (-1, -1), 0.4, colors.HexColor(GRID)),
                ("ALIGN", (1, 1), (-1, -1), "RIGHT"),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("TOPPADDING", (0, 0), (-1, -1), 4),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 4),
            ]
        )
    )
    story.append(Paragraph("Summary", styles["Heading2"]))
    story.append(table)
    story.append(Spacer(1, 6 * mm))

    for key in indicators:
        values = series["series"].get(key, [])
        pairs = [(y, v) for y, v in zip(series["years"], values) if v is not None]
        if len(pairs) < 2:
            continue
        flagged, note = _flag_state(key)
        fig = _figure(
            country,
            key,
            [p[0] for p in pairs],
            [p[1] for p in pairs],
            labels.get(key, key),
            flagged=flagged,
            flagged_note=note,
        )
        buffer = BytesIO()
        fig.savefig(buffer, format="png", bbox_inches="tight")
        plt.close(fig)
        buffer.seek(0)
        story.append(RLImage(buffer, width=170 * mm, height=72 * mm))
        story.append(Spacer(1, 3 * mm))

    model = payload.get("model")
    if model:
        story.append(Paragraph("Model output", styles["Heading2"]))
        test = model["metrics"]["test"]
        r2 = "n/a" if test.get("r2") is None else f"{test['r2']:.4f}"
        lines = [
            f"<b>{escape(model['algorithm_label'])}</b> on {escape(labels.get(model['indicator'], model['indicator']))}",
            f"Held-out years: {model['metrics']['test_years'][0]}-{model['metrics']['test_years'][-1]} "
            f"({model['metrics']['n_test']} of {model['metrics']['n_observations']} observations)",
            f"Held-out R2 {r2}, MAE {test['mae']:.4f}, RMSE {test['rmse']:.4f}",
            "Forecast: " + ", ".join(f"{y}: {v:,.3f}" for y, v in zip(model["forecast"]["years"], model["forecast"]["values"])),
        ]
        for line in lines:
            story.append(Paragraph(line, body))
        story.append(Spacer(1, 2 * mm))
        for caveat in model.get("caveats", []):
            story.append(Paragraph(f"- {escape(caveat)}", small))

    story.append(Spacer(1, 4 * mm))
    story.append(Paragraph("Generated by EcoVision. Values are reproduced from the dataset without interpolation.", small))

    buffer = BytesIO()
    SimpleDocTemplate(buffer, pagesize=A4, title=f"EcoVision report - {country}", author="EcoVision").build(story)
    return buffer.getvalue(), f"ecovision_{country.replace(' ', '_')}_report.pdf"
