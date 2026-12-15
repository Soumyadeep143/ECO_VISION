import type { Meta } from "../types";

/**
 * One line, next to the numbers rather than three clicks away in Method.
 *
 * The dataset is synthetic, generated for this project from a Kaggle reference
 * shape, so a complete series here is a complete generated series and nothing
 * more. That sentence belongs next to the numbers, not three clicks away.
 */
export function DataCaveat({ meta }: { meta: Meta }) {
  const quality = meta.dataset.quality;
  if (!quality) return null;
  return (
    <p className="data-caveat">
      <span className="data-caveat__tag">Data caveat</span>
      {quality.no_missing_values ? (
        <>
          The source file has no missing values ({quality.empty_cells} empty of {quality.cells.toLocaleString("en-US")}
          ), so completeness here is not evidence of coverage.{" "}
        </>
      ) : (
        <>
          {quality.empty_cells.toLocaleString("en-US")} of {quality.cells.toLocaleString("en-US")} values are empty and
          drawn as gaps.{" "}
        </>
      )}
      The dataset is synthetic: randomly generated for this project, modelled on a Kaggle
      reference dataset. It is not published observational data.{" "}
      <a href="#method">What was checked</a>
    </p>
  );
}
