import { STAFF_SPACE } from '../translator/layout';

/**
 * Staff-aligned vector outlines (SMuFL, 250 units per staff space, origin on the
 * glyph's staff position, +y down). Drawn as filled paths so macOS, Linux,
 * Windows, and PDF export share the same shapes.
 *
 * Outlines are from the Bravura music font, SIL Open Font License 1.1.
 * See licenses/Bravura-OFL.txt.
 */

const UNITS = 250;

const SHARP =
  'M237-118c7-3 12-11 12-17v-71c0-5-3-8-7-8-2 0-3 0-5 1 0 0-20 8-25 9-7 0-14-5-14-13v-122c0-6-6-11-14-11-10 0-16 5-16 11v130c-1 10-4 23-13 29-12 7-46 21-63 25-9 0-12-12-12-20v-120c0-6-7-11-14-11-10 0-16 5-16 11v135c0 14-6 24-12 27s-26 11-26 11c-7 2-12 10-12 16v71c0 6 3 9 8 9 1 0 3-1 4-1 0 0 15-6 22-10 1 0 2-1 3-1 7 0 13 10 13 18v99c0 11-5 20-11 23-6 2-27 11-27 11-7 2-12 10-12 16v71c0 6 3 9 8 9 1 0 3-1 4-1 0 0 14-6 23-9 1-1 2-1 3-1 7 0 12 11 12 16v123c0 6 6 11 13 11 10 0 17-5 17-11v-139c0-13 5-20 10-22l61-25c1 0 3-1 4-1 8 0 13 12 13 18v125c0 6 6 11 13 11 11 0 17-5 17-11v-142c0-8 4-20 11-23s28-11 28-11c7-3 12-11 12-17v-71c0-5-3-8-7-8-2 0-3 0-5 1l-26 10c-6 0-13-6-13-18v-93c0-7 5-26 13-29zm-69 163c-6 20-53 40-76 40-6 0-11-2-12-5-2-4-3-26-3-50 0-31 1-66 3-74 2-17 48-38 73-38 7 0 13 2 15 6 2 5 4 30 4 57s-2 55-4 64z';
const FLAT =
  'M12 170c3 4 6 5 9 5s6-2 6-2c30-17 54-44 79-61 89-62 120-123 120-169 0-57-44-93-90-96-7 0-14 1-21 3-11 3-23 7-34 14-6 5-17 14-22 14-2 0-3 0-5-1-7-3-11-10-11-17 1-22 7-262 7-282 0-11-9-17-19-17-14 0-30 10-31 28 0 0 4 571 12 581zm35-89c0 0-3-60-3-100 0-16 1-28 2-32 4-12 30-34 44-42 9-5 18-7 26-7 10 0 19 4 25 11 10 11 16 28 16 47 0 18-5 39-17 60-13 24-42 56-72 75-4 2-7 3-10 3-9 0-11-10-11-15z';
const NATURAL =
  'M141-181c-2 0-3 1-4 1 0 0-64 23-90 23-6 0-10-1-10-5v-167c0-7-6-12-12-12h-13c-7 0-12 5-12 12v515c0 6 3 9 8 9 1 0 3-1 4-1 0 0 2 0 3-1 14-6 70-30 99-30 10 0 17 3 17 11v149c0 7 5 12 12 12h13c6 0 12-5 12-12v-502c0-5-4-8-8-8-1 0-3 0-4 1zm-104 142c0-14 61-40 85-40 6 0 9 1 9 5v103c0 18-57 41-82 41-7 0-12-2-12-6z';
const DOUBLE_SHARP =
  'M190 32c-11-6-47-26-47-33 0-14 33-29 47-34 4 0 8 1 12 1 16 0 31-4 38-10 5-5 7-20 7-36 0-17-3-35-7-40s-20-7-37-7c-18 0-36 2-41 7-4 3-5 21-5 39-5 11-21 47-33 47-14 0-30-33-34-47 0-17-3-35-8-39-4-5-20-7-36-7-17 0-35 2-41 7-3 2-5 19-5 37s2 36 5 39c7 6 25 10 42 10 4 0 7-1 10-1 11 6 47 26 47 33 0 13-32 29-46 34h-10c-18 0-37 2-43 7-3 3-5 20-5 38s2 36 5 38c7 6 23 10 40 10 15 0 31-3 37-10 6-5 8-22 8-38 0-1 1-3 2-4 6-14 18-42 31-42s30 32 34 46c0 18 1 35 5 38 7 6 23 10 40 10 16 0 31-3 38-10 5-5 7-20 7-36 0-17-3-35-7-40-5-5-23-7-40-7z';
const DOUBLE_FLAT =
  'M314-151c-5 0-9 0-14 1-12 3-23 9-33 15-7 4-15 13-24 13-2 0-4 0-5-1-7-2-10-9-10-17 0-21 6-262 6-281 0-11-9-16-19-16-13 0-29 9-31 26 0 0 1 137 3 276-15-10-32-16-51-16h-6c-5 0-10 0-14 1-12 3-23 9-33 15-8 4-15 13-24 13-2 0-3 0-5-1-7-2-11-9-11-17 0-21 7-262 7-281 0-11-9-16-19-16-14 0-30 9-31 26 0 0 5 572 12 581 3 4 6 5 9 5s6-2 6-2c31-16 56-44 79-61 37-26 65-53 84-77 2 75 4 132 7 135 3 4 6 5 8 5 3 0 6-2 6-2 31-16 55-44 78-60 90-63 122-124 122-170 0-56-44-93-91-94zm-173 169c-13 24-42 55-74 75-3 2-7 3-9 3-8 0-11-10-11-16 0 0-3-59-3-98 0-16 1-28 2-32 4-13 31-35 45-43 9-5 18-7 26-7 10 0 18 3 24 10 10 12 16 29 16 49 0 18-5 39-16 59zm183 0c-12 24-41 55-73 75-4 2-7 3-9 3-8 0-11-10-11-16 0 0-3-69-3-107 0-11 0-20 1-23 4-13 31-35 46-43 9-5 18-7 26-7 10 0 18 3 24 10 9 12 15 29 15 49 0 18-5 38-16 59z';

const REST_WHOLE = 'M282 109v-92c0-15-12-26-26-26h-230c-15 0-26 11-26 26v92c0 14 11 26 26 26h230c14 0 26-12 26-26z';
const REST_HALF = 'M282-24v-92c0-15-12-26-26-26h-230c-15 0-26 11-26 26v92c0 14 11 26 26 26h230c14 0 26-12 26-26z';
const REST_QUARTER =
  'M78 38c16 20 30 39 43 60 2 4 6 12 6 14 0 1 0 3-1 4-2 4-6 5-11 5-4 0-12-2-16-3-5 0-11-3-16-3-43 0-82 43-82 96 0 50 43 99 116 155 8 6 18 9 26 9 7 0 14-2 15-6 1-3 2-5 2-7 0-9-8-17-16-24-13 0-24-27-26-36-3-8-4-17-4-26 0-31 15-66 47-72 5-1 10-1 16-1 29 0 62 11 78 17 1 0 2 1 3 1 3 1 5 1 7 1 3 0 5-1 5-4 0-12-26-45-37-57-38-46-69-83-69-139 0-4 1-9 1-13 4-58 40-106 66-147 3-5 4-10 4-15 0-10-4-19-4-19s-148-176-165-193c-5-5-12-8-18-8-10 0-20 7-20 21 0 5 1 10 4 16 4 11 61 62 61 134 0 37-15 80-60 127-10 10-14 21-14 29 0 14 10 24 10 24z';
const REST_EIGHTH =
  'M134-107c0-37-30-67-67-67s-67 30-67 67c0 21 12 39 27 51 9 6 18 11 28 13 8 2 17 4 26 4 14 0 28-3 39-7 14-4 23-8 36-15 2-1 4-1 5-1 4 0 5 4 5 9 0 3 0 7-1 11-3 15-75 214-93 280 0 12 23 13 29 13 11 0 25-2 35-10 3-2 101-353 101-353 4-18 9-34 10-39 0-10-10-15-12-16-2 0-5 0-11 4-7 6-57 66-90 66z';
const REST_SIXTEENTH =
  'M208-111c0-38-30-68-68-68-37 0-68 30-68 68 0 20 12 39 28 51 8 6 18 11 28 14 7 2 15 3 24 3 14 0 30-3 42-7 14-4 23-8 36-15 3-1 5-2 7-2 3 0 5 2 5 7 0 3-1 8-3 15-2 8-46 146-55 165-8 19-35 31-49 31 1-4 1-7 1-10 0-38-31-68-68-68-38 0-68 30-68 68 0 20 12 39 28 51 8 6 17 11 27 14 8 2 16 3 25 3 14 0 30-3 42-7 14-4 20-7 33-14 2 0 4 2 4 5 0 1-1 2-1 3l-95 283c0 1-1 2-1 3 0 8 9 18 31 18 29 0 34-12 38-23l116-381c26-85 45-152 45-152s25-88 27-101c0-2 1-3 1-4 0-6-8-10-10-11-5 0-8 2-11 4-7 6-57 66-91 67z';
const REST_THIRTY_SECOND =
  'M353-419c-5 0-8 2-11 4-7 5-57 66-91 66v-9c0-38-30-68-68-68-37 0-68 30-68 68 0 20 12 38 28 50 8 7 18 11 28 14 8 2 16 4 26 4 14 0 29-3 41-7 14-5 22-8 35-15 1-1 3-1 4-1 7 0 11 10 11 16 0 1-1 3-1 4l-39 160c-5 16-38 36-54 36 1-3 1-6 1-9 0-38-31-68-68-68-38 0-68 30-68 68 0 20 12 38 28 50 8 7 17 11 27 14 8 2 17 4 27 4 14 0 29-3 40-7 14-5 22-8 35-15 1-1 2-1 3-1 5 0 7 8 7 13l-40 164c-5 21-36 34-51 35 1-4 1-7 1-10 0-38-30-68-68-68-37 0-68 30-68 68 0 20 12 39 28 51 8 6 18 11 28 14 7 2 15 3 24 3 14 0 30-3 42-7 14-4 23-8 36-15 1-1 2-1 3-1 3 0 6 3 6 6 0 4-69 279-71 286-1 2-1 4-1 6 0 8 6 16 27 16 32 0 35-10 39-21 3-12 175-782 175-782s24-89 26-101c0-2 1-3 1-4 0-9-8-11-10-11z';

const F_CLEF =
  'M252 -262C78 -262 0 -135 0 -39C0 41 42 110 123 110C186 110 229 66 229 4C229 -60 182 -100 133 -100C106 -100 96 -93 83 -93C70 -93 67 -101 67 -111C67 -151 127 -224 229 -224C335 -224 381 -120 381 37C381 140 359 260 297 356C237 449 134 534 10 605C1 610 -5 615 -5 623C-5 629 -1 635 8 635C13 635 19 633 25 630C158 565 286 489 392 375C479 281 531 159 531 28C531 -146 425 -262 252 -262ZM629 -180C598 -180 574 -156 574 -125C574 -94 598 -70 629 -70C660 -70 684 -94 684 -125C684 -156 660 -180 629 -180ZM630 71C599 71 576 94 576 125C576 156 599 179 630 179C661 179 684 156 684 125C684 94 661 71 630 71Z';

const G_CLEF =
  'M376-415c-2-12 0-13 6-19 16-15 37-36 56-57 84-92 134-211 134-324 0-87-24-173-65-233-15-22-41-50-52-50-14 0-45 26-65 48-74 82-98 207-98 311 0 58 7 123 14 164 2 12 3 14-9 24-64 53-133 114-185 178-69 86-112 179-112 286 0 174 119 339 364 339 23 0 49-2 69-6 11-2 13-3 15 9 12 67 27 154 27 201 0 148-100 166-159 166-54 0-80-16-80-29 0-7 9-10 32-17 31-9 67-36 67-94 0-55-35-102-96-102-67 0-107 53-107 115 0 65 39 163 190 163 67 0 197-30 197-200 0-57-18-152-29-214-2-12-1-11 13-17 101-40 168-125 168-238 0-128-94-241-241-241-26 0-26 0-29-18zm94-528c33 0 60 27 60 82 0 69-33 133-111 211-16 16-40 39-63 59-7 6-11 5-13-8-4-26-6-60-6-92 0-156 72-252 133-252zm-109 681c3 19 3 18-15 24-88 30-145 109-145 194 0 90 47 154 115 177 8 3 20 6 27 6 8 0 12-5 12-11 0-7-8-10-15-13-42-18-72-61-72-107 0-57 39-100 100-117 16-4 18-3 20 8l50 298c2 11 1 11-14 14-16 3-36 5-56 5-175 0-288-97-288-236 0-59 10-138 93-232 60-67 106-104 153-142 10-8 12-7 14 4zm69 159c-2-12-1-15 11-14 81 7 148 75 148 163 0 63-38 114-94 142-12 6-14 6-16-6z';

const ACCIDENTAL_WIDTH: Record<string, number> = {
  sharp: 249,
  flat: 226,
  natural: 168,
  'double-sharp': 247,
  'double-flat': 411,
};

const ACCIDENTAL_PATH: Record<string, string> = {
  sharp: SHARP,
  flat: FLAT,
  natural: NATURAL,
  'double-sharp': DOUBLE_SHARP,
  'double-flat': DOUBLE_FLAT,
};

function staffScale(): number {
  return STAFF_SPACE / UNITS;
}

/** `x` is the accidental center; the outline origin sits on its left edge. */
export function AccidentalGlyph({ kind, x, y }: { kind: string; x: number; y: number }) {
  const path = ACCIDENTAL_PATH[kind];
  const width = ACCIDENTAL_WIDTH[kind] ?? 0;
  if (!path) return null;
  const scale = staffScale();
  return (
    <g
      className="score-accidental"
      data-testid={`accidental-${kind}`}
      transform={`translate(${x - (width * scale) / 2} ${y}) scale(${scale})`}
    >
      <path d={path} />
    </g>
  );
}

function restPath(type: string): { d: string; width: number; originY: 'hang' | 'sit' | 'mid' } {
  if (type === 'whole') return { d: REST_WHOLE, width: 282, originY: 'hang' };
  if (type === 'half') return { d: REST_HALF, width: 282, originY: 'sit' };
  if (type === 'eighth') return { d: REST_EIGHTH, width: 247, originY: 'mid' };
  if (type === '16th') return { d: REST_SIXTEENTH, width: 320, originY: 'mid' };
  if (type === '32nd' || type === '64th') return { d: REST_THIRTY_SECOND, width: 363, originY: 'mid' };
  return { d: REST_QUARTER, width: 269, originY: 'mid' };
}

export function RestGlyph({ x, staffTop, type }: { x: number; staffTop: number; type: string }) {
  const glyph = restPath(type);
  const scale = staffScale();
  const y =
    glyph.originY === 'hang'
      ? staffTop + STAFF_SPACE
      : glyph.originY === 'sit'
        ? staffTop + STAFF_SPACE * 2
        : staffTop + STAFF_SPACE * 2;
  return (
    <g
      className="score-rest-glyph"
      data-testid={`rest-${type === '64th' ? '32nd' : type}`}
      transform={`translate(${x - (glyph.width * scale) / 2} ${y}) scale(${scale})`}
    >
      <path d={glyph.d} />
    </g>
  );
}

/**
 * Treble clef whose G-spiral sits on the second line from the bottom.
 * The outline origin is G4. Height runs from ~1.4 staff spaces above the top
 * line to ~1.6 staff spaces below the G line.
 */
export function TrebleClefGlyph({ x, staffTop }: { x: number; staffTop: number }) {
  const gY = staffTop + STAFF_SPACE * 3;
  const scale = staffScale();
  return (
    <g className="score-clef" data-testid="treble-clef" transform={`translate(${x} ${gY}) scale(${scale})`}>
      <path className="score-clef-path" d={G_CLEF} />
    </g>
  );
}

/**
 * Bass clef whose origin sits on F3, the second line from the top.
 * The two dots straddle that line.
 */
export function BassClefGlyph({ x, staffTop }: { x: number; staffTop: number }) {
  const fY = staffTop + STAFF_SPACE;
  const scale = staffScale();
  return (
    <g className="score-clef" data-testid="bass-clef" transform={`translate(${x} ${fY}) scale(${scale})`}>
      <path className="score-clef-path" d={F_CLEF} />
    </g>
  );
}

export const CLEF_WIDTH = (671 * STAFF_SPACE) / UNITS;
export const BASS_CLEF_WIDTH = (684 * STAFF_SPACE) / UNITS;
