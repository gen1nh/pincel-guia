export function parseStringArray(raw: string | null): string[] {
  try {
    const parsed: unknown = JSON.parse(raw ?? '[]');
    if (Array.isArray(parsed)) {
      return parsed.filter((entry): entry is string => typeof entry === 'string');
    }
  } catch {
    /* Invalid stored array is safely treated as empty. */
  }
  return [];
}

export function readLocalStringArray(key: string): string[] {
  try {
    return parseStringArray(localStorage.getItem(key));
  } catch {
    return [];
  }
}
