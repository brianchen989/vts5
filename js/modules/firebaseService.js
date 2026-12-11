import { firebaseConfig } from '../firebase-config.js';

const sdk = 'https://www.gstatic.com/firebasejs/13.4.0';
const [{ initializeApp }, authSdk, storeSdk] = await Promise.all([
  import(`${sdk}/firebase-app.js`),
  import(`${sdk}/firebase-auth.js`),
  import(`${sdk}/firebase-firestore.js`),
]);

const app = initializeApp(firebaseConfig);
const auth = authSdk.getAuth(app);
const db = storeSdk.getFirestore(app);
const DEFAULT_SETTINGS = Object.freeze({ drawMode: 'random', selectedTags: ['toefl-academic'], stylePrompt: '' });
const userRef = (uid) => storeSdk.doc(db, 'users', uid);
const vocabRef = (uid) => storeSdk.collection(db, 'users', uid, 'vocab');
const storiesRef = (uid) => storeSdk.collection(db, 'users', uid, 'stories');
const signedInUser = () => {
  if (!auth.currentUser) throw new Error('請先使用 Google 登入。');
  return auth.currentUser;
};
const copy = (value) => JSON.parse(JSON.stringify(value));
const wordId = (word) => encodeURIComponent(String(word).trim().toLocaleLowerCase());
const fromDocs = (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
async function commitInChunks(operations) {
  for (let index = 0; index < operations.length; index += 400) {
    const batch = storeSdk.writeBatch(db);
    operations.slice(index, index + 400).forEach((write) => write(batch));
    await batch.commit();
  }
}

export const firebaseService = Object.freeze({
  auth,
  waitForAuth() {
    return new Promise((resolve) => {
      const unsubscribe = authSdk.onAuthStateChanged(auth, (user) => { unsubscribe(); resolve(user); });
    });
  },
  isSignedIn: () => Boolean(auth.currentUser),
  async signInGoogle() {
    const provider = new authSdk.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: 'select_account' });
    await authSdk.signInWithPopup(auth, provider);
    return auth.currentUser;
  },
  async signOut() { await authSdk.signOut(auth); return true; },
  async getMe() {
    const user = signedInUser();
    const ref = userRef(user.uid);
    const snapshot = await storeSdk.getDoc(ref);
    const profile = { uid: user.uid, email: user.email || '', displayName: user.displayName || '學習者', photoURL: user.photoURL || '' };
    if (!snapshot.exists()) await storeSdk.setDoc(ref, { settings: copy(DEFAULT_SETTINGS) });
    const data = snapshot.exists() ? snapshot.data() : {};
    return { user: profile, settings: { ...copy(DEFAULT_SETTINGS), ...(data.settings || {}) } };
  },
  async saveSettings(patch) {
    const uid = signedInUser().uid;
    const ref = userRef(uid);
    const snapshot = await storeSdk.getDoc(ref);
    const settings = { ...copy(DEFAULT_SETTINGS), ...(snapshot.data()?.settings || {}), ...patch };
    settings.selectedTags = [...new Set(Array.isArray(settings.selectedTags) ? settings.selectedTags : [])].slice(0, 3);
    await storeSdk.setDoc(ref, { settings }, { merge: true });
    return copy(settings);
  },
  async getVocab() { return fromDocs(await storeSdk.getDocs(vocabRef(signedInUser().uid))); },
  async importVocab(rows, deck = 'TOEFL') {
    const uid = signedInUser().uid;
    const existing = fromDocs(await storeSdk.getDocs(vocabRef(uid)));
    const known = new Set(existing.map((item) => String(item.word).toLocaleLowerCase()));
    const writes = [];
    let addedCount = 0;
    for (const row of rows) {
      const word = String(row?.word || '').trim().replace(/\s+/g, ' ');
      const key = word.toLocaleLowerCase();
      if (!word || known.has(key)) continue;
      known.add(key);
      const ref = storeSdk.doc(vocabRef(uid), wordId(word));
      const data = {
        word, chinese: String(row.chinese || '').trim(), example: String(row.example || '').trim(),
        deck: String(row.deck || deck || 'TOEFL').trim(), stage: 0, lastReviewed: null,
        nextReviewDate: null, randomKey: Math.random(),
      };
      writes.push((batch) => batch.set(ref, data));
      addedCount += 1;
    }
    if (addedCount) await commitInChunks(writes);
    return { addedCount, skippedCount: rows.length - addedCount };
  },
  async addWord(item) { return this.importVocab([item], item.deck); },
  async saveReviews(reviews) {
    const uid = signedInUser().uid;
    const writes = [];
    for (const item of reviews) {
      const ref = storeSdk.doc(vocabRef(uid), wordId(item.word));
      const data = {
        stage: item.stage, lastReviewed: item.lastReviewed, nextReviewDate: item.nextReviewDate,
      };
      writes.push((batch) => batch.set(ref, data, { merge: true }));
    }
    await commitInChunks(writes);
    return true;
  },
  async getStories() {
    const result = await storeSdk.getDocs(storeSdk.query(storiesRef(signedInUser().uid), storeSdk.orderBy('createdAt', 'desc'), storeSdk.limit(50)));
    return fromDocs(result);
  },
  async saveStory(studySet) {
    const ref = storeSdk.doc(storiesRef(signedInUser().uid));
    const story = { studySet: copy(studySet), createdAt: new Date().toISOString() };
    await storeSdk.setDoc(ref, story);
    return { id: ref.id, ...story };
  },
  generateStructured: null,
});
