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

function canonicalNameList(value: unknown): string {
  return String(value ?? '')
    .split(/[،,;+\n]+/)
    .map(normalizeName)
    .filter(Boolean)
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
