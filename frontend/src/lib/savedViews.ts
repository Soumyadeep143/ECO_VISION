/**
 * Named views, stored in this browser only.
 *
 * There are no accounts on this product, so a saved view is a convenience on
 * one device, not a synced artefact. The UI says that where the feature is, and
 * every stored entry is validated on read rather than trusted: localStorage is
 * shared with anything else running on this origin.
 */
export interface SavedView {
  name: string;
  search: string;
  savedAt: string;
}

const KEY = "ecovision-views-v1";
export const MAX_VIEWS = 20;
export const MAX_NAME = 60;

export function readViews(): SavedView[] {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter(
        (entry): entry is SavedView =>
          Boolean(entry) &&
          typeof entry.name === "string" &&
          typeof entry.search === "string" &&
          entry.search.startsWith("?") &&
          typeof entry.savedAt === "string",
      )
      .map((entry) => ({ name: entry.name.slice(0, MAX_NAME), search: entry.search, savedAt: entry.savedAt }))
      .slice(0, MAX_VIEWS);
  } catch {
    return [];
  }
}

export function writeViews(views: SavedView[]): boolean {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(views.slice(0, MAX_VIEWS)));
    return true;
  } catch {
    return false;
  }
}
