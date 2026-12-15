import { describe, expect, it } from 'vitest';
import { classifyMusicUrl, clampSeekTime } from '../../src/services/musicService';
import { shouldApplyListenerSync } from '../../src/hooks/useAudioPlayer';
import { extractHitmoTracksFromHtml } from '../../electron/musicStreamer';

describe('classifyMusicUrl', () => {
  it('classifies direct audio URLs as direct', () => {
    expect(classifyMusicUrl('https://cdn.example.com/tracks/hyper_drive.mp3')).toBe('direct');
    expect(classifyMusicUrl('https://cdn.example.com/audio/beat.ogg?token=abc123')).toBe('direct');
    expect(classifyMusicUrl('http://files.squad.local/sound.flac')).toBe('direct');
    expect(classifyMusicUrl('https://example.com/stream.m4a')).toBe('direct');
    expect(classifyMusicUrl('https://example.com/loop.wav')).toBe('direct');
  });

  it('classifies Hitmo URLs as hitmo', () => {
    expect(classifyMusicUrl('https://rus.hitmotop.com/song/76543210')).toBe('hitmo');
    expect(classifyMusicUrl('https://hitmotop.com/get/music/20230101/track.mp3')).toBe('hitmo');
    expect(classifyMusicUrl('https://hitmo.top/song/12345')).toBe('hitmo');
  });

  it('classifies YouTube URLs as youtube', () => {
    expect(classifyMusicUrl('https://www.youtube.com/watch?v=dQw4w9WgXcQ')).toBe('youtube');
    expect(classifyMusicUrl('https://youtu.be/dQw4w9WgXcQ')).toBe('youtube');
    expect(classifyMusicUrl('https://music.youtube.com/watch?v=abc123')).toBe('youtube');
  });

  it('classifies malformed, empty, or unsupported URLs as invalid', () => {
    expect(classifyMusicUrl('')).toBe('invalid');
    expect(classifyMusicUrl('   ')).toBe('invalid');
    expect(classifyMusicUrl('not-a-url')).toBe('invalid');
    expect(classifyMusicUrl('ftp://example.com/song.mp3')).toBe('invalid');
    expect(classifyMusicUrl('javascript:alert(1)')).toBe('invalid');
    expect(classifyMusicUrl('https://example.com/some-webpage.html')).toBe('invalid');
  });
});

describe('clampSeekTime', () => {
  it('clamps negative values to 0', () => {
    expect(clampSeekTime(-10, 180)).toBe(0);
  });

  it('clamps values above duration to duration', () => {
    expect(clampSeekTime(250, 180)).toBe(180);
  });

  it('returns in-range values unchanged', () => {
    expect(clampSeekTime(95, 180)).toBe(95);
  });

  it('handles non-finite values and non-positive duration safely', () => {
    expect(clampSeekTime(Number.NaN, 180)).toBe(0);
    expect(clampSeekTime(50, 0)).toBe(0);
    expect(clampSeekTime(50, -5)).toBe(0);
  });
});

describe('extractHitmoTracksFromHtml', () => {
  it('extracts tracks from data-musmeta JSON attributes', () => {
    const html = `
      <ul class="tracks__list">
        <li class="tracks__item track mustoggler" data-musmeta='{"id":"101","title":"Hyper Drive","artist":"Kayzer","url":"https://rus.hitmotop.com/get/music/2024/hyper.mp3","img":"https://rus.hitmotop.com/covers/101.jpg"}'>
          <div class="track__info">
            <div class="track__title">Hyper Drive</div>
            <div class="track__desc">Kayzer</div>
            <div class="track__fulltime">03:28</div>
          </div>
        </li>
      </ul>
    `;

    const tracks = extractHitmoTracksFromHtml(html);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      title: 'Hyper Drive',
      artist: 'Kayzer',
      source_url: 'https://rus.hitmotop.com/get/music/2024/hyper.mp3',
      duration_sec: 208,
      cover_url: 'https://rus.hitmotop.com/covers/101.jpg',
    });
  });

  it('extracts tracks from HTML classes and download links when data-musmeta is absent', () => {
    const html = `
      <li class="tracks__item">
        <div class="track__title">Synthwave Chill</div>
        <div class="track__desc">Zelda_99</div>
        <div class="track__fulltime">04:15</div>
        <a class="track__download-btn" href="/get/music/2024/synth.mp3">Скачать</a>
      </li>
    `;

    const tracks = extractHitmoTracksFromHtml(html);
    expect(tracks).toHaveLength(1);
    expect(tracks[0]).toMatchObject({
      title: 'Synthwave Chill',
      artist: 'Zelda_99',
      source_url: 'https://rus.hitmotop.com/get/music/2024/synth.mp3',
      duration_sec: 255,
    });
  });

  it('returns empty array when no tracks are present', () => {
    expect(extractHitmoTracksFromHtml('<html><body>Ничего не найдено</body></html>')).toEqual([]);
  });
});

describe('shouldApplyListenerSync', () => {
  it('returns true when in listener mode and not locally paused', () => {
    expect(shouldApplyListenerSync('listener', false)).toBe(true);
  });

  it('returns false when listener has locally paused playback', () => {
    expect(shouldApplyListenerSync('listener', true)).toBe(false);
  });

  it('returns false when mode is host or off', () => {
    expect(shouldApplyListenerSync('host', false)).toBe(false);
    expect(shouldApplyListenerSync('off', false)).toBe(false);
    expect(shouldApplyListenerSync('host', true)).toBe(false);
    expect(shouldApplyListenerSync('off', true)).toBe(false);
  });
});
