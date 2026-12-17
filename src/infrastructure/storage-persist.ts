let settledResult: boolean | undefined;
let inflightRequest: Promise<boolean> | undefined;
let warnedDenied = false;

export function readPersistenceDenied(): boolean {
  return settledResult === false;
}

export function resetPersistenceProbeForTests() {
  settledResult = undefined;
  inflightRequest = undefined;
  warnedDenied = false;
}

/**
 * Requests browser persistent storage after meaningful user writes
 * (saved mixes, inventory, or quotes) so the OS/browser won't silently evict
 * local data under disk pressure. Runs at most once per session unless denied.
 */
export async function requestStudioPersistence(
  onDenied?: () => void,
): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage?.persist) {
    return false;
  }
  if (settledResult !== undefined) {
    if (!settledResult && !warnedDenied && onDenied) {
      warnedDenied = true;
      onDenied();
    }
    return settledResult;
  }
  if (!inflightRequest) {
    inflightRequest = (async () => {
      try {
        if (navigator.storage.persisted && (await navigator.storage.persisted())) {
          settledResult = true;
          return true;
        }
        const granted = await navigator.storage.persist();
        settledResult = Boolean(granted);
        return settledResult;
      } catch {
        settledResult = false;
        return false;
      } finally {
        inflightRequest = undefined;
      }
    })();
  }
  const granted = await inflightRequest;
  if (!granted && !warnedDenied && onDenied) {
    warnedDenied = true;
    onDenied();
  }
  return granted;
}
