import type { ReactNode } from 'react';

type TagStyleMap = Record<string, string>;

const TAG_CLASSES: TagStyleMap = {
  rainbow: 'shop-nick-rainbow font-bold',
  fire: 'font-bold text-[#FB923C] drop-shadow-[0_0_6px_rgba(239,68,68,0.85)]',
  gold: 'font-bold text-[#FACC15] drop-shadow-[0_0_5px_rgba(250,204,21,0.55)]',
  yellow: 'font-bold text-[#FACC15] drop-shadow-[0_0_5px_rgba(250,204,21,0.55)]',
  lime: 'font-bold text-[#84CC16] drop-shadow-[0_0_5px_rgba(132,204,22,0.55)]',
  green: 'font-bold text-[#84CC16] drop-shadow-[0_0_5px_rgba(132,204,22,0.55)]',
  cyan: 'font-bold text-[#22D3EE] drop-shadow-[0_0_5px_rgba(34,211,238,0.55)]',
  purple: 'font-bold text-[#C084FC] drop-shadow-[0_0_5px_rgba(192,132,252,0.55)]',
  red: 'font-bold text-[#F87171] drop-shadow-[0_0_5px_rgba(248,113,113,0.55)]',
  s: 'line-through opacity-75',
  b: 'font-black text-[#F4F4F5]',
  glitch:
    'inline-block font-bold text-[#38BDF8] drop-shadow-[-1px_0_rgba(239,68,68,0.85)]',
};

const TOKEN_PATTERN =
  '\\[(rainbow|fire|gold|yellow|lime|green|cyan|purple|red|s|b|glitch)\\]([\\s\\S]*?)\\[\\/\\1\\]|~~([\\s\\S]*?)~~|\\*\\*([\\s\\S]*?)\\*\\*';

export function renderAiRichText(input: string, keyPrefix = 'ai'): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let matchIndex = 0;

  const tokenRegex = new RegExp(TOKEN_PATTERN, 'gi');
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(input)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(input.slice(lastIndex, match.index));
    }

    const fullMatch = match[0];
    const tag = match[1]?.toLowerCase();
    const tagBody = match[2];
    const strikeBody = match[3];
    const boldBody = match[4];

    if (tag && tagBody !== undefined) {
      const cls = TAG_CLASSES[tag] ?? '';
      nodes.push(
        <span key={`${keyPrefix}-${matchIndex++}`} className={cls}>
          {renderAiRichText(tagBody, `${keyPrefix}-${matchIndex}`)}
        </span>,
      );
    } else if (strikeBody !== undefined) {
      nodes.push(
        <span key={`${keyPrefix}-${matchIndex++}`} className={TAG_CLASSES.s}>
          {renderAiRichText(strikeBody, `${keyPrefix}-${matchIndex}`)}
        </span>,
      );
    } else if (boldBody !== undefined) {
      nodes.push(
        <strong key={`${keyPrefix}-${matchIndex++}`} className={TAG_CLASSES.b}>
          {renderAiRichText(boldBody, `${keyPrefix}-${matchIndex}`)}
        </strong>,
      );
    } else {
      nodes.push(fullMatch);
    }

    lastIndex = match.index + fullMatch.length;
  }

  if (lastIndex < input.length) {
    nodes.push(input.slice(lastIndex));
  }

  return nodes.length > 0 ? nodes : [input];
}
