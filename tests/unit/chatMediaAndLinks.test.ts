import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MediaLightboxModal } from '../../src/components/chats/MediaLightboxModal';
import { MessageFeed } from '../../src/components/chats/MessageFeed';
import { Titlebar } from '../../src/components/layout/Titlebar';
import { isMediaExpired } from '../../src/lib/imageCompression';
import {
  isAudioFile,
  isImageOrGifFile,
  openExternalUrl,
  splitTextWithLinksAndMentions,
} from '../../src/lib/linkify';
import type { MessageWithMeta, Profile } from '../../src/types/domain';

const makeProfile = (id: string, handle: string): Profile => ({
  id,
  handle,
  display_name: handle,
  avatar_url: null,
  status: 'online',
  custom_status: null,
  bio: null,
  pts_balance: 500,
  last_daily_claim_at: null,
  active_theme: 'retro-tactile',
  created_at: new Date().toISOString(),
  updated_at: new Date().toISOString(),
});

const makeMessage = (overrides: Partial<MessageWithMeta> = {}): MessageWithMeta => ({
  id: 'msg-1',
  room_id: 'room-1',
  sender_id: 'user-2',
  content: 'Привет!',
  message_type: 'text',
  attachment_url: null,
  metadata: {},
  reply_to_id: null,
  edited_at: null,
  expires_at: null,
  created_at: '2026-01-01T12:00:00.000Z',
  sender: makeProfile('user-2', 'alice'),
  reactions: [],
  reply_to: null,
  ...overrides,
});

afterEach(() => {
  vi.restoreAllMocks();
  delete window.squadElectron;
});

describe('splitTextWithLinksAndMentions', () => {
  it('detects https/http URLs alongside @mentions', () => {
    const segments = splitTextWithLinksAndMentions(
      'Привет @alice, глянь https://example.com/test?a=1&b=2 и http://localhost:3000!',
    );

    expect(segments).toEqual([
      { type: 'text', value: 'Привет ' },
      { type: 'mention', value: '@alice', handle: 'alice' },
      { type: 'text', value: ', глянь ' },
      {
        type: 'link',
        value: 'https://example.com/test?a=1&b=2',
        href: 'https://example.com/test?a=1&b=2',
      },
      { type: 'text', value: ' и ' },
      { type: 'link', value: 'http://localhost:3000', href: 'http://localhost:3000' },
      { type: 'text', value: '!' },
    ]);
  });

  it('does not split @handle inside a URL into a mention', () => {
    const segments = splitTextWithLinksAndMentions('Канал: https://youtube.com/@squadnet.');
    expect(segments).toEqual([
      { type: 'text', value: 'Канал: ' },
      {
        type: 'link',
        value: 'https://youtube.com/@squadnet',
        href: 'https://youtube.com/@squadnet',
      },
      { type: 'text', value: '.' },
    ]);
  });
});

describe('file type helpers and external links', () => {
  it('identifies audio and image/GIF files accurately', () => {
    expect(isAudioFile({ name: 'voice.webm', type: 'audio/webm' })).toBe(true);
    expect(isAudioFile({ name: 'track.mp3', type: '' })).toBe(true);
    expect(isAudioFile({ name: 'clip.ogg', type: 'audio/ogg' })).toBe(true);
    expect(isAudioFile({ name: 'sound.wav', type: 'audio/wav' })).toBe(true);
    expect(isAudioFile({ name: 'meme.gif', type: 'image/gif' })).toBe(false);

    expect(isImageOrGifFile({ name: 'meme.gif', type: 'image/gif' })).toBe(true);
    expect(isImageOrGifFile({ name: 'shot.png', type: 'image/png' })).toBe(true);
    expect(isImageOrGifFile({ name: 'voice.mp3', type: 'audio/mpeg' })).toBe(false);
  });

  it('prefers squadElectron.openExternal and falls back to window.open', () => {
    const openExternal = vi.fn().mockResolvedValue({ ok: true });
    window.squadElectron = {
      minimize: vi.fn(),
      maximize: vi.fn(),
      close: vi.fn(),
      openExternal,
    };
    openExternalUrl('https://squad.net');
    expect(openExternal).toHaveBeenCalledWith('https://squad.net');

    delete window.squadElectron;
    const winOpen = vi.spyOn(window, 'open').mockImplementation(() => null);
    openExternalUrl('https://squad.net/docs');
    expect(winOpen).toHaveBeenCalledWith(
      'https://squad.net/docs',
      '_blank',
      'noopener,noreferrer',
    );
  });
});

describe('isMediaExpired', () => {
  it('returns true when expiresAt is in the past and not saved to memes', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(isMediaExpired(past, Date.now())).toBe(true);
    expect(isMediaExpired(past, Date.now(), {})).toBe(true);
  });

  it('exempts media from 24h expiry when metadata.saved_to_memes is true', () => {
    const past = new Date(Date.now() - 60_000).toISOString();
    expect(isMediaExpired(past, Date.now(), { saved_to_memes: true })).toBe(false);
  });

  it('returns false when expiresAt is null or undefined', () => {
    expect(isMediaExpired(null, Date.now())).toBe(false);
    expect(isMediaExpired(undefined, Date.now())).toBe(false);
  });
});

describe('MessageFeed UX features', () => {
  const baseProps = {
    currentUserId: 'user-1',
    currentUserHandle: 'me',
    stickers: [],
    activeAttack: null,
    onReply: vi.fn(),
    onEditMessage: vi.fn().mockResolvedValue(undefined),
    onDeleteMessage: vi.fn().mockResolvedValue(undefined),
    onToggleReaction: vi.fn().mockResolvedValue(undefined),
    onRespondGameInvite: vi.fn().mockResolvedValue(undefined),
    onPinQuote: vi.fn().mockResolvedValue(undefined),
    onSaveToMemes: vi.fn().mockResolvedValue(undefined),
  };

  it('renders [ В ЦИТАТЫ ] on both own and friend messages', () => {
    const ownMsg = makeMessage({
      id: 'm-own',
      sender_id: 'user-1',
      sender: makeProfile('user-1', 'me'),
      content: 'Моя цитата',
    });
    const friendMsg = makeMessage({
      id: 'm-friend',
      sender_id: 'user-2',
      sender: makeProfile('user-2', 'alice'),
      content: 'Цитата друга',
    });

    render(React.createElement(MessageFeed, { ...baseProps, messages: [ownMsg, friendMsg] }));
    const quoteButtons = screen.getAllByText('[ В ЦИТАТЫ ]');
    expect(quoteButtons).toHaveLength(2);
  });

  it('renders [ В МЕМЫ ] per-user via savedMemeUrls while keeping saved_to_memes images visible after 24h', () => {
    const onSaveToMemes = vi.fn().mockResolvedValue(undefined);
    const past = new Date(Date.now() - 120_000).toISOString();

    const activeImg = makeMessage({
      id: 'm-img',
      message_type: 'image',
      content: null,
      attachment_url: 'https://cdn.example.com/pic.png',
    });
    const savedByOtherExpiredImg = makeMessage({
      id: 'm-saved-other',
      message_type: 'image',
      content: null,
      attachment_url: 'https://cdn.example.com/other.gif',
      expires_at: past,
      metadata: { saved_to_memes: true },
    });
    const savedByMeImg = makeMessage({
      id: 'm-saved-me',
      message_type: 'image',
      content: null,
      attachment_url: 'https://cdn.example.com/mine.gif',
      expires_at: past,
      metadata: { saved_to_memes: true },
    });

    render(
      React.createElement(MessageFeed, {
        ...baseProps,
        savedMemeUrls: ['https://cdn.example.com/mine.gif'],
        onSaveToMemes,
        messages: [activeImg, savedByOtherExpiredImg, savedByMeImg],
      }),
    );

    const saveButtons = screen.getAllByText('[ В МЕМЫ ]');
    expect(saveButtons).toHaveLength(2);
    fireEvent.click(saveButtons[0]);
    expect(onSaveToMemes).toHaveBeenCalledWith(activeImg);
    expect(screen.getAllByText('[ В МЕМАХ ]')).toHaveLength(1);
  });

  it('shows [ ↓ ВНИЗ ] when scrolled up >160px and keeps it visible on new incoming messages', () => {
    const scrollIntoViewMock = vi.fn();
    Element.prototype.scrollIntoView = scrollIntoViewMock;

    const initialMessages = [
      makeMessage({ id: 'm-1', content: 'Первое' }),
      makeMessage({ id: 'm-2', content: 'Второе' }),
    ];

    const { container, rerender } = render(
      React.createElement(MessageFeed, { ...baseProps, messages: initialMessages }),
    );

    const scrollEl = container.querySelector('.overflow-y-auto') as HTMLDivElement;
    expect(scrollEl).toBeTruthy();

    Object.defineProperty(scrollEl, 'scrollHeight', { value: 1000, configurable: true });
    Object.defineProperty(scrollEl, 'clientHeight', { value: 400, configurable: true });
    Object.defineProperty(scrollEl, 'scrollTop', { value: 100, configurable: true });

    scrollIntoViewMock.mockClear();
    fireEvent.scroll(scrollEl);

    expect(screen.getByText('[ ↓ ВНИЗ ]')).toBeTruthy();
    expect(scrollIntoViewMock).not.toHaveBeenCalled();

    // New message from another user arrives while scrolled up
    const updatedMessages = [
      ...initialMessages,
      makeMessage({ id: 'm-3', sender_id: 'user-2', content: 'Третье' }),
    ];
    rerender(React.createElement(MessageFeed, { ...baseProps, messages: updatedMessages }));

    expect(screen.getByText('[ ↓ ВНИЗ (1) ]')).toBeTruthy();
    expect(scrollIntoViewMock).not.toHaveBeenCalled();
  });

  it('renders voice player for audio messages and masks handles in streamerMode', () => {
    const voiceMsg = makeMessage({
      id: 'm-voice',
      message_type: 'audio',
      content: 'Зацени @bob https://example.com/clip',
      attachment_url: 'https://cdn.example.com/voice.webm',
      metadata: { kind: 'voice', duration_sec: 12 },
    });

    render(
      React.createElement(MessageFeed, {
        ...baseProps,
        streamerMode: true,
        messages: [voiceMsg],
      }),
    );

    expect(screen.getByText('[ ГОЛОСОВОЕ ]')).toBeTruthy();
    expect(screen.getByText('https://example.com/clip')).toBeTruthy();
    expect(screen.queryByText('@ALICE')).toBeNull();
    expect(screen.queryByText('@bob')).toBeNull();
    expect(screen.getAllByText(/\*\*\*/).length).toBeGreaterThanOrEqual(2);
  });
});

describe('MediaLightboxModal & Titlebar', () => {
  it('opens lightbox with zoom, download, save to memes, and closes on Escape', async () => {
    const onClose = vi.fn();
    const onSaveToMemes = vi.fn().mockResolvedValue(undefined);
    const msg = makeMessage({
      id: 'm-lb',
      message_type: 'image',
      content: 'Смешной мем',
      attachment_url: 'https://cdn.example.com/meme.gif',
    });

    render(
      React.createElement(MediaLightboxModal, {
        message: msg,
        onClose,
        onSaveToMemes,
      }),
    );

    expect(screen.getByText('[ СКАЧАТЬ ]')).toBeTruthy();
    fireEvent.click(screen.getByText('[ В МЕМЫ ]'));
    await waitFor(() => {
      expect(onSaveToMemes).toHaveBeenCalledWith(msg);
      expect(screen.getByText('[ В МЕМАХ ]')).toBeTruthy();
    });

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('renders Streamer Mode toggle in Titlebar', () => {
    const onToggle = vi.fn();
    render(
      React.createElement(Titlebar, {
        streamerMode: true,
        onToggleStreamerMode: onToggle,
      }),
    );
    const btn = screen.getByText('[ СТРИМ ]');
    fireEvent.click(btn);
    expect(onToggle).toHaveBeenCalledTimes(1);
  });
});
