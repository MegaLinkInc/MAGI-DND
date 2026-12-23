import { Fragment } from 'react';

export interface FormattedSegment {
  type: 'text' | 'bold' | 'italic';
  value: string;
}

/**
 * Normalizes escaped newline literals (e.g. "\\n\\n") and splits text into clean paragraphs.
 */
export function parseMessageParagraphs(raw: string): string[] {
  const normalized = raw
    .replace(/\r\n/g, '\n')
    .replace(/\\n/g, '\n')
    .trim();

  if (!normalized) {
    return [];
  }

  return normalized
    .split(/\n{2,}/)
    .map((paragraph) => paragraph.trim())
    .filter(Boolean);
}

/**
 * Parses inline **bold** and *italic* markers without using innerHTML (XSS-safe).
 */
export function parseInlineFormatting(line: string): FormattedSegment[] {
  const segments: FormattedSegment[] = [];
  const pattern = /(\*\*[^*]+\*\*|\*[^*]+\*)/g;
  let lastIndex = 0;

  for (const match of line.matchAll(pattern)) {
    const start = match.index ?? 0;
    if (start > lastIndex) {
      segments.push({ type: 'text', value: line.slice(lastIndex, start) });
    }

    const token = match[0];
    if (token.startsWith('**') && token.endsWith('**') && token.length > 4) {
      segments.push({ type: 'bold', value: token.slice(2, -2) });
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      segments.push({ type: 'italic', value: token.slice(1, -1) });
    } else {
      segments.push({ type: 'text', value: token });
    }

    lastIndex = start + token.length;
  }

  if (lastIndex < line.length) {
    segments.push({ type: 'text', value: line.slice(lastIndex) });
  }

  return segments;
}

export function FormattedMessage({ content }: { content: string }) {
  const paragraphs = parseMessageParagraphs(content);

  return (
    <div className="chat-msg-body">
      {paragraphs.map((paragraph, pIdx) => {
        const lines = paragraph.split('\n');
        return (
          <p key={pIdx}>
            {lines.map((line, lIdx) => (
              <Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {parseInlineFormatting(line).map((seg, sIdx) => {
                  if (seg.type === 'bold') {
                    return <strong key={sIdx}>{seg.value}</strong>;
                  }
                  if (seg.type === 'italic') {
                    return <em key={sIdx}>{seg.value}</em>;
                  }
                  return <Fragment key={sIdx}>{seg.value}</Fragment>;
                })}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}
