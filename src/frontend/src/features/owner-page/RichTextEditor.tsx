import { useLayoutEffect, useRef, useState, type KeyboardEvent } from "react";
import { RichText } from "../../components/shared/RichText";
import { applyRichFormat, type RichFormat, type TextEdit } from "../../utils/richText";

const FOCUS_RING = "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

const TOOLS: { format: RichFormat; label: string; glyph: string; glyphClass?: string; shortcut?: string }[] = [
  { format: "bold", label: "Pogrubienie", glyph: "B", glyphClass: "font-black", shortcut: "Ctrl+B" },
  { format: "italic", label: "Kursywa", glyph: "I", glyphClass: "font-serif italic", shortcut: "Ctrl+I" },
  { format: "heading", label: "Nagłówek", glyph: "H", glyphClass: "font-serif font-black" },
  { format: "bullets", label: "Lista punktowana", glyph: "•≡" },
  { format: "numbers", label: "Lista numerowana", glyph: "1." },
  { format: "quote", label: "Cytat", glyph: "❝" },
];

interface RichTextEditorProps {
  id: string;
  value: string;
  maxLength: number;
  disabled: boolean;
  describedBy?: string;
  onChange: (value: string) => void;
}

/** The description field: a textarea with a formatting toolbar (bold,
 * italic, heading, lists, quote; Ctrl+B / Ctrl+I) that writes the light
 * markup of `utils/richText.ts`, and "Podgląd" showing how the page will
 * render it. A change that would pass `maxLength` is not applied. */
export function RichTextEditor({ id, value, maxLength, disabled, describedBy, onChange }: RichTextEditorProps) {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const pendingSelection = useRef<TextEdit | null>(null);
  const [preview, setPreview] = useState(false);

  useLayoutEffect(() => {
    const field = fieldRef.current;
    const pending = pendingSelection.current;
    if (!field || !pending || pending.value !== value) return;
    pendingSelection.current = null;
    field.focus();
    field.setSelectionRange(pending.selectionStart, pending.selectionEnd);
  }, [value, preview]);

  function format(kind: RichFormat) {
    const field = fieldRef.current;
    if (!field || disabled) return;
    const edit = applyRichFormat(value, field.selectionStart, field.selectionEnd, kind);
    if (edit.value.length > maxLength) return;
    pendingSelection.current = edit;
    onChange(edit.value);
  }

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    const key = event.key.toLowerCase();
    if (key === "b" || key === "i") {
      event.preventDefault();
      format(key === "b" ? "bold" : "italic");
    }
  }

  const toolButton = `flex h-10 min-w-10 items-center justify-center rounded-xl px-2 text-[15px] text-ink hover:bg-stage disabled:opacity-40 ${FOCUS_RING}`;

  return (
    <div className="overflow-hidden rounded-2xl border-2 border-primary bg-paper focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus-ring">
      <div className="flex flex-wrap items-center gap-0.5 border-b border-line bg-paper px-1.5 py-1">
        <div role="toolbar" aria-label="Formatowanie opisu" aria-controls={id} className="flex flex-wrap gap-0.5">
          {TOOLS.map((tool) => (
            <button
              key={tool.format}
              type="button"
              aria-label={tool.label}
              title={tool.shortcut ? `${tool.label} (${tool.shortcut})` : tool.label}
              disabled={disabled || preview}
              // Keep the textarea's selection: the button must not take focus on press.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => format(tool.format)}
              className={toolButton}
            >
              <span aria-hidden="true" className={tool.glyphClass}>
                {tool.glyph}
              </span>
            </button>
          ))}
        </div>
        <button
          type="button"
          aria-pressed={preview}
          disabled={disabled}
          onClick={() => setPreview((shown) => !shown)}
          className={`ml-auto min-h-10 rounded-full px-3 text-[13px] font-extrabold ${
            preview ? "bg-primary text-on-primary" : "text-primary-fg hover:bg-stage"
          } ${FOCUS_RING}`}
        >
          Podgląd
        </button>
      </div>
      {preview ? (
        <div className="min-h-[148px] px-3.5 py-2.5 text-[15px] text-ink-soft">
          {value.trim() ? <RichText text={value} /> : <p className="italic">Opis jest pusty.</p>}
        </div>
      ) : (
        <textarea
          id={id}
          ref={fieldRef}
          autoFocus
          rows={6}
          value={value}
          maxLength={maxLength}
          disabled={disabled}
          aria-describedby={describedBy}
          onKeyDown={onKeyDown}
          onChange={(event) => onChange(event.target.value)}
          className="block w-full resize-y bg-paper px-3.5 py-2.5 text-[15px] leading-relaxed text-ink outline-none"
        />
      )}
    </div>
  );
}
