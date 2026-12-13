import { useId } from "react";
import { formatEuro } from "../../api/format";
import { Field, FieldDescription, FieldError, FieldLabel, Input } from "../../components/ui/Fields";
import { ToggleGroup, ToggleGroupItem } from "../../components/ui/ToggleGroup";
import { t } from "../../i18n";
import {
  RAISE_LEAD_MINUTES, clausePercent, parseHours, unlockActsAt, withPercent,
  type AutoRuleDraft, type AutoRuleTarget, type DraftErrors,
} from "./autoRule";

type UnlockFieldsProps = {
  target: AutoRuleTarget;
  draft: AutoRuleDraft;
  errors: DraftErrors;
  money: number | null;
  disabled: boolean;
  onChange: (patch: Partial<AutoRuleDraft>) => void;
};

const PERCENT_LABELS = { buy: "Over the market value (%)", raise: "Raise the clause by (%)" } as const;

/** What a rule tied to the end of the clause protection needs: hours to sell, a percentage otherwise. */
export function UnlockFields({ target, draft, errors, money, disabled, onChange }: UnlockFieldsProps) {
  const ids = useId();
  if (target.side === "sell") {
    return (
      <Field data-invalid={errors.hoursBefore ? "" : undefined}>
        <FieldLabel htmlFor={`${ids}-hours`}>{t("Hours before the protection ends")}</FieldLabel>
        <Input id={`${ids}-hours`} inputMode="numeric" autoComplete="off" value={draft.hoursBefore} disabled={disabled}
          aria-invalid={!!errors.hoursBefore} aria-describedby={errors.hoursBefore ? `${ids}-hours-error` : undefined}
          onChange={(event) => onChange({ hoursBefore: event.target.value })} />
        {errors.hoursBefore ? <FieldError id={`${ids}-hours-error`}>{errors.hoursBefore}</FieldError> : null}
      </Field>
    );
  }
  const buy = target.side === "buy";
  const cash = (
    <FieldDescription id={`${ids}-cash`}>
      {money == null ? t("Your balance is unavailable.")
        : t("Your cash: {{0}}. The rule never spends more than that.", { 0: formatEuro(money) })}
    </FieldDescription>
  );
  return <>
    {buy ? (
      <Field>
        <FieldLabel id={`${ids}-limit`}>{t("Most to pay")}</FieldLabel>
        <ToggleGroup aria-labelledby={`${ids}-limit`} value={[draft.noLimit ? "none" : "percent"]} disabled={disabled}
          onValueChange={(values) => { if (values[0] != null) onChange({ noLimit: values[0] === "none" }); }}>
          <ToggleGroupItem value="percent">{t("A percentage over the market value")}</ToggleGroupItem>
          <ToggleGroupItem value="none">{t("No limit")}</ToggleGroupItem>
        </ToggleGroup>
        {draft.noLimit ? cash : null}
      </Field>
    ) : null}
    {buy && draft.noLimit ? null : (
      <Field data-invalid={errors.percent ? "" : undefined}>
        <FieldLabel htmlFor={`${ids}-percent`}>{t(PERCENT_LABELS[target.side])}</FieldLabel>
        {cash}
        <Input id={`${ids}-percent`} inputMode="decimal" autoComplete="off" value={draft.clausePercent} disabled={disabled}
          aria-invalid={!!errors.percent}
          aria-describedby={`${ids}-cash${errors.percent ? ` ${ids}-percent-error` : ""}`}
          onChange={(event) => onChange({ clausePercent: event.target.value })} />
        {errors.percent ? <FieldError id={`${ids}-percent-error`}>{errors.percent}</FieldError> : null}
      </Field>
    )}
  </>;
}

function previewText(target: AutoRuleTarget, draft: AutoRuleDraft): string {
  if (target.side === "sell") {
    const hours = parseHours(draft.hoursBefore);
    return hours == null ? t("Fill in the trigger to see when this rule acts.")
      : t("Lists the player {{0}} h before the protection ends, at the market value then, and accepts an offer from that value. A sale is not guaranteed.", { 0: hours });
  }
  if (target.side === "buy" && draft.noLimit) {
    return t("Pays the clause when its protection ends, whatever it costs, if your cash covers it.");
  }
  const percent = clausePercent(target.side, draft);
  if (percent == null) return t("Fill in the trigger to see when this rule acts.");
  if (target.side === "buy") {
    return t("Pays the clause when its protection ends, if it costs at most the market value then plus {{0}}% (today {{1}}) and your cash covers it.", {
      0: percent.toLocaleString(), 1: formatEuro(buyLimit(target, percent)),
    });
  }
  const clause = target.clause?.amount ?? null;
  if (clause == null) {
    return t("Raises the clause by {{0}}% {{1}} minutes before the protection ends, if your cash covers the increase.", {
      0: percent.toLocaleString(), 1: RAISE_LEAD_MINUTES,
    });
  }
  const raised = withPercent(clause, percent, "up");
  return t("Raises the clause from {{0}} to {{1}}, {{2}} minutes before the protection ends. It needs {{3}} in cash.", {
    0: formatEuro(clause), 1: formatEuro(raised), 2: RAISE_LEAD_MINUTES, 3: formatEuro(raised - clause),
  });
}

const buyLimit = (target: AutoRuleTarget, percent: number) =>
  target.marketValue == null ? null : withPercent(target.marketValue, percent, "down");

/** States when the rule acts and what it does, and warns when it would act now or not at all. */
export function UnlockPreview({ target, draft, now }: { target: AutoRuleTarget; draft: AutoRuleDraft; now: number }) {
  const actsAt = unlockActsAt(target, draft);
  const reached = actsAt != null && actsAt <= now;
  const percent = clausePercent(target.side, draft);
  const limit = target.side === "buy" && !draft.noLimit && percent != null ? buyLimit(target, percent) : null;
  const amount = target.clause?.amount ?? null;
  const overLimit = limit != null && amount != null && amount > limit;
  return (
    <p className="auto-rule-preview" role="status" data-reached={reached || overLimit || undefined}>
      {previewText(target, draft)}
      {overLimit ? <> <strong>{t("The clause costs {{0}} now, above your limit. The rule keeps waiting until it fits.", { 0: formatEuro(amount) })}</strong></>
        : reached ? <> <strong>{t("That moment has already passed, so it will act on its next check.")}</strong></> : null}
    </p>
  );
}
