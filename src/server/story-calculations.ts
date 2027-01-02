export type StorySize = { code: string; widthCm: number; lengthCm: number | null; rollLengthM: number | null; productType: 'carpet' | 'roll'; areaPerUnitM2: number };

const SIZE_DEFINITIONS: Record<string, Omit<StorySize, 'code'>> = {
  '2x28': { widthCm: 200, lengthCm: 280, rollLengthM: null, productType: 'carpet', areaPerUnitM2: 5.6 },
  '20x28': { widthCm: 200, lengthCm: 280, rollLengthM: null, productType: 'carpet', areaPerUnitM2: 5.6 },
  '14x20': { widthCm: 140, lengthCm: 200, rollLengthM: null, productType: 'carpet', areaPerUnitM2: 2.8 },
  '26x36': { widthCm: 260, lengthCm: 360, rollLengthM: null, productType: 'carpet', areaPerUnitM2: 9.36 },
  '16x22': { widthCm: 160, lengthCm: 220, rollLengthM: null, productType: 'carpet', areaPerUnitM2: 3.52 },
  '24x325': { widthCm: 240, lengthCm: 325, rollLengthM: null, productType: 'carpet', areaPerUnitM2: 7.8 },
  '6x25': { widthCm: 60, lengthCm: null, rollLengthM: 25, productType: 'roll', areaPerUnitM2: 15 },
  '8x25': { widthCm: 80, lengthCm: null, rollLengthM: 25, productType: 'roll', areaPerUnitM2: 20 },
  '1x25': { widthCm: 100, lengthCm: null, rollLengthM: 25, productType: 'roll', areaPerUnitM2: 25 },
  '12x25': { widthCm: 120, lengthCm: null, rollLengthM: 25, productType: 'roll', areaPerUnitM2: 30 },
  '15x25': { widthCm: 150, lengthCm: null, rollLengthM: 25, productType: 'roll', areaPerUnitM2: 37.5 },
  '14x25': { widthCm: 140, lengthCm: null, rollLengthM: 25, productType: 'roll', areaPerUnitM2: 35 },
  '6x2': { widthCm: 60, lengthCm: null, rollLengthM: 20, productType: 'roll', areaPerUnitM2: 12 },
  '8x2': { widthCm: 80, lengthCm: null, rollLengthM: 20, productType: 'roll', areaPerUnitM2: 16 },
  '1x2': { widthCm: 100, lengthCm: null, rollLengthM: 20, productType: 'roll', areaPerUnitM2: 20 },
  '12x2': { widthCm: 120, lengthCm: null, rollLengthM: 20, productType: 'roll', areaPerUnitM2: 24 },
  '15x2': { widthCm: 150, lengthCm: null, rollLengthM: 20, productType: 'roll', areaPerUnitM2: 30 },
  '14x2': { widthCm: 140, lengthCm: null, rollLengthM: 20, productType: 'roll', areaPerUnitM2: 28 },
};

const GENERAL_WEIGHTS: Record<string, number> = { '45': 1100, '44_5': 1100, '43_5': 1100, '43': 1100, '53_5': 1300, '47_5': 1200 };
// Keep this table identical to weights_s104.txt. Do not fall back to the general loom table.
const S104_WEIGHTS: Record<string, number> = { '50_5': 1500, '57_5': 1500, '61_5': 1600, '69_5': 1800, '77_5': 2000 };

export function normalizeStorySizeCode(value: string): string {
  return String(value || '').trim().replace(',', '.').replace(/\./g, '_').toLowerCase();
}

export function resolveStorySize(sizeCode: string): StorySize | null {
  const raw = String(sizeCode || '').trim().toLowerCase().replace(/[×*]/g, 'x').replace(/,/g, '.').replace(/\s+/g, '');
  const direct = raw.replace(/\./g, '_');
  // The legacy story notation 24x32.5 represents the 240x325 cm carpet size,
  // whose EP lookup key in sizes.txt is 24x325.
  const aliases: Record<string, string> = { '24x32.5': '24x325', '24x32,5': '24x325' };
  const key = aliases[raw] || (SIZE_DEFINITIONS[direct] ? direct : null);
  return key && SIZE_DEFINITIONS[key] ? { code: key, ...SIZE_DEFINITIONS[key]! } : null;
}

export function resolveStoryWeight(machineNumber: string, scheduleName: string): { weightValue: number | null; gearCode: string } {
  const parts = String(scheduleName || '').trim().split('_').filter(Boolean);
  // Story names may themselves contain underscores. The operating gear is always
  // the final token, or the final two numeric tokens for a split decimal (53_5).
  const last = parts.at(-1) || '';
  const previous = parts.at(-2) || '';
  const hasSplitDecimal = /^\d+$/.test(previous) && /^\d+$/.test(last);
  const gearTokens = hasSplitDecimal ? [previous, last] : [last];
  const gearCode = normalizeStorySizeCode(gearTokens.join('_'));
  const weights = String(machineNumber).replace(/^s/i, '') === '104' ? S104_WEIGHTS : GENERAL_WEIGHTS;
  const value = weights[gearCode];
  return { weightValue: Number.isFinite(value) ? value : null, gearCode };
}

/** Linear meters apply only to rolls with a known roll length; carpets return null. */
export function calculateStoryLinearMeters(adjustedCount: number, rollLengthCm: number | null): number | null {
  if (rollLengthCm == null || !Number.isFinite(rollLengthCm) || rollLengthCm <= 0) return null;
  if (!Number.isFinite(adjustedCount) || adjustedCount < 0) {
    throw new Error('Story adjusted count must be a finite non-negative number');
  }
  return Number((adjustedCount * (rollLengthCm / 100)).toFixed(4));
}

export function calculateStoryMetrics(adjustedCount: number, size: StorySize, weightValue: number | null) {
  const squareMeters = Number((adjustedCount * size.areaPerUnitM2).toFixed(4));
  // Source batch values are loom/gear lookup values; their unit is not confirmed as g/m².
  // Preserve the source value and do not convert it to kilograms without an approved formula.
  return { adjustedCount, squareMeters, weightValue, weightKg: null };
}


export type ParsedStoryDrawingCode = { drawingCode: string; designCode: string; colorCode: string; sizeCode: string; rollWidthCm: number | null; rollLengthCm: number | null; isValid: boolean };

/** Normalize color formatting and aliases against the active factory color list. */
export function normalizeStoryColorCode(value: string, knownColorCodes: string[] = []): string {
  const normalized = String(value || '').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');
  const known = [...new Set(knownColorCodes.map(code => String(code || '').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '')).filter(Boolean))].sort((a, b) => b.length - a.length);
  if (known.includes(normalized)) return normalized;
  for (const code of known) if (normalized.startsWith(code) && /^\d+$/.test(normalized.slice(code.length))) return code;
  return normalized === 'br1' ? 'br' : normalized;
}

function matchKnownColorAtStart(value: string, knownColorCodes: string[]): { code: string; rest: string } | null {
  const source = String(value || '').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');
  const configured = [...new Set(knownColorCodes.map(code => String(code || '').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '')).filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const code of configured) {
    if (!/^[a-z]/i.test(code) || !source.startsWith(code)) continue;
    const rest = source.slice(code.length);
    const revision = rest.match(/^\d+(?=[a-z]|$)/i);
    return { code, rest: revision ? rest.slice(revision[0].length) : rest };
  }
  return null;
}

function matchKnownColorAtEnd(value: string, knownColorCodes: string[]): { code: string; designCode: string } | null {
  const source = String(value || '').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '');
  const configured = [...new Set(knownColorCodes.map(code => String(code || '').normalize('NFKC').toLowerCase().replace(/[\s_-]+/g, '')).filter(Boolean))].sort((a, b) => b.length - a.length);
  for (const code of configured) {
    const colorStart = source.lastIndexOf(code);
    if (colorStart > 0 && source.slice(colorStart + code.length) === '') return { code, designCode: source.slice(0, colorStart) };
    if (colorStart > 0 && /^\d+$/.test(source.slice(colorStart + code.length))) return { code, designCode: source.slice(0, colorStart) };
  }
  return null;
}

export function parseStoryDrawingCode(value: string, knownColorCodes: string[] = []): ParsedStoryDrawingCode {
  const drawingCode = String(value || '').trim();
  const compactDrawingCode = drawingCode.normalize('NFKC').replace(/\s+/g, '');
  const normalizedDigits = compactDrawingCode
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/[×*X]/g, 'x');
  const sizePattern = /(?:^|[_-])(\d+(?:[.,]\d+)?)x(\d+(?:[.,]\d+)?)(?=$|[_-]|f(?=$|[_-]))/gi;
  let lastSize: RegExpExecArray | null = null;
  let match: RegExpExecArray | null;
  while ((match = sizePattern.exec(normalizedDigits)) !== null) lastSize = match;
  const sizeCode = lastSize ? lastSize[1] + 'x' + lastSize[2] : '';
  const sizeStart = lastSize ? lastSize.index + (lastSize[0].startsWith('_') || lastSize[0].startsWith('-') ? 1 : 0) : normalizedDigits.length;
  const beforeFinalSize = normalizedDigits.slice(0, sizeStart).replace(/[_-]+$/, '');
  const explicitMarker = beforeFinalSize.match(/^(.+?)f(.+)$/i);

  let designCode = compactDrawingCode;
  let colorCode = '';
  if (explicitMarker) {
    const explicitColor = matchKnownColorAtStart(explicitMarker[2], knownColorCodes);
    if (explicitColor) {
      designCode = explicitMarker[1];
      colorCode = normalizeStoryColorCode(explicitColor.code, knownColorCodes);
    } else {
      const fallback = explicitMarker[2].match(/^([a-z]{2,3}\d*)/i);
      if (fallback) {
        designCode = explicitMarker[1];
        colorCode = normalizeStoryColorCode(fallback[1], knownColorCodes);
      }
    }
  } else {
    const designAndColor = beforeFinalSize
      .replace(/(?:^|[_-])\d+(?:[.,]\d+)?x\d+(?:[.,]\d+)?/gi, '')
      .replace(/[_-]+$/, '');
    const legacyColor = matchKnownColorAtEnd(designAndColor, knownColorCodes);
    if (legacyColor) {
      designCode = legacyColor.designCode;
      colorCode = normalizeStoryColorCode(legacyColor.code, knownColorCodes);
    }
  }

  const resolvedSize = resolveStorySize(sizeCode);
  return {
    drawingCode,
    designCode,
    colorCode,
    sizeCode,
    rollWidthCm: resolvedSize?.productType === 'roll' ? resolvedSize.widthCm : null,
    rollLengthCm: resolvedSize?.productType === 'roll' ? Number(resolvedSize.rollLengthM) * 100 : null,
    isValid: Boolean(drawingCode && sizeCode && resolvedSize),
  };
}

/**
 * Parse a piece count from Excel. Counts are whole pieces; accept Arabic digits
 * and conventional comma thousands separators, but reject decimal quantities.
 */
export function parseStorySourceCount(value: unknown): number {
  if (typeof value === 'number') return Number.isFinite(value) ? value : NaN;
  let normalized = String(value ?? '').normalize('NFKC')
    .replace(/[٠-٩]/g, digit => String('٠١٢٣٤٥٦٧٨٩'.indexOf(digit)))
    .replace(/[۰-۹]/g, digit => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(digit)))
    .replace(/\s/g, '');
  if (!normalized) return NaN;
  if (/^\d{1,3}(?:,\d{3})+$/.test(normalized)) normalized = normalized.replace(/,/g, '');
  const parsed = Number(normalized);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : NaN;
}

/** Apply the per-import piece multiplier. The historical default remains 2. */
export function calculateAdjustedStoryCount(sourceCount: number, multiplier = 2): number {
  if (!Number.isFinite(sourceCount) || sourceCount < 0) {
    throw new Error('Story source count must be a finite non-negative number');
  }
  if (!Number.isInteger(multiplier) || multiplier < 1 || multiplier > 10) {
    throw new Error('Story count multiplier must be an integer between 1 and 10');
  }
  return Number((sourceCount * multiplier).toFixed(4));
}


/**
 * Identifies one Schedule length value per uploaded workbook and worksheet.
 * The storage path separates different uploads even when their file names match.
 */
/** Match the Schedule length metadata field, excluding the separate millimetre field. */
export function isStoryScheduleLengthLabel(value: unknown): boolean {
  const label = String(value ?? '').toLowerCase()
    .replace(/[_-]+/g, ' ').replace(/[:=]/g, '').replace(/\s+/g, ' ').trim();
  return /^schedule\s*length(?:\s*\([^)]*\))?$/.test(label);
}

export function getStoryScheduleKey(storagePath: string, fileName: string, sheetName: string): string {
  const source = String(storagePath || fileName || '').trim();
  const sheet = String(sheetName || '').trim();
  return JSON.stringify([source, sheet]);
}

/** Sum Schedule length once per uploaded workbook and worksheet, never once per EP row. */
export function sumUniqueStoryScheduleLengths(
  entries: Array<{ storagePath?: string | null; fileName?: string | null; sheetName?: string | null; scheduleLength?: number | null }>,
): number {
  const unique = new Map<string, number>();
  for (const entry of entries) {
    const value = Number(entry.scheduleLength);
    if (!Number.isFinite(value) || value <= 0) continue;
    const key = getStoryScheduleKey(String(entry.storagePath || ''), String(entry.fileName || ''), String(entry.sheetName || ''));
    if (!unique.has(key)) unique.set(key, value);
  }
  return Number([...unique.values()].reduce((sum, value) => sum + value, 0).toFixed(4));
}

/** Extract a story row id from supported finished-goods lot number formats. */
export function parseStoryIdFromFinishedGoodsLotNumber(value: string): number | null {
  const match = String(value || '').trim().match(/^FG-STORY-(\d+)$|^FG-ST-(\d+)-/);
  if (!match) return null;
  const id = Number(match[1] || match[2]);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

/** Calculate a lot's current quantity from its recorded stock movements. */
export function calculateFinishedGoodsLotBalance(movements: Array<{ txType: string; quantity: number }>): number | null {
  let balance = 0;
  for (const movement of movements) {
    const type = String(movement.txType || '').trim().toLowerCase();
    const quantity = Number(movement.quantity);
    if (!Number.isInteger(quantity) || quantity <= 0) return null;
    if (type === 'in' || type === 'transfer_in') balance += quantity;
    else if (type === 'out' || type === 'transfer_out') balance -= quantity;
    else return null;
  }
  return Number.isInteger(balance) && balance >= 0 ? balance : null;
}

/** Normalize design identifiers without removing meaningful separators. */
export function normalizeStoryDesignCode(value: string): string {
  return String(value || '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, '');
}

/**
 * Linked rows merge within one order. Unlinked rows from the same explicitly
 * selected multi-file upload batch may merge together; unrelated uploads remain
 * isolated so identical codes from different jobs are never silently combined.
 */
export function getStoryCutGroupKey(input: {
  orderId: number | null;
  storagePath: string;
  fileName: string;
  batchId?: string | null;
  designCode: string;
  colorCode: string;
  sizeCode: string;
}): string {
  const batchId = String(input.batchId || '').trim();
  const scope = input.orderId != null
    ? ['order', String(input.orderId)]
    : batchId
      ? ['batch', batchId]
      // Historical unlinked uploads predate batch IDs. The factory confirmed
      // these legacy files all belong to the same order, so merge them together.
      : ['legacy-unlinked-order'];
  const size = resolveStorySize(input.sizeCode)?.code || normalizeStorySizeCode(input.sizeCode);
  return JSON.stringify([
    ...scope,
    normalizeStoryDesignCode(input.designCode),
    normalizeStoryColorCode(input.colorCode),
    size,
  ]);
}

/** Inventory preview grouping also keys on the physical product dimensions. */
export function getStoryInventoryGroupKey(input: {
  orderId: number | null;
  fileName: string;
  batchId?: string | null;
  designCode: string;
  colorCode: string;
  sizeCode: string;
  productType: string;
  widthCm: number;
  lengthCm?: number | null;
  rollLengthM?: number | null;
}): string {
  return JSON.stringify([
    getStoryCutGroupKey({ ...input, storagePath: '' }),
    String(input.productType || '').trim().toLowerCase(),
    Number(input.widthCm),
    input.lengthCm == null ? null : Number(input.lengthCm),
    input.rollLengthM == null ? null : Number(input.rollLengthM),
  ]);
}
