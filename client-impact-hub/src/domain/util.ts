export function uid(): string {
  const c = globalThis.crypto as Crypto & { randomUUID?: () => string };
  if (typeof c.randomUUID === "function") return c.randomUUID();
  const b = new Uint8Array(16);
  c.getRandomValues(b);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

/** Local calendar day as YYYY-MM-DD. */
export function isoDay(d: Date = new Date()): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

export const nowIso = () => new Date().toISOString();

export function dayOf(iso: string): string {
  return iso.length > 10 ? isoDay(new Date(iso)) : iso;
}

export function addDays(day: string, n: number): string {
  const [y, m, d] = day.slice(0, 10).split("-").map(Number);
  return isoDay(new Date(y, m - 1, d + n));
}

export function daysBetween(fromDay: string, toDay: string): number {
  const parse = (s: string) => {
    const [y, m, d] = dayOf(s).split("-").map(Number);
    return Date.UTC(y, m - 1, d);
  };
  return Math.round((parse(toDay) - parse(fromDay)) / 86_400_000);
}

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

/** "3 November 2026" (or "3 Nov 2026" when short). */
export function fmtDate(iso: string | undefined, short = false): string {
  if (!iso) return "";
  const [y, m, d] = dayOf(iso).split("-").map(Number);
  const month = MONTHS[m - 1] ?? "";
  return `${d} ${short ? month.slice(0, 3) : month} ${y}`;
}

/** Case, accent and whitespace insensitive key, used to avoid spelling variants. */
export function normKey(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

export const cleanText = (s: unknown): string =>
  String(s ?? "")
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .trim();

export function plural(n: number, one: string, many = one + "s"): string {
  return `${n} ${n === 1 ? one : many}`;
}

export function joinList(parts: string[]): string {
  if (parts.length <= 1) return parts.join("");
  return `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

export function uniq<T>(a: T[]): T[] {
  return [...new Set(a)];
}

const SHORT_STOP = new Set(["and", "of", "the", "for", "on", "in", "to", "a", "an", "de", "du", "des", "la", "le", "les", "et", "sur", "pour", "en", "with", "after"]);

/** Tile title of at most `max` characters, cut on a word boundary. */
export function makeShortTitle(title: string, max = 32): string {
  const t = cleanText(title).replace(/\n/g, " ");
  if (t.length <= max) return t;
  const head = t.split(/[:(]/)[0].trim();
  const base = head.length >= 8 ? head : t;
  if (base.length <= max) return base;
  const words = base.split(" ");
  let out = "";
  for (const w of words) {
    if ((out ? out.length + 1 : 0) + w.length > max) break;
    out = out ? `${out} ${w}` : w;
  }
  if (!out) return base.slice(0, max);
  const parts = out.split(" ");
  while (parts.length > 1 && SHORT_STOP.has(parts[parts.length - 1].toLowerCase())) parts.pop();
  return parts.join(" ").replace(/[,;:\-–]+$/, "").trim();
}
