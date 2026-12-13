import { useRef, useState, type KeyboardEvent } from "react";
import { t, useTranslation } from "../../i18n";
import "./FeatureCarousel.css";

const SLIDES = [
  {
    kicker: "Lineup",
    title: "Starting XI suggestions",
    body: "The builder scores your players and suggests a lineup. You decide what to save.",
  },
  {
    kicker: "Market",
    title: "Market with context",
    body: "Players for sale, price and time left, next to their form, value and injuries.",
  },
  {
    kicker: "Automatic rules",
    title: "Rules that run in the background",
    body: "Sell, buy or raise a release clause. A rule only runs after you confirm it, even with the site closed.",
  },
  {
    kicker: "Players and teams",
    title: "Data for every player and club",
    body: "Averages, form, fixtures and recent results in one place.",
  },
  {
    kicker: "Notice",
    title: "Strictly personal and limited use",
    body: "A personal project: not commercial, not open to the general public and not affiliated with LaLiga.",
  },
] as const;

/** Short, text-only tour of the app shown to signed-out visitors; swipe, buttons, dots or arrow keys. */
export function FeatureCarousel() {
  useTranslation();
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(0);
  const last = SLIDES.length - 1;

  function goTo(target: number) {
    const next = Math.min(Math.max(target, 0), last);
    setIndex(next);
    const el = track.current;
    // CSS decides whether the move animates, so reduced motion jumps instead.
    if (el?.scrollTo) el.scrollTo({ left: next * el.clientWidth });
  }

  function syncFromScroll() {
    const el = track.current;
    if (el && el.clientWidth > 0) setIndex(Math.round(el.scrollLeft / el.clientWidth));
  }

  function onKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "ArrowLeft") goTo(index - 1);
    else if (event.key === "ArrowRight") goTo(index + 1);
    else return;
    event.preventDefault();
  }

  return (
    <section className="feature-carousel" aria-roledescription="carousel"
      aria-label={t("What the app does")} onKeyDown={onKeyDown}>
      <ul ref={track} className="feature-carousel-track" onScroll={syncFromScroll}>
        {SLIDES.map((slide, position) => (
          <li key={slide.title} className="feature-carousel-slide" aria-roledescription="slide"
            aria-label={t("Slide {{0}} of {{1}}", { 0: position + 1, 1: SLIDES.length })}>
            <p className="feature-carousel-kicker">{t(slide.kicker)}</p>
            <h2>{t(slide.title)}</h2>
            <p>{t(slide.body)}</p>
          </li>
        ))}
      </ul>
      <div className="feature-carousel-controls">
        <button type="button" className="feature-carousel-arrow" aria-label={t("Previous slide")}
          disabled={index === 0} onClick={() => goTo(index - 1)}>‹</button>
        <div className="feature-carousel-dots">
          {SLIDES.map((slide, position) => (
            <button key={slide.title} type="button" className="feature-carousel-dot"
              aria-label={t("Go to slide {{0}}", { 0: position + 1 })}
              aria-current={position === index ? "true" : undefined}
              onClick={() => goTo(position)} />
          ))}
        </div>
        <button type="button" className="feature-carousel-arrow" aria-label={t("Next slide")}
          disabled={index === last} onClick={() => goTo(index + 1)}>›</button>
      </div>
    </section>
  );
}
