/**
 * 平台服务合作协议下载：在原始 PDF 页面图上按坐标叠加乙方信息，再拼成多页 PDF。
 * 不引入 PDF 库，也不依赖服务端字体；浏览器画布使用系统中文字体，打印件保持模板原样。
 */
export type EmployeeAgreementInput = {
  realName: string;
  idNumber: string;
  phone: string;
  address: string;
  residenceType: string;
};

const PAGE_URLS = Array.from({ length: 7 }, (_, index) => `/agreement/page-${index + 1}.jpg`);
const FONT_FAMILY = '"Songti SC", "SimSun", "Noto Serif CJK SC", "Source Han Serif SC", serif';
const TEMPLATE_HEIGHT = 1600;
const RIGHT_EDGE = 951;

const loadImage = (src: string) =>
  new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('协议模板加载失败，请刷新后重试'));
    img.src = src;
  });

const drawSingleLine = (
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  baseline: number,
  scale: number,
  maxFontSize: number,
  minFontSize: number
) => {
  if (!text) return;
  const maxWidth = RIGHT_EDGE * scale - x * scale;
  let size = maxFontSize * scale;
  ctx.font = `${size}px ${FONT_FAMILY}`;
  while (ctx.measureText(text).width > maxWidth && size > minFontSize * scale) {
    size -= 0.5 * scale;
    ctx.font = `${size}px ${FONT_FAMILY}`;
  }
  ctx.fillText(text, x * scale, baseline * scale);
};

const drawAddress = (ctx: CanvasRenderingContext2D, text: string, x: number, baseline: number, scale: number) => {
  if (!text) return;
  const maxWidth = RIGHT_EDGE * scale - x * scale;
  let size = 16 * scale;
  let lines: string[] = [];
  for (;;) {
    ctx.font = `${size}px ${FONT_FAMILY}`;
    lines = [];
    let current = '';
    for (const char of text) {
      if (current && ctx.measureText(current + char).width > maxWidth) {
        lines.push(current);
        current = char;
      } else {
        current += char;
      }
    }
    if (current) lines.push(current);
    const lineHeight = size * 1.12;
    if ((lines.length <= 2 && lines.length * lineHeight <= 42 * scale) || size <= 8 * scale) break;
    size -= 0.5 * scale;
  }
  const lineHeight = Math.min(size * 1.12, (42 * scale) / Math.max(1, lines.length));
  lines.slice(0, 4).forEach((line, index) => {
    ctx.fillText(line, x * scale, baseline * scale + index * lineHeight);
  });
};

const drawPageFields = (ctx: CanvasRenderingContext2D, input: EmployeeAgreementInput, scale: number) => {
  ctx.fillStyle = '#141414';
  ctx.textBaseline = 'alphabetic';
  drawSingleLine(ctx, input.realName.trim(), 620, 220, scale, 17, 11);
  drawSingleLine(ctx, input.idNumber.trim().toUpperCase(), 668, 266, scale, 16, 10);
  const addressText =
    input.residenceType === 'dorm' ? '公司宿舍' : input.address.trim();
  drawAddress(ctx, addressText, 684, 311, scale);
  drawSingleLine(ctx, input.phone.trim(), 668, 355, scale, 16, 10);
};

const toJpeg = (canvas: HTMLCanvasElement) =>
  new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('协议页面生成失败'))), 'image/jpeg', 0.9);
  });

const ascii = (value: string): Uint8Array<ArrayBuffer> => {
  const out = new Uint8Array(new ArrayBuffer(value.length));
  for (let index = 0; index < value.length; index += 1) out[index] = value.charCodeAt(index) & 0xff;
  return out;
};

const buildPdf = (pages: Array<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number }>) => {
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  let offset = 0;
  const push = (part: string | Uint8Array<ArrayBuffer>) => {
    const bytes = typeof part === 'string' ? ascii(part) : part;
    chunks.push(bytes);
    offset += bytes.length;
  };
  const offsets: number[] = [];
  const startObj = (id: number) => {
    offsets[id] = offset;
    push(`${id} 0 obj\n`);
  };
  const endObj = () => push('\nendobj\n');

  const pageWidth = 595.28;
  const pageHeight = 841.89;
  const totalObjects = 3 + pages.length * 3;

  push('%PDF-1.4\n');
  startObj(1);
  push('<< /Type /Catalog /Pages 2 0 R >>');
  endObj();
  startObj(2);
  push(`<< /Type /Pages /Kids [ ${pages.map((_, index) => `${3 + index * 3} 0 R`).join(' ')} ] /Count ${pages.length} >>`);
  endObj();

  pages.forEach((page, index) => {
    const pageId = 3 + index * 3;
    const contentId = pageId + 1;
    const imageId = pageId + 2;

    startObj(pageId);
    push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${pageWidth} ${pageHeight}] /Resources << /XObject << /Im0 ${imageId} 0 R >> >> /Contents ${contentId} 0 R >>`
    );
    endObj();

    const content = `q ${pageWidth} 0 0 ${pageHeight} 0 0 cm /Im0 Do Q`;
    startObj(contentId);
    push(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    endObj();

    startObj(imageId);
    push(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.length} >>\nstream\n`
    );
    push(page.bytes);
    push('\nendstream');
    endObj();
  });

  const xrefOffset = offset;
  let xref = `xref\n0 ${totalObjects}\n0000000000 65535 f \n`;
  for (let id = 1; id < totalObjects; id += 1) {
    xref += `${String(offsets[id]).padStart(10, '0')} 00000 n \n`;
  }
  push(xref);
  push(`trailer\n<< /Size ${totalObjects} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`);
  return new Blob(chunks, { type: 'application/pdf' });
};

export async function downloadEmployeeAgreement(input: EmployeeAgreementInput) {
  const images = await Promise.all(PAGE_URLS.map((url) => loadImage(url)));
  const pages: Array<{ bytes: Uint8Array<ArrayBuffer>; width: number; height: number }> = [];
  for (let index = 0; index < images.length; index += 1) {
    const image = images[index];
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('当前浏览器不支持生成协议 PDF');
    ctx.drawImage(image, 0, 0);
    if (index === 0) drawPageFields(ctx, input, image.naturalHeight / TEMPLATE_HEIGHT);
    const blob = await toJpeg(canvas);
    pages.push({ bytes: new Uint8Array(await blob.arrayBuffer()), width: canvas.width, height: canvas.height });
  }
  const pdf = buildPdf(pages);
  const url = URL.createObjectURL(pdf);
  const link = document.createElement('a');
  link.href = url;
  link.download = `平台服务合作协议_${input.realName.trim() || '合作者'}.pdf`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 10000);
}
