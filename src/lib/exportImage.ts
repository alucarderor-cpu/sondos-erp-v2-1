export type ImageReportRow = { label: string; value: string };

const COLORS = {
  background: '#f1f5f9',
  card: '#ffffff',
  ink: '#0f172a',
  muted: '#64748b',
  accent: '#0f766e',
  line: '#e2e8f0',
};

function wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string[] {
  const words = String(text ?? '').split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? line + ' ' + word : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else line = candidate;
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
}

function drawReportPage(title: string, subtitle: string, rows: ImageReportRow[], page: number, pages: number): HTMLCanvasElement {
  const width = 1400;
  const margin = 72;
  const contentWidth = width - margin * 2;
  const rowHeights = rows.map((row) => {
    const measure = document.createElement('canvas').getContext('2d')!;
    measure.font = '24px Arial, sans-serif';
    const labelLines = wrapText(measure, row.label, contentWidth * 0.42);
    measure.font = 'bold 27px Arial, sans-serif';
    const valueLines = wrapText(measure, row.value, contentWidth * 0.48);
    return Math.max(104, 34 + Math.max(labelLines.length, valueLines.length) * 36);
  });
  const height = Math.max(620, 310 + rowHeights.reduce((sum, h) => sum + h + 14, 0) + 82);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تجهيز الصورة');

  ctx.fillStyle = COLORS.background;
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = COLORS.accent;
  ctx.fillRect(0, 0, width, 18);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'alphabetic';

  ctx.fillStyle = COLORS.ink;
  ctx.font = 'bold 44px Arial, sans-serif';
  const titleLines = wrapText(ctx, title, contentWidth);
  titleLines.slice(0, 2).forEach((line, index) => ctx.fillText(line, width - margin, 94 + index * 54));

  ctx.fillStyle = COLORS.muted;
  ctx.font = '25px Arial, sans-serif';
  const subtitleLines = wrapText(ctx, subtitle, contentWidth);
  subtitleLines.slice(0, 2).forEach((line, index) => ctx.fillText(line, width - margin, 154 + titleLines.slice(0, 2).length * 54 + index * 34));

  let y = 250 + Math.max(0, titleLines.slice(0, 2).length - 1) * 54 + Math.max(0, subtitleLines.slice(0, 2).length - 1) * 34;
  rows.forEach((row, index) => {
    const rowHeight = rowHeights[index];
    ctx.fillStyle = COLORS.card;
    ctx.fillRect(margin, y, contentWidth, rowHeight);
    ctx.fillStyle = COLORS.accent;
    ctx.fillRect(width - margin - 10, y, 10, rowHeight);
    ctx.strokeStyle = COLORS.line;
    ctx.lineWidth = 1;
    ctx.strokeRect(margin, y, contentWidth, rowHeight);

    ctx.fillStyle = COLORS.muted;
    ctx.font = '24px Arial, sans-serif';
    const labelLines = wrapText(ctx, row.label, contentWidth * 0.42);
    labelLines.forEach((line, lineIndex) => ctx.fillText(line, width - margin - 34, y + 42 + lineIndex * 34));

    ctx.fillStyle = COLORS.ink;
    ctx.font = 'bold 27px Arial, sans-serif';
    const valueLines = wrapText(ctx, row.value, contentWidth * 0.48);
    valueLines.forEach((line, lineIndex) => ctx.fillText(line, margin + contentWidth * 0.48, y + 42 + lineIndex * 36));
    y += rowHeight + 14;
  });

  ctx.direction = 'ltr';
  ctx.textAlign = 'left';
  ctx.fillStyle = COLORS.muted;
  ctx.font = '18px Arial, sans-serif';
  ctx.fillText('Al Sondos Rugs & Carpets  |  SonDos ERP', margin, height - 30);
  ctx.textAlign = 'right';
  ctx.direction = 'rtl';
  ctx.fillText('صفحة ' + page + ' من ' + pages, width - margin, height - 30);
  return canvas;
}

export function downloadDataImage(title: string, subtitle: string, rows: ImageReportRow[], fileName: string): void {
  const pageSize = 22;
  const safeRows = rows.length ? rows : [{ label: 'البيانات', value: 'لا توجد بيانات في الفترة المحددة' }];
  const pages = Math.ceil(safeRows.length / pageSize);
  for (let page = 0; page < pages; page += 1) {
    const pageRows = safeRows.slice(page * pageSize, (page + 1) * pageSize);
    const canvas = drawReportPage(title, subtitle, pageRows, page + 1, pages);
    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = (pages > 1 ? fileName + '-page-' + (page + 1) : fileName) + '.png';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    }, 'image/png');
  }
}
