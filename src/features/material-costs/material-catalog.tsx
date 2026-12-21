import { useState } from 'react';
import { Plus } from 'lucide-react';
import { searchCatalog } from '../../domain/color/catalog';
import { searchTerms, searchText } from '../../domain/search-text';
import { useCatalog } from '../../infrastructure/use-catalog';
import { CatalogStatus } from '../../ui/catalog-status';
import { FilterBar } from '../../ui/filter-bar';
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

  function add(choice: MaterialChoice) {
    onAdd(choice);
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
      <FilterBar
        as="div"
        variant="inline"
        role="group"
        ariaLabel={t.budget.popularTitle}
        pills={t.budgetFull.quickFilters.map((term) => ({
          id: term,
          label: term,
          pressed: query.trim().toLowerCase() === term.toLowerCase(),
          onSelect: () =>
            setQuery((prev) =>
              prev.trim().toLowerCase() === term.toLowerCase() ? '' : term,
            ),
        }))}
      />
      {!terms.length && (
        <>
          <p className="muted">{t.budget.quickHint}</p>
          <ul
            className="catalog-results budget-results"
            aria-label={t.budget.popularTitle}
          >
            {quickPicks.map((material) => (
              <li key={material.name + material.packageSize}>
                <button
                  type="button"
                  onClick={() => add(material)}
                  aria-label={formatMessage(t.budgetFull.selectMaterialAria, {
                    name: `${material.name}, ${material.packageSize} ${material.unit}`,
                  })}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>
                    {material.name}
                    <small>
                      {material.packageSize} {material.unit}
                    </small>
                    <small className="budget-result-action">
                      {t.budgetFull.addAction}
                    </small>
                  </span>
                </button>
              </li>
            ))}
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
          {materials.map((material) => (
            <li key={material.name + material.packageSize}>
              <button
                type="button"
                onClick={() => add(material)}
                aria-label={formatMessage(t.budgetFull.selectMaterialAria, {
                  name: `${material.name}, ${material.packageSize} ${material.unit}`,
                })}
              >
                <Plus size={16} aria-hidden="true" />
                <span>
                  {material.name}
                  <small>
                    {material.packageSize} {material.unit}
                  </small>
                  <small className="budget-result-action">
                    {t.budgetFull.selectAction}
                  </small>
                </span>
              </button>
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
            </li>
          ))}
          {paintResults.map((paint, index) => (
            <li key={index}>
              <button
                type="button"
                aria-label={formatMessage(t.budgetFull.selectMaterialAria, {
                  name: `${paint.name}, ${paint.brand}, ${paint.range}`,
                })}
                onClick={() =>
                  add({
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
                <span>
                  {paint.name}
                  <small>
                    {[paint.brand, paint.range, paint.code]
                      .filter(Boolean)
                      .join(' · ')}
                  </small>
                  <small>{t.budgetFull.packageToInform}</small>
                  <small className="budget-result-action">
                    {t.budgetFull.selectAction}
                  </small>
                </span>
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
        className="tool-secondary"
        onClick={() =>
          add({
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
        <Plus size={16} aria-hidden="true" /> {t.budgetFull.manualFill}
      </button>
    </div>
  );
}
