import * as XLSX from 'xlsx';
export type ImageReportRow = { label: string; value: string; imageUrl?: string };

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

function drawReportPage(title: string, subtitle: string, rows: ImageReportRow[], images: Array<HTMLImageElement | null>, page: number, pages: number, logo: HTMLImageElement | null): HTMLCanvasElement {
  const width = 1400;
  const margin = 72;
  const contentWidth = width - margin * 2;
  const rowHeights = rows.map((row) => {
    const measure = document.createElement('canvas').getContext('2d')!;
    measure.font = '24px Arial, sans-serif';
    const labelLines = wrapText(measure, row.label, contentWidth * 0.42);
    measure.font = 'bold 27px Arial, sans-serif';
    const valueLines = wrapText(measure, row.value, contentWidth * (row.imageUrl ? 0.34 : 0.48));
    return row.imageUrl ? Math.max(210, 34 + Math.max(labelLines.length, valueLines.length) * 36) : Math.max(104, 34 + Math.max(labelLines.length, valueLines.length) * 36);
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

  if (logo) {
    const maxLogo = 112;
    const scale = Math.min(maxLogo / logo.width, maxLogo / logo.height);
    const logoWidth = logo.width * scale;
    const logoHeight = logo.height * scale;
    ctx.drawImage(logo, margin, 34, logoWidth, logoHeight);
  }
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
    const image = images[index];
    if (image) {
      const maxImage = 164;
      const scale = Math.min(maxImage / image.width, maxImage / image.height);
      const imageWidth = image.width * scale;
      const imageHeight = image.height * scale;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(margin + 22, y + 20, maxImage, maxImage);
      ctx.drawImage(image, margin + 22 + (maxImage - imageWidth) / 2, y + 20 + (maxImage - imageHeight) / 2, imageWidth, imageHeight);
    }
    const valueWidth = image ? contentWidth * 0.34 : contentWidth * 0.48;
    const valueX = image ? margin + contentWidth * 0.34 : margin + contentWidth * 0.48;
    const valueLines = wrapText(ctx, row.value, valueWidth);
    valueLines.forEach((line, lineIndex) => ctx.fillText(line, valueX, y + 42 + lineIndex * 36));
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

async function loadReportImage(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  return new Promise((resolve) => {
    const image = new Image();
    image.crossOrigin = 'anonymous';
    image.onload = () => resolve(image);
    image.onerror = () => resolve(null);
    image.src = url;
  });
}

export async function downloadDataImage(title: string, subtitle: string, rows: ImageReportRow[], fileName: string): Promise<void> {
  const safeRows = rows.length ? rows : [{ label: 'البيانات', value: 'لا توجد بيانات في الفترة المحددة' }];
  const [loadedImages, logo] = await Promise.all([Promise.all(safeRows.map(row => loadReportImage(row.imageUrl))), loadReportImage('/assets/aistudio/Sondos_Logo_b2222ebc.png')]);
  const pageSize = loadedImages.some(Boolean) ? 6 : 22;
  const pages = Math.ceil(safeRows.length / pageSize);
  for (let page = 0; page < pages; page += 1) {
    const start = page * pageSize;
    const pageRows = safeRows.slice(start, start + pageSize);
    const pageImages = loadedImages.slice(start, start + pageSize);
    const canvas = drawReportPage(title, subtitle, pageRows, pageImages, page + 1, pages, logo);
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

export type OrderSheetImageItem = { design: string; color: string; type: string; size: string; quantity: number; area: number; unit: string; imageUrl?: string };

export async function downloadOrderSheetImage(title: string, metadata: { customer: string; orderNumber: string; orderDate: string; dueDate: string; notes: string; status: string }, items: OrderSheetImageItem[], fileName: string): Promise<void> {
  const groups = new Map<string, { design: string; color: string; sizes: Map<string, number>; quantity: number; area: number; imageUrl?: string }>();
  const sizeKeys = Array.from(new Set(items.map(item => item.size)));
  for (const item of items) {
    const key = item.design + '|' + item.color;
    if (!groups.has(key)) groups.set(key, { design: item.design, color: item.color, sizes: new Map(), quantity: 0, area: 0, imageUrl: item.imageUrl });
    const group = groups.get(key)!;
    group.sizes.set(item.size, (group.sizes.get(item.size) || 0) + Number(item.quantity || 0));
    group.quantity += Number(item.quantity || 0);
    group.area += Number(item.area || 0);
  }

  const rows = Array.from(groups.values());
  const margin = 48;
  const imageWidth = 126, designWidth = 350, colorWidth = 210, sizeWidth = 142, quantityWidth = 160, areaWidth = 180;
  const columns: Array<{ label: string; width: number; kind: 'image' | 'design' | 'color' | 'size' | 'quantity' | 'area'; size?: string }> = [
    { label: 'صورة التصميم', width: imageWidth, kind: 'image' },
    { label: 'التصميم', width: designWidth, kind: 'design' },
    { label: 'اللون', width: colorWidth, kind: 'color' },
    ...sizeKeys.map(size => ({ label: size, width: sizeWidth, kind: 'size' as const, size })),
    { label: 'إجمالي القطع', width: quantityWidth, kind: 'quantity' },
    { label: 'إجمالي م²', width: areaWidth, kind: 'area' },
  ];
  const width = Math.max(1900, margin * 2 + columns.reduce((sum, column) => sum + column.width, 0));
  const pageSize = 24;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const [images, logo] = await Promise.all([Promise.all(rows.map(row => loadReportImage(row.imageUrl))), loadReportImage('/assets/aistudio/Sondos_Logo_b2222ebc.png')]);

  for (let page = 0; page < pages; page += 1) {
    const pageRows = rows.slice(page * pageSize, (page + 1) * pageSize);
    const pageImages = images.slice(page * pageSize, (page + 1) * pageSize);
    const headerHeight = 350, headerRowHeight = 72, rowHeight = 132;
    const height = headerHeight + headerRowHeight + pageRows.length * rowHeight + 220;
    const canvas = document.createElement('canvas');
    canvas.width = width; canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('تعذر تجهيز صورة الطلبية');

    ctx.fillStyle = '#f1f5f9'; ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = '#0f766e'; ctx.fillRect(0, 0, width, 18);
    if (logo) { const maxLogo = 150; const scale = Math.min(maxLogo / logo.width, maxLogo / logo.height); ctx.drawImage(logo, margin, 34, logo.width * scale, logo.height * scale); }
    ctx.direction = 'rtl'; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#0f172a'; ctx.font = 'bold 48px Arial, sans-serif';
    ctx.fillText(title, width - margin, 82);
    ctx.fillStyle = '#0f766e'; ctx.font = 'bold 28px Arial, sans-serif';
    ctx.fillText('أمر إنتاج', width - margin, 135);

    const meta = [
      ['العميل', metadata.customer],
      ['رقم الطلبية', metadata.orderNumber],
      ['تاريخ الطلب', metadata.orderDate],
      ['موعد التسليم', metadata.dueDate || '—'],
      ['الحالة', metadata.status || '—'],
      ['صفحة', pages > 1 ? (page + 1) + ' من ' + pages : '1 من 1'],
    ];
    const metaGap = 18, metaWidth = (width - margin * 2 - metaGap * 2) / 3;
    meta.forEach(([label, value], index) => {
      const col = index % 3, row = Math.floor(index / 3);
      const right = width - margin - col * (metaWidth + metaGap);
      const y = 190 + row * 64;
      ctx.fillStyle = '#ffffff'; ctx.fillRect(right - metaWidth, y - 22, metaWidth, 48);
      ctx.fillStyle = '#64748b'; ctx.font = '19px Arial, sans-serif'; ctx.fillText(label, right - 14, y + 1);
      ctx.fillStyle = '#0f172a'; ctx.font = 'bold 20px Arial, sans-serif'; ctx.textAlign = 'left';
      ctx.fillText(String(value || '—'), right - metaWidth + 14, y + 1, metaWidth - 125);
      ctx.textAlign = 'right';
    });

    let y = headerHeight;
    ctx.fillStyle = '#0f766e'; ctx.fillRect(margin, y, width - margin * 2, headerRowHeight);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 19px Arial, sans-serif';
    let right = width - margin;
    columns.forEach(column => {
      const left = right - column.width;
      ctx.textAlign = 'right';
      ctx.fillText(column.label, right - 12, y + headerRowHeight / 2, column.width - 20);
      ctx.strokeStyle = '#ffffff55'; ctx.strokeRect(left, y, column.width, headerRowHeight);
      right = left;
    });
    y += headerRowHeight;

    pageRows.forEach((row, rowIndex) => {
      ctx.fillStyle = rowIndex % 2 ? '#f8fafc' : '#ffffff';
      ctx.fillRect(margin, y, width - margin * 2, rowHeight);
      ctx.strokeStyle = '#cbd5e1'; ctx.lineWidth = 1;
      let cellRight = width - margin;
      columns.forEach(column => {
        const left = cellRight - column.width;
        ctx.strokeRect(left, y, column.width, rowHeight);
        ctx.fillStyle = '#0f172a';
        if (column.kind === 'image') {
          const img = pageImages[rowIndex];
          if (img) {
            const max = 102, scale = Math.min(max / img.width, max / img.height);
            const w = img.width * scale, h = img.height * scale;
            ctx.fillStyle = '#ffffff'; ctx.fillRect(left + (column.width - max) / 2, y + 15, max, max);
            ctx.drawImage(img, left + (column.width - w) / 2, y + (rowHeight - h) / 2, w, h);
          } else {
            ctx.fillStyle = '#e2e8f0'; ctx.fillRect(left + 12, y + 16, column.width - 24, rowHeight - 32);
            ctx.fillStyle = '#64748b'; ctx.font = '16px Arial, sans-serif'; ctx.textAlign = 'center';
            ctx.fillText('لا توجد صورة', left + column.width / 2, y + rowHeight / 2);
          }
        } else {
          ctx.textAlign = column.kind === 'size' || column.kind === 'quantity' || column.kind === 'area' ? 'center' : 'right';
          ctx.font = column.kind === 'design' ? 'bold 19px Arial, sans-serif' : '18px Arial, sans-serif';
          let value = '';
          if (column.kind === 'design') value = row.design;
          else if (column.kind === 'color') value = row.color;
          else if (column.kind === 'size') value = String(row.sizes.get(column.size!) || '—');
          else if (column.kind === 'quantity') value = row.quantity.toLocaleString('en-US');
          else if (column.kind === 'area') value = row.area.toFixed(2);
          const lines = wrapText(ctx, value, column.width - 24);
          lines.slice(0, 4).forEach((line, lineIndex) => ctx.fillText(line, column.kind === 'size' || column.kind === 'quantity' || column.kind === 'area' ? left + column.width / 2 : cellRight - 12, y + 38 + lineIndex * 27, column.width - 24));
        }
        cellRight = left;
      });
      y += rowHeight;
    });

    const pageQty = pageRows.reduce((sum, row) => sum + row.quantity, 0);
    const pageArea = pageRows.reduce((sum, row) => sum + row.area, 0);
    y += 24;
    ctx.fillStyle = '#ecfdf5'; ctx.fillRect(margin, y, width - margin * 2, 78);
    ctx.fillStyle = '#065f46'; ctx.font = 'bold 26px Arial, sans-serif'; ctx.textAlign = 'right';
    ctx.fillText('إجمالي القطع في الصفحة: ' + pageQty.toLocaleString('en-US'), width - margin - 24, y + 39);
    ctx.fillText('إجمالي المساحة: ' + pageArea.toFixed(2) + ' م²', width - margin - 600, y + 39);
    ctx.fillStyle = '#64748b'; ctx.font = '19px Arial, sans-serif';
    ctx.fillText('ملاحظات: ' + (metadata.notes || '—'), width - margin, y + 112, width - margin * 2);
    ctx.direction = 'ltr'; ctx.textAlign = 'left';
    ctx.fillText('Al Sondos Rugs & Carpets  |  SonDos ERP', margin, height - 26);

    await new Promise<void>((resolve, reject) => {
      canvas.toBlob(blob => {
        if (!blob) { reject(new Error('تعذر إنشاء ملف صورة الطلبية')); return; }
        const url = URL.createObjectURL(blob);
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = (pages > 1 ? fileName + '-page-' + (page + 1) : fileName) + '.png';
        document.body.appendChild(anchor); anchor.click(); anchor.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1500);
        resolve();
      }, 'image/png');
    });
  }
}

export type WorkbookSheet = { name: string; rows: Array<Record<string, string | number | boolean | null | undefined>> };

export function downloadWorkbook(title: string, subtitle: string, sheets: WorkbookSheet[], fileName: string): void {
  const workbook = XLSX.utils.book_new();
  const safeSheets = sheets.length ? sheets : [{ name: 'التقرير', rows: [] }];
  const generatedAt = new Date().toLocaleString('ar-EG');
  const cover = XLSX.utils.aoa_to_sheet([
    ['مصنع السندس للسجاد والموكيت'],
    ['Al Sondos Rugs & Carpets | SonDos ERP'],
    [title],
    [subtitle],
    ['تاريخ ووقت التصدير', generatedAt],
    ['عدد أقسام التقرير', safeSheets.length],
    ['ملاحظة', 'تم تثبيت عناوين الأعمدة وتفعيل التصفية واتجاه العرض من اليمين إلى اليسار.']
  ]);
  cover['!cols'] = [{ wch: 34 }, { wch: 72 }];
  cover['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(workbook, cover, 'غلاف التقرير');

  for (const sheet of safeSheets) {
    const rows: Array<Record<string, string | number | boolean | null | undefined>> = sheet.rows.length ? sheet.rows : [{ 'البيانات': 'لا توجد بيانات في الفترة المحددة' }];
    const headers = Object.keys(rows[0] || {});
    const worksheet = XLSX.utils.aoa_to_sheet([[title], [sheet.name + ' — ' + subtitle], []]);
    XLSX.utils.sheet_add_json(worksheet, rows, { origin: 'A4' });
    const lastColumn = XLSX.utils.encode_col(Math.max(0, headers.length - 1));
    const lastRow = rows.length + 3;
    worksheet['!cols'] = headers.map((header) => ({
      wch: Math.min(42, Math.max(14, header.length + 4, ...rows.slice(0, 100).map((row) => String(row[header] ?? '').length + 2))),
    }));
    worksheet['!views'] = [{ rightToLeft: true, state: 'frozen', ySplit: 4 }];
    worksheet['!autofilter'] = { ref: 'A4:' + lastColumn + lastRow };
    worksheet['!merges'] = [{ s: { r: 0, c: 0 }, e: { r: 0, c: Math.max(0, headers.length - 1) } }, { s: { r: 1, c: 0 }, e: { r: 1, c: Math.max(0, headers.length - 1) } }];
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31));
  }
  XLSX.writeFile(workbook, (fileName.toLowerCase().endsWith('.xlsx') ? fileName : fileName + '.xlsx'), { compression: true });
}


function escapeReportHtml(value: unknown): string {
  return String(value ?? '—').replace(/[&<>"']/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char] || char);
}

/** Opens a branded, print-ready RTL report. The browser print dialog can save it as PDF. */
export function printWorkbookReport(title: string, subtitle: string, sheets: WorkbookSheet[]): void {
  const printWindow = window.open('', '_blank', 'noopener,noreferrer,width=1200,height=900');
  if (!printWindow) {
    window.alert('المتصفح منع فتح نافذة التقرير. اسمح بالنوافذ المنبثقة لهذا الموقع ثم أعد المحاولة.');
    return;
  }
  const safeSheets = sheets.length ? sheets : [{ name: 'التقرير', rows: [] }];
  const sections = safeSheets.map((sheet, index) => {
    const rows = sheet.rows || [];
    const headers = Array.from(new Set(rows.flatMap(row => Object.keys(row))));
    const table = rows.length
      ? '<table><thead><tr>' + headers.map(header => '<th>' + escapeReportHtml(header) + '</th>').join('') + '</tr></thead><tbody>' +
        rows.map(row => '<tr>' + headers.map(header => '<td>' + escapeReportHtml(row[header]) + '</td>').join('') + '</tr>').join('') +
        '</tbody></table>'
      : '<p class="empty">لا توجد بيانات في هذا القسم خلال الفترة المحددة.</p>';
    return '<section class="report-section"><h2>' + (index + 1) + '. ' + escapeReportHtml(sheet.name) + '</h2>' + table + '</section>';
  }).join('');
  const generatedAt = new Date().toLocaleString('ar-EG');
  printWindow.document.open();
  printWindow.document.write('<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' + escapeReportHtml(title) + '</title><style>' +
    '@page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font-family:Tahoma,Arial,sans-serif;color:#172033;margin:0;background:#fff;font-size:11px}.brand{display:flex;align-items:center;justify-content:space-between;border-bottom:5px solid #24477d;padding:0 0 12px;margin-bottom:14px}.brand img{max-width:150px;max-height:75px;object-fit:contain}.brand-copy{text-align:right}.brand-copy h1{font-size:23px;margin:0 0 6px;color:#24477d}.brand-copy p{margin:0;color:#596579;font-size:12px}.meta{display:flex;justify-content:space-between;gap:12px;background:#f1f5f9;padding:9px 12px;margin-bottom:16px;border:1px solid #dbe3ed}.report-section{margin:0 0 18px;break-inside:auto}.report-section h2{font-size:15px;background:#24477d;color:#fff;padding:8px 10px;margin:0 0 7px;break-after:avoid}table{width:100%;border-collapse:collapse;table-layout:auto}thead{display:table-header-group}tr{break-inside:avoid}th,td{border:1px solid #cbd5e1;padding:6px 7px;text-align:right;vertical-align:top;overflow-wrap:anywhere}th{background:#e8edf4;color:#1e3558;font-weight:bold}tbody tr:nth-child(even){background:#f8fafc}.empty{padding:14px;background:#f8fafc;border:1px solid #e2e8f0}.footer{border-top:1px solid #cbd5e1;padding-top:8px;margin-top:18px;color:#64748b;display:flex;justify-content:space-between;font-size:10px}@media print{body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.report-section{break-inside:auto}button{display:none}}' +
    '</style></head><body><header class="brand"><div class="brand-copy"><h1>مصنع السندس للسجاد والموكيت</h1><p>Al Sondos Rugs &amp; Carpets · SonDos ERP</p></div><img src="/assets/aistudio/Sondos_Logo_b2222ebc.png" alt="شعار مصنع السندس" onerror="this.style.display=\'none\'"></header><div class="meta"><strong>' + escapeReportHtml(title) + '</strong><span>' + escapeReportHtml(subtitle) + '</span><span>تاريخ الطباعة: ' + escapeReportHtml(generatedAt) + '</span></div>' + sections + '<footer class="footer"><span>مصنع السندس للسجاد والموكيت</span><span>تم إنشاء التقرير بواسطة SonDos ERP</span></footer><script>window.addEventListener("load",function(){setTimeout(function(){window.print()},350)})</script></body></html>');
  printWindow.document.close();
}
