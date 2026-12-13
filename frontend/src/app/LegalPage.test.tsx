import { afterEach, expect, it } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { i18n } from "../i18n";
import { LegalPage } from "./LegalPage";
import { legalContent } from "./legalContent";
import { CONTACT_EMAIL, CONTACT_MAILTO } from "../features/shell/siteLinks";

afterEach(() => { cleanup(); void i18n.changeLanguage("en"); });

it("renders each policy in English and Spanish", () => {
  for (const [lng, terms, privacy] of [["en", "Terms of Service", "Privacy Policy"], ["es", "Términos de uso", "Política de privacidad"]]) {
    void i18n.changeLanguage(lng);
    for (const [kind, title] of [["terms", terms], ["privacy", privacy]] as const) {
      render(<LegalPage kind={kind} />);
      expect(screen.getByRole("heading", { level: 1, name: title })).toBeTruthy();
      cleanup();
    }
  }
});

it("keeps both languages in section parity", () => {
  for (const kind of ["terms", "privacy"] as const) {
    expect(legalContent.es[kind].sections.length).toBe(legalContent.en[kind].sections.length);
  }
});

it("links the contact email with mailto", () => {
  render(<LegalPage kind="privacy" />);
  expect(screen.getByRole("link", { name: CONTACT_EMAIL }).getAttribute("href")).toBe(CONTACT_MAILTO);
});
