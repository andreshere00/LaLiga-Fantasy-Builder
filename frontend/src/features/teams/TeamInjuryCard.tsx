import { PlayerLink } from "../../components/links/EntityLinks";
import { t, useTranslation } from "../../i18n";
import { Badge } from "../../components/ui/Badge";
import type { ClubDossierDto } from "../../api/schemas";
import { hierarchyPresentation } from "../players/hierarchy";
import { ProfilePhoto } from "../shell/ProfilePhoto";
import { ScrapedText } from "../translation/ScrapedText";
import { LineupFsyp } from "./LineupFsyp";
import {
  expectedReturnLabel, injuryDiagnosisLabel, injuryPhaseLabel, startedLabel,
} from "./teamInjuryLabels";

export type InjuryItem = NonNullable<NonNullable<ClubDossierDto["injuries"]>["items"][number]>;

/** Known wording is translated here; anything else goes through the translation widget. */
function Scraped({ text, label, id }: { text: string; label: string | null; id: string }) {
  return label !== null ? <span>{label}</span> : <ScrapedText text={text} textId={id} />;
}

function initials(name: string): string {
  return name.split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0]).join("").toUpperCase();
}

export function TeamInjuryCard({
  item, index, playerId, points, hierarchy, hierarchyLoading, returnTo,
}: {
  item: InjuryItem;
  index: number;
  playerId: string | null;
  points: number | null;
  hierarchy: string | null;
  hierarchyLoading: boolean;
  returnTo: string;
}) {
  useTranslation();
  const role = hierarchy ? hierarchyPresentation(hierarchy) : null;
  const id = `injury-${index}`;
  // A summary instead of a labelled form: diagnosis first, then when it ends and since when.
  // Facts that were not published are left out rather than shown as dashes.
  const facts = [
    item.expectedReturn ? { key: "return", label: t("Expected return"), className: "is-return",
      value: <Scraped text={item.expectedReturn} label={expectedReturnLabel(item.expectedReturn)} id={`${id}-return`} /> } : null,
    item.startedOn ? { key: "start", label: t("Started"), className: undefined,
      value: <time dateTime={item.startedOn}>{startedLabel(item.startedOn)}</time> } : null,
  ].filter((fact) => fact != null);
  return (
    <li className="team-injury">
      <ProfilePhoto url={item.photoUrl ?? null} className="team-injury-photo"
        fallback={<span aria-hidden="true">{initials(item.name)}</span>} />
      <div className="team-injury-body">
        <div className="team-injury-head">
          {playerId ? (
            <PlayerLink className="team-player-link" playerId={playerId} returnTo={returnTo}>{item.name}</PlayerLink>
          ) : <strong>{item.name}</strong>}
          <LineupFsyp points={points} />
          {role ? (
            <span className="team-hierarchy team-injury-role">
              <span className="visually-hidden">{t("Hierarchy")}: </span>
              <img src={role.icon} alt="" className={role.neutral ? "is-neutral" : undefined} />
              {t(role.label)}
            </span>
          ) : hierarchyLoading ? <span className="team-note">{t("Loading")}</span> : null}
        </div>
        {item.diagnosis ? (
          <p className="team-injury-diagnosis">
            <span className="visually-hidden">{t("Injury")}: </span>
            <Scraped text={item.diagnosis} label={injuryDiagnosisLabel(item.diagnosis)} id={`${id}-type`} />
          </p>
        ) : null}
        {facts.length > 0 ? (
          <dl className="team-injury-facts">
            {facts.map((fact) => (
              <div key={fact.key} className={fact.className}><dt className="visually-hidden">{fact.label}</dt><dd>{fact.value}</dd></div>
            ))}
          </dl>
        ) : null}
        {item.status || item.reportUrl ? (
          <div className="team-injury-foot">
            {item.status ? (
              <Badge><span className="visually-hidden">{t("Injury status")}: </span>{injuryPhaseLabel(item.status) ?? item.status}</Badge>
            ) : null}
            {item.reportUrl ? (
              <a className="team-news-read" href={item.reportUrl} target="_blank" rel="noreferrer">
                {t("Medical report")}
                <span aria-hidden="true"> ↗</span>
                <span className="visually-hidden"> {t("Opens in a new tab.")}</span>
              </a>
            ) : null}
          </div>
        ) : null}
      </div>
    </li>
  );
}
