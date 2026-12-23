import { describe, expect, it } from 'vitest';
import {
  parseInlineFormatting,
  parseMessageParagraphs,
} from '@/components/FormattedMessage';

describe('FormattedMessage parser', () => {
  it('splits literal escaped \\n\\n and real blank lines into separate paragraphs', () => {
    const raw =
      'Primer párrafo de **Zemikiel**.\\n\\nSegundo párrafo con **Ulises**.\\nTercera línea.';
    expect(parseMessageParagraphs(raw)).toEqual([
      'Primer párrafo de **Zemikiel**.',
      'Segundo párrafo con **Ulises**.\nTercera línea.',
    ]);
  });

  it('parses **bold** and *italic* inline segments safely without losing plain text', () => {
    const segments = parseInlineFormatting('Al ver a **Ulises**, *la sombra* retrocede.');
    expect(segments).toEqual([
      { type: 'text', value: 'Al ver a ' },
      { type: 'bold', value: 'Ulises' },
      { type: 'text', value: ', ' },
      { type: 'italic', value: 'la sombra' },
      { type: 'text', value: ' retrocede.' },
    ]);
  });

  it('handles empty strings gracefully', () => {
    expect(parseMessageParagraphs('   ')).toEqual([]);
  });
});
