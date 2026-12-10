import { t, useTranslation } from "../../i18n";
import { useState } from "react";
import { Button } from "../../components/ui/Button";
import { Dialog } from "../../components/ui/Dialog";
import { clearPlayersColumnFilter } from "./playersColumnFilters";
import { PlayersColumnFilterFields } from "./PlayersColumnFilterFields";
import { playersColumnBaseLabel, type PlayersColumnHeading, type PlayersColumnKey } from "./playersColumnHeadings";
import { filterLabel } from "../market/marketColumnHeadings";
import { AllColumnFiltersSheet } from "../market/AllColumnFiltersSheet";
import type { PlayersFilters } from "./playersSearchParams";

const COLUMNS: PlayersColumnKey[] = ["team", "position", "fsyp", "form", "marketValue", "availability", "owner"];

type PlayersFilterProps = {
  headings: Record<PlayersColumnKey, PlayersColumnHeading>;
  filters: PlayersFilters;
  owners: readonly string[];
  teams: readonly string[];
  names?: readonly string[];
  onFiltersChange: (patch: Partial<PlayersFilters>) => void;
};

/** Every column's filter in one sheet, for card layouts where the column headings are hidden. */
export function PlayersAllFilters({ headings, filters, owners, teams, names = [], onFiltersChange }: PlayersFilterProps) {
  useTranslation();
  const ALL: PlayersColumnKey[] = ["name", ...COLUMNS];
  const activeCount = ALL.filter((column) => headings[column].filtered).length;
  return (
    <AllColumnFiltersSheet filters={filters} columns={ALL} activeCount={activeCount}
      title={t("Player filters")} columnLabel={playersColumnBaseLabel} onApply={onFiltersChange}
      renderFields={(column, draft, setDraft) => <PlayersColumnFilterFields column={column} filters={draft}
        owners={owners} teams={teams} names={names} onChange={setDraft}
        onClearColumn={() => setDraft(clearPlayersColumnFilter(draft, column))} />} />
  );
}

/** Table headings: each heading opens that column's filter. */
export function PlayersListHead({ headings, filters, owners, teams, names = [], onFiltersChange }: PlayersFilterProps) {
  useTranslation();
  const [editor, setEditor] = useState<{ column: PlayersColumnKey; draft: PlayersFilters } | null>(null);
  return (
    <li className="market-row market-head market-head-row players-head-row" role="row">
      {/* Out of the grid flow: names the photo column for assistive tech only. */}
      <span role="columnheader" className="visually-hidden">{t("Photo")}</span>
      <span role="columnheader" className="market-head-cell players-player-heading">
        <button type="button" className={"market-head-filter" + (headings.name.filtered ? " is-active" : "")}
          aria-label={filterLabel(t("Filter Player"), headings.name.filtered)} aria-haspopup="dialog"
          aria-expanded={editor?.column === "name"}
          onClick={() => setEditor({ column: "name", draft: filters })}>
          <span className="market-head-label">{t("Player")}</span>
          <svg viewBox="0 0 24 24" aria-hidden="true" className="market-head-filter-icon">
            <path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" fill="none" stroke="currentColor" strokeWidth="1.5" />
          </svg>
        </button>
      </span>
      {COLUMNS.map((column) => (
        <span key={column} role="columnheader" className={"market-head-cell market-head-cell-" + column}>
          <button type="button" className={"market-head-filter" + (headings[column].filtered ? " is-active" : "")}
            aria-label={filterLabel(t("Filter {{0}}", { 0: playersColumnBaseLabel(column) }), headings[column].filtered)} aria-haspopup="dialog"
            aria-expanded={editor?.column === column}
            onClick={() => setEditor({ column, draft: filters })}>
            <span className="market-head-label">{headings[column].label}</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" className="market-head-filter-icon"><path d="M4 5h16l-6 7v6l-4 2v-8L4 5Z" fill="none" stroke="currentColor" strokeWidth="1.5" /></svg>
          </button>
        </span>
      ))}
      <span role="columnheader" className="market-head-cell players-details-heading">{t("Actions")}</span>
      <Dialog open={editor != null} layout="sheet" className="market-filter-dialog"
        title={editor ? t("Filter {{0}}", { 0: playersColumnBaseLabel(editor.column) }) : t("Player filters")}
        onClose={() => setEditor(null)} footer={<>
          <Button shape="square" variant="outline" onClick={() => setEditor(null)}>{t("Cancel")}</Button>
          <Button shape="square" onClick={() => { if (editor) onFiltersChange(editor.draft); setEditor(null); }}>{t("Apply filters")}</Button>
        </>}>
        {editor ? <PlayersColumnFilterFields column={editor.column} filters={editor.draft}
          owners={owners} teams={teams} names={names} onChange={(draft) => setEditor({ ...editor, draft })}
          onClearColumn={() => setEditor({ ...editor, draft: clearPlayersColumnFilter(editor.draft, editor.column) })} /> : null}
      </Dialog>
    </li>
  );
}
