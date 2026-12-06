export type ImageReportRow = { label: string; value: string };

export function downloadDataImage(title: string, subtitle: string, rows: ImageReportRow[], fileName: string): void {
  const width = 1080;
  const margin = 64;
  const rowHeight = 86;
  const height = Math.max(520, 250 + rows.length * rowHeight);
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تجهيز الصورة');
  ctx.fillStyle = '#f4f7f8';
  ctx.fillRect(0, 0, width, height);
  ctx.fillStyle = '#0f766e';
  ctx.fillRect(0, 0, width, 18);
  ctx.direction = 'rtl';
  ctx.textAlign = 'right';
  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 42px Arial, sans-serif';
  ctx.fillText(title, width - margin, 100);
  ctx.fillStyle = '#475569';
  ctx.font = '24px Arial, sans-serif';
  ctx.fillText(subtitle, width - margin, 145);
  let y = 205;
  rows.forEach((row, index) => {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(margin, y, width - margin * 2, rowHeight - 10);
    ctx.fillStyle = '#0f766e';
    ctx.fillRect(width - margin - 9, y, 9, rowHeight - 10);
    ctx.fillStyle = '#64748b';
    ctx.font = '20px Arial, sans-serif';
    ctx.fillText(row.label, width - margin - 28, y + 31);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 25px Arial, sans-serif';
    ctx.fillText(row.value, width - margin - 28, y + 64);
    y += rowHeight;
  });
  ctx.textAlign = 'left';
  ctx.direction = 'ltr';
  ctx.fillStyle = '#64748b';
  ctx.font = '16px Arial, sans-serif';
  ctx.fillText('Al Sondos Rugs & Carpets · SonDos ERP', margin, height - 28);
  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName.endsWith('.png') ? fileName : fileName + '.png';
    anchor.click();
    URL.revokeObjectURL(url);
  }, 'image/png');
}
