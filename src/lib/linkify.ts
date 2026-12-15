import { splitTextWithMentions } from './mentions';

export type RichTextSegment =
  | { type: 'text'; value: string }
  | { type: 'mention'; value: string; handle: string }
  | { type: 'link'; value: string; href: string };

const URL_REGEX = /https?:\/\/[^\s<>"{}|\\^`[\]]+/gi;
const TRAILING_PUNCT_REGEX = /[.,;:!?)]+$/;

function trimTrailingPunctuation(rawUrl: string): { url: string; trailing: string } {
  const match = TRAILING_PUNCT_REGEX.exec(rawUrl);
  if (!match) {
    return { url: rawUrl, trailing: '' };
  }
  const punct = match[0];
  // Keep balanced closing parens if there is a matching '(' inside the URL
  let cutLen = punct.length;
  if (punct.includes(')')) {
    const openCount = (rawUrl.slice(0, rawUrl.length - punct.length).match(/\(/g) ?? []).length;
    const closeCount = (rawUrl.slice(0, rawUrl.length - punct.length).match(/\)/g) ?? []).length;
    if (openCount > closeCount) {
      cutLen = 0;
    }
  }
  if (cutLen === 0) {
    return { url: rawUrl, trailing: '' };
  }
  return {
    url: rawUrl.slice(0, rawUrl.length - cutLen),
    trailing: rawUrl.slice(rawUrl.length - cutLen),
  };
}

export function splitTextWithLinksAndMentions(text: string): RichTextSegment[] {
  if (!text) return [];

  const result: RichTextSegment[] = [];
  let lastIndex = 0;

  const pushTextWithMentions = (chunk: string) => {
    if (!chunk) return;
    for (const seg of splitTextWithMentions(chunk)) {
      if (seg.type === 'mention' && seg.handle) {
        result.push({ type: 'mention', value: seg.value, handle: seg.handle });
      } else {
        result.push({ type: 'text', value: seg.value });
      }
    }
  };

  for (const match of text.matchAll(URL_REGEX)) {
    const matchStart = match.index ?? 0;
    const rawUrl = match[0];
    if (matchStart > lastIndex) {
      pushTextWithMentions(text.slice(lastIndex, matchStart));
    }

    const { url, trailing } = trimTrailingPunctuation(rawUrl);
    if (url) {
      result.push({ type: 'link', value: url, href: url });
    }
    if (trailing) {
      pushTextWithMentions(trailing);
    }

    lastIndex = matchStart + rawUrl.length;
  }

  if (lastIndex < text.length) {
    pushTextWithMentions(text.slice(lastIndex));
  }

  return result;
}

export function openExternalUrl(url: string): void {
  if (!url) return;
  if (typeof window !== 'undefined' && window.squadElectron?.openExternal) {
    void window.squadElectron.openExternal(url);
    return;
  }
  if (typeof window !== 'undefined' && typeof window.open === 'function') {
    window.open(url, '_blank', 'noopener,noreferrer');
  }
}

export function isAudioFile(file: { type?: string; name?: string }): boolean {
  const type = (file.type ?? '').toLowerCase();
  const name = (file.name ?? '').toLowerCase();
  return (
    type.startsWith('audio/') ||
    name.endsWith('.mp3') ||
    name.endsWith('.ogg') ||
    name.endsWith('.wav') ||
    name.endsWith('.webm')
  );
}

export function isImageOrGifFile(file: { type?: string; name?: string }): boolean {
  const type = (file.type ?? '').toLowerCase();
  const name = (file.name ?? '').toLowerCase();
  return (
    type.startsWith('image/') ||
    name.endsWith('.png') ||
    name.endsWith('.jpg') ||
    name.endsWith('.jpeg') ||
    name.endsWith('.webp') ||
    name.endsWith('.gif')
  );
}

export interface ClipboardItemLike {
  kind?: string;
  type?: string;
  getAsFile?: () => File | null;
}

export interface ClipboardDataLike {
  items?: ArrayLike<ClipboardItemLike> | null;
  files?: ArrayLike<File> | null;
}

export function extractImageFromClipboardData(
  clipboardData?: ClipboardDataLike | null,
): File | null {
  if (!clipboardData) return null;

  const items = clipboardData.items;
  if (items) {
    for (let i = 0; i < items.length; i += 1) {
      const item = items[i];
      if (!item) continue;
      const isFileKind = !item.kind || item.kind === 'file';
      const isImageType = (item.type ?? '').toLowerCase().startsWith('image/');
      if (isFileKind && isImageType) {
        const file = item.getAsFile?.() ?? null;
        if (file) return file;
      }
    }
  }

  const files = clipboardData.files;
  if (files) {
    for (let i = 0; i < files.length; i += 1) {
      const file = files[i];
      if (file && isImageOrGifFile(file)) {
        return file;
      }
    }
  }

  return null;
}
