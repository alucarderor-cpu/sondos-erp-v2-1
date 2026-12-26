function normalizeName(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .replace(/[\u0640\u064B-\u065F\u0670]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/ئ/g, 'ي')
    .replace(/ى/g, 'ي')
    .replace(/[\s\p{P}\p{S}]+/gu, '')
    .trim();
}

/**
 * Split participant lists consistently for both fingerprinting and employee
 * resolution. Excel exports may use Arabic/English commas, semicolons, pipes,
 * plus signs, or line breaks as separators.
 */
export function splitProductionImportNames(value: unknown): string[] {
  const values = Array.isArray(value) ? value : [value];
  const names = values.flatMap((entry) => String(entry ?? '').split(/[،,;|+\r\n]+/));
  const seen = new Set<string>();
  return names
    .map((name) => name.trim())
    .filter((name) => {
      const normalized = normalizeName(name);
      if (!normalized || seen.has(normalized)) return false;
      seen.add(normalized);
      return true;
    });
}

function canonicalNameList(value: unknown): string {
  return splitProductionImportNames(value)
    .map(normalizeName)
    .sort()
    .join('|');
}

export function parseProductionImportPayload(value: unknown): Record<string, unknown> {
  let parsed = value;
  if (typeof parsed === 'string') {
    try { parsed = JSON.parse(parsed); } catch { return {}; }
  }
  if (
    parsed &&
    typeof parsed === 'object' &&
    'rawPayload' in parsed &&
    typeof (parsed as Record<string, unknown>).rawPayload === 'string'
  ) {
    try {
      parsed = JSON.parse((parsed as Record<string, unknown>).rawPayload as string);
    } catch {
      return {};
    }
  }
  return parsed && typeof parsed === 'object' ? parsed as Record<string, unknown> : {};
}

export function fingerprintProductionImportRow(
  date: string,
  machineId: number,
  shiftId: number,
  quantity: number,
  weavers: unknown,
  assistants: unknown,
): string {
  return JSON.stringify([
    date,
    machineId,
    shiftId,
    quantity,
    canonicalNameList(weavers),
    canonicalNameList(assistants),
  ]);
}

/** Consume one previously imported occurrence of a row fingerprint.
 * Counts preserve legitimate identical rows while making re-uploads idempotent.
 */
export function consumeMatchingFingerprint(counts: Map<string, number>, fingerprint: string): boolean {
  const count = counts.get(fingerprint) ?? 0;
  if (count <= 0) return false;
  counts.set(fingerprint, count - 1);
  return true;
}
