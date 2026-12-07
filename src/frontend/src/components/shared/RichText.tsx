import { Fragment } from "react";
import { parseRichText, type RichInline, type RichLine } from "../../utils/richText";

function Inline({ nodes }: { nodes: RichInline[] }) {
  return nodes.map((node, index) => {
    switch (node.kind) {
      case "text":
        return <Fragment key={index}>{node.text}</Fragment>;
      case "bold":
        return (
          <strong key={index} className="font-extrabold">
            <Inline nodes={node.children} />
          </strong>
        );
      case "italic":
        return (
          <em key={index}>
            <Inline nodes={node.children} />
          </em>
        );
    }
  });
}

function Lines({ lines }: { lines: RichLine[] }) {
  return lines.map((line, index) => (
    <Fragment key={index}>
      {index > 0 && "\n"}
      <Inline nodes={line} />
    </Fragment>
  ));
}

/** A page description with its light formatting (bold, italic, headings,
 * lists, quotes; see `utils/richText.ts`) rendered as elements, never as
 * HTML. Colors follow the surrounding text, so it reads the same on paper
 * and on a primary-colored band; `className` sets the size and color. */
export function RichText({ text, className = "" }: { text: string; className?: string }) {
  const blocks = parseRichText(text);
  return (
    <div className={`flex flex-col gap-2.5 leading-relaxed wrap-break-word ${className}`}>
      {blocks.map((block, index) => {
        switch (block.kind) {
          case "paragraph":
            return (
              <p key={index} className="whitespace-pre-line">
                <Lines lines={block.lines} />
              </p>
            );
          case "heading":
            return (
              <h3 key={index} className="mt-1 font-serif text-[1.2em] leading-snug font-bold">
                <Inline nodes={block.line} />
              </h3>
            );
          case "bullets":
            return (
              <ul key={index} className="flex list-disc flex-col gap-1 pl-5 text-left marker:opacity-70">
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>
                    <Inline nodes={item} />
                  </li>
                ))}
              </ul>
            );
          case "numbers":
            return (
              <ol key={index} className="flex list-decimal flex-col gap-1 pl-5 text-left marker:font-bold">
                {block.items.map((item, itemIndex) => (
                  <li key={itemIndex}>
                    <Inline nodes={item} />
                  </li>
                ))}
              </ol>
            );
          case "quote":
            return (
              <blockquote key={index} className="border-l-4 border-current/30 pl-3.5 text-left whitespace-pre-line italic">
                <Lines lines={block.lines} />
              </blockquote>
            );
        }
      })}
    </div>
  );
}
