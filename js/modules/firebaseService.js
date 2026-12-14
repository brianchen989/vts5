import { firebaseConfig } from '../firebase-config.js';
import { localDateKey, scheduleReview } from './srsScheduler.js';

const sdk = 'https://www.gstatic.com/firebasejs/13.4.0';
const [{ initializeApp }, authSdk, storeSdk] = await Promise.all([
  import(`${sdk}/firebase-app.js`),
  import(`${sdk}/firebase-auth.js`),
  import(`${sdk}/firebase-firestore.js`),
]);

const app = initializeApp(firebaseConfig);
const auth = authSdk.getAuth(app);
const db = storeSdk.getFirestore(app);
const DEFAULT_SETTINGS = Object.freeze({ drawMode: 'random', selectedTags: ['toefl-academic'], stylePrompt: '', advancedStoryWorld: '', advancedStoryCharacters: '', storyContinuityEnabled: false, storySeriesState: null, activeVocabListId: 'default', vocabListsMigrated: false });
const userRef = (uid) => storeSdk.doc(db, 'users', uid);
const settingsRef = (uid) => storeSdk.doc(db, 'users', uid, 'settings', 'preferences');
const vocabRef = (uid) => storeSdk.collection(db, 'users', uid, 'vocab');
const vocabDoc = (uid, id) => storeSdk.doc(db, 'users', uid, 'vocab', id);
const vocabListsRef = (uid) => storeSdk.collection(db, 'users', uid, 'vocabLists');
const vocabListDoc = (uid, id) => storeSdk.doc(db, 'users', uid, 'vocabLists', id);
const storiesRef = (uid) => storeSdk.collection(db, 'users', uid, 'stories');
const studyRunsRef = (uid) => storeSdk.collection(db, 'users', uid, 'studyRuns');
const signedInUser = () => {
  if (!auth.currentUser) throw new Error('請先使用 Google 登入。');
  return auth.currentUser;
};
const copy = (value) => JSON.parse(JSON.stringify(value));
const wordId = (word) => encodeURIComponent(String(word).trim().toLocaleLowerCase());
const vocabDocId = (word, listId = 'default') => listId === 'default' ? wordId(word) : `vocab-list:${encodeURIComponent(listId)}:${wordId(word)}`;
const normalizedListName = (value) => {
  const name = String(value || '').trim().replace(/\s+/g, ' ');
  if (!name) throw new Error('請輸入單字庫名稱。');
  if (name.length > 80) throw new Error('單字庫名稱最多 80 個字。');
  return name;
};
const fromDocs = (snapshot) => snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));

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
    const profileRef = userRef(user.uid);
    const preferencesRef = settingsRef(user.uid);
    const [profileSnapshot, settingsSnapshot] = await Promise.all([
      storeSdk.getDoc(profileRef), storeSdk.getDoc(preferencesRef),
    ]);
    const profile = {
      uid: user.uid,
      email: user.email || '',
      displayName: user.displayName || '學習者',
      photoURL: user.photoURL || '',
    };
    // Rewrite the profile to the current Auth-backed shape and migrate the old embedded settings map.
    await storeSdk.setDoc(profileRef, profile);
    if (!settingsSnapshot.exists()) {
      const legacy = profileSnapshot.data()?.settings || {};
      const migrated = { ...copy(DEFAULT_SETTINGS), ...legacy };
      migrated.selectedTags = [...new Set(Array.isArray(migrated.selectedTags) ? migrated.selectedTags : [])].slice(0, 3);
      await storeSdk.setDoc(preferencesRef, { ...migrated, updatedAt: storeSdk.serverTimestamp() });
    }
    const data = settingsSnapshot.exists() ? settingsSnapshot.data() : DEFAULT_SETTINGS;
    return { user: profile, settings: { ...copy(DEFAULT_SETTINGS), ...data } };
  },
  async saveSettings(patch) {
    const uid = signedInUser().uid;
    const ref = settingsRef(uid);
    const safePatch = { ...patch };
    if ('selectedTags' in safePatch) {
      safePatch.selectedTags = [...new Set(Array.isArray(safePatch.selectedTags) ? safePatch.selectedTags : [])].slice(0, 3);
    }
    await storeSdk.setDoc(ref, { ...safePatch, updatedAt: storeSdk.serverTimestamp() }, { merge: true });
    const snapshot = await storeSdk.getDoc(ref);
    const settings = { ...copy(DEFAULT_SETTINGS), ...(snapshot.data() || {}) };
    delete settings.updatedAt;
    return copy(settings);
  },
  async getVocabLists() {
    const uid = signedInUser().uid;
    const defaultRef = vocabListDoc(uid, 'default');
    await storeSdk.runTransaction(db, async (transaction) => {
      const snapshot = await transaction.get(defaultRef);
      if (!snapshot.exists()) {
        const now = storeSdk.serverTimestamp();
        transaction.set(defaultRef, { name: '我的單字庫', createdAt: now, updatedAt: now });
      }
    });

    const preferencesRef = settingsRef(uid);
    const preferencesSnapshot = await storeSdk.getDoc(preferencesRef);
    const settings = { ...copy(DEFAULT_SETTINGS), ...(preferencesSnapshot.data() || {}) };
    if (!settings.vocabListsMigrated) {
      const existingWords = await storeSdk.getDocs(vocabRef(uid));
      const legacy = existingWords.docs.filter((item) => !item.data().listId);
      for (let start = 0; start < legacy.length; start += 400) {
        const batch = storeSdk.writeBatch(db);
        legacy.slice(start, start + 400).forEach((item) => batch.update(item.ref, { listId: 'default' }));
        await batch.commit();
      }
      await storeSdk.setDoc(preferencesRef, { vocabListsMigrated: true, updatedAt: storeSdk.serverTimestamp() }, { merge: true });
    }

    const result = await storeSdk.getDocs(vocabListsRef(uid));
    return fromDocs(result).sort((a, b) => a.id === 'default' ? (b.id === 'default' ? 0 : -1) : b.id === 'default' ? 1 : a.name.localeCompare(b.name, 'zh-TW'));
  },
  async createVocabList(name) {
    const uid = signedInUser().uid;
    const cleanName = normalizedListName(name);
    const lists = await this.getVocabLists();
    if (lists.some((list) => list.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) throw new Error('已有同名的單字庫，請換一個名稱。');
    const ref = storeSdk.doc(vocabListsRef(uid));
    const now = storeSdk.serverTimestamp();
    await storeSdk.setDoc(ref, { name: cleanName, createdAt: now, updatedAt: now });
    return { id: ref.id, name: cleanName };
  },
  async renameVocabList(listId, name) {
    const uid = signedInUser().uid;
    const cleanName = normalizedListName(name);
    const lists = await this.getVocabLists();
    if (!lists.some((list) => list.id === listId)) throw new Error('找不到要重新命名的單字庫。');
    if (lists.some((list) => list.id !== listId && list.name.toLocaleLowerCase() === cleanName.toLocaleLowerCase())) throw new Error('已有同名的單字庫，請換一個名稱。');
    await storeSdk.updateDoc(vocabListDoc(uid, listId), { name: cleanName, updatedAt: storeSdk.serverTimestamp() });
    return { id: listId, name: cleanName };
  },
  async deleteVocabList(listId) {
    if (listId === 'default') throw new Error('預設單字庫不能刪除。');
    const uid = signedInUser().uid;
    const listRef = vocabListDoc(uid, listId);
    const snapshot = await storeSdk.getDoc(listRef);
    if (!snapshot.exists()) throw new Error('找不到要刪除的單字庫。');
    const words = await storeSdk.getDocs(storeSdk.query(vocabRef(uid), storeSdk.where('listId', '==', listId)));
    for (let start = 0; start < words.docs.length; start += 400) {
      const batch = storeSdk.writeBatch(db);
      words.docs.slice(start, start + 400).forEach((item) => batch.delete(item.ref));
      await batch.commit();
    }
    await storeSdk.deleteDoc(listRef);
    return { deletedCount: words.size };
  },
  async getVocab(listId = 'default') {
    const uid = signedInUser().uid;
    const result = await storeSdk.getDocs(storeSdk.query(vocabRef(uid), storeSdk.where('listId', '==', listId)));
    return fromDocs(result);
  },
  async importVocab(rows, deck = 'TOEFL', listId = 'default') {
    const uid = signedInUser().uid;
    const listSnapshot = await storeSdk.getDoc(vocabListDoc(uid, listId));
    if (!listSnapshot.exists()) throw new Error('找不到指定的單字庫，請重新整理後再試。');
    let addedCount = 0;
    const candidates = [];
    const knownInRequest = new Set();
    for (const row of rows) {
      const word = String(row?.word || '').trim().replace(/\s+/g, ' ');
      const key = word.toLocaleLowerCase();
      if (!word || knownInRequest.has(key)) continue;
      knownInRequest.add(key);
      candidates.push({ row, word, id: vocabDocId(word, listId) });
    }

    // Keep each atomic import below Firestore's 500-operation transaction limit.
    for (let start = 0; start < candidates.length; start += 300) {
      const chunk = candidates.slice(start, start + 300);
      const created = await storeSdk.runTransaction(db, async (transaction) => {
        const snapshots = await Promise.all(chunk.map(({ id }) => transaction.get(vocabDoc(uid, id))));
        let count = 0;
        snapshots.forEach((snapshot, index) => {
          if (snapshot.exists()) return;
          const { row, word, id } = chunk[index];
          transaction.set(vocabDoc(uid, id), {
            word,
            listId,
            chinese: String(row.chinese || '').trim(),
            example: String(row.example || '').trim(),
            source: String(row.source || '匯入').trim().slice(0, 120),
            deck: String(row.deck || deck || 'TOEFL').trim(),
            stage: 0,
            lastReviewed: null,
            nextReviewDate: null,
            randomKey: Math.random(),
            createdAt: storeSdk.serverTimestamp(),
          });
          count += 1;
        });
        return count;
      });
      addedCount += created;
    }
    return { addedCount, skippedCount: rows.length - addedCount };
  },
  async addWord(item) { return this.importVocab([item], item.deck, item.listId || 'default'); },
  async getStories() {
    const result = await storeSdk.getDocs(storeSdk.query(storiesRef(signedInUser().uid), storeSdk.orderBy('createdAt', 'desc'), storeSdk.limit(10)));
    return fromDocs(result);
  },
  async saveStory(studySet, activeWords = []) {
    const uid = signedInUser().uid;
    const storyRef = storeSdk.doc(storiesRef(uid));
    const runRef = storeSdk.doc(studyRunsRef(uid));
    const studyRunId = runRef.id;
    const wordIds = [...new Set(activeWords.map((item) => item.id || vocabDocId(item.word, item.listId || 'default')))];
    const title = studySet.newWordsArticle?.title || studySet.reviewArticles?.[0]?.title || '單字學習故事';
    const targetWords = [...new Set([...(studySet.newWords || []), ...(studySet.reviewWords || [])])];
    const story = {
      studySet: copy(studySet),
      title,
      targetWords,
      studyRunId,
      createdAt: new Date().toISOString(),
    };
    const batch = storeSdk.writeBatch(db);
    batch.set(storyRef, story);
    if (studySet.seriesState) {
      const preferencesRef = settingsRef(uid);
      batch.set(preferencesRef, { storySeriesState: copy(studySet.seriesState), updatedAt: storeSdk.serverTimestamp() }, { merge: true });
    }
    batch.set(runRef, {
      storyId: storyRef.id,
      status: 'pending',
      wordIds,
      createdAt: storeSdk.serverTimestamp(),
    });
    await batch.commit();
    return { id: storyRef.id, ...story };
  },
  async completeStudyRun(studyRunId, forgottenIds = []) {
    const uid = signedInUser().uid;
    const runRef = storeSdk.doc(db, 'users', uid, 'studyRuns', studyRunId);
    return storeSdk.runTransaction(db, async (transaction) => {
      const runSnapshot = await transaction.get(runRef);
      if (!runSnapshot.exists()) throw new Error('找不到這次學習紀錄，請重新載入後再試。');
      const run = runSnapshot.data();
      if (run.status === 'completed') return { alreadyCompleted: true, updatedCount: 0 };
      if (run.status !== 'pending' || !Array.isArray(run.wordIds)) throw new Error('這次學習紀錄狀態無效，未更新複習進度。');
      const forgotten = new Set(forgottenIds);
      const refs = run.wordIds.map((id) => vocabDoc(uid, id));
      const snapshots = await Promise.all(refs.map((ref) => transaction.get(ref)));
      const today = localDateKey();
      snapshots.forEach((snapshot, index) => {
        if (!snapshot.exists()) throw new Error('部分學習單字已不存在，未更新複習進度。');
        const outcome = forgotten.has(run.wordIds[index]) ? 'forgot' : 'remembered';
        const next = scheduleReview({ ...snapshot.data(), word: snapshot.data().word }, outcome, today);
        transaction.update(refs[index], {
          stage: next.stage,
          lastReviewed: next.lastReviewed,
          nextReviewDate: next.nextReviewDate,
        });
      });
      transaction.update(runRef, {
        status: 'completed',
        forgottenWordIds: [...forgotten].filter((id) => run.wordIds.includes(id)),
        completedAt: storeSdk.serverTimestamp(),
      });
      return { alreadyCompleted: false, updatedCount: snapshots.length };
    });
  },
  generateStructured: null,
});
