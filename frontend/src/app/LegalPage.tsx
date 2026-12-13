import { language, t, useTranslation } from "../i18n";
import { CONTACT_EMAIL, CONTACT_MAILTO, LALIGA_FANTASY_URL, LALIGA_URL } from "../features/shell/siteLinks";
import { legalContent, type LegalKind } from "./legalContent";
import "./LegalPage.css";

const TOKENS = new RegExp(`(\\*\\*[^*]+\\*\\*|${CONTACT_EMAIL.replace(/\./g, "\\.")})`);

/** `**term**` becomes bold and the contact email becomes a mailto link. */
function richText(text: string) {
  return text.split(TOKENS).map((part, index) =>
    part === CONTACT_EMAIL ? <a key={index} href={CONTACT_MAILTO}>{part}</a>
      : part.startsWith("**") ? <strong key={index}>{part.slice(2, -2)}</strong> : part);
}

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
          {paragraphs.map(text => <p key={text}>{richText(text)}</p>)}
        </section>
      ))}
      <p className="legal-links">
        {t("Official sites: ")}
        <a href={LALIGA_URL} target="_blank" rel="noopener noreferrer">LALIGA.com</a>
        {" · "}
        <a href={LALIGA_FANTASY_URL} target="_blank" rel="noopener noreferrer">LaLiga Fantasy</a>
      </p>
    </article>
  );
}
