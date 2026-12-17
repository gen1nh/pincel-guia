import type {
  ComponentType,
  KeyboardEventHandler,
  RefObject,
} from 'react';
import { RotateCcw } from 'lucide-react';
import { SearchField } from './search-field';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import './filter-bar.css';

export type FilterPillOption = {
  id: string;
  label: string;
  icon?: ComponentType<{
    size?: number;
    'aria-hidden'?: boolean | 'true' | 'false';
  }>;
  pressed: boolean;
  onSelect: () => void;
};

export type FilterSelectOption = string | { value: string; label: string };

export type FilterSelectConfig = {
  label: string;
  value: string;
  emptyLabel?: string;
  options: readonly FilterSelectOption[];
  onChange: (value: string) => void;
};

export type FilterToggleConfig = {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
};

export type FilterSearchConfig = {
  id?: string;
  inputRef?: RefObject<HTMLInputElement | null>;
  label?: string;
  ariaLabel?: string;
  placeholder?: string;
  value: string;
  maxLength?: number;
  clearLabel?: string;
  onChange: (value: string) => void;
  onClear?: () => void;
  onKeyDown?: KeyboardEventHandler<HTMLInputElement>;
};

export function FilterBar({
  as = 'section',
  variant = 'panel',
  ariaLabel,
  role,
  className,
  search,
  selects,
  toggles,
  pills,
  pillsLabel,
  onReset,
  resetLabel,
}: {
  as?: 'section' | 'div';
  variant?: 'panel' | 'inline';
  ariaLabel?: string;
  role?: 'group';
  className?: string;
  search?: FilterSearchConfig;
  selects?: readonly FilterSelectConfig[];
  toggles?: readonly FilterToggleConfig[];
  pills?: readonly FilterPillOption[];
  pillsLabel?: string;
  onReset?: () => void;
  resetLabel?: string;
}) {
  const { t } = useStudioPreferences();
  const resolvedResetLabel = resetLabel ?? t.common.clearFilters;
  const Tag = as;
  const hasControls = Boolean(
    search || selects?.length || toggles?.length || (onReset && !pills?.length),
  );
  const rootClass = [
    'studio-filter-bar',
    variant === 'panel'
      ? 'studio-filter-bar--panel'
      : 'studio-filter-bar--inline',
    className,
  ]
    .filter(Boolean)
    .join(' ');

  const resetButton = onReset ? (
    <button
      type="button"
      className="tool-secondary studio-filter-reset"
      onClick={onReset}
    >
      <RotateCcw size={14} aria-hidden="true" />
      {resolvedResetLabel}
    </button>
  ) : null;

  return (
    <Tag className={rootClass} role={role} aria-label={ariaLabel}>
      {hasControls && (
        <div className="studio-filter-controls">
          {search && (
            <div className="studio-filter-search">
              {search.label && (
                <label className="studio-filter-label" htmlFor={search.id}>
                  {search.label}
                </label>
              )}
              <SearchField
                id={search.id}
                inputRef={search.inputRef}
                aria-label={search.ariaLabel}
                placeholder={search.placeholder}
                value={search.value}
                maxLength={search.maxLength}
                clearLabel={search.clearLabel}
                onChange={search.onChange}
                onClear={search.onClear}
                onKeyDown={search.onKeyDown}
              />
            </div>
          )}
          {selects?.map((select) => (
            <label key={select.label} className="studio-filter-select">
              <span>{select.label}</span>
              <select
                value={select.value}
                onChange={(event) => select.onChange(event.target.value)}
              >
                {select.emptyLabel !== undefined && (
                  <option value="">{select.emptyLabel}</option>
                )}
                {select.options.map((option) => {
                  const value =
                    typeof option === 'string' ? option : option.value;
                  const label =
                    typeof option === 'string' ? option : option.label;
                  return (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  );
                })}
              </select>
            </label>
          ))}
          {toggles?.map((toggle) => (
            <label key={toggle.label} className="studio-filter-toggle">
              <input
                type="checkbox"
                checked={toggle.checked}
                onChange={(event) => toggle.onChange(event.target.checked)}
              />
              <span>{toggle.label}</span>
            </label>
          ))}
          {!pills?.length && resetButton}
        </div>
      )}
      {pills && pills.length > 0 && (
        <div className="studio-filter-toolbar">
          <div
            className="studio-filter-pills"
            role={pillsLabel ? 'group' : undefined}
            aria-label={pillsLabel}
          >
            {pills.map((pill) => {
              const Icon = pill.icon;
              return (
                <button
                  key={pill.id}
                  type="button"
                  className="studio-filter-pill"
                  aria-pressed={pill.pressed}
                  onClick={pill.onSelect}
                >
                  {Icon && <Icon size={15} aria-hidden="true" />}
                  {pill.label}
                </button>
              );
            })}
          </div>
          {resetButton}
        </div>
      )}
    </Tag>
  );
}
