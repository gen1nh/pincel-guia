import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { searchCatalog, type CatalogPaint } from '../domain/color/catalog';
import { useCatalog } from '../infrastructure/use-catalog';
import { paintKey, useOwnedPaints } from '../infrastructure/use-owned-paints';
import { SearchField } from './search-field';
import { useStudioPreferences } from '../infrastructure/studio-preferences';
import { CatalogStatus } from './catalog-status';
import { StudioDialog } from './studio-dialog';
import './catalog-picker.css';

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
  const [visibleCount, setVisibleCount] = useState(120);
  const { paints, status, retry } = useCatalog(open);
  const selectedDetails =
    [selected.brand, selected.code, selected.range]
      .filter(Boolean)
      .join(' · ') || fallbackDetails;
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const fullResults = useMemo(() => {
    if (!open) return [];
    const pool = ownedOnly
      ? paints.filter((paint) => owned.has(paintKey(paint)))
      : paints;
    return query.trim() ? searchCatalog(pool, query) : pool;
  }, [open, paints, query, owned, ownedOnly]);
  const results = useMemo(
    () => fullResults.slice(0, visibleCount),
    [fullResults, visibleCount],
  );
  const options = useRef<HTMLUListElement>(null);

  // Figma fechado: o picker é modal (PickerCatalogo), com o Fechar
  // dentro do card; o gatilho continua sendo a linha da tinta.
  useLayoutEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    else if (!open && element.open) element.close();
  }, [open]);

  useEffect(() => {
    if (open) input.current?.focus();
  }, [open]);

  function close() {
    // Close the native dialog first: its focus restore would otherwise
    // override the focus we return to the trigger/onDismiss target.
    if (dialog.current?.open) dialog.current.close();
    setOpen(false);
    setQuery('');
    setVisibleCount(120);
    if (onDismiss) onDismiss();
    else trigger.current?.focus();
  }

  return (
    <div
      className="catalog-picker"
      onKeyDown={(event) => {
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
            else {
              if (
                event.key === 'ArrowDown' &&
                next >= buttons.length - 6 &&
                visibleCount < fullResults.length
              ) {
                setVisibleCount((count) =>
                  Math.min(fullResults.length, count + 160),
                );
              }
              buttons[Math.min(next, buttons.length - 1)]?.focus();
            }
          }
        }
      }}
    >
      <button
        className="catalog-selected"
        type="button"
        ref={trigger}
        aria-label={[selected.name, selectedDetails, resolvedAction]
          .filter(Boolean)
          .join(' ')}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
      >
        <span
          className="catalog-swatch"
          style={{ background: selected.hex }}
          aria-hidden="true"
        />
        <span className="catalog-identity">
          <strong title={selected.name}>{selected.name}</strong>
          {selectedDetails && (
            <>
              {' '}
              <small title={selectedDetails}>{selectedDetails}</small>
            </>
          )}
        </span>{' '}
        <span className="catalog-change">
          {resolvedAction} <ChevronDown size={16} aria-hidden="true" />
        </span>
      </button>
      <StudioDialog
        dialogRef={dialog}
        title={cp.title}
        onCancel={(event) => {
          event.preventDefault();
          close();
        }}
      >
        <div className="catalog-search">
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
        {open && (
          <CatalogStatus
            status={status}
            retry={retry}
            onAfterRetry={() => input.current?.focus()}
          />
        )}
        {open && !!results.length && (
          <ul
            ref={options}
            className="catalog-results"
            aria-label={query.trim() ? cp.matchingResults : cp.suggestions}
            onScroll={(event) => {
              if (visibleCount >= fullResults.length) return;
              const target = event.currentTarget;
              if (
                target.scrollTop + target.clientHeight >=
                target.scrollHeight - 160
              ) {
                setVisibleCount((count) =>
                  Math.min(fullResults.length, count + 200),
                );
              }
            }}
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
        <div className="studio-dialog-actions">
          <button type="button" className="tool-secondary" onClick={close}>
            {t.common.close}
          </button>
        </div>
      </StudioDialog>
    </div>
  );
}
