// Email list, used only by /notify and /unsubscribe. Kept apart from api.js so the
// check-in pages never load or depend on this file.
//
// subscribers/{token}: { email, categories, source, consentAt, unsubscribed, participant? }
// The document id is a random token that only the subscriber's device (and later their
// emails) know. The rules let anyone create a row and flip `unsubscribed`, and let nobody
// read or list, so addresses never leave Firestore through the site.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import {
  getFirestore, connectFirestoreEmulator, doc, setDoc, updateDoc, serverTimestamp,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { FIREBASE_CONFIG, EMULATOR } from '/config.js';

const app = initializeApp(FIREBASE_CONFIG);
const auth = getAuth(app);
const db = getFirestore(app);
if (EMULATOR) {
  connectAuthEmulator(auth, `http://${location.hostname}:${EMULATOR.auth}`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, EMULATOR.firestore);
}

let signedIn;
function ready() {
  signedIn ??= new Promise((resolve, reject) => {
    const stop = onAuthStateChanged(auth, (user) => {
      stop();
      if (user) resolve(user);
      else signInAnonymously(auth).then((c) => resolve(c.user), reject);
    }, reject);
  });
  signedIn.catch(() => { signedIn = undefined; }); // allow a retry after a failure
  return signedIn;
}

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
