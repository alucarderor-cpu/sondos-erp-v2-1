export type ParsedDesignCode = {
  originalFileName: string;
  originalCode: string;
  designCode: string | null;
  modifierCode: string | null;
  colorCandidate: string | null;
  variantCode: string | null;
  machinePatternCode: string | null;
  dimensionCode: string | null;
  dimensionValues: [number, number] | null;
  confidence: 'candidate' | 'partial' | 'unparsed';
  reviewReasons: string[];
};

const IMAGE_EXTENSION = /\.(?:jpe?g|png|bmp|gif|webp|tiff?)$/i;

/**
 * Conservative filename parser for the design archive.
 * It preserves every source token and never converts machine/pattern codes
 * into machine IDs or dimensions into centimeters without an explicit rule.
 */
export function parseDesignFileName(fileName: string): ParsedDesignCode {
  const leaf = fileName.split(/[\\/]/).pop() ?? fileName;
  const originalCode = leaf.replace(IMAGE_EXTENSION, '').trim();
  const parts = originalCode.split('_');
  const reviewReasons: string[] = [];

  const first = parts[0] ?? '';
  const machinePatternCode = parts.length > 1 ? parts[1] : null;
  const dimensionCode = parts.length > 2 ? parts[2] : null;

  // Keep the design identifier, variable modifier, trailing color candidate,
  // and numeric variant as separate values. Color length is currently a
  // provisional two-letter convention and is explicitly marked for review.
  const head = first.match(/^([A-Za-z]+\d+)(.*?)([A-Za-z]{2})(\d+)$/);
  let designCode: string | null = null;
  let modifierCode: string | null = null;
  let colorCandidate: string | null = null;
  let variantCode: string | null = null;

  if (head) {
    designCode = head[1].toUpperCase();
    modifierCode = head[2] || null;
    colorCandidate = head[3].toUpperCase();
    variantCode = head[4];
    reviewReasons.push('تحديد اللون بطول حرفين افتراضي ويحتاج تأكيدًا من عينة أسماء فعلية');
  } else {
    reviewReasons.push('تعذر تقسيم الجزء الأول بثقة؛ تم الاحتفاظ بالكود الأصلي دون فقد بيانات');
  }

  let dimensionValues: [number, number] | null = null;
  if (dimensionCode) {
    const match = dimensionCode.match(/^(\d+(?:\.\d+)?)\s*[xX×]\s*(\d+(?:\.\d+)?)$/);
    if (match) {
      dimensionValues = [Number(match[1]), Number(match[2])];
      if (!Number.isFinite(dimensionValues[0]) || !Number.isFinite(dimensionValues[1])) {
        dimensionValues = null;
      }
    } else {
      reviewReasons.push('صيغة المقاس غير معروفة؛ تم الاحتفاظ بها كما هي');
    }
  } else {
    reviewReasons.push('جزء المقاس غير موجود في اسم الملف');
  }

  if (!machinePatternCode) {
    reviewReasons.push('كود الماكينة/المسنن غير موجود');
  }

  return {
    originalFileName: leaf,
    originalCode,
    designCode,
    modifierCode,
    colorCandidate,
    variantCode,
    machinePatternCode,
    dimensionCode,
    dimensionValues,
    confidence: head && machinePatternCode && dimensionValues ? 'candidate' : head || machinePatternCode ? 'partial' : 'unparsed',
    reviewReasons,
  };
}
