import { useState, useEffect, useCallback } from "react";
import { Explore } from "./pages/Explore";
import { Brand } from './components/Brand';
import { Hero } from './components/Hero';
import { FeatureHighlights } from './components/FeatureHighlights';
import { AuthPanel } from './components/AuthPanel';
import { GoaOutline } from './components/GoaOutline';
import { WaveBackground } from './components/WaveBackground';
import { OceanSoundToggle } from './components/OceanSoundToggle';
import {
  loadSession,
  saveSession,
  clearSession,
  type GoaChargeSession,
} from "./utils/session";

// Import CSS architecture
import './styles/layout.css';
import './styles/components.css';
import './styles/animations.css';
import './styles/map.css';

function isExplorePath(pathname: string): boolean {
  return pathname === "/explore" || pathname.startsWith("/explore/");
}

function App() {
  const [session, setSession] = useState<GoaChargeSession | null>(() => loadSession());
  const [showExplore, setShowExplore] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return isExplorePath(window.location.pathname);
  });

  // Sync browser Back/Forward navigation with view state
  useEffect(() => {
    const handlePopState = () => {
      setShowExplore(isExplorePath(window.location.pathname));
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  const handleLogin = useCallback((nextSession: GoaChargeSession) => {
    saveSession(nextSession);
    setSession(nextSession);
    if (!isExplorePath(window.location.pathname)) {
      window.history.pushState(null, "", "/explore");
    }
    setShowExplore(true);
  }, []);

  const handleSignOut = useCallback(() => {
    clearSession();
    setSession(null);
    if (window.location.pathname !== "/") {
      window.history.pushState(null, "", "/");
    }
    setShowExplore(false);
  }, []);

  if (showExplore) {
    return <Explore session={session} onSignOut={handleSignOut} />;
  }

  return (
    <div className="app-container">
      {/* Background Layers */}
      <div className="background-layer">
        <GoaOutline />
        <WaveBackground />
      </div>

      <OceanSoundToggle />

      {/* Main Content Layout */}
      <main className="main-content">
        {/* Left / Top Section */}
        <div className="left-column">
          <Brand />
          <Hero />
          <FeatureHighlights />
        </div>

        {/* Right / Bottom Section */}
        <div className="right-column">
          <AuthPanel onLogin={handleLogin} existingSession={session} />
        </div>
      </main>
    </div>
  );
}

export default App;
