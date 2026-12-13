import { useTranslation } from "../../i18n";
import "./Premium.css";

/** Crown that marks a LaLiga Fantasy Premium feature; it takes the colour of its text. */
export function PremiumMark({ className = "", decorative = false }: {
  className?: string;
  /** Hide it from assistive technology when a visible label already says "Premium". */
  decorative?: boolean;
}) {
  const t = useTranslation();
  return (
    <svg
      className={`fb-premium-mark ${className}`.trim()}
      viewBox="0 0 24 24"
      width="1em"
      height="1em"
      fill="currentColor"
      focusable="false"
      {...(decorative ? { "aria-hidden": true } : { role: "img", "aria-label": t("Premium") })}
    >
      <path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 11H5L3 7zm2.6 13h12.8v2H5.6v-2z" />
    </svg>
  );
}
