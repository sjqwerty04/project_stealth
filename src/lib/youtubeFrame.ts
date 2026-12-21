import { IOS_API_BASE } from './iosBuild';

export function usesHttpsYouTubeFrame(native: boolean): boolean {
  return native;
}

export function trailerReveal(message: { source?: string; type?: string; state?: number }): 'hide' | 'show' | 'ignore' {
  if (message.source !== 'selects-yt') return 'ignore';
  if (message.type === 'error') return 'hide';
  if (message.type === 'ready') return 'show';
  if (message.type === 'state' && message.state === 1) return 'show';
  return 'ignore';
}

/** Messages the native trailer frame understands. Unmute also asks the player to play. */
export function youtubePlayerCommand(action: 'play' | 'pause' | 'mute' | 'unMute'): { func: string; type: string } {
  if (action === 'pause') return { func: 'pauseVideo', type: 'pause' };
  if (action === 'mute') return { func: 'mute', type: 'mute' };
  if (action === 'unMute') return { func: 'unMute', type: 'play' };
  return { func: 'playVideo', type: 'play' };
}

/** The still stays until playback has been seen and the hold has elapsed. An early playing event still counts. */
export function coverReady(input: {
  failed: boolean;
  sawPlaying: boolean;
  elapsedMs: number;
  holdMs: number;
}): boolean {
  return !input.failed && input.sawPlaying && input.elapsedMs >= input.holdMs;
}

/**
 * The native player is painted underneath the still. Drop the still once playback
 * is confirmed, or once the player has had time to paint. An error keeps the still.
 */
export function posterHold(input: {
  failed: boolean;
  sawPlaying: boolean;
  elapsedMs: number;
  holdMs: number;
}): 'keep' | 'drop' {
  if (input.failed) return 'keep';
  if (coverReady(input)) return 'drop';
  if (input.elapsedMs >= Math.max(input.holdMs + 2000, 3500)) return 'drop';
  return 'keep';
}

export function readTrailerMessage(data: unknown): { source?: string; type?: string; state?: number } {
  let value = data;
  if (typeof value === 'string') {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== 'object') return {};
  const record = value as { source?: unknown; type?: unknown; state?: unknown };
  return {
    source: typeof record.source === 'string' ? record.source : undefined,
    type: typeof record.type === 'string' ? record.type : undefined,
    state: typeof record.state === 'number' ? record.state : undefined,
  };
}

export function youtubeFrameUrl(videoId: string, origin = IOS_API_BASE): string {
  const url = new URL('/youtube-frame/', origin);
  url.searchParams.set('v', videoId);
  url.searchParams.set('rev', '3');
  return url.toString();
}
