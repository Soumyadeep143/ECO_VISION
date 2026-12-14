import { geoEquirectangular, geoPath } from "d3-geo";
import { feature } from "topojson-client";
import type { FeatureCollection, Geometry } from "geojson";
import worldTopo from "world-atlas/countries-110m.json";
import disputedTopo from "../assets/disputed-110m.json";

/**
 * Names in the bundled dataset that differ from the 110m basemap.
 * Everything else matches on a normalised comparison; countries the 110m map
 * does not draw (small islands and microstates) stay unmatched on purpose and
 * are reported in the UI instead of being silently dropped.
 */
const ALIASES: Record<string, string> = {
  "Bosnia and Herzegovina": "Bosnia and Herz.",
  "Central African Republic": "Central African Rep.",
  "Congo, Dem. Rep.": "Dem. Rep. Congo",
  "Congo, Rep.": "Congo",
  "Cote d'Ivoire": "Côte d'Ivoire",
  "Czech Republic": "Czechia",
  "Dominican Republic": "Dominican Rep.",
  "Equatorial Guinea": "Eq. Guinea",
  "Kyrgyz Republic": "Kyrgyzstan",
  Lao: "Laos",
  "North Macedonia": "Macedonia",
  "Slovak Republic": "Slovakia",
  "Solomon Islands": "Solomon Is.",
  "South Sudan": "S. Sudan",
  UAE: "United Arab Emirates",
  UK: "United Kingdom",
  USA: "United States of America",
  "United States": "United States of America",
  "Western Sahara": "W. Sahara",
};

function normalise(name: string): string {
  return name
    .toLowerCase()
    .replace(/\./g, "")
    .replace(/\(.*?\)/g, "")
    .replace(/\bthe\b/g, "")
    .replace(/[^a-z ]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export interface CountryShape {
  name: string;
  path: string;
  centroid: [number, number] | null;
}

export interface DisputedShapes {
  /** Path data for territories with competing claims, drawn neutrally. */
  paths: string[];
}

let cachedDisputed: DisputedShapes | null = null;

/**
 * Territories with competing claims, in the same projection as the basemap.
 *
 * The countries layer assigns each of these to whichever state controls it,
 * which is a claim rather than a fact the map can support. Drawing them as a
 * neutral overlay asserts nothing about who is right.
 */
export function getDisputedShapes(width = 960, height = 480): DisputedShapes {
  if (cachedDisputed) return cachedDisputed;
  const topo = disputedTopo as unknown as Parameters<typeof feature>[0];
  const objects = (topo as any).objects;
  const key = Object.keys(objects)[0];
  const collection = feature(topo, objects[key]) as unknown as FeatureCollection<Geometry, Record<string, unknown>>;
  const projection = geoEquirectangular()
    .scale(width / (2 * Math.PI))
    .translate([width / 2, height / 2 + 18]);
  const path = geoPath(projection);
  cachedDisputed = { paths: collection.features.map((item) => path(item) ?? "").filter(Boolean) };
  return cachedDisputed;
}

export interface Basemap {
  shapes: CountryShape[];
  byDatasetName: Map<string, CountryShape>;
}

let cached: Basemap | null = null;

export function getBasemap(width = 960, height = 480): Basemap {
  if (cached) return cached;
  const topo = worldTopo as unknown as Parameters<typeof feature>[0];
  const collection = feature(topo, (topo as any).objects.countries) as unknown as FeatureCollection<Geometry, { name: string }>;
  const projection = geoEquirectangular()
    .scale(width / (2 * Math.PI))
    .translate([width / 2, height / 2 + 18]);
  const path = geoPath(projection);

  const shapes: CountryShape[] = [];
  const index = new Map<string, CountryShape>();
  for (const item of collection.features) {
    const name = item.properties?.name ?? "";
    if (!name || name === "Antarctica") continue;
    const shape: CountryShape = { name, path: path(item) ?? "", centroid: path.centroid(item) };
    shapes.push(shape);
    index.set(normalise(name), shape);
  }

  const byDatasetName = new Map<string, CountryShape>();
  for (const [datasetName, alias] of Object.entries(ALIASES)) {
    const shape = index.get(normalise(alias));
    if (shape) byDatasetName.set(datasetName, shape);
  }
  cached = { shapes, byDatasetName };
  return cached;
}

/** Resolve a dataset country name to its basemap shape, or undefined when the map omits it. */
export function shapeForCountry(basemap: Basemap, datasetName: string): CountryShape | undefined {
  const direct = basemap.byDatasetName.get(datasetName);
  if (direct) return direct;
  const target = normalise(datasetName);
  for (const shape of basemap.shapes) {
    if (normalise(shape.name) === target) return shape;
  }
  return undefined;
}
