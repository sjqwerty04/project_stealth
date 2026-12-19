import { describe, expect, it } from 'vitest';
import { parseChatMarkdown } from './chatMarkdown';

describe('parseChatMarkdown', () => {
  it('turns *title* into italic instead of leaving raw asterisks', () => {
    expect(parseChatMarkdown('Yes. *The Fast and the Furious* (2001) is the original.')).toEqual([
      { t: 'text', v: 'Yes. ' },
      { t: 'italic', v: 'The Fast and the Furious' },
      { t: 'text', v: ' (2001) is the original.' },
    ]);
  });

  it('parses **bold** before *italic*', () => {
    expect(parseChatMarkdown('**Dom** and *Brian*')).toEqual([
      { t: 'bold', v: 'Dom' },
      { t: 'text', v: ' and ' },
      { t: 'italic', v: 'Brian' },
    ]);
  });

  it('passes through plain text', () => {
    expect(parseChatMarkdown('No markup here.')).toEqual([{ t: 'text', v: 'No markup here.' }]);
  });
});
