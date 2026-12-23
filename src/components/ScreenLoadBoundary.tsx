import { Component, createElement, lazy, useState, type ComponentProps, type ComponentType, type ReactNode } from "react";

class ScreenLoadError extends Error {}

/** A screen in a file of its own. `fetch` brings the file ahead of the visit: a
 * screen that is already here is drawn at once, without its placeholder first.
 * Failed imports are marked so rendering bugs still reach the normal error handler. */
export function lazyScreen<T extends ComponentType<any>>(loader: () => Promise<{ default: T }>) {
  type P = ComponentProps<T>;
  let here: T | null = null;
  const fetch = async () => {
    const module = await loader();
    here = module.default;
    return module;
  };
  const Later = lazy(async () => {
    try { return await fetch(); }
    catch (cause) { throw new ScreenLoadError("화면을 불러오지 못했어요.", { cause }); }
  });
  // Chosen once per visit: swapping one for the other would start the screen over.
  const Screen = (props: P) => {
    const [chosen] = useState<{ it: ComponentType<P> }>(() => ({ it: (here ?? Later) as ComponentType<P> }));
    return createElement(chosen.it, props);
  };
  return Object.assign(Screen, { fetch });
}

interface Props { route: string; online: boolean; onHome: () => void; children: ReactNode }

export class ScreenLoadBoundary extends Component<Props, { failed: boolean; route: string }> {
  state = { failed: false, route: this.props.route };
  static getDerivedStateFromProps(props: Props, state: { route: string }) {
    return props.route !== state.route ? { failed: false, route: props.route } : null;
  }
  static getDerivedStateFromError(error: unknown) {
    if (!(error instanceof ScreenLoadError)) throw error;
    return { failed: true };
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return <section className="card bootstrap-error" aria-label="화면 불러오기">
      <h2>화면을 불러오지 못했어요</h2>
      <p>{this.props.online ? "다시 시도하면 이 화면을 새로 불러와요." : "이 화면은 인터넷에 연결한 뒤 열 수 있어요."}</p>
      {/* React and the browser retain a rejected module. A reload retries the same hash route. */}
      <button type="button" className="primary-button" disabled={!this.props.online} onClick={() => window.location.reload()}>다시 시도</button>
      <button type="button" className="text-button" onClick={this.props.onHome}>홈으로</button>
    </section>;
  }
}
