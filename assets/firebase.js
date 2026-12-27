// One Firebase app per page, signed in anonymously. Shared by the check-in app (api.js) and
// the email list (subscribers.js) so a page that uses both initialises Firebase once.
import { initializeApp } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-app.js';
import {
  getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator,
} from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-auth.js';
import { getFirestore, connectFirestoreEmulator } from 'https://www.gstatic.com/firebasejs/10.12.5/firebase-firestore.js';
import { FIREBASE_CONFIG, EMULATOR } from '/config.js';

export const app = initializeApp(FIREBASE_CONFIG);
export const auth = getAuth(app);
export const db = getFirestore(app);
if (EMULATOR) {
  connectAuthEmulator(auth, `http://${location.hostname}:${EMULATOR.auth}`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, EMULATOR.firestore);
}

let signedIn;
export function ready() {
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
