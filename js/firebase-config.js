/**
 * Firebase Web app config (public identifiers only; never put service account keys here).
 * Copy values from Firebase Console > Project settings > Your apps.
 */
export const firebaseConfig = Object.freeze({
  apiKey: 'AIzaSyDwTb6DTirG6IVLi25z_ypA_5_7rOcgoVY',
  authDomain: 'voctostory.firebaseapp.com',
  projectId: 'voctostory',
  storageBucket: 'voctostory.firebasestorage.app',
  messagingSenderId: '983896181912',
  appId: '1:983896181912:web:9f6da65d7b7a3826da94ed',
  measurementId: 'G-1JTBVYFKFF',
});

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);
