/**
 * Firebase Web app config (public identifiers only; never put service account keys here).
 * Copy values from Firebase Console > Project settings > Your apps.
 */
export const firebaseConfig = Object.freeze({
  apiKey: 'AIzaSyDwTb6DTirG6IVLi25z_ypA_5_7r0cgoVY',
  authDomain: 'voctostory.firebaseapp.com',
  projectId: 'voctostory',
  appId: '1:983896181912:web:9f16ad65d7b7a3826da94ed',
});

export const isFirebaseConfigured = Boolean(
  firebaseConfig.apiKey && firebaseConfig.authDomain && firebaseConfig.projectId && firebaseConfig.appId,
);
