import { IOS_API_BASE } from './iosBuild';

export function usesHttpsYouTubeFrame(native: boolean): boolean {
  return native;
}

export function trailerReveal(message: { source?: string; type?: string; state?: number }): 'hide' | 'show' | 'ignore' {
  if (message.source !== 'selects-yt') return 'ignore';
  if (message.type === 'error') return 'hide';
  if (message.type === 'state' && message.state === 1) return 'show';
  return 'ignore';
}

export function youtubeFrameUrl(videoId: string, origin = IOS_API_BASE): string {
  const url = new URL('/youtube-frame/', origin);
  url.searchParams.set('v', videoId);
  return url.toString();
}
