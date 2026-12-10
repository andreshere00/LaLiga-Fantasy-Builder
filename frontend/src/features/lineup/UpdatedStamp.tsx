import { Help } from "../../components/ui/Help";
import { dateFormatter } from "../../i18n/format";
import { useTranslation } from "../../i18n";
import "./UpdatedStamp.css";

interface UpdatedStampProps {
  /** ISO timestamp or epoch milliseconds of the update. */
  value: string | number;
  /** Translated prefix naming what was updated, e.g. "Source updated ". */
  label: string;
  /** Time zone used for display; the browser's zone when omitted. */
  timeZone?: string;
  className?: string;
}

/**
 * Quiet "last updated" marker for panel headers and footers: a clock glyph plus the time (or the
 * short date and time when not today). The full sentence is the tooltip and the accessible text.
 */
export function UpdatedStamp({ value, label, timeZone, className = "" }: UpdatedStampProps) {
  useTranslation();
  const date = new Date(value);
  const day = dateFormatter({ timeZone, year: "numeric", month: "numeric", day: "numeric" });
  const today = day.format(date) === day.format(Date.now());
  const short = dateFormatter(today
    ? { timeZone, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }
    : { timeZone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const full = dateFormatter({
    timeZone, day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit",
    timeZoneName: timeZone ? "short" : undefined,
  }).format(date);
  return (
    <Help className={`updated-stamp ${className}`.trim()} content={`${label}${full}`}>
      <svg className="updated-stamp-icon" width="14" height="14" viewBox="0 0 24 24" fill="none"
        stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </svg>
      <span className="visually-hidden">{label}{full}</span>
      <time dateTime={date.toISOString()} aria-hidden="true">{short.format(date)}</time>
    </Help>
  );
}
