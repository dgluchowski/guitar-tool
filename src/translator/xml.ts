/** Minimal XML tree used by the MusicXML reader. Works without DOMParser. */

export interface XmlNode {
  tag: string;
  attrs: Record<string, string>;
  children: XmlNode[];
  text: string;
}

const ENTITY: Record<string, string> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
};

function decodeEntities(value: string): string {
  return value.replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z]+);/g, (whole, body: string) => {
    if (body[0] === '#') {
      const hex = body[1] === 'x' || body[1] === 'X';
      const code = Number.parseInt(hex ? body.slice(2) : body.slice(1), hex ? 16 : 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : whole;
    }
    return ENTITY[body] ?? whole;
  });
}

function localName(name: string): string {
  const colon = name.indexOf(':');
  return colon >= 0 ? name.slice(colon + 1) : name;
}

function skipMisc(source: string, index: number): number {
  let i = index;
  while (i < source.length) {
    if (source.startsWith('<!--', i)) {
      const end = source.indexOf('-->', i + 4);
      if (end < 0) throw new Error('Unclosed XML comment.');
      i = end + 3;
      continue;
    }
    if (source.startsWith('<![CDATA[', i)) break;
    if (source.startsWith('<?', i)) {
      const end = source.indexOf('?>', i + 2);
      if (end < 0) throw new Error('Unclosed XML declaration.');
      i = end + 2;
      continue;
    }
    if (source.startsWith('<!', i)) {
      const end = source.indexOf('>', i + 2);
      if (end < 0) throw new Error('Unclosed XML declaration.');
      i = end + 1;
      continue;
    }
    if (source[i] === ' ' || source[i] === '\n' || source[i] === '\r' || source[i] === '\t') {
      i += 1;
      continue;
    }
    break;
  }
  return i;
}

function parseAttrs(raw: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const re = /([^\s=]+)\s*=\s*("([^"]*)"|'([^']*)')/g;
  let match: RegExpExecArray | null;
  while ((match = re.exec(raw))) {
    attrs[localName(match[1])] = decodeEntities(match[3] ?? match[4] ?? '');
  }
  return attrs;
}

function parseElement(source: string, start: number): { node: XmlNode; next: number } {
  if (source[start] !== '<') throw new Error('Expected an XML tag.');
  const close = source.indexOf('>', start + 1);
  if (close < 0) throw new Error('Unclosed XML tag.');
  const raw = source.slice(start + 1, close).trim();
  if (!raw || raw.startsWith('/')) throw new Error('Unexpected XML close tag.');
  const selfClosing = raw.endsWith('/');
  const body = selfClosing ? raw.slice(0, -1).trim() : raw;
  const space = body.search(/\s/);
  const tag = localName(space < 0 ? body : body.slice(0, space));
  const attrs = space < 0 ? {} : parseAttrs(body.slice(space + 1));
  const node: XmlNode = { tag, attrs, children: [], text: '' };
  if (selfClosing) return { node, next: close + 1 };

  let i = close + 1;
  let text = '';
  while (i < source.length) {
    if (source.startsWith('<![CDATA[', i)) {
      const end = source.indexOf(']]>', i + 9);
      if (end < 0) throw new Error('Unclosed CDATA.');
      text += source.slice(i + 9, end);
      i = end + 3;
      continue;
    }
    if (source.startsWith('<!--', i) || source.startsWith('<?', i)) {
      i = skipMisc(source, i);
      continue;
    }
    if (source.startsWith('</', i)) {
      const end = source.indexOf('>', i + 2);
      if (end < 0) throw new Error('Unclosed XML close tag.');
      const closing = localName(source.slice(i + 2, end).trim());
      if (closing !== tag) throw new Error(`Mismatched XML tag </${closing}>.`);
      node.text = decodeEntities(text).trim();
      return { node, next: end + 1 };
    }
    if (source[i] === '<') {
      const child = parseElement(source, i);
      node.children.push(child.node);
      i = child.next;
      continue;
    }
    text += source[i];
    i += 1;
  }
  throw new Error(`Unclosed XML tag <${tag}>.`);
}

/** Parse a complete XML document and return the root element. */
export function parseXml(source: string): XmlNode {
  const trimmed = source.replace(/^\uFEFF/, '');
  const start = skipMisc(trimmed, 0);
  if (start >= trimmed.length || trimmed[start] !== '<') {
    throw new Error('The file is not XML.');
  }
  return parseElement(trimmed, start).node;
}

export function child(node: XmlNode | null | undefined, tag: string): XmlNode | undefined {
  return node?.children.find((item) => item.tag === tag);
}

export function children(node: XmlNode | null | undefined, tag: string): XmlNode[] {
  return node?.children.filter((item) => item.tag === tag) ?? [];
}

export function textOf(node: XmlNode | null | undefined, tag?: string): string {
  if (!node) return '';
  if (!tag) return node.text;
  return child(node, tag)?.text ?? '';
}

export function findAll(node: XmlNode, tag: string): XmlNode[] {
  const found: XmlNode[] = [];
  const walk = (current: XmlNode) => {
    if (current.tag === tag) found.push(current);
    for (const item of current.children) walk(item);
  };
  walk(node);
  return found;
}
