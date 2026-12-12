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

function drawReportPage(title: string, subtitle: string, rows: ImageReportRow[], images: Array<HTMLImageElement | null>, page: number, pages: number): HTMLCanvasElement {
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
  const loadedImages = await Promise.all(safeRows.map(row => loadReportImage(row.imageUrl)));
  const pageSize = loadedImages.some(Boolean) ? 6 : 22;
  const pages = Math.ceil(safeRows.length / pageSize);
  for (let page = 0; page < pages; page += 1) {
    const start = page * pageSize;
    const pageRows = safeRows.slice(start, start + pageSize);
    const pageImages = loadedImages.slice(start, start + pageSize);
    const canvas = drawReportPage(title, subtitle, pageRows, pageImages, page + 1, pages);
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
    const group = groups.get(key)!; group.sizes.set(item.size, (group.sizes.get(item.size) || 0) + Number(item.quantity || 0)); group.quantity += Number(item.quantity || 0); group.area += Number(item.area || 0);
  }
  const rows = Array.from(groups.values()), width = Math.max(1900, 900 + sizeKeys.length * 150), margin = 44, headerHeight = 330, rowHeight = 112, height = Math.max(900, headerHeight + rows.length * rowHeight + 190);
  const canvas = document.createElement('canvas'); canvas.width = width; canvas.height = height; const ctx = canvas.getContext('2d'); if (!ctx) throw new Error('تعذر تجهيز صورة الطلبية');
  ctx.fillStyle = '#fff'; ctx.fillRect(0,0,width,height); ctx.fillStyle = '#0f766e'; ctx.fillRect(0,0,width,18); ctx.direction='rtl'; ctx.textAlign='right'; ctx.fillStyle='#0f172a'; ctx.font='bold 48px Arial'; ctx.fillText(title,width-margin,92); ctx.font='bold 29px Arial'; ctx.fillStyle='#0f766e'; ctx.fillText('أمر إنتاج',width-margin,150);
  const meta=[['اسم العميل',metadata.customer],['رقم الطلبية',metadata.orderNumber],['تاريخ الطلب',metadata.orderDate],['موعد التسليم',metadata.dueDate]];
  meta.forEach(([label,value],i)=>{const col=i%2,row=Math.floor(i/2),x=width-margin-col*890,y=205+row*66;ctx.fillStyle='#f1f5f9';ctx.fillRect(x-830,y-36,830,52);ctx.fillStyle='#64748b';ctx.font='22px Arial';ctx.fillText(label,x-800,y);ctx.fillStyle='#0f172a';ctx.font='bold 24px Arial';ctx.fillText(String(value||'—'),x-420,y);});
  const colWidth=(width-margin*2)/(sizeKeys.length+4),labels=['التصميم','اللون',...sizeKeys,'إجمالي القطع','إجمالي م²'];let y=headerHeight;
  ctx.fillStyle='#0f766e';ctx.fillRect(margin,y,width-margin*2,70);ctx.fillStyle='#fff';ctx.font='bold 19px Arial';labels.forEach((label,i)=>ctx.fillText(label,width-margin-i*colWidth-12,y+44,colWidth-12));y+=70;
  const images=await Promise.all(rows.map(row=>loadReportImage(row.imageUrl)));
  rows.forEach((row,index)=>{ctx.fillStyle=index%2?'#f8fafc':'#fff';ctx.fillRect(margin,y,width-margin*2,rowHeight);ctx.strokeStyle='#e2e8f0';ctx.strokeRect(margin,y,width-margin*2,rowHeight);ctx.fillStyle='#0f172a';ctx.font='bold 19px Arial';ctx.fillText(row.design,width-margin-12,y+48,colWidth-16);ctx.font='18px Arial';ctx.fillText(row.color,width-margin-colWidth-12,y+48,colWidth-16);sizeKeys.forEach((size,i)=>{ctx.textAlign='center';ctx.font='bold 19px Arial';ctx.fillText(String(row.sizes.get(size)||'—'),width-margin-(i+2)*colWidth-colWidth/2,y+48);});ctx.font='bold 20px Arial';ctx.fillText(row.quantity.toLocaleString('en-US'),width-margin-(sizeKeys.length+2)*colWidth-colWidth/2,y+48);ctx.fillText(row.area.toFixed(2),width-margin-(sizeKeys.length+3)*colWidth-colWidth/2,y+48);const image=images[index];if(image){const scale=Math.min(70/image.width,70/image.height);ctx.drawImage(image,width-margin-colWidth+8,y+18,image.width*scale,image.height*scale);}ctx.textAlign='right';y+=rowHeight;});
  const totalQty=rows.reduce((sum,row)=>sum+row.quantity,0),totalArea=rows.reduce((sum,row)=>sum+row.area,0);y+=24;ctx.fillStyle='#ecfdf5';ctx.fillRect(margin,y,width-margin*2,78);ctx.fillStyle='#065f46';ctx.font='bold 27px Arial';ctx.fillText('إجمالي القطع: '+totalQty.toLocaleString('en-US'),width-margin-30,y+50);ctx.fillText('إجمالي المساحة: '+totalArea.toFixed(2)+' م²',width-650,y+50);ctx.fillStyle='#64748b';ctx.font='21px Arial';ctx.fillText('ملاحظات: '+(metadata.notes||'—'),width-margin,y+120,width-margin*2);ctx.fillText('الحالة: '+metadata.status,width-margin,y+158);
  canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fileName+'.png';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1500);},'image/png');
}


export type WorkbookSheet = { name: string; rows: Array<Record<string, string | number | boolean | null | undefined>> };

export function downloadWorkbook(title: string, subtitle: string, sheets: WorkbookSheet[], fileName: string): void {
  const workbook = XLSX.utils.book_new();
  const safeSheets = sheets.length ? sheets : [{ name: 'التقرير', rows: [] }];
  for (const sheet of safeSheets) {
    const rows: Array<Record<string, string | number | boolean | null | undefined>> = sheet.rows.length ? sheet.rows : [{ 'البيانات': 'لا توجد بيانات' }];
    const worksheet = XLSX.utils.json_to_sheet(rows);
    const headers = Object.keys(rows[0] || {});
    worksheet['!cols'] = headers.map((header) => ({
      wch: Math.min(42, Math.max(14, header.length + 4, ...rows.slice(0, 100).map((row) => String(row[header] ?? '').length + 2))),
    }));
    worksheet['!views'] = [{ rightToLeft: true, state: 'frozen', ySplit: 1 }];
    worksheet['!autofilter'] = { ref: worksheet['!ref'] || 'A1:A1' };
    XLSX.utils.book_append_sheet(workbook, worksheet, sheet.name.slice(0, 31));
  }
  const meta = XLSX.utils.aoa_to_sheet([[title], [subtitle]]);
  meta['!cols'] = [{ wch: 70 }];
  meta['!views'] = [{ rightToLeft: true }];
  XLSX.utils.book_append_sheet(workbook, meta, 'معلومات التقرير');
  XLSX.writeFile(workbook, (fileName.toLowerCase().endsWith('.xlsx') ? fileName : fileName + '.xlsx'), { compression: true });
}
