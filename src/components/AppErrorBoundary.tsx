import { Component, type ErrorInfo, type ReactNode } from "react";

/** The last resort. An error while drawing a screen used to take the whole app off the page, and nothing but closing
 * the app brought it back. Failed downloads of a screen have their own notice (ScreenLoadBoundary); everything else
 * ends here, with the same two ways out. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(error: unknown, info: ErrorInfo) {
    console.error(error, info.componentStack);
    // The page behind the notice keeps the colour of the screen that broke (the sky of the home screen, say).
    document.documentElement.style.removeProperty("--top-color");
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <main className="app-error">
      <section className="card bootstrap-error" role="alert" aria-label="화면 불러오기">
        <h2>화면을 불러오지 못했어요</h2>
        <p>다시 시도하면 이 화면을 새로 불러와요.</p>
        <button type="button" className="primary-button" onClick={() => window.location.reload()}>다시 시도</button>
        {/* The same screen may fail again: home is reached by address, without the screen that broke. */}
        <button type="button" className="text-button" onClick={() => { window.location.hash = "#/"; window.location.reload(); }}>홈으로</button>
      </section>
    </main>;
  }
}
