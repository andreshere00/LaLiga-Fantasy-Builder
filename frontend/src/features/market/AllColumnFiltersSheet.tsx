import { t, useTranslation } from "../../i18n";
import { useId, useState, type ReactNode } from "react";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";

/**
 * One funnel button (shown beside the search on card layouts) that edits every column's filter in a
 * single sheet; on tables each column heading opens its own filter instead.
 *
 * Changes stay in a draft until Apply, so the list re-filters once.
 */
export function AllColumnFiltersSheet<F, C extends string>({
  filters, columns, activeCount, title, columnLabel, renderFields, onApply, role,
}: {
  filters: F;
  columns: readonly C[];
  activeCount: number;
  title: string;
  columnLabel: (column: C) => string;
  renderFields: (column: C, draft: F, setDraft: (draft: F) => void) => ReactNode;
  onApply: (draft: F) => void;
  /** ARIA role for the wrapper when the head row is a `role="row"`. */
  role?: "columnheader";
}) {
  useTranslation();
  const idPrefix = useId();
  const [draft, setDraft] = useState<F | null>(null);
  return (
    <>
      <span className="market-filters-all" role={role}>
        <button type="button" className={"market-filters-all-trigger" + (activeCount ? " is-active" : "")}
          aria-label={activeCount ? t("Filters, {{0}} active", { 0: activeCount }) : t("Filters")}
          title={t("Filters")} aria-haspopup="dialog" aria-expanded={draft != null} onClick={() => setDraft(filters)}>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="market-head-filter-icon"><path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" fill={activeCount ? "currentColor" : "none"} stroke="currentColor" strokeWidth="1.5" /></svg>
          {activeCount ? <span className="market-filters-all-count" aria-hidden="true">{activeCount}</span> : null}
        </button>
      </span>
      <Dialog open={draft != null} layout="sheet" className="market-filter-dialog" title={title}
        onClose={() => setDraft(null)} footer={<>
          <Button shape="square" variant="outline" onClick={() => setDraft(null)}>{t("Cancel")}</Button>
          <Button shape="square" onClick={() => { if (draft) onApply(draft); setDraft(null); }}>{t("Apply filters")}</Button>
        </>}>
        {draft ? columns.map((column) => (
          <section key={column} className="market-filter-group" role="group" aria-labelledby={`${idPrefix}-${column}`}>
            <h3 id={`${idPrefix}-${column}`} className="market-filter-group-title">{columnLabel(column)}</h3>
            {renderFields(column, draft, setDraft)}
          </section>
        )) : null}
      </Dialog>
    </>
  );
}
