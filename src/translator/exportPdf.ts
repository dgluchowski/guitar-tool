import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ScoreView from '../components/ScoreView';
import { layoutScore } from './layout';
import type { ScoreViewMode } from './layout';
import type { Score } from './types';

export const PDF_PAGE_WIDTH = 816;
export const PDF_PAGE_HEIGHT = 1056;
export const PDF_MARGIN_X = 48;
export const PDF_SCORE_WIDTH = PDF_PAGE_WIDTH - PDF_MARGIN_X * 2;
const FIRST_HEADER = 86;
const NEXT_HEADER = 42;
const FOOTER = 32;
const PAGE_WIDTH_PT = 612;
const PAGE_HEIGHT_PT = 792;

const PRINT_STYLE = `
  .score-svg, svg { color: #111111; background: #ffffff; }
  .score-staff-line, .score-tab-line, .score-ledger, .score-bar, .score-stem,
  .score-flag, .score-dead-mark line, .score-slur, .score-rest-stroke,
  .score-slide, .score-bend, .score-vibrato, .score-ghost-paren, .score-span-dash {
    stroke: #111111; fill: none;
  }
  .score-slide, .score-bend, .score-vibrato, .score-ghost-paren { stroke-width: 1.45; stroke-linecap: round; stroke-linejoin: round; }
  .score-span-dash { stroke-dasharray: 3.5 3; stroke-width: 1.2; }
  .score-staff-line, .score-tab-line { stroke-width: 1; }
  .score-ledger { stroke-width: 1.1; }
  .score-bar { stroke-width: 1.3; }
  .score-stem { stroke-width: 1.2; }
  .score-beam { stroke: #111111; stroke-width: 3.1; }
  .score-notehead, .score-dot, .score-rest, .score-clef circle, .score-clef-dot,
  .score-clef path, .score-clef-path,
  .score-accidental path, .score-rest-glyph, .score-rest-glyph path, .score-rest-glyph circle {
    fill: #111111; stroke: none;
  }
  .score-notehead.is-open, .score-notehead.is-harmonic.is-open, .score-fret-bg, .score-tab-half { fill: #ffffff; }
  .score-tab-half { stroke: #111111; stroke-width: 1.2; }
  .score-notehead.is-harmonic { fill: #111111; stroke: #111111; }
  .score-flag, .score-rest-stroke { stroke-width: 1.3; stroke-linecap: round; stroke-linejoin: round; }
  .score-fret, .score-tab-label, .score-measure-number, .score-time text, .score-8vb,
  .score-tech-label, .score-th-label, .score-mark-label, .score-span-label, .score-bend-label, text {
    fill: #111111;
  }
  .score-fret { font-family: ui-monospace, Menlo, Consolas, monospace; font-size: 10px; font-weight: 700; }
  .score-fret.is-bad { fill: #9f1239; }
  .score-tab-label, .score-measure-number { font-size: 10px; fill: #333333; }
  .score-time text { font-size: 13px; font-weight: 700; }
  .score-8vb, .score-tech-label, .score-th-label, .score-mark-label, .score-span-label { font-size: 9px; font-weight: 700; }
  .score-tech-label { paint-order: stroke fill; stroke: #ffffff; stroke-width: 3px; stroke-linejoin: round; }
  .score-bend-label { font-size: 8px; font-weight: 700; }
  .score-measure-number, .score-tab-label, .score-time text, .score-8vb, text {
    font-family: ui-sans-serif, system-ui, sans-serif;
  }
`;

export interface PrintPage {
  svg: string;
  width: number;
  height: number;
  systemIndexes: number[];
}

export interface RgbPage {
  width: number;
  height: number;
  rgb: Uint8Array;
}

export interface SystemSlice {
  indexes: number[];
  y: number;
  height: number;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** Safe download name ending in `.pdf`. */
export function pdfFilename(title: string): string {
  const base = (title || 'score')
    .replace(/[<>:"/\\|?*]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 80);
  return `${base || 'score'}.pdf`;
}

function tuningLine(tuning: string[]): string {
  return tuning
    .map((note) => note.replace(/-?\d+$/, ''))
    .reverse()
    .join(' ');
}

function scoreMeta(score: Score, tuning: string[], mode: ScoreViewMode): string {
  const view = mode === 'both' ? 'Notation + tab' : mode === 'notation' ? 'Notation' : 'Tab';
  const parts = [
    score.composer,
    `Tuning ${tuningLine(tuning)}`,
    score.tempo ? `${Math.round(score.tempo)} bpm` : '',
    `${score.beats}/${score.beatType}`,
    view,
  ].filter(Boolean);
  return parts.join('  ·  ');
}

/** Pack whole systems onto pages so a staff is never sliced across a page break. */
export function paginateSystems(
  systems: { y: number; height: number }[],
  firstAvail: number,
  nextAvail: number,
): SystemSlice[] {
  const pages: SystemSlice[] = [];
  let index = 0;
  while (index < systems.length) {
    const avail = pages.length === 0 ? firstAvail : nextAvail;
    const startY = systems[index].y;
    const indexes = [index];
    let end = index + 1;
    while (end < systems.length) {
      const bottom = systems[end].y + systems[end].height;
      if (bottom - startY > avail) break;
      indexes.push(end);
      end += 1;
    }
    const last = systems[indexes[indexes.length - 1]];
    pages.push({ indexes, y: startY, height: last.y + last.height - startY });
    index = end;
  }
  return pages;
}

function innerScoreMarkup(markup: string): string {
  return markup.replace(/^<svg\b[^>]*>/, '').replace(/<\/svg>\s*$/, '');
}

/** Self-contained white-background SVG pages for the selected score view. */
export function buildScorePrintPages(
  score: Score,
  tuning: string[],
  mode: ScoreViewMode = 'both',
  clef: 'treble' | 'bass' = 'treble',
): PrintPage[] {
  const layout = layoutScore(score, PDF_SCORE_WIDTH, tuning.length, mode, clef);
  const markup = renderToStaticMarkup(
    createElement(ScoreView, { score, tuning, width: PDF_SCORE_WIDTH, mode, clef }),
  );
  const inner = innerScoreMarkup(markup);
  const firstAvail = PDF_PAGE_HEIGHT - FIRST_HEADER - FOOTER;
  const nextAvail = PDF_PAGE_HEIGHT - NEXT_HEADER - FOOTER;
  const slices = paginateSystems(layout.systems, firstAvail, nextAvail);
  const title = score.title || 'Untitled score';
  const meta = scoreMeta(score, tuning, mode);

  return slices.map((slice, pageIndex) => {
    const header = pageIndex === 0 ? FIRST_HEADER : NEXT_HEADER;
    const titleBlock =
      pageIndex === 0
        ? `<text x="${PDF_PAGE_WIDTH / 2}" y="36" text-anchor="middle" font-size="20" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#111111">${escapeXml(title)}</text>
  <text x="${PDF_PAGE_WIDTH / 2}" y="58" text-anchor="middle" font-size="11" font-family="ui-sans-serif, system-ui, sans-serif" fill="#333333">${escapeXml(meta)}</text>`
        : `<text x="${PDF_MARGIN_X}" y="28" font-size="12" font-weight="700" font-family="ui-sans-serif, system-ui, sans-serif" fill="#111111">${escapeXml(title)}</text>
  <text x="${PDF_PAGE_WIDTH - PDF_MARGIN_X}" y="28" text-anchor="end" font-size="11" font-family="ui-sans-serif, system-ui, sans-serif" fill="#333333">${pageIndex + 1} / ${slices.length}</text>`;
    const svg = `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${PDF_PAGE_WIDTH}" height="${PDF_PAGE_HEIGHT}" viewBox="0 0 ${PDF_PAGE_WIDTH} ${PDF_PAGE_HEIGHT}">
  <rect width="${PDF_PAGE_WIDTH}" height="${PDF_PAGE_HEIGHT}" fill="#ffffff"/>
  <style>${PRINT_STYLE}</style>
  ${titleBlock}
  <svg x="${PDF_MARGIN_X}" y="${header}" width="${PDF_SCORE_WIDTH}" height="${slice.height}" viewBox="0 ${slice.y} ${layout.width} ${slice.height}" overflow="hidden">
    ${inner}
  </svg>
  <text x="${PDF_PAGE_WIDTH / 2}" y="${PDF_PAGE_HEIGHT - 14}" text-anchor="middle" font-size="10" font-family="ui-sans-serif, system-ui, sans-serif" fill="#555555">${pageIndex + 1}</text>
</svg>`;
    return { svg, width: PDF_PAGE_WIDTH, height: PDF_PAGE_HEIGHT, systemIndexes: slice.indexes };
  });
}

async function deflate(data: Uint8Array): Promise<Uint8Array> {
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new CompressionStream('deflate'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function pdfEscape(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
}

/** Encode RGB page images as a multi-page PDF. */
export async function encodePdfFromRgbPages(pages: RgbPage[], title = 'Score'): Promise<Uint8Array> {
  if (!pages.length) throw new Error('PDF needs at least one page');
  const encoder = new TextEncoder();
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [0];
  let offset = 0;
  const push = (part: string | Uint8Array) => {
    const bytes = typeof part === 'string' ? encoder.encode(part) : part;
    chunks.push(bytes);
    offset += bytes.length;
  };
  const addObject = (body: string | Uint8Array) => {
    offsets.push(offset);
    push(`${offsets.length - 1} 0 obj\n`);
    push(body);
    push('\nendobj\n');
  };

  push('%PDF-1.4\n');
  addObject('<< /Type /Catalog /Pages 2 0 R >>');

  const pageIds: number[] = [];
  const imageIds: number[] = [];
  const contentIds: number[] = [];
  let nextId = 3;
  for (let i = 0; i < pages.length; i++) {
    pageIds.push(nextId++);
    contentIds.push(nextId++);
    imageIds.push(nextId++);
  }
  const infoId = nextId;

  addObject(
    `<< /Type /Pages /Count ${pages.length} /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] >>`,
  );

  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    addObject(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH_PT} ${PAGE_HEIGHT_PT}] /Contents ${contentIds[i]} 0 R /Resources << /XObject << /Im${i} ${imageIds[i]} 0 R >> >> >>`,
    );
    const content = `q ${PAGE_WIDTH_PT} 0 0 ${PAGE_HEIGHT_PT} 0 0 cm /Im${i} Do Q`;
    addObject(`<< /Length ${content.length} >>\nstream\n${content}\nendstream`);
    const compressed = await deflate(page.rgb);
    const header = encoder.encode(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /FlateDecode /Length ${compressed.length} >>\nstream\n`,
    );
    const footer = encoder.encode('\nendstream');
    const body = new Uint8Array(header.length + compressed.length + footer.length);
    body.set(header, 0);
    body.set(compressed, header.length);
    body.set(footer, header.length + compressed.length);
    addObject(body);
  }

  addObject(`<< /Title (${pdfEscape(title)}) /Producer (Guitar Tool) >>`);

  const xref = offset;
  push(`xref\n0 ${infoId + 1}\n`);
  push('0000000000 65535 f \n');
  for (let i = 1; i <= infoId; i++) {
    push(`${String(offsets[i]).padStart(10, '0')} 00000 n \n`);
  }
  push(`trailer\n<< /Size ${infoId + 1} /Root 1 0 R /Info ${infoId} 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(offset);
  let cursor = 0;
  for (const chunk of chunks) {
    out.set(chunk, cursor);
    cursor += chunk.length;
  }
  return out;
}

function loadSvgImage(svg: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('Could not rasterize the score for PDF export'));
    };
    image.src = url;
  });
}

async function rasterizePage(page: PrintPage, scale = 3): Promise<RgbPage> {
  const image = await loadSvgImage(page.svg);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(page.width * scale);
  canvas.height = Math.round(page.height * scale);
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Canvas is unavailable for PDF export');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
  const rgb = new Uint8Array(canvas.width * canvas.height * 3);
  for (let i = 0, j = 0; i < pixels.length; i += 4, j += 3) {
    rgb[j] = pixels[i];
    rgb[j + 1] = pixels[i + 1];
    rgb[j + 2] = pixels[i + 2];
  }
  return { width: canvas.width, height: canvas.height, rgb };
}

/** Build a downloadable black-on-white PDF of the current score view. */
export async function buildScorePdf(
  score: Score,
  tuning: string[],
  mode: ScoreViewMode = 'both',
  clef: 'treble' | 'bass' = 'treble',
): Promise<Blob> {
  const pages = buildScorePrintPages(score, tuning, mode, clef);
  const rasters: RgbPage[] = [];
  for (const page of pages) rasters.push(await rasterizePage(page));
  const bytes = await encodePdfFromRgbPages(rasters, score.title || 'Score');
  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  return new Blob([copy], { type: 'application/pdf' });
}

export function downloadBlob(filename: string, blob: Blob): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  URL.revokeObjectURL(url);
}

export async function downloadScorePdf(
  score: Score,
  tuning: string[],
  mode: ScoreViewMode = 'both',
  clef: 'treble' | 'bass' = 'treble',
): Promise<void> {
  const blob = await buildScorePdf(score, tuning, mode, clef);
  downloadBlob(pdfFilename(score.title), blob);
}
