// Data layer: challenge config from /challenges.json, participants and check-ins in
// Firestore (lihallc-challenge), signed in anonymously.
//
// Firestore layout:
//   challenges/{category-slug}/participants/{lowercased name}
//     { name, createdAt, dates: ['2026-11-20', ...] }
// The document id is the lowercased name, so names are unique per challenge (case-insensitive)
// and the rules can enforce it. Check-ins are an array updated with arrayUnion/arrayRemove,
// which are idempotent and safe across devices.
import {
  collection, doc, getDoc, getDocs, onSnapshot, runTransaction, setDoc, updateDoc, arrayUnion, arrayRemove, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { db, ready } from './firebase.js';

export async function listChallenges() {
  const res = await fetch('/challenges.json', { cache: 'no-store' });
  if (!res.ok) throw new Error(`challenges.json ${res.status}`);
  return res.json();
}

export const challengeKey = (c) => `${c.category}-${c.slug}`;
const participantsRef = (key) => collection(db, 'challenges', key, 'participants');

/** Names Firestore can't use as document ids. */
export function invalidName(name) {
  return name.includes('/') || name === '.' || name === '..' || /^__.*__$/.test(name);
}

/**
 * Live participant list, in join order. Local writes show up immediately
 * (Firestore latency compensation) and are reverted by the SDK if the server rejects them.
 */
export async function subscribe(key, onData, onError) {
  await ready();
  return onSnapshot(participantsRef(key), (snap) => {
    const list = snap.docs.map((d) => {
      const x = d.data({ serverTimestamps: 'estimate' });
      return { id: d.id, name: x.name, createdAt: x.createdAt?.toMillis?.() ?? Date.now(), dates: new Set(x.dates || []) };
    });
    list.sort((a, b) => a.createdAt - b.createdAt);
    onData(list);
  }, onError);
}

/** Creates the participant, or returns the existing one with the same name. */
export async function join(key, name) {
  await ready();
  const ref = doc(participantsRef(key), name.toLowerCase());
  return runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists()) return { id: ref.id, name: snap.data().name };
    tx.set(ref, { name, createdAt: serverTimestamp(), dates: [] });
    return { id: ref.id, name };
  });
}

export async function setCheckin(key, participantId, date, checked) {
  await ready();
  return updateDoc(doc(participantsRef(key), participantId), {
    dates: checked ? arrayUnion(date) : arrayRemove(date),
  });
}

/** One-off read of who has joined, in join order. Used by the hub for the count and initials. */
export async function listParticipants(key) {
  await ready();
  const snap = await getDocs(participantsRef(key));
  return snap.docs
    .map((d) => ({ name: d.data().name, createdAt: d.data().createdAt?.toMillis?.() ?? 0 }))
    .sort((a, b) => a.createdAt - b.createdAt);
}

// Join codes: a season marked `protected` in challenges.json only lets people in who have
// entered its code once on this device. firestore.rules enforces it; this is the client side.
export const normalizeCode = (code) => String(code || '').trim().toLowerCase();

export async function isMember(key) {
  const user = await ready();
  return (await getDoc(doc(db, 'challenges', key, 'members', user.uid))).exists();
}

/** Resolves true if the code was right (or already entered), false if it was wrong. */
export async function enterCode(key, code) {
  const user = await ready();
  code = normalizeCode(code);
  if (!/^[a-z0-9]{4,20}$/.test(code)) return false;
  try {
    await setDoc(doc(db, 'challenges', key, 'members', user.uid), { code, joinedAt: serverTimestamp() });
    return true;
  } catch (e) {
    if (e?.code !== 'permission-denied') throw e;
    return isMember(key); // an update is refused for someone already in
  }
}
