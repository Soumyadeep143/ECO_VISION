import type { Meta } from "../types";
import { useCountUp } from "../lib/useCountUp";

const PICKS = ["India", "China", "Brazil", "United States", "Germany", "Nigeria", "Indonesia", "Kenya"];

function Counter({ value, suffix = "" }: { value: number; suffix?: string }) {
  // The rendered digits are the real value at every moment; only a genuine
  // change between two known values animates.
  const shown = useCountUp(value);
  return (
    <>
      {shown.toLocaleString("en-US")}
      {suffix}
    </>
  );
}

export function Hero({
  meta,
  country,
  onCountry,
}: {
  meta: Meta | null;
  country: string;
  onCountry: (country: string) => void;
}) {
  const rows = meta?.dataset.rows ?? 0;
  const countries = meta?.dataset.country_count ?? 0;
  const indicators = meta?.indicators.length ?? 0;
  const years = meta ? meta.years.max - meta.years.min + 1 : 0;

  return (
    <section className="hero" aria-labelledby="hero-title">
      <div className="hero__inner">
        <div className="hero__copy">
          <p className="hero__eyebrow">
            <span className="hero__eyebrow-dot" aria-hidden="true" />
            Environmental intelligence · 1998–2018
          </p>
          <h1 className="hero__title" id="hero-title">
            Two decades of environmental signal, <em>read country by country</em>.
          </h1>
          <p className="hero__lede">
            EcoVision works through 4,599 recorded observations of emissions, energy, land and economy for 219
            countries, then pairs them with present-day air quality for the country you are looking at. Every figure
            names its source, missing years stay missing, and model accuracy is scored on years the model never saw.
          </p>

          <p className="hero__note">
            <span className="hero__note-strong">Historical observations only.</span> The dataset ends in{" "}
            {meta ? meta.years.max : 2018}. Nothing after that year is an observation; where a model projects forward,
            the chart labels it as a projection.
          </p>

          <div className="hero__actions">
            <a className="button button--primary" href="#geography">
              Open the world map
            </a>
            <a className="button button--ghost" href="#method">
              How the numbers are made
            </a>
          </div>

          <div className="hero__picks" role="group" aria-label="Start with a country">
            <span className="hero__picks-label">Start with</span>
            <div className="hero__picks-list">
              {PICKS.map((pick) => (
                <button
                  key={pick}
                  type="button"
                  className={`chip-toggle${pick === country ? " is-on" : ""}`}
                  aria-pressed={pick === country}
                  onClick={() => {
                    onCountry(pick);
                    document.getElementById("overview")?.scrollIntoView({ behavior: "smooth", block: "start" });
                  }}
                >
                  {pick}
                </button>
              ))}
            </div>
          </div>
        </div>

        <figure className="hero__media">
          <div className="hero__globe">
            <img
              src="/img/globe-720.webp"
              srcSet="/img/globe-480.webp 480w, /img/globe-720.webp 720w, /img/globe-960.webp 960w"
              sizes="(max-width: 900px) 62vw, 340px"
              width="720"
              height="720"
              alt="The Blue Marble: the whole Earth photographed from the Apollo 17 spacecraft in December 1972, Africa and Antarctica visible against black space."
              fetchPriority="high"
              decoding="async"
            />
          </div>
          <figcaption className="hero__caption">
            The Blue Marble · Apollo 17, 1972 ·{" "}
            <a href="https://commons.wikimedia.org/wiki/File:The_Earth_seen_from_Apollo_17.jpg" target="_blank" rel="noreferrer noopener">
              NASA, public domain
            </a>
          </figcaption>
        </figure>
      </div>

      <dl className="hero__stats">
        <div className="hero__stat">
          <dt>Observations</dt>
          <dd>{meta ? <Counter value={rows} /> : "—"}</dd>
        </div>
        <div className="hero__stat">
          <dt>Countries</dt>
          <dd>{meta ? <Counter value={countries} /> : "—"}</dd>
        </div>
        <div className="hero__stat">
          <dt>Indicators</dt>
          <dd>{meta ? <Counter value={indicators} /> : "—"}</dd>
        </div>
        <div className="hero__stat">
          <dt>Years covered</dt>
          <dd>{meta ? <Counter value={years} /> : "—"}</dd>
        </div>
      </dl>
    </section>
  );
}
