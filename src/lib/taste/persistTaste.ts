import { getDoc, setDoc, updateDoc } from 'firebase/firestore';
import { generatedDiaryFields } from './parseSelectPicks';
import { parseSnapshot, tasteDoc } from './getTaste';
import { sanitizeTastePick, stripUndefined } from './ticketDay';
import type { TasteEvent, TasteSnapshot } from './types';

export type TasteWritePlan = {
  create?: Record<string, unknown>;
  merge?: Record<string, unknown>;
  updates: Record<string, unknown>[];
};

export function generatedLastPicksFields(generated: TasteSnapshot['generated']): Record<string, unknown> {
  return stripUndefined({
    'generated.lastPicks': generated.lastPicks.map(sanitizeTastePick),
    'generated.lastPicksAt': generated.lastPicksAt,
    'generated.lastPicksDayKey': generated.lastPicksDayKey,
    'generated.recentShownPicks': generated.recentShownPicks,
  });
}

export function tasteWritePlan(
  exists: boolean,
  eventType: TasteEvent['type'],
  next: TasteSnapshot,
): TasteWritePlan {
  const stripped = stripUndefined(next) as Record<string, unknown>;
  if (!exists) {
    return { create: stripped, updates: [] };
  }
  if (eventType === 'last_picks') {
    return {
      updates: [
        generatedLastPicksFields(next.generated),
        { 'pointers.lastEventId': next.pointers.lastEventId },
      ],
    };
  }
  return {
    merge: {
      identity: next.identity,
      pointers: next.pointers,
      context: next.context,
    },
    updates: [generatedDiaryFields(next.generated)],
  };
}

export async function persistTasteSnapshot(
  uid: string,
  next: TasteSnapshot,
  eventType: TasteEvent['type'],
  exists: boolean,
): Promise<void> {
  const ref = tasteDoc(uid);
  const plan = tasteWritePlan(exists, eventType, next);
  if (plan.create) {
    await setDoc(ref, plan.create);
    return;
  }
  if (plan.merge) {
    await setDoc(ref, plan.merge, { merge: true });
  }
  for (const fields of plan.updates) {
    if (!Object.keys(fields).length) continue;
    try {
      await updateDoc(ref, fields);
    } catch {
      const fresh = await getDoc(ref);
      if (!fresh.exists()) {
        await setDoc(ref, stripUndefined(next) as Record<string, unknown>);
        return;
      }
      const parsed = parseSnapshot(fresh.data());
      const retry = eventType === 'last_picks'
        ? generatedLastPicksFields({
            ...parsed.generated,
            lastPicks: next.generated.lastPicks,
            lastPicksAt: next.generated.lastPicksAt,
            lastPicksDayKey: next.generated.lastPicksDayKey,
            recentShownPicks: next.generated.recentShownPicks,
          })
        : generatedDiaryFields(next.generated);
      await updateDoc(ref, retry);
    }
  }
}
