import type { ReactNode } from "react";
import { Help } from "../../components/ui/Help";
import { t, useTranslation } from "../../i18n";
import { widgetDescription, type TeamWidget } from "./teamSummaries";

/**
 * What a widget is, kept in the page for assistive tech but not drawn: it sits right after the
 * heading so it is read in order, and the widget's own list, table or group points back to it with
 * `aria-describedby`. Sighted readers open the same words from the (i) beside the heading.
 */
export function TeamSummary({ id, widget, note }: { id: string; widget: TeamWidget; note?: string }) {
  useTranslation();
  return (
    <p className="team-summary visually-hidden" id={id}>
      {widgetDescription(widget)}
      {note ? ` ${note}` : ""}
    </p>
  );
}

/**
 * A small (i) beside a widget heading. Hover, focus or a tap shows the widget description and its
 * usage hint, so the page carries no permanent explanatory lines.
 */
export function TeamHelp({ widget, label, note }: { widget: TeamWidget; label: string; note?: string }) {
  useTranslation();
  return (
    <Help
      tapToOpen
      content={<>
        <span>{widgetDescription(widget)}</span>
        {note ? <span>{note}</span> : null}
      </>}
      trigger={<button type="button" className="team-help" aria-label={t("About {{0}}", { 0: label })} />}
    >
      <span className="team-help-icon" aria-hidden="true">i</span>
    </Help>
  );
}

/**
 * A widget heading with its (i) on the same line, followed by the hidden description that the
 * widget points back to. `title` is the heading text; `extra` adds inline content such as a count.
 */
export function TeamWidgetHead({ id, summaryId, widget, title, note, extra }: {
  id: string;
  summaryId: string;
  widget: TeamWidget;
  title: string;
  note?: string;
  extra?: ReactNode;
}) {
  return (
    <>
      <div className="team-widget-head">
        <h3 id={id}>{title}{extra}</h3>
        <TeamHelp widget={widget} label={title} note={note} />
      </div>
      <TeamSummary id={summaryId} widget={widget} note={note} />
    </>
  );
}
