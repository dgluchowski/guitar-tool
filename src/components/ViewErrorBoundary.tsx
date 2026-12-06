import { Component, Fragment, type ReactNode } from 'react';
import type { View } from '../utils/appState';

interface Props {
  view: View;
  children: ReactNode;
}

interface State {
  error: Error | null;
  view: View;
  retry: number;
}

export function ViewErrorFallback({ onReload, onReset }: { onReload: () => void; onReset: () => void }) {
  return (
    <div className="alert stack-sm" role="alert">
      <p>This view failed to load. You may be offline, or a newer version of Guitar Tool is ready.</p>
      <div className="toolbar">
        <button type="button" className="btn btn-primary btn-sm" onClick={onReload}>
          Reload page
        </button>
        <button type="button" className="btn btn-sm" onClick={onReset}>
          Reset view
        </button>
      </div>
    </div>
  );
}

/** Catches a failed lazy tab (offline, or a chunk removed after an update) without blanking the shell. */
export class ViewErrorBoundary extends Component<Props, State> {
  state: State = { error: null, view: this.props.view, retry: 0 };

  static getDerivedStateFromError(error: Error): Partial<State> {
    return { error };
  }

  static getDerivedStateFromProps(props: Props, state: State): Partial<State> | null {
    if (props.view === state.view) return null;
    return { error: null, view: props.view };
  }

  reset = () => {
    this.setState((state) => ({ error: null, retry: state.retry + 1 }));
  };

  render() {
    if (this.state.error) {
      return <ViewErrorFallback onReload={() => window.location.reload()} onReset={this.reset} />;
    }
    return <Fragment key={this.state.retry}>{this.props.children}</Fragment>;
  }
}
