import { t, useTranslation } from "../i18n";
import { ComposedMessageError, feedbackMessage } from "./authFeedback";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { z } from "zod";
import { Button, buttonVariants } from "../components/ui/Button";
import { authClient } from "./auth-client";
import { useAuth } from "./AuthProvider";
import { passwordIssueMessages, type PasswordIssue } from "./passwordPolicy";
import { ProviderLogo, type SocialProvider } from "./ProviderLogo";
import "./AuthPages.css";

const providers = ["google", "facebook", "apple"] as const;
const names = { google: "Google", facebook: "Facebook", apple: "Apple" };
const signInOptionsSchema = z.object({
  credentials: z.boolean(),
  laligaSso: z.boolean(),
  directProviders: z.object({ google: z.boolean(), facebook: z.boolean(), apple: z.boolean() }),
});
const titles: Record<string, string> = {
  "/sign-in": "Sign in", "/register": "Create your account", "/verify-email": "Verify your email",
  "/forgot-password": "Reset your password", "/reset-password": "Choose a new password",
};
const descriptions: Record<string, string> = {
  "/sign-in": "Your leagues, your squad, your next move.",
  "/register": "Choose how you want to sign in to Fantasy Builder.",
  "/verify-email": "Enter the eight-digit code from your inbox. It expires in ten minutes.",
  "/forgot-password": "We’ll email you a link to choose a new password.",
  "/reset-password": "Choose a strong password you haven’t used before.",
};
const errors: Record<string, string> = {
  PROVIDER_NOT_FOUND: "This sign-in provider is not configured for this installation. Use username or email sign-in, or create an account.",
  oauth_provider_not_found: "This sign-in provider is not configured for this installation. Use username or email sign-in, or create an account.",
  email_not_found: "This provider did not supply an email address. Allow email access or use another sign-in method.",
  account_not_linked: "This email already has an account. Sign in using its existing method, then link this provider in Sign-in methods.",
  access_denied: "Sign-in was cancelled. You can try again or choose another method.",
  FRESH_SESSION_REQUIRED: "Sign out and sign in again before changing your sign-in methods.",
  EMAIL_NOT_VERIFIED: "Verify your email before signing in. Check your inbox or request another verification email.",
};
const VERIFICATION_EMAIL_KEY = "lfb-pending-verification-email";
const SIGN_IN_IDENTIFIER_KEY = "lfb-pending-sign-in-identifier";
const VERIFIED_NOTICE = "Your email is verified. Sign in to continue.";

function isEmailAddress(value: string): boolean {
  return z.email().safeParse(value).success;
}

function readVerificationEmail(): string {
  try {
    const value = sessionStorage.getItem(VERIFICATION_EMAIL_KEY) ?? "";
    return isEmailAddress(value) ? value : "";
  } catch {
    return "";
  }
}

function writeStored(key: string, value: string | null): void {
  try {
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    return;
  }
}

function writeVerificationEmail(email: string | null): void {
  writeStored(VERIFICATION_EMAIL_KEY, email);
}

function readSignInIdentifier(): string {
  try {
    return sessionStorage.getItem(SIGN_IN_IDENTIFIER_KEY) ?? "";
  } catch {
    return "";
  }
}

function emailFromNavigation(state: unknown): string {
  if (typeof state !== "object" || state === null || !("email" in state)) return "";
  const email = state.email;
  return typeof email === "string" && isEmailAddress(email) ? email : "";
}

function signInHandoff(state: unknown): { identifier: string; verified: boolean } {
  if (typeof state !== "object" || state === null) return { identifier: "", verified: false };
  const identifier = "identifier" in state && typeof state.identifier === "string"
    ? state.identifier : "";
  return { identifier, verified: "verified" in state && state.verified === true };
}

function checked(result: { error: { message?: string; code?: string } | null }) {
  if (result.error) throw new Error(errors[result.error.code ?? ""] ?? result.error.message ?? "Unable to complete this request. Try again.");
}

export function AuthPage() {
  useTranslation();
  const { pathname, search, state: navigationState } = useLocation();
  const navigate = useNavigate();
  const auth = useAuth();
  const [busy, setBusy] = useState(false);
  const [rememberedEmail, setRememberedEmail] = useState(readVerificationEmail);
  const [busyProvider, setBusyProvider] = useState<SocialProvider | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const [passwordProblems, setPasswordProblems] = useState<PasswordIssue[]>([]);
  const [message, setMessage] = useState<string | null>(null);
  const [failure, setFailure] = useState(false);
  const [signInOptions, setSignInOptions] = useState<z.infer<typeof signInOptionsSchema> | null>(null);
  const [optionsUnavailable, setOptionsUnavailable] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const params = new URLSearchParams(search);
  const callbackError = params.get("error");
  const errorMessage = callbackError ? errors[callbackError] ?? "Sign-in could not be completed. Please try again." : null;
  const deleted = pathname === "/sign-in" && params.get("deleted") === "1";
  const navigationEmail = emailFromNavigation(navigationState);
  const pendingVerificationEmail = pathname === "/verify-email"
    ? navigationEmail || rememberedEmail
    : "";
  const handoff = pathname === "/sign-in" ? signInHandoff(navigationState) : null;
  useEffect(() => {
    heading.current?.focus(); setMessage(null); setShowPassword(false); setPasswordProblems([]);
  }, [pathname]);
  useEffect(() => {
    if (!navigationEmail) return;
    writeVerificationEmail(navigationEmail);
    setRememberedEmail(navigationEmail);
  }, [navigationEmail]);
  useEffect(() => {
    const controller = new AbortController();
    void fetch("/auth/sign-in-options", { signal: controller.signal })
      .then(async response => {
        if (!response.ok) throw new Error("Sign-in options unavailable");
        return signInOptionsSchema.parse(await response.json());
      })
      .then(setSignInOptions)
      .catch(() => { if (!controller.signal.aborted) setOptionsUnavailable(true); });
    return () => controller.abort();
  }, []);
  async function run(action: () => Promise<void>) {
    setBusy(true); setMessage(null); setFailure(false);
    try { await action(); } catch (error) {
      setFailure(true); setMessage(feedbackMessage(error, "Request failed. Try again."));
    } finally { setBusy(false); }
  }
  function problemsFor(data: FormData): PasswordIssue[] {
    if (pathname !== "/register" && pathname !== "/reset-password") return [];
    const personal = pathname === "/reset-password"
      ? [readSignInIdentifier(), readVerificationEmail()]
      : [data.get("username"), data.get("email")].map(value => String(value ?? ""));
    return passwordIssueMessages(String(data.get("password") ?? ""), personal);
  }
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const field = (name: string) => String(data.get(name) ?? "");
    await run(async () => {
      const problems = problemsFor(data);
      if (problems.length) {
        setPasswordProblems(problems);
        throw new ComposedMessageError(t("Choose a stronger password. {{0}}", { 0: t(problems[0].key, problems[0].parameters) }));
      }
      if (pathname === "/sign-in") {
        const identifier = field("identifier").trim();
        const result = identifier.includes("@")
          ? await authClient.signIn.email({ email: identifier, password: field("password") })
          : await authClient.signIn.username({ username: identifier, password: field("password") });
        if (result.error?.code === "EMAIL_NOT_VERIFIED") {
          writeStored(SIGN_IN_IDENTIFIER_KEY, identifier);
          if (isEmailAddress(identifier)) {
            writeVerificationEmail(identifier);
            setRememberedEmail(identifier);
          }
        }
        checked(result);
        await auth.reload(); navigate("/connect-laliga");
      } else if (pathname === "/register") {
        const registration = z.object({ name: z.string().trim().min(1, "Enter your name.").max(100, "Use at most 100 characters for your name."), username: z.string().trim().toLowerCase().regex(/^[a-z0-9_]{3,30}$/, "Use 3–30 letters, digits or underscores."), email: z.email("Enter a valid email address."), password: z.string().min(12, "Use 12 to 128 characters for your password.").max(128, "Use 12 to 128 characters for your password.") }).safeParse({ name: field("name"), username: field("username"), email: field("email"), password: field("password") });
        if (!registration.success) throw new Error(registration.error.issues[0]?.message);
        checked(await authClient.signUp.email({ ...registration.data, callbackURL: "/verify-email" }));
        writeVerificationEmail(registration.data.email);
        writeStored(SIGN_IN_IDENTIFIER_KEY, registration.data.username);
        setRememberedEmail(registration.data.email);
        navigate("/verify-email", { state: { email: registration.data.email } });
      } else if (pathname === "/forgot-password") {
        checked(await authClient.requestPasswordReset({ email: field("email"), redirectTo: "/reset-password" }));
        setMessage("If this address has an account, you will receive a password reset link.");
      } else if (pathname === "/reset-password") {
        const token = params.get("token");
        if (!token) throw new Error("This link is incomplete. Request a new password reset email.");
        checked(await authClient.resetPassword({ token, newPassword: field("password") }));
        setMessage("Your password has changed. Sign in with your new password.");
      } else if (pathname === "/verify-email") {
        checked(await authClient.emailOtp.verifyEmail({ email: field("email"), otp: field("otp") }));
        const verifiedEmail = field("email");
        const rememberedIdentifier = readVerificationEmail() === verifiedEmail
          ? readSignInIdentifier() : "";
        const identifier = rememberedIdentifier || verifiedEmail;
        writeVerificationEmail(null);
        writeStored(SIGN_IN_IDENTIFIER_KEY, null);
        setRememberedEmail("");
        navigate("/sign-in", { state: { identifier, verified: true } });
      }
    });
  }
  const social = pathname === "/sign-in" || pathname === "/register";
  const availableProviders = providers.filter(provider => signInOptions?.directProviders[provider]);
  const password = ["/sign-in", "/register", "/reset-password"].includes(pathname);
  const email = ["/register", "/forgot-password", "/verify-email"].includes(pathname);
  // A form error is read with every field, so it is not only announced once at the top.
  const formError = Boolean(message && failure) || Boolean(errorMessage);
  const described = (...ids: (string | false | undefined)[]) =>
    [...ids, formError && "auth-error"].filter(Boolean).join(" ") || undefined;
  return <section className="auth-page" aria-labelledby="auth-title">
    <header className="auth-heading">
      <p className="auth-eyebrow">{t("LALIGA Fantasy Builder")}</p>
      <h1 id="auth-title" tabIndex={-1} ref={heading}>{t(titles[pathname])}</h1>
      <p className="auth-description">{t(descriptions[pathname])}</p>
      {pathname === "/verify-email" &&
        <p className="auth-description">{t("Check your inbox for the code. If it is missing, check your spam folder.")}</p>}
    </header>
    {handoff?.verified && !message && !errorMessage && <div className="auth-feedback" role="status">
      <p>{t(VERIFIED_NOTICE)}</p>
    </div>}
    {(message || errorMessage || deleted) && <div id={formError ? "auth-error" : undefined} className={`auth-feedback ${failure || errorMessage ? "auth-feedback--error" : ""}`} role={failure || errorMessage ? "alert" : "status"}>
      <p>{t(message || errorMessage || "Your Fantasy Builder account was deleted.")}</p>
      {message === errors.EMAIL_NOT_VERIFIED && <Link to="/verify-email"
        state={rememberedEmail ? { email: rememberedEmail } : undefined}>{t("Verify your email")}</Link>}
    </div>}
    {social && optionsUnavailable && <p className="auth-field-hint" role="status">{t("Other sign-in options could not be checked. You can still use your username or email.")}</p>}
    {social && availableProviders.length > 0 && <>
      <div className="auth-social" role="group" aria-label={t("Sign in with a provider")}>
        {availableProviders.map(provider => <Button key={provider} disabled={busy} loading={busyProvider === provider}
          loadingLabel={t("Connecting to {{0}}…", { 0: names[provider] })} variant="outline" className={`auth-provider auth-provider--${provider}`}
          icon={<ProviderLogo provider={provider} />} onClick={() => {
            setBusyProvider(provider);
            void run(async () => {
              checked(await authClient.signIn.social({ provider, callbackURL: "/connect-laliga", errorCallbackURL: "/sign-in" }));
            }).finally(() => setBusyProvider(null));
          }}>{t("Continue with ")}{names[provider]}</Button>)}
      </div>
      <p className="auth-social-hint">{pathname === "/register" ? t("No new password needed with a provider.") : t("Use the account you already know.")}</p>
      <div className="auth-divider"><span>{t("or continue with ")}{pathname === "/sign-in" ? t("your password") : t("email")}</span></div>
    </>}
    <form key={pathname} className="auth-form" onSubmit={submit}
      onInput={event => setPasswordProblems(problemsFor(new FormData(event.currentTarget)))}>
        <fieldset disabled={busy}>
        <legend className="visually-hidden">{t(titles[pathname])} {t(" with ")}{social ? t("email or username") : t("your account")}</legend>
        {pathname === "/register" && <>
          <div className="auth-field"><label htmlFor="name">{t("Name")}</label><input id="name" name="name" required autoComplete="name" maxLength={100} aria-describedby={described()} /></div>
          <div className="auth-field"><label htmlFor="username">{t("Username")}</label><input id="username" name="username" required autoComplete="username" minLength={3} maxLength={30} pattern="[A-Za-z0-9_]{3,30}" aria-describedby={described("username-hint")} /><p id="username-hint" className="auth-field-hint">{t("3–30 letters, digits or underscores.")}</p></div>
        </>}
        {pathname === "/sign-in" && <div className="auth-field"><label htmlFor="identifier">{t("Username or email")}</label><input id="identifier" name="identifier" required autoComplete="username" autoCapitalize="none" spellCheck={false} defaultValue={handoff?.identifier} aria-describedby={described()} aria-invalid={formError || undefined} /></div>}
        {email && <div className="auth-field"><label htmlFor="email">{t("Email")}</label>
          <input id="email" name="email" type="email" required autoComplete="email"
            defaultValue={pendingVerificationEmail} aria-describedby={described()} /></div>}
        {pathname === "/verify-email" && <div className="auth-field"><label htmlFor="otp">{t("Verification code")}</label><input id="otp" name="otp" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{8}" required minLength={8} maxLength={8} aria-describedby={described()} /></div>}
        {password && <div className="auth-field">
          <div className="auth-label-row"><label htmlFor="password">{pathname === "/sign-in" ? t("Password") : t("New password (at least 12 characters)")}</label>{pathname === "/sign-in" && <Link to="/forgot-password">{t("Forgot password?")}</Link>}</div>
          <div className="auth-password"><input id="password" name="password" type={showPassword ? "text" : "password"} required minLength={pathname === "/sign-in" ? 1 : 12} maxLength={128} autoComplete={pathname === "/sign-in" ? "current-password" : "new-password"} aria-describedby={described(pathname !== "/sign-in" && "password-hint")} aria-invalid={passwordProblems.length > 0 || (pathname === "/sign-in" && formError) || undefined} />
            <button type="button" className="auth-password-toggle" aria-label={showPassword ? t("Hide password") : t("Show password")} aria-pressed={showPassword} aria-controls="password" onClick={() => setShowPassword(value => !value)}>{showPassword ? t("Hide") : t("Show")}</button>
          </div>
          {pathname !== "/sign-in" && <p id="password-hint" className="auth-field-hint" aria-live="polite">
            {passwordProblems[0] ? t(passwordProblems[0].key, passwordProblems[0].parameters) : t("Longer is better. A few random words work well.")}</p>}
        </div>}
        <Button type="submit" className="auth-submit" loading={busy && !busyProvider}>{pathname === "/verify-email" ? t("Verify email") : t(titles[pathname])}</Button>
        {pathname === "/verify-email" && <Button variant="outline" disabled={busy} onClick={(event) => {
          const form = event.currentTarget.closest("form");
          const email = String(new FormData(form!).get("email") ?? "");
          void run(async () => {
            if (!z.email().safeParse(email).success) throw new Error("Enter your email first.");
            checked(await authClient.sendVerificationEmail({ email }));
            setMessage("If verification is needed, a new code will arrive shortly.");
          });
        }}>{t("Send a new code")}</Button>}
        </fieldset>
      </form>
    <nav className="auth-help" aria-label={t("Account help")}>
      {pathname === "/sign-in" ? <p>{t("New to Fantasy Builder? ")}<Link to="/register">{t("Create account")}</Link></p>
        : pathname === "/register" ? <><p>{t("Already have an account?")}</p><Link to="/sign-in" className={buttonVariants({ variant: "outline", className: "auth-sign-in-link" })}>{t("Sign in")}</Link></>
          : <><Link to="/sign-in">{t("Back to sign in")}</Link>{pathname !== "/forgot-password" && <Link to="/forgot-password">{t("Forgot password?")}</Link>}</>}
    </nav>
    {(pathname === "/sign-in" || pathname === "/register") && <p className="auth-legal">{t("By continuing, you agree to our ")}<Link to="/terms">{t("Terms of Service")}</Link>{t(" and ")}<Link to="/privacy">{t("Privacy Policy")}</Link>.</p>}
    {social && <aside className="auth-connection-note"><span className="auth-note-mark" aria-hidden="true">↗</span><p><strong>{t("Next: connect your LaLiga account")}</strong><br />{t("After sign-in, we’ll take you to LaLiga to authorize access to your Fantasy team.")}</p></aside>}
  </section>;
}
