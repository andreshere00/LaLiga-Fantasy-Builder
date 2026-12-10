import { t, useTranslation } from "../../i18n";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { AllColumnFiltersSheet } from "./AllColumnFiltersSheet";
import { MarketColumnFilterFields } from "./MarketColumnFilterFields";
import { clearMarketColumnFilter, isMarketColumnFilterable } from "./marketColumnFilters";
import { filterLabel, marketColumnBaseLabel, type MarketColumnHeading, type MarketColumnKey } from "./marketColumnHeadings";
import type { MarketFilters } from "./marketFilters";

const COLUMNS: MarketColumnKey[] = ["player", "position", "fsyp", "form", "marketValue", "availability", "sealEnd", "sellOptions"];

type MarketFilterProps = {
  headings: Record<MarketColumnKey, MarketColumnHeading>;
  filters: MarketFilters;
  sellers: readonly string[];
  names?: readonly string[];
  onFiltersChange: (filters: MarketFilters) => void;
};

/** Every column's filter in one sheet, for card layouts where the column headings are hidden. */
export function MarketAllFilters({ headings, filters, sellers, names = [], onFiltersChange }: MarketFilterProps) {
  useTranslation();
  const filterable = COLUMNS.filter(isMarketColumnFilterable);
  const activeCount = filterable.filter((column) => headings[column].filtered).length;
  return (
    <AllColumnFiltersSheet filters={filters} columns={filterable} activeCount={activeCount}
      title={t("Market filters")} columnLabel={marketColumnBaseLabel} onApply={onFiltersChange}
      renderFields={(column, draft, setDraft) => <MarketColumnFilterFields column={column} filters={draft}
        sellers={sellers} names={names} onChange={setDraft}
        onClearColumn={() => setDraft(clearMarketColumnFilter(draft, column))} />} />
  );
}

/** Table headings: each filterable heading opens that column's filter. */
export function MarketListHead({ headings, filters, sellers, names = [], onFiltersChange }: MarketFilterProps) {
  useTranslation();
  const [editor, setEditor] = useState<{ column: MarketColumnKey; draft: MarketFilters } | null>(null);
  return (
    <li className="market-row market-head">
      {COLUMNS.map((column) => (
        <span key={column} className={(column === "player" ? "market-head-player " : "") + "market-head-cell market-head-cell-" + column}>
          {isMarketColumnFilterable(column) ? (
            <button type="button" className={"market-head-filter" + (headings[column].filtered ? " is-active" : "")}
              aria-label={filterLabel(t("Filter {{0}}", { 0: marketColumnBaseLabel(column) }), headings[column].filtered)} aria-haspopup="dialog"
              aria-expanded={editor?.column === column}
              onClick={() => setEditor({ column, draft: filters })}>
              <span className="market-head-label">{column === "position" ? t("Pos.") : marketColumnBaseLabel(column)}</span>
              <svg viewBox="0 0 24 24" aria-hidden="true" className="market-head-filter-icon"><path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
            </button>
          ) : <span className="market-head-label">{marketColumnBaseLabel(column)}</span>}
        </span>
      ))}
      <Dialog open={editor != null} layout="sheet" className="market-filter-dialog"
        title={editor ? t("Filter {{0}}", { 0: marketColumnBaseLabel(editor.column) }) : t("Market filters")}
        onClose={() => setEditor(null)} footer={<>
          <Button shape="square" variant="outline" onClick={() => setEditor(null)}>{t("Cancel")}</Button>
          <Button shape="square" onClick={() => { if (editor) onFiltersChange(editor.draft); setEditor(null); }}>{t("Apply filters")}</Button>
        </>}>
        {editor ? <MarketColumnFilterFields column={editor.column} filters={editor.draft}
          sellers={sellers} names={names} onChange={(draft) => setEditor({ ...editor, draft })}
          onClearColumn={() => setEditor({ ...editor, draft: clearMarketColumnFilter(editor.draft, editor.column) })} /> : null}
      </Dialog>
    </li>
  );
}
