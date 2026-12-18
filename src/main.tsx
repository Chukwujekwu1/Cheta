import React from 'react';
import {createRoot} from 'react-dom/client';
import {registerSW} from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

try {
  registerSW({immediate: true});
} catch {
  // Ignore service worker registration errors on restricted browsers
}

interface ErrorBoundaryState {
  errorMessage: string | null;
}

class AppErrorBoundary extends React.Component<
  {children: React.ReactNode},
  ErrorBoundaryState
> {
  constructor(props: {children: React.ReactNode}) {
    super(props);
    this.state = {errorMessage: null};
  }

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    const msg = error instanceof Error ? error.message : 'Unexpected render error';
    return {errorMessage: msg};
  }

  render() {
    if (this.state.errorMessage) {
      const isDark = document.documentElement.classList.contains('dark');
      return (
        <div
          style={{
            minHeight: '100dvh',
            padding: '24px',
            fontFamily: 'system-ui, sans-serif',
            background: isDark ? '#020617' : '#F7F8FA',
            color: isDark ? '#F1F5F9' : '#0F172A',
          }}
        >
          <h1 style={{fontSize: '18px', fontWeight: 700, marginBottom: '8px'}}>
            Cheta could not load
          </h1>
          <p
            style={{
              fontSize: '14px',
              color: isDark ? '#94A3B8' : '#475569',
              marginBottom: '16px',
            }}
          >
            {this.state.errorMessage}
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            style={{
              padding: '10px 16px',
              borderRadius: '10px',
              border: 'none',
              background: '#047857',
              color: '#fff',
              fontWeight: 600,
            }}
          >
            Reload App
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

createRoot(document.getElementById('root')!).render(
  <AppErrorBoundary>
    <App />
  </AppErrorBoundary>,
);
