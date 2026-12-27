import { Fragment, type ReactNode } from "react";

function renderInline(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|_[^_]+_|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(<Fragment key={`${keyPrefix}-t-${index++}`}>{text.slice(lastIndex, match.index)}</Fragment>);
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      nodes.push(
        <strong key={`${keyPrefix}-b-${index++}`} className="font-semibold text-navy-900">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith("_") && token.endsWith("_")) {
      nodes.push(
        <em key={`${keyPrefix}-i-${index++}`} className="text-slate-500">
          {token.slice(1, -1)}
        </em>,
      );
    } else {
      nodes.push(
        <code
          key={`${keyPrefix}-c-${index++}`}
          className="rounded bg-slate-100 px-1 py-0.5 font-mono text-[0.85em] text-navy-800"
        >
          {token.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = match.index + token.length;
  }
  if (lastIndex < text.length) {
    nodes.push(<Fragment key={`${keyPrefix}-t-${index++}`}>{text.slice(lastIndex)}</Fragment>);
  }
  return nodes;
}

type Block =
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] };

function parseBlocks(content: string): Block[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: Block[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;

  const flushParagraph = () => {
    if (paragraph.length > 0) {
      blocks.push({ type: "paragraph", lines: paragraph });
      paragraph = [];
    }
  };
  const flushList = () => {
    if (list && list.items.length > 0) {
      blocks.push({ type: "list", ordered: list.ordered, items: list.items });
    }
    list = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trimEnd();
    if (line.trim().length === 0) {
      flushParagraph();
      flushList();
      continue;
    }
    const unordered = line.match(/^\s*[-*]\s+(.*)$/);
    const ordered = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (unordered) {
      flushParagraph();
      if (!list || list.ordered) flushList();
      if (!list) list = { ordered: false, items: [] };
      list.items.push(unordered[1]);
      continue;
    }
    if (ordered) {
      flushParagraph();
      if (!list || !list.ordered) flushList();
      if (!list) list = { ordered: true, items: [] };
      list.items.push(ordered[1]);
      continue;
    }
    flushList();
    paragraph.push(line);
  }
  flushParagraph();
  flushList();
  return blocks;
}

/** Safe, dependency-free markdown renderer for assistant and marketing output. */
export function AiMarkdown({ content, className }: { content: string; className?: string }) {
  const blocks = parseBlocks(content);
  return (
    <div className={className}>
      {blocks.map((block, blockIndex) => {
        if (block.type === "list") {
          const ListTag = block.ordered ? "ol" : "ul";
          return (
            <ListTag
              key={`b-${blockIndex}`}
              className={`my-2 space-y-1.5 pl-5 ${
                block.ordered ? "list-decimal" : "list-disc"
              } marker:text-slate-400`}
            >
              {block.items.map((item, itemIndex) => (
                <li key={`i-${itemIndex}`} className="leading-relaxed">
                  {renderInline(item, `b${blockIndex}-i${itemIndex}`)}
                </li>
              ))}
            </ListTag>
          );
        }
        return (
          <p key={`b-${blockIndex}`} className="my-1.5 leading-relaxed first:mt-0 last:mb-0">
            {block.lines.map((line, lineIndex) => (
              <Fragment key={`l-${lineIndex}`}>
                {lineIndex > 0 ? <br /> : null}
                {renderInline(line, `b${blockIndex}-l${lineIndex}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
