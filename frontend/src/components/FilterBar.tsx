import { useEffect, useMemo, useRef, useState } from "react";
import type { Meta } from "../types";

function CountryCombobox({
  countries,
  value,
  onChange,
}: {
  countries: string[];
  value: string;
  onChange: (country: string) => void;
}) {
  const [query, setQuery] = useState(value);
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const listRef = useRef<HTMLUListElement>(null);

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
        role="combobox"
        aria-expanded={open}
        aria-controls="country-listbox"
        aria-autocomplete="list"
        aria-label="Country"
        value={query}
        placeholder="Search 219 countries"
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => window.setTimeout(() => setOpen(false), 120)}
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
        <ul className="combobox__list" id="country-listbox" role="listbox" ref={listRef}>
          {matches.length === 0 ? (
            <li className="combobox__empty">No country matches “{query}”</li>
          ) : (
            matches.map((country, index) => (
              <li
                key={country}
                role="option"
                aria-selected={country === value}
                className={`combobox__option${index === active ? " combobox__option--active" : ""}`}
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

export function FilterBar({
  meta,
  country,
  onCountry,
  indicators,
  onToggleIndicator,
  start,
  end,
  onStart,
  onEnd,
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
}) {
  const groups = useMemo(() => {
    const map = new Map<string, typeof meta.indicators>();
    meta.indicators.forEach((indicator) => {
      const list = map.get(indicator.group) ?? [];
      list.push(indicator);
      map.set(indicator.group, list);
    });
    return [...map.entries()];
  }, [meta.indicators]);

  const years = meta.years.all;
  const atLimit = indicators.length >= 3;

  return (
    <div className="controls">
      <div className="controls__inner">
        <div className="field">
          <label className="field__label" htmlFor="country-search">
            Country
          </label>
          <div id="country-search">
            <CountryCombobox countries={meta.countries} value={country} onChange={onCountry} />
          </div>
        </div>

        <div className="field">
          <span className="field__label">Indicators · up to 3</span>
          <div className="chips" role="group" aria-label="Indicators">
            {groups.map(([group, items]) => (
              <span key={group} style={{ display: "contents" }}>
                {items.map((indicator) => {
                  const selected = indicators.includes(indicator.key);
                  return (
                    <button
                      key={indicator.key}
                      type="button"
                      className="chip-toggle"
                      aria-pressed={selected}
                      disabled={!selected && atLimit}
                      title={`${group} · ${indicator.observations.toLocaleString()} observations across ${indicator.countries} countries`}
                      onClick={() => onToggleIndicator(indicator.key)}
                    >
                      <span className="chip-toggle__dot" aria-hidden="true" />
                      {indicator.label}
                    </button>
                  );
                })}
              </span>
            ))}
          </div>
        </div>

        <div className="field">
          <span className="field__label">Years</span>
          <div className="range">
            <select
              className="select"
              aria-label="Start year"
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
            <select
              className="select"
              aria-label="End year"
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
    </div>
  );
}
