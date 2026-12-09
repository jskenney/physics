/**
 * Formulas, written once in a small notation and shown two ways: as MathML, so that fractions,
 * roots, powers and subscripts are set as they are in a textbook; and as plain text, for screen
 * readers, for copying and for the tests.
 *
 * The notation is words separated by spaces:
 *
 *   W = m × g = 0.42 ~kg × 9.8 ~m/s² = 4.1 ~N
 *   a = {ΣF}/{m}            a fraction
 *   μ = sqrt{μ_1 × μ_2}     a root, and subscripts
 *   KE = ½ m v^2            a power
 *   4.1 ~N , "down"         a unit (upright, after ~) and ordinary words (in quotes)
 */
type Node =
  | { t: 'n' | 'i' | 'o' | 'u' | 'w'; s: string }
  | { t: 'frac'; a: Node[]; b: Node[] }
  | { t: 'sqrt'; a: Node[] }
  | { t: 'sub' | 'sup'; base: Node; arg: Node };

const OPS = new Set(['=', '×', '−', '-', '+', '≈', '≤', '≥', ',', '(', ')', '→', '·', '/']);

function atom(s: string): Node {
  if (/^[-−]?\d/.test(s)) return { t: 'n', s };
  if (OPS.has(s)) return { t: 'o', s };
  return { t: 'i', s };
}

function word(s: string): Node {
  // A power binds last, so that v_after^2 is (v_after) squared.
  const up = s.lastIndexOf('^');
  if (up > 0) return { t: 'sup', base: word(s.slice(0, up)), arg: atom(s.slice(up + 1)) };
  const down = s.indexOf('_');
  if (down > 0) return { t: 'sub', base: atom(s.slice(0, down)), arg: atom(s.slice(down + 1)) };
  return atom(s);
}

function parse(src: string): Node[] {
  const out: Node[] = [];
  let i = 0;
  const group = (): Node[] => {
    // At an opening brace: read to the brace that closes it.
    let depth = 0;
    const from = i + 1;
    for (; i < src.length; i++) {
      if (src[i] === '{') depth++;
      else if (src[i] === '}' && --depth === 0) break;
    }
    const inner = src.slice(from, i);
    i++;
    return parse(inner);
  };
  while (i < src.length) {
    const c = src[i]!;
    if (c === ' ') i++;
    else if (c === '"') {
      const end = src.indexOf('"', i + 1);
      out.push({ t: 'w', s: src.slice(i + 1, end) });
      i = end + 1;
    } else if (c === '{') {
      const a = group();
      if (src.startsWith('/{', i)) {
        i++;
        out.push({ t: 'frac', a, b: group() });
      } else out.push(...a);
    } else if (src.startsWith('sqrt{', i)) {
      i += 4;
      out.push({ t: 'sqrt', a: group() });
    } else {
      let end = i;
      while (end < src.length && src[end] !== ' ') end++;
      const s = src.slice(i, end);
      i = end;
      out.push(s.startsWith('~') ? { t: 'u', s: s.slice(1) } : s === '½' ? { t: 'frac', a: [{ t: 'n', s: '1' }], b: [{ t: 'n', s: '2' }] } : word(s));
    }
  }
  return out;
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

function ml(nodes: Node[]): string {
  return nodes
    .map((n): string => {
      switch (n.t) {
        case 'n':
          return `<mn>${esc(n.s)}</mn>`;
        case 'i':
          return `<mi>${esc(n.s)}</mi>`;
        case 'o':
          return `<mo>${esc(n.s)}</mo>`;
        case 'u':
          return `<mspace width="0.25em"/><mtext>${esc(n.s)}</mtext>`;
        case 'w':
          return `<mspace width="0.4em"/><mtext>${esc(n.s)}</mtext><mspace width="0.4em"/>`;
        case 'frac':
          return `<mfrac><mrow>${ml(n.a)}</mrow><mrow>${ml(n.b)}</mrow></mfrac>`;
        case 'sqrt':
          return `<msqrt>${ml(n.a)}</msqrt>`;
        case 'sub':
          return `<msub>${ml([n.base])}${ml([n.arg])}</msub>`;
        default:
          return `<msup>${ml([n.base])}${ml([n.arg])}</msup>`;
      }
    })
    .join('');
}

const SUP: Record<string, string> = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴' };
const SUB: Record<string, string> = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄' };

function text(nodes: Node[]): string {
  let out = '';
  for (const n of nodes) {
    let s: string;
    if (n.t === 'frac') {
      const a = text(n.a);
      const b = text(n.b);
      s = a === '1' && b === '2' ? '½' : `${a} / ${b}`;
    } else if (n.t === 'sqrt') s = `√(${text(n.a)})`;
    else if ('s' in n) s = n.s;
    else {
      const arg = text([n.arg]);
      s = text([n.base]) + (n.t === 'sub' ? (SUB[arg] ?? `_${arg}`) : (SUP[arg] ?? `^${arg}`));
    }
    // No space after an opening bracket, or before a closing one or a comma.
    const tight = out === '' || out.endsWith('(') || s === ')' || s === ',';
    out += (tight ? '' : ' ') + s;
  }
  return out;
}

/** The inside of a `<math>` element. */
export const mathml = (src: string): string => `<mrow>${ml(parse(src))}</mrow>`;
/** The same formula as one line of ordinary text. */
export const plain = (src: string): string => text(parse(src));
