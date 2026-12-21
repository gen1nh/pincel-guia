/**
 * Preenchimento do slider único (globals.css): o Chromium não pinta o
 * trecho percorrido sozinho, então a trilha usa --range-fill. Este
 * módulo mantém a variável em dia para todo input[type='range'] do
 * site, inclusive os que montam depois (rotas lazy, popovers).
 * Componentes que mudam o valor por código podem passar
 * style={{ '--range-fill': rangeFillPercent(...) }} para o valor já
 * nascer certo antes do primeiro evento.
 */
export function rangeFillPercent(
  value: number,
  min: number,
  max: number,
): string {
  if (!Number.isFinite(value) || !(max > min)) return '0%';
  const percent = ((value - min) / (max - min)) * 100;
  return `${Math.min(100, Math.max(0, percent))}%`;
}

function syncRange(input: HTMLInputElement) {
  input.style.setProperty(
    '--range-fill',
    rangeFillPercent(Number(input.value), Number(input.min), Number(input.max)),
  );
}

function syncWithin(root: ParentNode) {
  root
    .querySelectorAll<HTMLInputElement>("input[type='range']")
    .forEach(syncRange);
}

export function installRangeFillSync() {
  syncWithin(document);
  document.addEventListener('input', (event) => {
    const target = event.target;
    if (target instanceof HTMLInputElement && target.type === 'range') {
      syncRange(target);
    }
  });
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      if (mutation.type === 'attributes') {
        const target = mutation.target;
        if (target instanceof HTMLInputElement && target.type === 'range') {
          syncRange(target);
        }
        continue;
      }
      mutation.addedNodes.forEach((node) => {
        if (node instanceof HTMLInputElement && node.type === 'range') {
          syncRange(node);
        } else if (node instanceof Element) {
          syncWithin(node);
        }
      });
    }
  });
  observer.observe(document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['value', 'min', 'max'],
  });
}
