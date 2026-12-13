import { useState } from 'react';
import { Plus } from 'lucide-react';
import { searchCatalog } from '../../domain/color/catalog';
import { searchTerms, searchText } from '../../domain/search-text';
import { useCatalog } from '../../infrastructure/use-catalog';
import { FilterBar } from '../../ui/filter-bar';
import { SearchField } from '../../ui/search-field';
import { supplies, type MaterialChoice } from './material-supplies';
import { useStudioPreferences } from '../../infrastructure/studio-preferences';

const quickFilterTerms = [
  'Resina',
  'Primer',
  'Verniz',
  'Diluente',
  'Álcool',
  'Pincel',
  'Lixa',
  'Cola',
];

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
  const quickPicks = supplies.slice(0, 6);

  function add(choice: MaterialChoice) {
    onAdd(choice);
  }

  return (
    <div className="budget-catalog">
      <label>
        <span className="sr-only">Buscar material no catálogo</span>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Nome, marca ou código"
          data-catalog-focus
          autoComplete="off"
        />
      </label>
      <FilterBar
        as="div"
        variant="inline"
        role="group"
        ariaLabel={t.budget.popularTitle}
        pills={quickFilterTerms.map((term) => ({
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
                  aria-label={`Selecionar ${material.name}, ${material.packageSize} ${material.unit}`}
                >
                  <Plus size={16} aria-hidden="true" />
                  <span>
                    {material.name}
                    <small>
                      {material.packageSize} {material.unit}
                    </small>
                    <small className="budget-result-action">Adicionar</small>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
      {terms.length > 0 && status && (
        <p role="status">Tintas comerciais · {status}</p>
      )}
      {terms.length > 0 && retry && (
        <button type="button" className="tool-secondary" onClick={retry}>
          Recarregar tintas
        </button>
      )}
      {(materials.length > 0 || paintResults.length > 0) && (
        <ul
          className="catalog-results budget-results"
          aria-label="Materiais encontrados"
        >
          {materials.map((material) => (
            <li key={material.name + material.packageSize}>
              <button
                type="button"
                onClick={() => add(material)}
                aria-label={`Selecionar ${material.name}, ${material.packageSize} ${material.unit}`}
              >
                <Plus size={16} aria-hidden="true" />
                <span>
                  {material.name}
                  <small>
                    {material.packageSize} {material.unit}
                  </small>
                  <small className="budget-result-action">Selecionar</small>
                </span>
              </button>
              <a
                href={material.source}
                target="_blank"
                rel="noreferrer"
                aria-label={`Fonte de ${material.name}, ${material.packageSize} ${material.unit}`}
              >
                Fonte
              </a>
            </li>
          ))}
          {paintResults.map((paint, index) => (
            <li key={index}>
              <button
                type="button"
                aria-label={`Selecionar ${paint.name}, ${paint.brand}, ${paint.range}`}
                onClick={() =>
                  add({
                    name: [paint.brand, paint.range, paint.name, paint.code]
                      .filter(Boolean)
                      .join(' · '),
                    unit: 'mL',
                    packageSize: '',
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
                  <small>Embalagem a informar</small>
                  <small className="budget-result-action">Selecionar</small>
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
          <p role="status">
            Nenhum material encontrado. Você pode usar o cadastro manual.
          </p>
        )}
      <button
        type="button"
        className="tool-secondary"
        onClick={() =>
          add({ name: query.trim(), unit: 'un.', packageSize: '' })
        }
      >
        <Plus size={16} aria-hidden="true" /> Preencher manualmente
      </button>
    </div>
  );
}
