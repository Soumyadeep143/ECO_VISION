import { useEffect, useState } from "react";
import { MAX_NAME, MAX_VIEWS, readViews, writeViews, type SavedView } from "../lib/savedViews";

function describe(search: string): string {
  const params = new URLSearchParams(search);
  const country = params.get("country") ?? "—";
  const indicators = params.getAll("indicator");
  const start = params.get("start");
  const end = params.get("end");
  const compare = params.get("compare");
  const parts = [country, `${indicators.length} indicator${indicators.length === 1 ? "" : "s"}`];
  if (start && end) parts.push(`${start}–${end}`);
  if (compare) parts.push(`vs ${compare.split(",").join(", ")}`);
  return parts.join(" · ");
}

export function SavedViews({ currentSearch }: { currentSearch: string }) {
  const [views, setViews] = useState<SavedView[]>([]);
  const [name, setName] = useState("");
  const [status, setStatus] = useState<string | null>(null);
  const [storageBroken, setStorageBroken] = useState(false);

  useEffect(() => {
    setViews(readViews());
  }, []);

  function save() {
    const trimmed = name.trim().slice(0, MAX_NAME);
    if (!trimmed) {
      setStatus("Give the view a name first.");
      return;
    }
    const next = [
      { name: trimmed, search: currentSearch, savedAt: new Date().toISOString() },
      ...views.filter((view) => view.name.toLowerCase() !== trimmed.toLowerCase()),
    ].slice(0, MAX_VIEWS);
    if (!writeViews(next)) {
      setStorageBroken(true);
      setStatus("This browser refused to store the view, so nothing was saved.");
      return;
    }
    setViews(next);
    setName("");
    setStatus(`Saved "${trimmed}".`);
  }

  function remove(target: string) {
    const next = views.filter((view) => view.name !== target);
    writeViews(next);
    setViews(next);
    setStatus(`Removed "${target}".`);
  }

  return (
    <div className="savedviews">
      <div className="savedviews__row">
        <label className="sr-only" htmlFor="savedview-name">
          Name for this view
        </label>
        <input
          id="savedview-name"
          className="select"
          type="text"
          maxLength={MAX_NAME}
          placeholder="Name this view"
          value={name}
          onChange={(event) => setName(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === "Enter") save();
          }}
        />
        <button type="button" className="button" onClick={save}>
          Save view
        </button>
      </div>

      <p className="chart-note" role="status" aria-live="polite">
        {storageBroken
          ? "Saved views are unavailable: this browser refused storage."
          : status ?? `Saved in this browser only (${views.length} of ${MAX_VIEWS}). There are no accounts here, so a view does not follow you to another device.`}
      </p>

      {views.length ? (
        <ul className="savedviews__list">
          {views.map((view) => (
            <li className="savedviews__item" key={view.name}>
              <span className="savedviews__name">{view.name}</span>
              <span className="savedviews__meta">{describe(view.search)}</span>
              <a className="button button--quiet" href={`${window.location.pathname}${view.search}`}>
                Open
              </a>
              <button
                type="button"
                className="button button--quiet"
                onClick={() => remove(view.name)}
                aria-label={`Delete the saved view ${view.name}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
