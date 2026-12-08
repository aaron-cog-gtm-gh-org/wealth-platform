// Error.aspx and Web.config customErrors: the Error screen, and a boundary that sends a render failure there.
import { Component } from 'react';
import type { ReactNode } from 'react';
import { LOGIN_MESSAGES } from '../model/login';
import { PvPage } from './PvChrome';

export function PvError() {
  return (
    <PvPage title="Error">
      <div role="alert" data-testid="pv-error-message" style={{ color: "#b3201f", fontWeight: "600" }}>{LOGIN_MESSAGES.error}</div>
      <a href="?screen=login" data-testid="pv-error-login" style={{ fontWeight: "600" }}>Go to sign in</a>
    </PvPage>
  );
}

export class PvErrorBoundary extends Component<{ children: ReactNode; onError?: () => void }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() { return { failed: true }; }
  componentDidCatch(error: unknown) {
    console.error(error);
    this.props.onError?.();
  }
  render() { return this.state.failed ? <PvError /> : this.props.children; }
}
