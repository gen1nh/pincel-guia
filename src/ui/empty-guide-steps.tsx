import type { UiDictionary } from '../domain/i18n';
import './empty-guide-steps.css';

type EmptyGuide = Pick<UiDictionary['guides']['mixer'], 'title' | 'steps'>;

export function EmptyGuideSteps({ guide }: { guide: EmptyGuide }) {
  return (
    <div className="empty-guide-steps" aria-label={guide.title}>
      <strong className="empty-guide-title">{guide.title}</strong>
      <ol className="empty-guide-list">
        {guide.steps.slice(0, 3).map((step, index) => (
          <li key={step}>
            <span className="empty-guide-num" aria-hidden="true">
              {index + 1}
            </span>
            <span>{step}</span>
          </li>
        ))}
      </ol>
    </div>
  );
}
