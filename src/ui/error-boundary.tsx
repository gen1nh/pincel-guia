import { Component, type ReactNode } from 'react';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

type Props = {
  children: ReactNode;
  onHome: () => void;
};

type State = {
  hasError: boolean;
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
  state: State = { hasError: false };

  static getDerivedStateFromError(): State {
    return { hasError: true };
  }

  render() {
    if (!this.state.hasError) return this.props.children;
    return (
      <StudioErrorFallback
        onRetry={() => this.setState({ hasError: false })}
        onHome={() => {
          this.setState({ hasError: false });
          this.props.onHome();
        }}
      />
    );
  }
}
