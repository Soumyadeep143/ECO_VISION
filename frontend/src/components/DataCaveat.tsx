import type { Meta } from "../types";

/**
 * One line, next to the numbers rather than three clicks away in Method.
 *
 * The file's origin is unverified and it contains no missing cells, so a reader
 * must not read a complete series as a complete record of the world.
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
      The file names no publisher and its origin is unverified.{" "}
      <a href="#method">What was checked</a>
    </p>
  );
}
