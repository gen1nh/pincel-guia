import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { searchCatalog, type CatalogPaint } from '../domain/color/catalog';
import { useCatalog } from '../infrastructure/use-catalog';
import { paintKey, useOwnedPaints } from '../infrastructure/use-owned-paints';
import { SearchField } from './search-field';
import { useStudioPreferences } from '../infrastructure/studio-preferences';

type PaintChoice = {
  name: string;
  brand: string;
  hex: string;
  code?: string;
  range?: string;
};

export function CatalogPicker({
  selected,
  onSelect,
  action,
  initiallyOpen = false,
  fallbackDetails,
  onDismiss,
}: {
  selected: PaintChoice;
  onSelect: (paint: CatalogPaint) => void;
  action?: string;
  initiallyOpen?: boolean;
  fallbackDetails?: string;
  onDismiss?: () => void;
}) {
  const { t } = useStudioPreferences();
  const cp = t.catalogPicker;
  const resolvedAction = action ?? t.celShading.changePaint;
  const [open, setOpen] = useState(initiallyOpen);
  const owned = useOwnedPaints();
  const [ownedOnly, setOwnedOnly] = useState(false);
  const [query, setQuery] = useState('');
  const { paints, status, retry } = useCatalog(open);
  const selectedDetails =
    [selected.brand, selected.code, selected.range]
      .filter(Boolean)
      .join(' · ') || fallbackDetails;
  const panelId = useId();
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const results = useMemo(() => {
    if (!open) return [];
    const pool = ownedOnly
      ? paints.filter((paint) => owned.has(paintKey(paint)))
      : paints;
    return query.trim() ? searchCatalog(pool, query) : pool.slice(0, 6);
  }, [open, paints, query, owned, ownedOnly]);
  const options = useRef<HTMLUListElement>(null);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function close() {
    setOpen(false);
    setQuery('');
    if (onDismiss) onDismiss();
    else trigger.current?.focus();
  }

  return (
    <div
      className="catalog-picker"
      onKeyDown={(event) => {
        if (open && event.key === 'Escape') {
          event.stopPropagation();
          close();
        }
        if (open && (event.key === 'ArrowDown' || event.key === 'ArrowUp')) {
          const buttons = Array.from(
            options.current?.querySelectorAll('button') ?? [],
          );
          const current = buttons.findIndex(
            (button) => button === event.target,
          );
          if (
            event.target === input.current &&
            event.key === 'ArrowDown' &&
            buttons.length
          ) {
            event.preventDefault();
            buttons[0]?.focus();
          } else if (current >= 0) {
            event.preventDefault();
            const next = current + (event.key === 'ArrowDown' ? 1 : -1);
            if (next < 0) input.current?.focus();
            else buttons[Math.min(next, buttons.length - 1)]?.focus();
          }
        }
      }}
    >
      <button
        className="catalog-selected"
        type="button"
        ref={trigger}
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => (open ? close() : setOpen(true))}
      >
        <span
          className="catalog-swatch"
          style={{ background: selected.hex }}
          aria-hidden="true"
        />
        <span className="catalog-identity">
          <strong>{selected.name}</strong>
          {selectedDetails && <small>{selectedDetails}</small>}
        </span>
        <span className="catalog-change">
          {resolvedAction} <ChevronDown size={16} aria-hidden="true" />
        </span>
      </button>
      <div id={panelId} hidden={!open} className="catalog-search">
        <label>
          <span className="sr-only">{cp.searchLabel}</span>
          <SearchField
            type="text"
            inputRef={input}
            value={query}
            onChange={setQuery}
            placeholder={cp.searchPlaceholder}
            autoComplete="off"
            enterKeyHint="search"
          />
        </label>
        {open && (
          <label className="inline-check">
            <input
              type="checkbox"
              checked={ownedOnly}
              onChange={(event) => setOwnedOnly(event.target.checked)}
            />
            {cp.onlyOwned}
          </label>
        )}
        {open && status && <p role="status">{status}</p>}
        {open && retry && (
          <button
            type="button"
            className="tool-secondary"
            onClick={() => {
              retry();
              input.current?.focus();
            }}
          >
            {t.common.retry}
          </button>
        )}
        {open && !!results.length && (
          <ul
            ref={options}
            className="catalog-results"
            aria-label={query.trim() ? cp.matchingResults : cp.suggestions}
          >
            {results.map((paint, index) => (
              <li key={index}>
                <button
                  type="button"
                  onClick={() => {
                    onSelect(paint);
                    close();
                  }}
                >
                  <span
                    className="catalog-swatch"
                    style={{ background: paint.hex }}
                    aria-hidden="true"
                  />
                  <span>
                    {paint.name}
                    <small>
                      {[paint.brand, paint.code, paint.range]
                        .filter(Boolean)
                        .join(' · ')}
                    </small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
        {open && !status && (query.trim() || ownedOnly) && !results.length && (
          <p role="status">{cp.noResults}</p>
        )}
      </div>
    </div>
  );
}
