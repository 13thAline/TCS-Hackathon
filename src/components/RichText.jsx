import React from 'react';

// Minimal, safe Markdown renderer for assistant replies.
// Supports paragraphs, "-"/"*"/"•" bullets, "1." numbered lists, "#" headings,
// **bold**, *italic* / _italic_ and `code`. Builds React elements only (no innerHTML).

function renderInline(text, keyBase) {
  const out = [];
  const re = /(\*\*([^*]+)\*\*|__([^_]+)__|`([^`]+)`|\*([^*\s][^*]*?)\*|_([^_\s][^_]*?)_)/g;
  let last = 0;
  let m;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const k = `${keyBase}-${i++}`;
    if (m[2] || m[3]) out.push(<strong key={k}>{m[2] || m[3]}</strong>);
    else if (m[4]) out.push(<code key={k}>{m[4]}</code>);
    else out.push(<em key={k}>{m[5] || m[6]}</em>);
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  // Drop any stray, unmatched ** markers.
  return out.map((part) => (typeof part === 'string' ? part.replace(/\*\*/g, '') : part));
}

export function RichText({ text, className }) {
  const lines = String(text || '').replace(/\r/g, '').split('\n');
  const blocks = [];
  let list = null; // { type: 'ul' | 'ol', items: string[] }
  let para = [];

  const flushPara = () => {
    if (para.length) blocks.push({ type: 'p', text: para.join(' ') });
    para = [];
  };
  const flushList = () => {
    if (list) blocks.push(list);
    list = null;
  };

  for (const raw of lines) {
    const line = raw.trim();
    const bullet = line.match(/^[-*•]\s+(.*)$/);
    const numbered = line.match(/^\d+[.)]\s+(.*)$/);
    const heading = line.match(/^#{1,6}\s+(.*)$/);

    if (!line) {
      flushPara();
      flushList();
    } else if (bullet || numbered) {
      flushPara();
      const type = bullet ? 'ul' : 'ol';
      if (!list || list.type !== type) {
        flushList();
        list = { type, items: [] };
      }
      list.items.push((bullet || numbered)[1]);
    } else if (heading) {
      flushPara();
      flushList();
      blocks.push({ type: 'h', text: heading[1] });
    } else if (list && /^\s{2,}/.test(raw)) {
      // Indented continuation of the previous list item.
      list.items[list.items.length - 1] += ' ' + line;
    } else {
      flushList();
      para.push(line);
    }
  }
  flushPara();
  flushList();

  return (
    <div className={className}>
      {blocks.map((b, i) => {
        if (b.type === 'p') return <p key={i}>{renderInline(b.text, i)}</p>;
        if (b.type === 'h') return <p key={i} className="rt-h">{renderInline(b.text, i)}</p>;
        const Tag = b.type;
        return (
          <Tag key={i}>
            {b.items.map((item, j) => (
              <li key={j}>{renderInline(item, `${i}-${j}`)}</li>
            ))}
          </Tag>
        );
      })}
    </div>
  );
}
