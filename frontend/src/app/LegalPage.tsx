import { language, t, useTranslation } from "../i18n";
import { legalContent, type LegalKind } from "./legalContent";
import "./LegalPage.css";

export function LegalPage({ kind }: { kind: LegalKind }) {
  useTranslation();
  const { updated, sections } = legalContent[language()][kind];
  return (
    <article className="gate legal-page">
      <h1>{kind === "terms" ? t("Terms of Service") : t("Privacy Policy")}</h1>
      <p className="legal-updated">{t("Last updated: ")}{updated}</p>
      {sections.map(({ heading, paragraphs }) => (
        <section key={heading}>
          <h2>{heading}</h2>
          {paragraphs.map(text => <p key={text}>{text}</p>)}
        </section>
      ))}
    </article>
  );
}
