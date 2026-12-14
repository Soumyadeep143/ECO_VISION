import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Meta } from "../types";

function CountryCombobox({
  countries,
  value,
  onChange,
  idPrefix,
  autoFocus,
}: {
  countries: string[];
  value: string;
  onChange: (country: string) => void;
  idPrefix: string;
  autoFocus?: boolean;
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listId = `${idPrefix}-country-listbox`;

  useEffect(() => setQuery(value), [value]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const pool =
      needle && needle !== value.toLowerCase()
        ? countries.filter((country) => country.toLowerCase().includes(needle))
        : countries;
    return pool.slice(0, 60);
  }, [countries, query, value]);

  useEffect(() => setActive(0), [query]);

  function commit(country: string) {
    onChange(country);
    setQuery(country);
    setOpen(false);
  }

  return (
    <div className="combobox">
      <input
        className="combobox__input"
        id={`${idPrefix}-country-input`}
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-label="Country"
        autoComplete="off"
        autoFocus={autoFocus}
        value={query}
        placeholder="Search 219 countries"
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 140)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
            setActive((index) => Math.min(index + 1, matches.length - 1));
          } else if (event.key === "ArrowUp") {
            event.preventDefault();
            setActive((index) => Math.max(index - 1, 0));
          } else if (event.key === "Enter") {
            if (open && matches[active]) {
              event.preventDefault();
              commit(matches[active]);
            }
          } else if (event.key === "Escape") {
            setOpen(false);
          }
        }}
      />
      {open ? (
        <ul className="combobox__list" id={listId} role="listbox" aria-label="Countries">
          {matches.length === 0 ? (
            <li className="combobox__empty">No country matches “{query}”</li>
          ) : (
            matches.map((country, index) => (
              <li
                key={country}
                role="option"
                aria-selected={country === value}
                className={`combobox__option${index === active ? " is-active" : ""}`}
                onMouseDown={(event) => {
                  event.preventDefault();
                  commit(country);
                }}
                onMouseEnter={() => setActive(index)}
              >
                {country}
              </li>
            ))
          )}
        </ul>
      ) : null}
    </div>
  );
}

function Fields({
  meta,
  country,
  onCountry,
  indicators,
  onToggleIndicator,
  start,
  end,
  onStart,
  onEnd,
  idPrefix,
  autoFocus,
}: {
  meta: Meta;
  country: string;
  onCountry: (country: string) => void;
  indicators: string[];
  onToggleIndicator: (key: string) => void;
  start: number;
  end: number;
  onStart: (year: number) => void;
  onEnd: (year: number) => void;
  idPrefix: string;
  autoFocus?: boolean;
}) {
  const groups = useMemo(() => {
    const map = new Map<string, Meta["indicators"]>();
    meta.indicators.forEach((indicator) => {
      const list = map.get(indicator.group) ?? [];
      list.push(indicator);
      map.set(indicator.group, list);
    });
    return [...map.entries()];
  }, [meta.indicators]);

  const years = meta.years.all;
  const atLimit = indicators.length >= 3;

  // The card stays short by showing the groups the reader is already using plus
  // a control that expands the rest in place. Nothing is buried in a menu, and
  // the common path - changing an indicator already on screen - stays one click.
  const [showAllGroups, setShowAllGroups] = useState(false);
  const visibleGroups = showAllGroups
    ? groups
    : groups.filter(([, items]) => items.some((indicator) => indicators.includes(indicator.key)));
  const hiddenCount = meta.indicators.length - visibleGroups.reduce((total, [, items]) => total + items.length, 0);

  return (
    <div className="console__fields">
      <div className="field field--country">
        <label className="field__label" htmlFor={`${idPrefix}-country-input`}>
          Country
        </label>
        <CountryCombobox
          countries={meta.countries}
          value={country}
          onChange={onCountry}
          idPrefix={idPrefix}
          autoFocus={autoFocus}
        />
      </div>

      <div className="field field--indicators">
        <span className="field__label">
          Indicators <span className="field__hint">up to 3</span>
        </span>
        <div className="chips" role="group" aria-label="Indicators">
          {visibleGroups.map(([group, items]) => (
            <span key={group} className="chips__group">
              <span className="chips__group-label" aria-hidden="true">
                {group}
              </span>
              {items.map((indicator) => {
                const selected = indicators.includes(indicator.key);
                return (
                  <button
                    key={indicator.key}
                    type="button"
                    className={`chip-toggle${selected ? " is-on" : ""}${
                      indicator.quality?.verdict === "flagged" ? " chip-toggle--flagged" : ""
                    }`}
                    aria-pressed={selected}
                    disabled={!selected && atLimit}
                    title={
                      indicator.quality?.verdict === "flagged"
                        ? `${group} · flagged: ${indicator.quality.note ?? "values repeat too heavily to plot a trend"}`
                        : `${group} · ${indicator.observations.toLocaleString("en-US")} observations across ${indicator.countries} countries`
                    }
                    onClick={() => onToggleIndicator(indicator.key)}
                  >
                    <span className="chip-toggle__dot" aria-hidden="true" />
                    {indicator.label}
                    {indicator.quality?.verdict === "flagged" ? (
                      <span className="chip-toggle__flag" aria-hidden="true">
                        !
                      </span>
                    ) : null}
                    {indicator.quality?.verdict === "flagged" ? (
                      <span className="sr-only">(flagged: values repeat across years, not plottable as a trend)</span>
                    ) : null}
                  </button>
                );
              })}
            </span>
          ))}
          {hiddenCount > 0 || showAllGroups ? (
            <button
              type="button"
              className="chip-toggle chip-toggle--more"
              aria-expanded={showAllGroups}
              onClick={() => setShowAllGroups((current) => !current)}
            >
              {showAllGroups ? "Fewer indicators" : `More indicators (${hiddenCount})`}
            </button>
          ) : null}
        </div>
      </div>

      <div className="field field--years">
        <span className="field__label">Years</span>
        <div className="range">
          <label className="sr-only" htmlFor={`${idPrefix}-start-year`}>
            Start year
          </label>
          <select
            id={`${idPrefix}-start-year`}
            className="select"
            value={start}
            onChange={(event) => onStart(Number(event.target.value))}
          >
            {years.map((year) => (
              <option key={year} value={year} disabled={year >= end}>
                {year}
              </option>
            ))}
          </select>
          <span className="range__dash" aria-hidden="true">
            –
          </span>
          <label className="sr-only" htmlFor={`${idPrefix}-end-year`}>
            End year
          </label>
          <select
            id={`${idPrefix}-end-year`}
            className="select"
            value={end}
            onChange={(event) => onEnd(Number(event.target.value))}
          >
            {years.map((year) => (
              <option key={year} value={year} disabled={year <= start}>
                {year}
              </option>
            ))}
          </select>
        </div>
      </div>
    </div>
  );
}

export function FilterBar(props: {
  meta: Meta;
  country: string;
  onCountry: (country: string) => void;
  indicators: string[];
  onToggleIndicator: (key: string) => void;
  start: number;
  end: number;
  onStart: (year: number) => void;
  onEnd: (year: number) => void;
}) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!sheetOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setSheetOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("is-locked");
    closeRef.current?.focus();
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("is-locked");
    };
  }, [sheetOpen]);

  const selected = props.meta.indicators.filter((indicator) => props.indicators.includes(indicator.key));
  const summary = selected.map((indicator) => indicator.label).join(" · ");

  return (
    <div className="console">
      <div className="console__inner">
        <Fields {...props} idPrefix="inline" />

        <button
          type="button"
          className="console__summary"
          aria-expanded={sheetOpen}
          aria-controls="filter-sheet"
          onClick={() => setSheetOpen(true)}
        >
          <span className="console__summary-label">Selection</span>
          <span className="console__summary-value">{props.country}</span>
          <span className="console__summary-value console__summary-value--soft">{summary}</span>
          <span className="console__summary-value console__summary-value--soft">
            {props.start}–{props.end}
          </span>
          <span className="console__summary-cta">Edit</span>
        </button>
      </div>

      {sheetOpen
        ? createPortal(
        <div className="sheet" id="filter-sheet" role="dialog" aria-modal="true" aria-label="Filters">
          <div className="sheet__panel">
            <div className="sheet__head">
              <span className="sheet__title">Country, indicators and years</span>
              <button ref={closeRef} type="button" className="icon-button" onClick={() => setSheetOpen(false)} aria-label="Close filters">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <div className="sheet__body">
              <Fields {...props} idPrefix="sheet" />
            </div>
            <div className="sheet__foot">
              <button type="button" className="button button--primary" onClick={() => setSheetOpen(false)}>
                Done
              </button>
            </div>
          </div>
          <button type="button" className="sheet__scrim" onClick={() => setSheetOpen(false)} aria-label="Close filters" />
        </div>,
            document.body,
          )
        : null}
    </div>
  );
}
