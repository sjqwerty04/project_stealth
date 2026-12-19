export type ChatMark = { t: 'text' | 'bold' | 'italic' | 'code'; v: string };

const TOKEN = /(\*\*[^*]+?\*\*|\*[^*\n]+?\*|`[^`]+`)/g;

/** Split a chat reply into text / bold / italic / code runs. Nested markup is not parsed. */
export function parseChatMarkdown(text: string): ChatMark[] {
  const parts: ChatMark[] = [];
  let last = 0;
  for (const m of text.matchAll(TOKEN)) {
    const i = m.index ?? 0;
    if (i > last) parts.push({ t: 'text', v: text.slice(last, i) });
    const raw = m[0];
    if (raw.startsWith('**')) parts.push({ t: 'bold', v: raw.slice(2, -2) });
    else if (raw.startsWith('*')) parts.push({ t: 'italic', v: raw.slice(1, -1) });
    else parts.push({ t: 'code', v: raw.slice(1, -1) });
    last = i + raw.length;
  }
  if (last < text.length) parts.push({ t: 'text', v: text.slice(last) });
  if (parts.length === 0) parts.push({ t: 'text', v: text });
  return parts;
}
