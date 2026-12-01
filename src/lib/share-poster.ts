import { speciesNames } from '@/lib/utils';

interface PosterArticle {
  titleEn: string;
  titleZh: string;
  summaryZh: string;
  source: { name: string; nameZh: string; tier: string };
  species: string;
  qualityScore: number;
  publishedAt: string;
}

function ellipsize(context: CanvasRenderingContext2D, text: string, maxWidth: number) {
  let output = text;
  while (output.length > 1 && context.measureText(`${output}…`).width > maxWidth) {
    output = output.slice(0, -1);
  }
  return `${output.trimEnd()}…`;
}

function wrapText(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
) {
  const characters = Array.from(text.replace(/\s+/g, ' ').trim());
  const lines: string[] = [];
  let line = '';
  let truncated = false;

  for (let index = 0; index < characters.length; index += 1) {
    const character = characters[index];
    if (line && context.measureText(line + character).width > maxWidth) {
      lines.push(line.trim());
      line = character;
      if (lines.length === maxLines) {
        truncated = index < characters.length - 1;
        break;
      }
    } else {
      line += character;
    }
  }
  if (lines.length < maxLines && line) lines.push(line.trim());
  if (truncated) lines[lines.length - 1] = ellipsize(context, lines[lines.length - 1], maxWidth);
  return lines;
}

function drawLines(
  context: CanvasRenderingContext2D,
  lines: string[],
  x: number,
  y: number,
  lineHeight: number,
) {
  lines.forEach((line, index) => context.fillText(line, x, y + index * lineHeight));
  return y + lines.length * lineHeight;
}

export async function createSharePoster(article: PosterArticle, shareUrl: string) {
  if (document.fonts?.ready) await document.fonts.ready;

  const canvas = document.createElement('canvas');
  canvas.width = 1080;
  canvas.height = 1440;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('当前浏览器无法绘制海报。');

  const ink = '#14282d';
  const softInk = '#465d63';
  const muted = '#6c7d81';
  const teal = '#0e7490';
  const line = '#d6e1e2';
  const paper = '#f3f7f6';
  const contentWidth = 920;

  context.fillStyle = paper;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textBaseline = 'top';

  //  restrained editorial geometry; no external image is needed, so export never taints the canvas.
  context.strokeStyle = '#d8e7e7';
  context.lineWidth = 2;
  context.beginPath();
  context.arc(1010, 30, 250, 0, Math.PI * 2);
  context.stroke();
  context.beginPath();
  context.arc(1010, 30, 190, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = teal;
  context.beginPath();
  context.arc(82, 92, 9, 0, Math.PI * 2);
  context.fill();

  context.font = '800 38px "Outfit", "Plus Jakarta Sans", sans-serif';
  context.fillStyle = teal;
  context.fillText('Smart', 108, 68);
  const smartWidth = context.measureText('Smart').width;
  context.fillStyle = ink;
  context.fillText('Stock', 108 + smartWidth, 68);
  context.font = '400 24px "PingFang SC", "Microsoft YaHei", sans-serif';
  context.fillStyle = muted;
  context.fillText('智慧农业信息聚合', 108, 122);

  const published = article.publishedAt ? new Date(article.publishedAt) : null;
  const date = published && published.getTime() > 0
    ? published.toLocaleDateString('zh-CN', { year: 'numeric', month: '2-digit', day: '2-digit' })
    : '';
  context.textAlign = 'right';
  context.font = '500 25px "Plus Jakarta Sans", sans-serif';
  context.fillStyle = muted;
  context.fillText(date, 1000, 82);
  context.textAlign = 'left';

  const category = article.species.split(',').filter(Boolean).map((value) => speciesNames[value] || value).join(' · ') || '综合';
  context.font = '600 27px "PingFang SC", "Microsoft YaHei", sans-serif';
  context.fillStyle = teal;
  context.fillText(`精选阅读  /  ${category}`, 80, 218);

  context.fillStyle = ink;
  context.font = '700 64px "Noto Serif SC", "Songti SC", serif';
  const title = article.titleZh || article.titleEn || '智慧农业精选文章';
  let cursorY = drawLines(context, wrapText(context, title, contentWidth, 4), 80, 292, 92);

  if (article.titleZh && article.titleEn && article.titleEn !== article.titleZh) {
    cursorY += 20;
    context.fillStyle = muted;
    context.font = '400 27px "Plus Jakarta Sans", sans-serif';
    cursorY = drawLines(context, wrapText(context, article.titleEn, contentWidth, 2), 80, cursorY, 42);
  }

  const summaryY = Math.max(cursorY + 56, 720);
  context.fillStyle = teal;
  context.font = '600 26px "PingFang SC", "Microsoft YaHei", sans-serif';
  context.fillText('内容摘要', 80, summaryY);
  context.fillStyle = softInk;
  context.font = '400 34px "PingFang SC", "Microsoft YaHei", sans-serif';
  const availableLines = Math.max(2, Math.min(5, Math.floor((1130 - summaryY - 70) / 54)));
  drawLines(
    context,
    wrapText(context, article.summaryZh || article.titleZh || article.titleEn, contentWidth, availableLines),
    80,
    summaryY + 58,
    54,
  );

  context.strokeStyle = line;
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(80, 1190);
  context.lineTo(1000, 1190);
  context.stroke();

  context.fillStyle = muted;
  context.font = '400 23px "PingFang SC", "Microsoft YaHei", sans-serif';
  context.fillText('来源', 80, 1230);
  context.fillStyle = ink;
  context.font = '600 31px "PingFang SC", "Microsoft YaHei", sans-serif';
  const source = article.source.nameZh || article.source.name;
  context.fillText(ellipsize(context, `${source}  ·  ${article.source.tier}`, 650), 80, 1272);

  context.textAlign = 'right';
  context.fillStyle = teal;
  context.font = '700 68px "Outfit", "Plus Jakarta Sans", sans-serif';
  context.fillText(String(Math.round(article.qualityScore || 0)), 1000, 1218);
  context.fillStyle = muted;
  context.font = '400 22px "Plus Jakarta Sans", sans-serif';
  context.fillText('质量分 / 100', 1000, 1300);
  context.textAlign = 'left';

  context.fillStyle = muted;
  context.font = '400 22px "Plus Jakarta Sans", sans-serif';
  const displayUrl = shareUrl.replace(/^https?:\/\//, '');
  context.fillText(ellipsize(context, displayUrl, contentWidth).replace(/…$/, displayUrl.length > 75 ? '…' : ''), 80, 1360);

  return canvas;
}
