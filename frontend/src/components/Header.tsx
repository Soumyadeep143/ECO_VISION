import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import type { DatasetInfo } from "../types";

const REPO_URL = "https://github.com/Soumyadeep143/ECO_VISION";

const NAV = [
  { id: "overview", label: "Overview" },
  { id: "trend", label: "Trends" },
  { id: "geography", label: "Geography" },
  { id: "compare", label: "Compare" },
  { id: "detail", label: "Detail" },
  { id: "model", label: "Model" },
  { id: "reading", label: "Reading" },
  { id: "method", label: "Method" },
];

function BrandMark() {
  return (
    <span className="brand__mark" aria-hidden="true">
      <svg width="22" height="22" viewBox="0 0 32 32" fill="none">
        <circle cx="16" cy="16" r="14" stroke="currentColor" strokeOpacity="0.35" strokeWidth="1.4" />
        <path d="M16 25.5c0-6.6 3.1-11 9.4-12.2-.9 7.6-4.2 11-9.4 12.2z" fill="currentColor" />
        <path d="M16 25.5c0-5.4-2.6-9.2-7.8-10.2.4 6.9 3.6 9.9 7.8 10.2z" fill="currentColor" fillOpacity="0.55" />
        <circle cx="16" cy="8.4" r="2.6" fill="currentColor" fillOpacity="0.85" />
      </svg>
    </span>
  );
}

export function Header({
  dataset,
  theme,
  onToggleTheme,
}: {
  dataset: DatasetInfo | null;
  theme: "light" | "dark";
  onToggleTheme: () => void;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState("overview");
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  // Highlight the section currently under the reading position.
  useEffect(() => {
    if (typeof IntersectionObserver === "undefined") return;
    const sections = NAV.map((item) => document.getElementById(item.id)).filter(
      (node): node is HTMLElement => Boolean(node),
    );
    if (!sections.length) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => b.intersectionRatio - a.intersectionRatio)[0];
        if (visible?.target.id) setActive(visible.target.id);
      },
      { rootMargin: "-40% 0px -52% 0px", threshold: [0, 0.15, 0.5, 1] },
    );
    sections.forEach((section) => observer.observe(section));
    return () => observer.disconnect();
  }, [dataset]);

  // The mobile drawer closes on Escape and stops the page behind it scrolling.
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.body.classList.add("is-locked");
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.classList.remove("is-locked");
    };
  }, [open]);

  return (
    <>
      <header className={`topbar${scrolled ? " topbar--scrolled" : ""}`}>
        <div className="topbar__inner">
          <a className="brand" href="#top">
            <BrandMark />
            <span className="brand__text">
              <span className="brand__title">EcoVision</span>
              <span className="brand__sub">Environmental intelligence</span>
            </span>
          </a>

          <nav className="nav" aria-label="Sections">
            <ul className="nav__list">
              {NAV.map((item) => (
                <li key={item.id}>
                  <a
                    className={`nav__link${active === item.id ? " is-active" : ""}`}
                    href={`#${item.id}`}
                    aria-current={active === item.id ? "true" : undefined}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
          </nav>

          <div className="topbar__meta">
            <span className="chip" title={dataset?.file ?? "dataset"}>
              <span className="chip__dot" aria-hidden="true" />
              {dataset ? (
                <>
                  {dataset.country_count} countries · {dataset.rows.toLocaleString("en-US")} rows
                </>
              ) : (
                "loading dataset…"
              )}
            </span>
            <a
              className="icon-button icon-button--wide"
              href={REPO_URL}
              target="_blank"
              rel="noreferrer noopener"
              aria-label="Source repository on GitHub"
              title="Source repository"
            >
              <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.61.07-.61 1 .07 1.53 1.03 1.53 1.03.89 1.53 2.34 1.09 2.91.83.09-.65.35-1.09.63-1.34-2.22-.25-4.56-1.11-4.56-4.95 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.5 9.5 0 0 1 5 0c1.91-1.29 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.85-2.34 4.7-4.57 4.95.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2z" />
              </svg>
            </a>
            <button
              type="button"
              className="icon-button"
              onClick={onToggleTheme}
              aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
              title={`Switch to ${theme === "dark" ? "light" : "dark"} theme`}
            >
              {theme === "dark" ? (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <circle cx="12" cy="12" r="4.2" />
                  <path
                    d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true">
                  <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a6.8 6.8 0 0 0 10.5 10.5z" strokeLinejoin="round" />
                </svg>
              )}
            </button>
            <button
              type="button"
              className="icon-button nav__toggle"
              aria-expanded={open}
              aria-controls="section-drawer"
              aria-label="Open section menu"
              onClick={() => setOpen(true)}
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                <path d="M3 6h18M3 12h18M3 18h18" strokeLinecap="round" />
              </svg>
            </button>
          </div>
        </div>
      </header>

      {open
        ? createPortal(
        <div className="drawer" id="section-drawer" role="dialog" aria-modal="true" aria-label="Sections">
          <div className="drawer__panel">
            <div className="drawer__head">
              <span className="drawer__title">Sections</span>
              <button type="button" className="icon-button" onClick={() => setOpen(false)} aria-label="Close section menu">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
                  <path d="M6 6l12 12M18 6L6 18" strokeLinecap="round" />
                </svg>
              </button>
            </div>
            <ul className="drawer__list">
              {NAV.map((item) => (
                <li key={item.id}>
                  <a
                    className={`drawer__link${active === item.id ? " is-active" : ""}`}
                    href={`#${item.id}`}
                    onClick={() => setOpen(false)}
                  >
                    {item.label}
                  </a>
                </li>
              ))}
            </ul>
            <p className="drawer__foot">
              {dataset ? `${dataset.coverage} · ${dataset.rows.toLocaleString("en-US")} rows` : "loading dataset…"}
            </p>
          </div>
          <button type="button" className="drawer__scrim" onClick={() => setOpen(false)} aria-label="Close section menu" />
        </div>,
            document.body,
          )
        : null}
    </>
  );
}
