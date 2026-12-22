import type { ReactNode } from 'react';
import { Check } from 'lucide-react';
import { handleArrowFocus } from './keyboard-roving';
import './step-layout.css';

export type StepItem = {
  id: string;
  label: string;
  /** Etapa já preenchida; só marca visual, nunca trava a navegação. */
  done?: boolean;
};

/**
 * Formulário grande em etapas livres: clica na etapa e vai, sem
 * "próximo" obrigatório, sem wizard travado e sem sanfona. O resumo
 * fica sempre visível ao lado no desktop e fixo embaixo no mobile.
 * Ferramenta de ação única não usa isto.
 */
export function StepLayout({
  steps,
  activeId,
  onSelect,
  navLabel,
  summary,
  summaryLabel,
  children,
}: {
  steps: readonly StepItem[];
  activeId: string;
  onSelect: (id: string) => void;
  navLabel: string;
  summary: ReactNode;
  summaryLabel: string;
  children: ReactNode;
}) {
  return (
    <div className="step-layout">
      <nav
        className="step-layout-nav"
        aria-label={navLabel}
        onKeyDown={(event) => handleArrowFocus(event)}
      >
        {steps.map((step, index) => (
          <button
            key={step.id}
            type="button"
            className="step-layout-step"
            aria-current={step.id === activeId ? 'step' : undefined}
            data-done={step.done ? 'true' : undefined}
            onClick={() => onSelect(step.id)}
          >
            <span className="step-layout-step-number" aria-hidden="true">
              {step.done ? <Check size={14} /> : index + 1}
            </span>
            {step.label}
          </button>
        ))}
      </nav>
      <div className="step-layout-main">{children}</div>
      <aside className="step-layout-summary" aria-label={summaryLabel}>
        {summary}
      </aside>
    </div>
  );
}
