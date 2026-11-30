import { Component, type ErrorInfo, type ReactNode } from "react";
import { loadLocale, t as translate } from "../lib/locale";

import { logError } from "../lib/log";

export interface AppErrorBoundaryProps {
  children: ReactNode;
  /**
   * Called after a render error is caught. The entry point uses it to dismiss
   * the boot splash, which would otherwise cover the fallback; keeping the
   * callback here lets this boundary stay independent of the app layer.
   */
  onError?: () => void;
}

type State = {
  error: Error | null;
  stack: string | null;
};

/**
 * Catches render errors that would otherwise blank the whole window. The
 * message stays on screen so a broken view can be diagnosed without a
 * debugger attached.
 */
export class AppErrorBoundary extends Component<AppErrorBoundaryProps, State> {
  state: State = { error: null, stack: null };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.setState({ stack: info.componentStack ?? null });
    logError("erro de render", error, info.componentStack);
    // On a first-render throw this boundary commits *instead of* BootGate, so
    // the boot splash would otherwise keep covering this very fallback.
    this.props.onError?.();
  }

  private readonly retry = () => this.setState({ error: null, stack: null });

  render() {
    const { error, stack } = this.state;
    if (!error) return this.props.children;
    const locale = loadLocale();
    return (
      <div className="flex h-full min-h-0 w-full flex-col items-center justify-center gap-3 bg-background-base p-8 text-content">
        <h1 className="text-[15px] font-medium">
          {translate(locale, "error.boundary.title")}
        </h1>
        <p className="max-w-lg text-center text-[13px] text-content/60">
          {translate(locale, "error.boundary.description")}
        </p>
        <pre className="max-h-64 max-w-2xl overflow-auto whitespace-pre-wrap rounded-md bg-content/5 p-3 text-left font-mono text-[11px] text-content/70">
          {error.message}
          {stack ? `\n${stack}` : ""}
        </pre>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={this.retry}
            className="rounded-md bg-content px-3 py-1.5 text-[12px] font-medium text-background-base focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {translate(locale, "error.boundary.retry")}
          </button>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-md border border-stroke px-3 py-1.5 text-[12px] font-medium text-content/80 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {translate(locale, "error.boundary.reload")}
          </button>
        </div>
      </div>
    );
  }
}
