import type { ReactNode } from "react";

function inline(text: string): ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)/g).filter(Boolean);
  return parts.map((part, index) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={index}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("*") && part.endsWith("*")) return <em key={index}>{part.slice(1, -1)}</em>;
    if (part.startsWith("`") && part.endsWith("`")) return <code className="ai-inline-code" key={index}>{part.slice(1, -1)}</code>;
    return part;
  });
}

function FormattedMessage({ content }: { content: string }) {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: string[] = [];
  let listType: "ul" | "ol" | null = null;
  let code: string[] = [];
  let inCode = false;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    blocks.push(<p key={blocks.length}>{inline(paragraph.join(" "))}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (!list.length || !listType) return;
    const Tag = listType;
    blocks.push(<Tag key={blocks.length}>{list.map((item, i) => <li key={i}>{inline(item)}</li>)}</Tag>);
    list = [];
    listType = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    if (line.startsWith("```")) {
      flushParagraph(); flushList();
      if (inCode) {
        blocks.push(<pre key={blocks.length}><code>{code.join("\n")}</code></pre>);
        code = [];
      }
      inCode = !inCode;
      continue;
    }
    if (inCode) { code.push(raw); continue; }
    if (!line) { flushParagraph(); flushList(); continue; }

    const heading = line.match(/^(#{1,3})\s+(.+)$/);
    if (heading) {
      flushParagraph(); flushList();
      const level = heading[1].length;
      const text = inline(heading[2]);
      if (level === 1) blocks.push(<h3 key={blocks.length}>{text}</h3>);
      else if (level === 2) blocks.push(<h4 key={blocks.length}>{text}</h4>);
      else blocks.push(<h5 key={blocks.length}>{text}</h5>);
      continue;
    }
    const bullet = line.match(/^(?:[-*•])\s+(.+)$/);
    const numbered = line.match(/^\d+[.)]\s+(.+)$/);
    const type = bullet ? "ul" : numbered ? "ol" : null;
    if (type) {
      flushParagraph();
      if (listType && listType !== type) flushList();
      listType = type;
      list.push((bullet ?? numbered)![1]);
      continue;
    }
    flushList();
    if (line.startsWith("> ")) {
      flushParagraph();
      blocks.push(<blockquote key={blocks.length}>{inline(line.slice(2))}</blockquote>);
      continue;
    }
    paragraph.push(line);
  }
  flushParagraph(); flushList();
  if (inCode && code.length) blocks.push(<pre key={blocks.length}><code>{code.join("\n")}</code></pre>);
  return <div className="ai-formatted-message">{blocks}</div>;
}

export default FormattedMessage;
