import { addDoc, collection, getDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../firebase';
import { logActivity, type ActivityAction } from '../activityLogger';
import { applyTasteEvent, shouldRebuildDiary } from './applyEvent';
import { emptySnapshot } from './buildRecommendContext';
import { generateSnapshot } from './generateSnapshot';
import { parseSnapshot, tasteDoc } from './getTaste';
import { persistTasteSnapshot } from './persistTaste';
import { sanitizeTastePick, stripUndefined } from './ticketDay';
import { GENERATE_DEBOUNCE_MS, type TasteEvent } from './types';

const pending = new Map<string, ReturnType<typeof setTimeout>>();

function activityFor(event: TasteEvent): { action: ActivityAction; metadata: Record<string, unknown> } | null {
  switch (event.type) {
    case 'movie_viewed':
      return { action: 'movie_viewed', metadata: { movieId: event.movieId, movieTitle: event.title } };
    case 'calendar_log':
      return { action: 'movie_logged', metadata: { movieId: event.movieId, movieTitle: event.title, logDate: event.date } };
    case 'verdict':
      return { action: 'movie_rated', metadata: { movieId: event.movieId, movieTitle: event.title, verdict: event.verdict } };
    case 'watchlist_add':
      return { action: 'movie_added_watchlist', metadata: { movieId: event.movieId, movieTitle: event.title } };
    case 'search':
      return { action: 'search_performed', metadata: { searchQuery: event.query, openedMovieId: event.openedMovieId } };
    case 'orbit_swipe':
      return {
        action: 'orbit_swipe',
        metadata: {
          swipeDirection: event.direction,
          fromMovieId: event.fromMovieId,
          toMovieId: event.toMovieId,
          toMovieTitle: event.toTitle,
        },
      };
    case 'pattern':
      return { action: 'vibe_saved', metadata: { pattern: event.insight, movieCount: event.movieIds.length } };
    default:
      return null;
  }
}

function scheduleRebuild(uid: string, eventId: string) {
  const existing = pending.get(uid);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    pending.delete(uid);
    void generateSnapshot(uid, eventId).catch((err) => {
      console.warn('taste snapshot rebuild failed:', err);
    });
  }, GENERATE_DEBOUNCE_MS);
  pending.set(uid, timer);
}

export async function recordTasteEvent(
  uid: string,
  event: TasteEvent,
  opts?: { email?: string | null }
): Promise<string> {
  const eventsRef = collection(db, 'users', uid, 'taste_events');
  const storedEvent =
    event.type === 'last_picks' ? { ...event, picks: event.picks.map(sanitizeTastePick) } : event;
  const docRef = await addDoc(eventsRef, {
    ...stripUndefined({ event: storedEvent }),
    createdAt: serverTimestamp(),
  });

  const tasteSnap = await getDoc(tasteDoc(uid));
  const current = tasteSnap.exists() ? parseSnapshot(tasteSnap.data()) : emptySnapshot();
  const next = applyTasteEvent(current, event, docRef.id);
  await persistTasteSnapshot(uid, next, event.type, tasteSnap.exists());

  if (shouldRebuildDiary(event)) {
    scheduleRebuild(uid, docRef.id);
  }

  if (opts?.email) {
    const mapped = activityFor(event);
    if (mapped) {
      void logActivity(uid, opts.email, mapped.action, mapped.metadata);
    }
  }

  return docRef.id;
}
