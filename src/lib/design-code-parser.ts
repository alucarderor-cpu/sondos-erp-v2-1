export type ParsedDesignCode = {
  originalFileName: string; originalCode: string; designCode: string | null;
  modifierCode: string | null; colorCandidate: string | null; variantCode: string | null;
  machinePatternCode: string | null; machineNumber: number | null; drawingTooth: number | null; dimensionCode: string | null; dimensionSuffix: string | null;
  dimensionValues: [number, number] | null; confidence: 'candidate' | 'partial' | 'unparsed';
  reviewReasons: string[];
};
const IMAGE_EXTENSION = /\.(?:jpe?g|png|bmp|gif|webp|tiff?)$/i;
export function parseDesignFileName(fileName: string): ParsedDesignCode {
  const leaf = fileName.split(/[\\/]/).pop() ?? fileName;
  const originalCode = leaf.replace(IMAGE_EXTENSION, '').trim();
  const parts = originalCode.split('_');
  const reviewReasons: string[] = [];
  const first = parts[0] ?? '';
  const machinePatternCode = parts.length > 1 ? parts[1] : null;
  const rawDimensionToken = parts.length > 2 ? parts.slice(2).join('_') : null;
  const machineNumber = machinePatternCode && /^\d{3}$/.test(machinePatternCode) ? 100 + Number(machinePatternCode[0]) : null;
  const drawingTooth = machinePatternCode && /^\d{3}$/.test(machinePatternCode) ? Number(machinePatternCode.slice(1)) : null;
  // Optional, variable modifier; two-letter trailing color candidate; optional numeric variant.
  const head = first.match(/^([A-Za-z]+\d+)(.*?)([A-Za-z]{2})(\d*)$/);
  const designCode = head ? head[1].toUpperCase() : null;
  const modifierCode = head?.[2] || null;
  const colorCandidate = head ? head[3].toUpperCase() : null;
  const variantCode = head?.[4] || null;
  if (!head) reviewReasons.push('تعذر تقسيم كود التصميم/التعديل/اللون؛ تم الاحتفاظ بالكود الأصلي كما هو');
  let dimensionCode: string | null = rawDimensionToken;
  let dimensionSuffix: string | null = null;
  let dimensionValues: [number, number] | null = null;
  if (rawDimensionToken) {
    const match = rawDimensionToken.match(/^(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)([A-Za-z]*)$/);
    if (match) {
      dimensionCode = `${match[1]}X${match[2]}`;
      // Any trailing letters after the size (H/SH/SK, etc.) are non-semantic and ignored.
      dimensionSuffix = null;
      dimensionValues = [Number(match[1]), Number(match[2])];
    } else reviewReasons.push('صيغة المقاس غير معروفة؛ تم الاحتفاظ بالجزء الأخير كاملًا');
  } else reviewReasons.push('جزء المقاس غير موجود في اسم الملف');
  if (!machinePatternCode) reviewReasons.push('كود الماكينة/المسنن غير موجود');
  else if (machineNumber === null || drawingTooth === null) reviewReasons.push('كود الماكينة/مسنن الرسم يجب أن يتكون من ثلاثة أرقام');
  if (colorCandidate) reviewReasons.push('اللون مرشح مبدئي من آخر حرفين ويحتاج اعتماد قائمة الألوان');
  return {
    originalFileName: leaf, originalCode, designCode, modifierCode, colorCandidate, variantCode,
    machinePatternCode, machineNumber, drawingTooth, dimensionCode, dimensionSuffix, dimensionValues,
    confidence: head && machineNumber !== null && drawingTooth !== null && dimensionValues ? 'candidate' : head || machinePatternCode ? 'partial' : 'unparsed',
    reviewReasons,
  };
}
