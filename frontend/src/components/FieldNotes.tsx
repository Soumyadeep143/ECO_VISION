import { Reveal } from "./Reveal";

interface Shot {
  src: string;
  srcSet: string;
  width: number;
  height: number;
  alt: string;
  title: string;
  caption: string;
  credit: string;
  creditHref: string;
}

/**
 * Photographs and satellite frames that illustrate what the indicators measure.
 * They are captioned as illustrative, never presented as data for the selected
 * country, and every one carries its source and licence.
 */
const SHOTS: Shot[] = [
  {
    src: "/img/forest-1000.webp",
    srcSet: "/img/forest-480.webp 480w, /img/forest-800.webp 800w, /img/forest-1000.webp 1000w",
    width: 1000,
    height: 706,
    alt: "Dense tropical forest canopy seen from below, with a large banyan tree and its aerial roots.",
    title: "Forest cover",
    caption: "What a land-use indicator is describing on the ground: canopy density, and the carbon it holds.",
    credit: "Shipon Karmakar · CC0",
    creditHref: "https://wordpress.org/photos/photo/9766662c0e/",
  },
  {
    src: "/img/glacier-1200.webp",
    srcSet: "/img/glacier-480.webp 480w, /img/glacier-800.webp 800w, /img/glacier-1200.webp 1200w",
    width: 1200,
    height: 857,
    alt: "Turquoise glacial lake below a snow-covered mountain face.",
    title: "Frozen water",
    caption: "Glacier and ice indicators move slowly, then in steps; the dataset ends in 2018, before the steepest years.",
    credit: "Bernard Spragg · CC0",
    creditHref: "https://commons.wikimedia.org/wiki/File:Lake_Louise._Banff_National_Park._(8168779820).jpg",
  },
  {
    src: "/img/ocean-800.webp",
    srcSet: "/img/ocean-480.webp 480w, /img/ocean-800.webp 800w",
    width: 800,
    height: 534,
    alt: "Deep green ocean swell breaking into white water.",
    title: "Ocean systems",
    caption: "Sea and coastline indicators sit beside the land series in the same dataset, at country resolution.",
    credit: "Rawpixel · CC0",
    creditHref: "https://www.rawpixel.com/",
  },
  {
    src: "/img/wind-800.webp",
    srcSet: "/img/wind-480.webp 480w, /img/wind-800.webp 800w",
    width: 800,
    height: 483,
    alt: "Wind turbines standing across an open landscape.",
    title: "Energy transition",
    caption: "Renewable share is one of the few series where the direction of travel is visible inside 21 years.",
    credit: "Rawpixel · CC0",
    creditHref: "https://www.rawpixel.com/",
  },
];

export function FieldNotes() {
  return (
    <section className="section section--imagery" aria-labelledby="imagery-heading">
      <Reveal className="section__head">
        <div>
          <p className="section__eyebrow">Field notes</p>
          <h2 className="section__title" id="imagery-heading">
            What the numbers are measuring
          </h2>
        </div>
        <p className="section__hint">
          Illustrative imagery, not data: these are photographs and satellite frames of the systems the indicators
          describe. Each carries its source and licence.
        </p>
      </Reveal>

      <div className="fieldnotes">
        <Reveal className="fieldnote fieldnote--feature" delay={40}>
          <img
            src="/img/satellite-deforestation-960.webp"
            srcSet="/img/satellite-deforestation-640.webp 640w, /img/satellite-deforestation-960.webp 960w, /img/satellite-deforestation-1400.webp 1400w"
            sizes="(max-width: 900px) 92vw, 640px"
            width={1400}
            height={1400}
            alt="Space-shuttle view of deforestation in Rondônia, Brazil: straight roads cut through rainforest with cleared rectangular plots either side."
            loading="lazy"
            decoding="async"
          />
          <div className="fieldnote__body">
            <p className="fieldnote__eyebrow">Satellite record</p>
            <h3 className="fieldnote__title">Deforestation in Rondônia, Brazil</h3>
            <p className="fieldnote__text">
              Land-use change is the indicator that a chart flattens hardest. A photograph from orbit keeps the scale
              in view: the same clearing pattern that shows up as a single number for one country in one year.
            </p>
            <p className="fieldnote__credit">
              NASA · Space Shuttle mission STS-46, 1992 ·{" "}
              <a href="https://images.nasa.gov/details/sts046-103-053" target="_blank" rel="noreferrer noopener">
                public domain
              </a>
            </p>
          </div>
        </Reveal>

        <div className="fieldnotes__grid">
          {SHOTS.map((shot, index) => (
            <Reveal key={shot.title} className="fieldnote" delay={60 + index * 40}>
              <img
                src={shot.src}
                srcSet={shot.srcSet}
                sizes="(max-width: 640px) 92vw, (max-width: 1024px) 45vw, 300px"
                width={shot.width}
                height={shot.height}
                alt={shot.alt}
                loading="lazy"
                decoding="async"
              />
              <div className="fieldnote__body">
                <h3 className="fieldnote__title">{shot.title}</h3>
                <p className="fieldnote__text">{shot.caption}</p>
                <p className="fieldnote__credit">
                  <a href={shot.creditHref} target="_blank" rel="noreferrer noopener">
                    {shot.credit}
                  </a>
                </p>
              </div>
            </Reveal>
          ))}
        </div>
      </div>
    </section>
  );
}
