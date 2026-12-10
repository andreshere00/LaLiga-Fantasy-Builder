import { Menu } from "@base-ui/react/menu";
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { t, useTranslation } from "../../i18n";
import "./SectionMenu.css";

export type SectionMenuItem = {
  /** Id of the element the item scrolls to. */
  id: string;
  /** Untranslated label; the menu translates it. */
  label: string;
  icon?: ReactNode;
};

type SectionMenuProps = {
  /** Untranslated accessible name of the navigation, e.g. "Club sections". */
  label: string;
  sections: readonly SectionMenuItem[];
  /** Runs after a section is chosen, e.g. to mirror it in the URL. */
  onSelect?: (id: string) => void;
  /** Record each jump as a #hash history entry, as a native in-page link would. */
  hashHistory?: boolean;
  className?: string;
};

/** Id of the header slot the menu renders into: the header's left corner, so it moves with the header. */
export const SECTION_MENU_SLOT_ID = "app-header-sections";

/** Fewer sections than this leave nothing worth a menu. */
const MIN_SECTIONS = 3;

const SCROLL_KEYS = new Set(["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "]);

/** Nearest section whose top has passed the sticky bars; the last one once the page bottom is reached. */
function sectionInView(ids: readonly string[], bar: HTMLElement | null): string | null {
  const root = document.documentElement;
  const header = parseFloat(getComputedStyle(root).getPropertyValue("--app-header-height")) || 0;
  const sticky = bar && getComputedStyle(bar).position === "sticky" ? bar.offsetHeight : 0;
  const offset = Math.max(parseFloat(getComputedStyle(root).scrollPaddingTop) || 0, header + sticky) + 24;
  const present = ids.filter((id) => document.getElementById(id) != null);
  let found: string | null = present[0] ?? null;
  for (const id of present) {
    if (document.getElementById(id)!.getBoundingClientRect().top <= offset) found = id;
  }
  if (window.scrollY > 0 && window.innerHeight + window.scrollY >= root.scrollHeight - 4) {
    found = present.at(-1) ?? found;
  }
  return found;
}

/**
 * A three-line menu listing the page's sections, shown as a ☰ in the app header's left corner so
 * it moves with the header. It stays collapsed so the page shows content, names the section being
 * read, and moves focus to the chosen section. Pages with fewer than three sections get no menu.
 */
export function SectionMenu({ label, sections, onSelect, hashHistory = false, className = "" }: SectionMenuProps) {
  useTranslation();
  const bar = useRef<HTMLElement>(null);
  const target = useRef<HTMLElement | null>(null);
  // A chosen section stays current until the reader scrolls: a short last section may never reach the top.
  const pinned = useRef<string | null>(null);
  const [current, setCurrent] = useState<string | null>(sections[0]?.id ?? null);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  const key = sections.map(({ id }) => id).join(" ");

  useLayoutEffect(() => { setSlot(document.getElementById(SECTION_MENU_SLOT_ID)); }, []);

  useEffect(() => {
    const ids = key.split(" ").filter(Boolean);
    let frame: number | null = null;
    const update = () => {
      frame = null;
      setCurrent(pinned.current ?? sectionInView(ids, bar.current));
    };
    const schedule = () => { if (frame == null) frame = requestAnimationFrame(update); };
    const release = () => { pinned.current = null; };
    const releaseKey = (event: KeyboardEvent) => {
      if (SCROLL_KEYS.has(event.key) && !bar.current?.contains(event.target as Node)) release();
    };
    const resize = typeof ResizeObserver === "function" ? new ResizeObserver(schedule) : null;
    resize?.observe(document.body);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    window.addEventListener("wheel", release, { passive: true });
    window.addEventListener("touchmove", release, { passive: true });
    window.addEventListener("keydown", releaseKey);
    const travel = () => { release(); schedule(); };
    window.addEventListener("popstate", travel);
    window.addEventListener("hashchange", travel);
    schedule();
    return () => {
      resize?.disconnect();
      window.removeEventListener("wheel", release);
      window.removeEventListener("touchmove", release);
      window.removeEventListener("keydown", releaseKey);
      window.removeEventListener("popstate", travel);
      window.removeEventListener("hashchange", travel);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      if (frame != null) cancelAnimationFrame(frame);
    };
  }, [key]);

  if (sections.length < MIN_SECTIONS) return null;
  const active = sections.find(({ id }) => id === current) ?? sections[0];

  const choose = (id: string) => {
    const element = document.getElementById(id);
    target.current = element;
    pinned.current = id;
    setCurrent(id);
    if (element) {
      if (!element.hasAttribute("tabindex")) element.setAttribute("tabindex", "-1");
      if (typeof element.scrollIntoView === "function") element.scrollIntoView({ block: "start" });
    }
    if (hashHistory && window.location.hash !== `#${id}`) window.history.pushState(null, "", `#${id}`);
    onSelect?.(id);
  };

  const menu = (
    <nav ref={bar} className={`fb-section-menu ${className}`} aria-label={t(label)}>
      <Menu.Root>
        <Menu.Trigger className="fb-section-menu-trigger" aria-label={`${t(label)}: ${t(active.label)}`}>
          <svg className="fb-section-menu-bars" viewBox="0 0 24 24" aria-hidden="true" focusable="false">
            <path className="fb-section-menu-bar is-top" d="M4 7h16" />
            <path className="fb-section-menu-bar is-mid" d="M4 12h16" />
            <path className="fb-section-menu-bar is-bottom" d="M4 17h16" />
          </svg>
          <span className="fb-section-menu-current" aria-hidden="true">{t(active.label)}</span>
        </Menu.Trigger>
        <Menu.Portal>
          <Menu.Positioner align="start" sideOffset={4} className="fb-menu-positioner">
            <Menu.Popup
              className="fb-menu-popup fb-section-menu-popup"
              aria-label={t(label)}
              finalFocus={() => {
                // Focus lands on the chosen section, not back on the trigger.
                const element = target.current;
                target.current = null;
                if (!element) return true;
                element.focus({ preventScroll: true });
                return false;
              }}
            >
              {sections.map((section) => (
                <Menu.Item
                  key={section.id}
                  className="fb-section-menu-item"
                  aria-current={section.id === active.id ? "location" : undefined}
                  onClick={() => choose(section.id)}
                >
                  {section.icon ? <span className="fb-section-menu-icon" aria-hidden="true">{section.icon}</span> : null}
                  <span>{t(section.label)}</span>
                </Menu.Item>
              ))}
            </Menu.Popup>
          </Menu.Positioner>
        </Menu.Portal>
      </Menu.Root>
    </nav>
  );
  return slot ? createPortal(menu, slot) : menu;
}
