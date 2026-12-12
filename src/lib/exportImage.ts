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
  const width=1900,margin=54,headerHeight=330,rowHeight=86,height=Math.max(900,headerHeight+items.length*rowHeight+190),canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
  const ctx=canvas.getContext('2d');if(!ctx)throw new Error('تعذر تجهيز صورة الطلبية');ctx.fillStyle='#fff';ctx.fillRect(0,0,width,height);ctx.fillStyle='#0f766e';ctx.fillRect(0,0,width,18);ctx.direction='rtl';ctx.textAlign='right';ctx.fillStyle='#0f172a';ctx.font='bold 48px Arial';ctx.fillText(title,width-margin,92);ctx.font='bold 29px Arial';ctx.fillStyle='#0f766e';ctx.fillText('أمر إنتاج / تأكيد طلبية',width-margin,150);
  const meta=[['اسم العميل',metadata.customer],['رقم الطلبية',metadata.orderNumber],['تاريخ الطلب',metadata.orderDate],['موعد التسليم',metadata.dueDate]];meta.forEach(([label,value],i)=>{const col=i%2,row=Math.floor(i/2),x=width-margin-col*890,y=205+row*66;ctx.fillStyle='#f1f5f9';ctx.fillRect(x-830,y-36,830,52);ctx.fillStyle='#64748b';ctx.font='22px Arial';ctx.fillText(label,x-800,y);ctx.fillStyle='#0f172a';ctx.font='bold 24px Arial';ctx.fillText(String(value||'—'),x-420,y);});
  const cols=[['التصميم',1790],['اللون',1300],['النوع',950],['المقاس',690],['الكمية',410],['المساحة م²',190]];let y=headerHeight;ctx.fillStyle='#0f766e';ctx.fillRect(margin,y,width-margin*2,62);ctx.fillStyle='#fff';ctx.font='bold 23px Arial';cols.forEach(([label,x])=>ctx.fillText(String(label),Number(x),y+40));y+=62;
  const images=await Promise.all(items.map(item=>loadReportImage(item.imageUrl)));items.forEach((item,i)=>{ctx.fillStyle=i%2?'#f8fafc':'#fff';ctx.fillRect(margin,y,width-margin*2,rowHeight);ctx.strokeStyle='#e2e8f0';ctx.strokeRect(margin,y,width-margin*2,rowHeight);ctx.fillStyle='#0f172a';ctx.font='bold 21px Arial';ctx.fillText(item.design,1790,y+48,300);ctx.font='20px Arial';ctx.fillText(item.color,1300,y+48,320);ctx.fillText(item.type,950,y+48,300);ctx.fillText(item.size,690,y+48,220);ctx.font='bold 22px Arial';ctx.fillText(Number(item.quantity).toLocaleString('en-US')+' '+item.unit,410,y+48,230);ctx.fillText(Number(item.area).toFixed(2),190,y+48,150);const image=images[i];if(image){const scale=Math.min(62/image.width,62/image.height);ctx.drawImage(image,1640,y+10,image.width*scale,image.height*scale);}y+=rowHeight;});
  const totalQty=items.reduce((s,i)=>s+Number(i.quantity||0),0),totalArea=items.reduce((s,i)=>s+Number(i.area||0),0);y+=26;ctx.fillStyle='#ecfdf5';ctx.fillRect(margin,y,width-margin*2,78);ctx.fillStyle='#065f46';ctx.font='bold 27px Arial';ctx.fillText('إجمالي القطع: '+totalQty.toLocaleString('en-US'),width-margin-30,y+50);ctx.fillText('إجمالي المساحة: '+totalArea.toFixed(2)+' م²',width-650,y+50);ctx.fillStyle='#64748b';ctx.font='21px Arial';ctx.fillText('ملاحظات: '+(metadata.notes||'—'),width-margin,y+120,width-margin*2);ctx.fillText('الحالة: '+metadata.status,width-margin,y+158);
  canvas.toBlob(blob=>{if(!blob)return;const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download=fileName+'.png';document.body.appendChild(a);a.click();a.remove();window.setTimeout(()=>URL.revokeObjectURL(url),1500);},'image/png');
}
