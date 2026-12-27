// Email list: signup and unsubscribe. Loaded on demand by the signup forms.
//
// subscribers/{token}: { email, categories, source, consentAt, unsubscribed, participant? }
// The document id is a random token that only the subscriber's device (and later their
// emails) know. The rules let anyone create a row and flip `unsubscribed`, and let nobody
// read or list, so addresses never leave Firestore through the site.
import { doc, setDoc, updateDoc, serverTimestamp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { db, ready } from './firebase.js';

function newToken() {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Adds a subscriber and returns their unsubscribe token. */
export async function addSubscriber({ email, categories, source, participant }) {
  await ready();
  const token = newToken();
  const data = { email, categories, source, consentAt: serverTimestamp(), unsubscribed: false };
  if (participant) data.participant = participant;
  await setDoc(doc(db, 'subscribers', token), data);
  return token;
}

/** One-click unsubscribe. Rejects if the token doesn't exist. */
export async function unsubscribeToken(token) {
  await ready();
  return updateDoc(doc(db, 'subscribers', token), { unsubscribed: true, unsubscribedAt: serverTimestamp() });
}
