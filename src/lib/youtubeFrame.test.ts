import { describe, expect, it } from 'vitest';
import { trailerReveal, usesHttpsYouTubeFrame, youtubeFrameUrl } from './youtubeFrame';

describe('youtube frame', () => {
  it('uses the HTTPS frame only in the native app', () => {
    expect(usesHttpsYouTubeFrame(true)).toBe(true);
    expect(usesHttpsYouTubeFrame(false)).toBe(false);
  });

  it('keeps the poster up when the video is unavailable', () => {
    expect(trailerReveal({ source: 'selects-yt', type: 'error', state: 150 })).toBe('hide');
    expect(trailerReveal({ source: 'selects-yt', type: 'state', state: 1 })).toBe('show');
    expect(trailerReveal({ type: 'error' })).toBe('ignore');
  });

  it('points the frame at the production origin and the video id', () => {
    expect(youtubeFrameUrl('abc123')).toBe(
      'https://selects-film.vercel.app/youtube-frame/?v=abc123',
    );
  });
});
