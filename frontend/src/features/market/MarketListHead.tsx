import { t, useTranslation } from "../../i18n";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { MarketColumnFilterFields } from "./MarketColumnFilterFields";
import { clearMarketColumnFilter, isMarketColumnFilterable } from "./marketColumnFilters";
import { filterLabel, marketColumnBaseLabel, type MarketColumnHeading, type MarketColumnKey } from "./marketColumnHeadings";
import type { MarketFilters } from "./marketFilters";

const COLUMNS: MarketColumnKey[] = ["player", "position", "fsyp", "form", "marketValue", "availability", "sealEnd", "sellOptions"];

export function MarketListHead({ headings, filters, sellers, names = [], onFiltersChange }: {
  headings: Record<MarketColumnKey, MarketColumnHeading>;
  filters: MarketFilters;
  sellers: readonly string[];
  names?: readonly string[];
  onFiltersChange: (filters: MarketFilters) => void;
}) {
  useTranslation();
  const [editor, setEditor] = useState<{ column: MarketColumnKey; draft: MarketFilters } | null>(null);
  const [allDraft, setAllDraft] = useState<MarketFilters | null>(null);
  const filterable = COLUMNS.filter(isMarketColumnFilterable);
  const activeCount = filterable.filter((column) => headings[column].filtered).length;
  return (
    <li className="market-row market-head">
      <button type="button" className={"market-head-all-trigger" + (activeCount ? " is-active" : "")}
        aria-haspopup="dialog" aria-expanded={allDraft != null} onClick={() => setAllDraft(filters)}>
        <svg viewBox="0 0 24 24" aria-hidden="true" className="market-head-filter-icon"><path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
        <span className="market-head-label">{t("Filters")}</span>
        {activeCount ? <span className="market-head-all-count" aria-label={t("{{0}} active", { 0: activeCount })}>{activeCount}</span> : null}
      </button>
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
      <Dialog open={allDraft != null} layout="sheet" className="market-filter-dialog" title={t("Market filters")}
        onClose={() => setAllDraft(null)} footer={<>
          <Button shape="square" variant="outline" onClick={() => setAllDraft(null)}>{t("Cancel")}</Button>
          <Button shape="square" onClick={() => { if (allDraft) onFiltersChange(allDraft); setAllDraft(null); }}>{t("Apply filters")}</Button>
        </>}>
        {allDraft ? filterable.map((column) => (
          <section key={column} className="market-filter-group">
            <h3 className="market-filter-group-title">{marketColumnBaseLabel(column)}</h3>
            <MarketColumnFilterFields column={column} filters={allDraft} sellers={sellers} names={names}
              onChange={setAllDraft} onClearColumn={() => setAllDraft(clearMarketColumnFilter(allDraft, column))} />
          </section>
        )) : null}
      </Dialog>
    </li>
  );
}
