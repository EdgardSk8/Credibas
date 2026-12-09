import { Component, type ErrorInfo, type ReactNode } from 'react';

interface ErrorBoundaryState {
  hasError: boolean;
}

interface ErrorBoundaryProps {
  children: ReactNode;
}

/**
 * Última red de seguridad de la SPA: si un módulo falla al renderizar se
 * muestra una salida clara en lugar de una pantalla en blanco.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  override state: ErrorBoundaryState = { hasError: false };

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo): void {
    console.error('[app] error no controlado', error, info.componentStack);
  }

  override render(): ReactNode {
    if (!this.state.hasError) return this.props.children;

    return (
      <div
        role="alert"
        style={{
          minHeight: '100dvh',
          display: 'grid',
          placeItems: 'center',
          padding: '24px',
          background: 'var(--bg)',
          color: 'var(--text)',
        }}
      >
        <div
          className="card"
          style={{ maxWidth: '460px', width: '100%', padding: '32px', textAlign: 'center' }}
        >
          <p style={{ margin: '0 0 8px', fontSize: '1.5rem', fontWeight: 700, letterSpacing: '-0.02em' }}>
            credibas<span style={{ color: 'var(--accent-ink)' }}>.</span>
          </p>
          <h1 style={{ margin: '0 0 12px', fontSize: '1.25rem' }}>Algo salió mal</h1>
          <p style={{ margin: '0 0 24px', color: 'var(--text-muted)', lineHeight: 1.6 }}>
            Ocurrió un error inesperado en esta pantalla. Tus datos están seguros; recarga la página
            para continuar.
          </p>
          <div style={{ display: 'flex', gap: '12px', justifyContent: 'center', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-primary" onClick={() => window.location.reload()}>
              Recargar página
            </button>
            <a className="btn btn-secondary" href="/">
              Ir al inicio
            </a>
          </div>
        </div>
      </div>
    );
  }
}
