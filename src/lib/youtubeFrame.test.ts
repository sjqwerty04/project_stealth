import { describe, expect, it } from 'vitest';
import { coverReady, trailerReveal, usesHttpsYouTubeFrame, youtubeFrameUrl, youtubePlayerCommand } from './youtubeFrame';

describe('youtube frame', () => {
  it('uses the HTTPS frame only in the native app', () => {
    expect(usesHttpsYouTubeFrame(true)).toBe(true);
    expect(usesHttpsYouTubeFrame(false)).toBe(false);
  });

  it('keeps the poster up when the video is unavailable', () => {
    expect(trailerReveal({ source: 'selects-yt', type: 'error', state: 150 })).toBe('hide');
    expect(trailerReveal({ source: 'selects-yt', type: 'ready' })).toBe('show');
    expect(trailerReveal({ source: 'selects-yt', type: 'state', state: 1 })).toBe('show');
    expect(trailerReveal({ type: 'error' })).toBe('ignore');
  });

  it('asks the frame to play when the viewer unmutes', () => {
    expect(youtubePlayerCommand('unMute')).toEqual({ func: 'unMute', type: 'play' });
    expect(youtubePlayerCommand('play')).toEqual({ func: 'playVideo', type: 'play' });
  });

  it('fades the still after the hold once playback has already started', () => {
    expect(coverReady({ failed: false, sawPlaying: true, elapsedMs: 400, holdMs: 1100 })).toBe(false);
    expect(coverReady({ failed: false, sawPlaying: true, elapsedMs: 1100, holdMs: 1100 })).toBe(true);
    expect(coverReady({ failed: true, sawPlaying: true, elapsedMs: 2000, holdMs: 1100 })).toBe(false);
    expect(coverReady({ failed: false, sawPlaying: false, elapsedMs: 2000, holdMs: 1100 })).toBe(false);
  });

  it('points the frame at the production origin and the video id', () => {
    expect(youtubeFrameUrl('abc123')).toBe(
      'https://selects-film.vercel.app/youtube-frame/?v=abc123&rev=3',
    );
  });
});
