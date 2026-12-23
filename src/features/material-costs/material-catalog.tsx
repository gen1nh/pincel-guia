import { useState } from 'react';
import { searchCatalog } from '../../domain/color/catalog';
import { searchTerms, searchText } from '../../domain/search-text';
import { useCatalog } from '../../infrastructure/use-catalog';
import { CatalogStatus } from '../../ui/catalog-status';
import { SearchField } from '../../ui/search-field';
import { supplies, type MaterialChoice } from './material-supplies';
import { formatMessage } from '../../domain/i18n';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

export function MaterialCatalog({
  onAdd,
}: {
  onAdd: (choice: MaterialChoice) => void;
}) {
  const { t } = useStudioPreferences();
  const [query, setQuery] = useState('');
  const terms = searchTerms(query);
  const { paints, status, retry } = useCatalog(terms.length > 0);
  const materials = terms.length
    ? supplies.filter(({ name, packageSize, unit }) => {
        const searchable = searchText(`${name} ${packageSize} ${unit}`);
        return terms.every((term) => searchable.includes(term));
      })
    : [];
  const paintResults = terms.length ? searchCatalog(paints, query) : [];
  // Curated quick picks: one primer size only, no near-duplicates.
  const quickPicks = [0, 1, 2, 4, 7, 9]
    .map((index) => supplies[index])
    .filter((item): item is (typeof supplies)[number] => Boolean(item));

  function supplyRow(material: (typeof supplies)[number], withSource: boolean) {
    return (
      <li key={material.name + material.packageSize}>
        <button
          type="button"
          className="budget-result-row"
          onClick={() => onAdd(material)}
          aria-label={formatMessage(t.budgetFull.selectMaterialAria, {
            name: `${material.name}, ${material.packageSize} ${material.unit}`,
          })}
        >
          <span className="budget-result-text">
            <span className="budget-result-name">{material.name}</span>
            <small>
              {material.packageSize} {material.unit}
            </small>
          </span>
          <span className="budget-use-btn">{t.budgetFull.addAction}</span>
        </button>
        {withSource && (
          <a
            href={material.source}
            target="_blank"
            rel="noreferrer"
            aria-label={formatMessage(t.budgetFull.sourceAria, {
              name: `${material.name}, ${material.packageSize} ${material.unit}`,
            })}
          >
            {t.budgetFull.sourceAction}
          </a>
        )}
      </li>
    );
  }

  return (
    <div className="budget-catalog">
      <label>
        <span className="sr-only">{t.budgetFull.catalogSearchLabel}</span>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder={t.budgetFull.catalogSearchPlaceholder}
          data-catalog-focus
          autoComplete="off"
        />
      </label>
      {!terms.length && (
        <>
          <h3 className="budget-catalog-title">{t.budget.popularTitle}</h3>
          <ul
            className="catalog-results budget-results"
            aria-label={t.budget.popularTitle}
          >
            {quickPicks.map((material) => supplyRow(material, false))}
          </ul>
        </>
      )}
      {terms.length > 0 && (
        <CatalogStatus
          status={status}
          retry={retry}
          prefix={t.budget.commercialPaintsPrefix}
        />
      )}
      {(materials.length > 0 || paintResults.length > 0) && (
        <ul
          className="catalog-results budget-results"
          aria-label={t.budgetFull.foundMaterials}
        >
          {materials.map((material) => supplyRow(material, true))}
          {paintResults.map((paint, index) => (
            <li key={index}>
              <button
                type="button"
                className="budget-result-row"
                aria-label={formatMessage(t.budgetFull.selectMaterialAria, {
                  name: `${paint.name}, ${paint.brand}, ${paint.range}`,
                })}
                onClick={() =>
                  onAdd({
                    name: [paint.brand, paint.range, paint.name, paint.code]
                      .filter(Boolean)
                      .join(' · '),
                    unit: 'mL',
                    usedUnit: 'mL',
                    packageSize: '',
                    role: 'painting',
                    basis: 'job',
                    levelRank: 50,
                  })
                }
              >
                <span
                  className="catalog-swatch"
                  style={{ background: paint.hex }}
                  aria-hidden="true"
                />
                <span className="budget-result-text">
                  <span className="budget-result-name">{paint.name}</span>
                  <small>
                    {[paint.brand, paint.range, paint.code]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                </span>
                <span className="budget-use-btn">{t.budgetFull.addAction}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {terms.length > 0 &&
        !status &&
        !materials.length &&
        !paintResults.length && (
          <p role="status">{t.budgetFull.noMaterialFound}</p>
        )}
      <button
        type="button"
        className="tool-primary budget-manual-fill"
        onClick={() =>
          onAdd({
            name: query.trim(),
            unit: 'un.',
            usedUnit: 'un.',
            packageSize: '',
            role: 'other',
            basis: 'job',
            levelRank: 0,
          })
        }
      >
        {t.budgetFull.manualFill}
      </button>
    </div>
  );
}
