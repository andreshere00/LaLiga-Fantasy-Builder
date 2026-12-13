import { ScoutingProvider } from "../features/scouting/ScoutingProvider";
import { t, useTranslation } from "../i18n";
import { Notifications } from "../components/ui/Notifications";
import { PulseRing } from "../components/ui/PulseRing";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Suspense, type ReactNode } from "react";
import { BrowserRouter, Route, Routes, useLocation } from "react-router-dom";

import { NeedsReauthError } from "../api/errors";
import { AuthPage } from "../auth/AuthPages";
import { AccountPage } from "../auth/AccountPage";
import { ConnectLaligaPage } from "../auth/ConnectLaligaPage";
import { AuthProvider, useAuth } from "../auth/AuthProvider";
import { GatePanel } from "../features/gates/GatePanel";
import { LeagueProvider } from "../features/lineup/LeagueProvider";
import { LineupPage } from "../features/lineup/LineupPage";
import { Footer } from "../features/shell/Footer";
import { Header } from "../features/shell/Header";
import { AppErrorBoundary } from "./AppErrorBoundary";
import { ContactPage } from "./ContactPage";
import { LegalPage } from "./LegalPage";
import { PlayerDetailScreenLoading } from "../features/players/PlayerScreenLoading";
import { NotFoundPage } from "./NotFoundPage";
import { MarketPage, PlayerDetailPage, PlayersPage, TeamsPage } from "./routeModules";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: (failureCount, error) =>
        !(error instanceof NeedsReauthError) && failureCount < 1,
      refetchOnWindowFocus: false,
      staleTime: 15_000,
    },
  },
});

/** Pages that share one screen keep the same key so switching between them does not replay the fade. */
export function routeSectionKey(pathname: string): string {
  const [first = "", second] = pathname.split("/").filter(Boolean);
  if (first === "players") return second ? "players-detail" : "players";
  return first;
}

function AppMain({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  // The inner boundary keeps the header and navigation usable after a page fails, and
  // keying it by path clears the error as soon as the user navigates elsewhere.
  return (
    <main className="app-main route-enter" key={routeSectionKey(pathname)}>
      <AppErrorBoundary key={pathname}>{children}</AppErrorBoundary>
    </main>
  );
}

function LineupRoute() {
  const { status } = useAuth();
  if (status !== "ready") return <GatePanel status={status} />;
  return <LineupPage />;
}

export function App() {
  useTranslation();
  return (
    <QueryClientProvider client={queryClient}>
      <Notifications>
      <AuthProvider>
        <BrowserRouter>
          <AppErrorBoundary>
            <LeagueProvider>
              <ScoutingProvider>
              <div className="app-shell">
                <Header />
                <AppMain>
                  <Suspense fallback={<PulseRing label={t("Loading…")} />}>
                  <Routes>
                    <Route path="/connect-laliga" element={<ConnectLaligaPage />} />
                    {["sign-in", "register", "verify-email", "forgot-password", "reset-password"].map(path => <Route key={path} path={`/${path}`} element={<AuthPage />} />)}
                    <Route path="/account" element={<AccountPage />} />
                    <Route path="/" element={<LineupRoute />} />
                    <Route path="/market" element={<MarketPage />} />
                    <Route path="/players" element={<PlayersPage />} />
                    <Route path="/teams" element={<TeamsPage />} />
                    <Route path="/teams/:clubId" element={<TeamsPage />} />
                    <Route
                      path="/players/:playerId"
                      element={
                        <Suspense fallback={<section className="player-detail-page"><PlayerDetailScreenLoading /></section>}>
                          <PlayerDetailPage />
                        </Suspense>
                      }
                    />
                    <Route path="/contact" element={<ContactPage />} />
                    <Route path="/terms" element={<LegalPage kind="terms" />} />
                    <Route path="/privacy" element={<LegalPage kind="privacy" />} />
                    <Route path="*" element={<NotFoundPage />} />
                  </Routes>
                  </Suspense>
                </AppMain>
                <Footer />
              </div>
              </ScoutingProvider>
            </LeagueProvider>
          </AppErrorBoundary>
        </BrowserRouter>
      </AuthProvider>
    </Notifications>
    </QueryClientProvider>
  );
}
