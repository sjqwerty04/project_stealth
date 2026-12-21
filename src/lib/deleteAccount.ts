import { deleteUser, type User } from 'firebase/auth';
import { collection, deleteDoc, doc, getDocs } from 'firebase/firestore';
import { db } from './firebase';

const OWNED_COLLECTIONS = [
  'calendar_logs',
  'watched_recommendations',
  'watchlist',
  'skipped_recommendations',
  'saved_vibes',
  'profile_data',
  'films',
  'taste',
];

export async function deleteAccount(user: User): Promise<void> {
  for (const name of OWNED_COLLECTIONS) {
    const snap = await getDocs(collection(db, 'users', user.uid, name));
    await Promise.all(snap.docs.map((row) => deleteDoc(row.ref)));
  }
  await deleteDoc(doc(db, 'users', user.uid));
  await deleteUser(user);
}
