import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import { AppErrorBoundary } from "./components/AppErrorBoundary";
import { listenForTouch } from "./audio/context";
import { installPressFeedback, installTouchEffect } from "./motion";
import { applyFontSize, readFontSize } from "./font-size";
import { preventFocusZoom } from "./input-zoom";
import "./fonts.css";
import "./styles.css";
import "./screens.css";
import "./pages.css";
import "./desktop/desktop.css";
import "./desktop/games.css";
import "./desktop/arcade.css";
import "./desktop/multiplayer.css";
import "./desktop/adventure.css";

// Before the first render, so the chosen size never flashes.
applyFontSize(readFontSize());
// Typing in a field must not leave the page zoomed in (iOS).
preventFocusZoom();
installPressFeedback();
installTouchEffect();
// The first tap anywhere lets every game's music start as its page opens.
listenForTouch();

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <AppErrorBoundary>
      <App />
    </AppErrorBoundary>
  </React.StrictMode>,
);

// The home-screen splash (index.html) stays at least ~0.9s, then fades out.
const splash = document.getElementById("splash");
if (splash) {
  const hide = () => {
    splash.classList.add("hide");
    setTimeout(() => splash.remove(), 400);
  };
  // WebKit can suspend animation frames while resuming a home-screen app.
  setTimeout(hide, Math.max(0, 900 - performance.now()));
}
