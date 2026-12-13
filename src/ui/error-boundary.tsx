import { Component, type ReactNode } from 'react';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { isChunkLoadError } from './lazy-retry';

type Props = {
  children: ReactNode;
  onHome: () => void;
  resetKey?: string | number;
};

type State = {
  hasError: boolean;
  isChunkError: boolean;
};

function StudioErrorFallback({
  onRetry,
  onHome,
}: {
  onRetry: () => void;
  onHome: () => void;
}) {
  const { t } = useStudioPreferences();
  return (
    <section className="tool-surface tool-page" role="alert">
      <h1>{t.common.errorBoundaryTitle}</h1>
      <p>{t.common.errorBoundaryDesc}</p>
      <div className="studio-hero-actions">
        <button type="button" className="tool-primary" onClick={onRetry}>
          {t.common.retry}
        </button>
        <button type="button" className="tool-secondary" onClick={onHome}>
          {t.backToHome}
        </button>
      </div>
    </section>
  );
}

export class StudioErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, isChunkError: false };

  static getDerivedStateFromError(error: unknown): State {
    return { hasError: true, isChunkError: isChunkLoadError(error) };
  }

  componentDidUpdate(prevProps: Props) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false });
    }
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <StudioErrorFallback
        onRetry={() => {
          if (this.state.isChunkError && typeof window !== 'undefined') {
            window.location.reload();
            return;
          }
          this.setState({ hasError: false, isChunkError: false });
        }}
        onHome={() => {
          this.setState({ hasError: false, isChunkError: false });
          this.props.onHome();
        }}
      />
    );
  }
}
