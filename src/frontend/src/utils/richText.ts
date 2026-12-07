/**
 * The light formatting of a page's description (an Organization's "O nas", a
 * person's bio). The text is stored as written, so moderation and the length
 * limit see what the owner typed; it is only turned into elements on render.
 *
 *   **pogrubienie**, *kursywa* (or _kursywa_)
 *   ## Nagłówek
 *   - punkt            (also "* " and "• ")
 *   1. punkt numerowany (also "1) ")
 *   > cytat
 *
 * A blank line starts a new paragraph; a single line break is kept.
 */

export type RichInline =
  | { kind: "text"; text: string }
  | { kind: "bold"; children: RichInline[] }
  | { kind: "italic"; children: RichInline[] };

/** One line of a paragraph, a list item or a quote. */
export type RichLine = RichInline[];

export type RichBlock =
  | { kind: "paragraph"; lines: RichLine[] }
  | { kind: "heading"; line: RichLine }
  | { kind: "bullets"; items: RichLine[] }
  | { kind: "numbers"; items: RichLine[] }
  | { kind: "quote"; lines: RichLine[] };

const HEADING = /^#{1,3}\s+(.*)$/;
const BULLET = /^[-*•]\s+(.*)$/;
const NUMBER = /^\d{1,3}[.)]\s+(.*)$/;
const QUOTE = /^>\s?(.*)$/;

// Bold first, so "**" is never read as two italics; the italic markers must
// hug their text and an underscore inside a word (snake_case) stays a letter.
const INLINE = /\*\*(\S(?:[\s\S]*?\S)??)\*\*|\*([^\s*](?:[^*]*[^\s*])?)\*|(?<![\p{L}\p{N}])_([^\s_](?:[^_]*[^\s_])?)_(?![\p{L}\p{N}])/u;

export function parseInline(text: string): RichInline[] {
  const out: RichInline[] = [];
  let rest = text;
  while (rest) {
    const match = INLINE.exec(rest);
    if (!match) break;
    if (match.index > 0) out.push({ kind: "text", text: rest.slice(0, match.index) });
    if (match[1] !== undefined) {
      out.push({ kind: "bold", children: parseInline(match[1]) });
    } else {
      out.push({ kind: "italic", children: parseInline(match[2] ?? match[3]) });
    }
    rest = rest.slice(match.index + match[0].length);
  }
  if (rest) out.push({ kind: "text", text: rest });
  return out;
}

type LineKind = "blank" | "heading" | "bullet" | "number" | "quote" | "text";

function classify(line: string): { kind: LineKind; content: string } {
  const trimmed = line.trim();
  if (!trimmed) return { kind: "blank", content: "" };
  let match = HEADING.exec(trimmed);
  if (match) return { kind: "heading", content: match[1] };
  match = BULLET.exec(trimmed);
  if (match) return { kind: "bullet", content: match[1] };
  match = NUMBER.exec(trimmed);
  if (match) return { kind: "number", content: match[1] };
  match = QUOTE.exec(trimmed);
  if (match) return { kind: "quote", content: match[1] };
  return { kind: "text", content: trimmed };
}

export function parseRichText(text: string): RichBlock[] {
  const blocks: RichBlock[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const { kind, content } = classify(raw);
    const last = blocks.at(-1);
    const line = parseInline(content);
    switch (kind) {
      case "blank":
        blocks.push({ kind: "paragraph", lines: [] });
        break;
      case "heading":
        blocks.push({ kind: "heading", line });
        break;
      case "bullet":
        if (last?.kind === "bullets") last.items.push(line);
        else blocks.push({ kind: "bullets", items: [line] });
        break;
      case "number":
        if (last?.kind === "numbers") last.items.push(line);
        else blocks.push({ kind: "numbers", items: [line] });
        break;
      case "quote":
        if (last?.kind === "quote") last.lines.push(line);
        else blocks.push({ kind: "quote", lines: [line] });
        break;
      case "text":
        if (last?.kind === "paragraph") last.lines.push(line);
        else blocks.push({ kind: "paragraph", lines: [line] });
        break;
    }
  }
  return blocks.filter((block) => block.kind !== "paragraph" || block.lines.length > 0);
}

export type RichFormat = "bold" | "italic" | "heading" | "bullets" | "numbers" | "quote";

export interface TextEdit {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

const WRAP: Record<"bold" | "italic", { marker: string; placeholder: string }> = {
  bold: { marker: "**", placeholder: "pogrubiony tekst" },
  italic: { marker: "*", placeholder: "kursywa" },
};

const LINE_PREFIX = /^(#{1,3}\s+|[-*•]\s+|\d{1,3}[.)]\s+|>\s?)/;

function linePrefix(format: "heading" | "bullets" | "numbers" | "quote", index: number): string {
  switch (format) {
    case "heading":
      return "## ";
    case "bullets":
      return "- ";
    case "numbers":
      return `${index + 1}. `;
    case "quote":
      return "> ";
  }
}

function hasPrefix(format: "heading" | "bullets" | "numbers" | "quote", line: string): boolean {
  const kind = classify(line).kind;
  return (
    (format === "heading" && kind === "heading") ||
    (format === "bullets" && kind === "bullet") ||
    (format === "numbers" && kind === "number") ||
    (format === "quote" && kind === "quote")
  );
}

function wrap(value: string, start: number, end: number, format: "bold" | "italic"): TextEdit {
  const { marker, placeholder } = WRAP[format];
  const size = marker.length;
  const before = value.slice(0, start);
  const after = value.slice(end);
  // Already wrapped right around the selection: take the markers off.
  const wrapped = before.endsWith(marker) && after.startsWith(marker) && (format === "bold" || !before.endsWith("**"));
  if (wrapped && start !== end) {
    return {
      value: before.slice(0, -size) + value.slice(start, end) + after.slice(size),
      selectionStart: start - size,
      selectionEnd: end - size,
    };
  }
  const selected = value.slice(start, end);
  // Spaces picked up with a double-click stay outside the markers.
  const inner = selected.trim() || placeholder;
  const lead = selected.length - selected.trimStart().length;
  const trail = selected.trim() ? selected.length - selected.trimEnd().length : 0;
  const head = before + selected.slice(0, lead) + marker;
  return {
    value: head + inner + marker + selected.slice(selected.length - trail) + after,
    selectionStart: head.length,
    selectionEnd: head.length + inner.length,
  };
}

function prefixLines(value: string, start: number, end: number, format: "heading" | "bullets" | "numbers" | "quote"): TextEdit {
  const from = value.lastIndexOf("\n", start - 1) + 1;
  const newline = value.indexOf("\n", end > start && value[end - 1] === "\n" ? end - 1 : end);
  const to = newline === -1 ? value.length : newline;
  const lines = value.slice(from, to).split("\n");
  const filled = lines.filter((line) => line.trim());
  const remove = filled.length > 0 && filled.every((line) => hasPrefix(format, line));
  let index = 0;
  const changed = lines.map((line) => {
    if (!line.trim()) return line;
    const bare = line.trim().replace(LINE_PREFIX, "");
    return remove ? bare : linePrefix(format, index++) + bare;
  });
  const block = changed.join("\n");
  return {
    value: value.slice(0, from) + block + value.slice(to),
    selectionStart: from,
    selectionEnd: from + block.length,
  };
}

/** The text after the owner pressed a toolbar button, with the new selection:
 * bold and italic wrap the selection (or a placeholder) and unwrap it on a
 * second press; the line formats prefix every selected line and take the
 * prefix off when all of them already have it. */
export function applyRichFormat(value: string, selectionStart: number, selectionEnd: number, format: RichFormat): TextEdit {
  const start = Math.min(selectionStart, selectionEnd);
  const end = Math.max(selectionStart, selectionEnd);
  if (format === "bold" || format === "italic") return wrap(value, start, end, format);
  return prefixLines(value, start, end, format);
}
