/**
 * Cross-endpoint consistency check against a running API.
 *
 * The comparison panel and the trend panel answer the same question by
 * different routes: /api/compare returns a country's values on the dataset's
 * shared year axis, /api/series returns the same values keyed by indicator.
 * If those two ever disagree, one of them is showing a number the other
 * contradicts, so this asserts they agree for every indicator.
 *
 * Usage: node scripts/consistency.mjs [api-base]   (default the live API)
 */
const BASE = (process.argv[2] ?? "https://ecovision-api-kur0.onrender.com").replace(/\/$/, "");
const COUNTRIES = ["India", "Brazil", "Kenya", "Germany"];
const START = 1998;
const END = 2018;

const get = async (path) => {
  const response = await fetch(`${BASE}${path}`);
  if (!response.ok) throw new Error(`${path} -> HTTP ${response.status}`);
  return response.json();
};

const meta = await get("/api/meta");
const indicators = meta.indicators.map((entry) => entry.key);
let checked = 0;
const problems = [];

for (const indicator of indicators) {
  // /api/series caps a request at four indicators, so it is asked one at a time.
  const compareQuery = COUNTRIES.map((name) => `country=${encodeURIComponent(name)}`).join("&");
  const compare = await get(`/api/compare?indicator=${indicator}&${compareQuery}&start=${START}&end=${END}`);
  for (const country of COUNTRIES) {
    const series = await get(
      `/api/series?country=${encodeURIComponent(country)}&indicator=${indicator}&start=${START}&end=${END}`,
    );
    const row = compare.countries.find((entry) => entry.country === country);
    if (!row) {
      problems.push(`${country}/${indicator}: the comparison response omits the country`);
      continue;
    }
    compare.years.forEach((year, index) => {
      const position = series.years.indexOf(year);
      const fromSeries = position === -1 ? null : (series.series[indicator] ?? [])[position] ?? null;
      const fromCompare = row.values[index] ?? null;
      checked += 1;
      if (fromSeries !== fromCompare) {
        problems.push(`${country}/${indicator}/${year}: series says ${fromSeries}, compare says ${fromCompare}`);
      }
    });
  }
}

// Exports: assert the bytes, not the status. A PNG endpoint that answers 200
// with an HTML error page is the failure this class of feature ships with.
const pngResponse = await fetch(
  `${BASE}/api/export/png?country=India&indicator=co2_pcap_cons&start=${START}&end=${END}`,
);
const pngBytes = new Uint8Array(await pngResponse.arrayBuffer());
const isPng =
  pngBytes.length > 1000 &&
  pngBytes[0] === 0x89 &&
  pngBytes[1] === 0x50 &&
  pngBytes[2] === 0x4e &&
  pngBytes[3] === 0x47;
if (!isPng) {
  problems.push(
    `export/png did not return a PNG (status ${pngResponse.status}, ${pngBytes.length} bytes, first bytes ${[...pngBytes.slice(0, 4)]})`,
  );
}
console.log(`export/png: ${pngResponse.status}, ${pngBytes.length} bytes, PNG magic ${isPng ? "ok" : "MISSING"}`);

const csvResponse = await fetch(
  `${BASE}/api/export/csv?country=India&indicators=co2_pcap_cons&start=${START}&end=${END}`,
);
const csvText = await csvResponse.text();
if (!csvText.startsWith("year,co2_pcap_cons")) {
  problems.push(`export/csv did not start with its header: "${csvText.slice(0, 60)}"`);
}
const contentType = csvResponse.headers.get("content-type") ?? "";
if ((contentType.match(/charset/gi) ?? []).length > 1) {
  problems.push(`export/csv sends its charset twice: "${contentType}"`);
}
console.log(`export/csv: ${csvResponse.status}, ${csvText.split("\n").length - 1} lines, content-type "${contentType}"`);

console.log(`checked ${checked} country-year values across ${COUNTRIES.length} countries and ${indicators.length} indicators`);
if (problems.length) {
  problems.slice(0, 20).forEach((problem) => console.log(`  MISMATCH ${problem}`));
  console.log(`${problems.length} mismatch(es)`);
  process.exit(1);
}
console.log("no mismatches: the comparison endpoint and the series endpoint agree everywhere they overlap");
