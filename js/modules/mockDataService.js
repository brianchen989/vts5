/** Local mock adapter retained for offline previews. */
import { localDateKey, scheduleReview } from './srsScheduler.js';
const STORAGE_KEY = 'vocatale_mock_data_v1';
const SESSION_KEY = 'vocatale_mock_signed_in';
const DEFAULT_SETTINGS = Object.freeze({
  drawMode: 'random',
  selectedTags: ['toefl-academic'],
  stylePrompt: '',
  advancedStoryWorld: '',
  advancedStoryCharacters: '',
  storyContinuityEnabled: false,
  storySeriesState: null,
});
const SEED = {
  user: { uid: 'demo-learner', email: '學習者（模擬帳號）', displayName: '學習者' },
  settings: { ...DEFAULT_SETTINGS },
  vocab: [
    { word: 'analyze', chinese: '分析', deck: 'TOEFL', stage: 2, lastReviewed: null, nextReviewDate: '2020-01-01', randomKey: 0.12 },
    { word: 'resilient', chinese: '有韌性的', deck: 'TOEFL', stage: 1, lastReviewed: null, nextReviewDate: '2020-01-01', randomKey: 0.23 },
    { word: 'substantial', chinese: '大量的；重要的', deck: 'TOEFL', stage: 3, lastReviewed: null, nextReviewDate: '2020-01-01', randomKey: 0.42 },
    { word: 'ubiquitous', chinese: '無所不在的', deck: 'TOEFL', stage: 0, lastReviewed: null, nextReviewDate: null, randomKey: 0.31 },
    { word: 'mitigate', chinese: '減輕；緩和', deck: 'TOEFL', stage: 0, lastReviewed: null, nextReviewDate: null, randomKey: 0.64 },
    { word: 'ephemeral', chinese: '短暫的', deck: 'TOEFL', stage: 0, lastReviewed: null, nextReviewDate: null, randomKey: 0.84 },
    { word: 'corroborate', chinese: '證實；支持', deck: 'TOEFL', stage: 0, lastReviewed: null, nextReviewDate: null, randomKey: 0.53 },
    { word: 'pragmatic', chinese: '務實的', deck: 'TOEFL', stage: 0, lastReviewed: null, nextReviewDate: null, randomKey: 0.73 },
    { word: 'evidence', chinese: '證據', deck: 'TOEFL', stage: 5, lastReviewed: null, nextReviewDate: null, randomKey: 0.92 },
  ],
  stories: [],
  studyRuns: {},
};

function clone(value) { return JSON.parse(JSON.stringify(value)); }
function readState() {
  try {
    const saved = globalThis.localStorage?.getItem(STORAGE_KEY);
    if (!saved) return clone(SEED);
    const restored = JSON.parse(saved);
    return { ...clone(SEED), ...restored, settings: { ...clone(SEED.settings), ...(restored.settings || {}) } };
  } catch { return clone(SEED); }
}
let state = readState();
function persist() {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, JSON.stringify(state)); }
  catch { throw new Error('無法儲存本機模擬資料，請檢查瀏覽器儲存空間。'); }
}
function delay(ms = 100) { return new Promise((resolve) => setTimeout(resolve, ms)); }
function targetsFromPrompt(prompt) {
  const marker = String(prompt).includes('【本次目標新單字】') ? '【本次目標新單字】' : '【本批目標複習單字】';
  const section = String(prompt).split(marker)[1]?.split('\n\n')[0] || '';
  return section.split('\n').map((line) => line.replace(/^\s*\d+\.\s*/, '').trim()).filter(Boolean);
}
function makeArticle(words) {
  const targets = words.map((word) => `**${word}**`).join(', ');
  return `During a field study near a quiet coastline, a group of students worked with local researchers to understand how the landscape was changing. At first, the students expected to find one simple cause. Instead, they noticed that the tide, nearby roads, and daily habits of the town all played a part. They wrote down each observation, checked it with the research team, and asked residents to describe changes they had seen over many years.\n\nAfter comparing their notes, the group prepared a short report for the town meeting. They explained what the evidence showed, discussed several practical choices, and listened carefully when neighbors raised concerns. One proposal was too expensive, so the students revised their plan and found a smaller step the community could begin that month. Their work did not solve every problem at once, but it gave people a clear way to continue. In the report, the team used ${targets} as useful words for describing the decisions and discoveries. By the end of the project, the students had learned that careful attention, open discussion, and steady effort can help a community protect the place it calls home.`;
}
async function generateStructured({ prompt }) {
  await delay(250);
  const words = targetsFromPrompt(prompt);
  if (String(prompt).includes('newWordCards')) {
    return { candidates: [{ content: { parts: [{ text: JSON.stringify({
      newWordCards: words.map((word) => ({
        word, chinese: '（模擬釋義）',
        mnemonic: `想像在生活情境中遇到「${word}」，試著用自己的話說明它。`,
        example: `The research team used ${word} to describe its findings.`,
      })),
      newWordsArticle: { title: 'A Discovery by the Coast', content: makeArticle(words) },
    }) }] } }] };
  }
  return { candidates: [{ content: { parts: [{ text: JSON.stringify({
    title: 'A Careful Plan for Change',
    content: makeArticle(words),
  }) }] } }] };
}

export const dataService = Object.freeze({
  isSignedIn() { try { return globalThis.localStorage?.getItem(SESSION_KEY) === 'true'; } catch { return false; } },
  async signInMock() { try { globalThis.localStorage?.setItem(SESSION_KEY, 'true'); } catch {} return this.getMe(); },
  async signOutMock() { try { globalThis.localStorage?.removeItem(SESSION_KEY); } catch {} return true; },
  async getMe() { await delay(); return { user: clone(state.user), settings: clone(state.settings) }; },
  async saveSettings(patch) {
    await delay();
    state.settings = { ...state.settings, ...patch };
    if (!Array.isArray(state.settings.selectedTags)) state.settings.selectedTags = [];
    state.settings.selectedTags = [...new Set(state.settings.selectedTags)].slice(0, 3);
    persist();
    return clone(state.settings);
  },
  async getVocab() { await delay(); return clone(state.vocab); },
  async importVocab(rows, deck = 'TOEFL') {
    await delay();
    const known = new Set(state.vocab.map((item) => item.word.toLocaleLowerCase()));
    let addedCount = 0;
    for (const row of rows) {
      const word = String(row?.word || '').trim().replace(/\s+/g, ' ');
      const key = word.toLocaleLowerCase();
      if (!word || known.has(key)) continue;
      known.add(key);
      state.vocab.push({
        word,
        chinese: String(row.chinese || '').trim(),
        example: String(row.example || '').trim(),
        source: String(row.source || '匯入').trim().slice(0, 120),
        deck: String(row.deck || deck || 'TOEFL').trim(),
        stage: 0,
        lastReviewed: null,
        nextReviewDate: null,
        randomKey: Math.random(),
      });
      addedCount += 1;
    }
    persist();
    return { addedCount, skippedCount: rows.length - addedCount };
  },
  async addWord(item) { return this.importVocab([item], item.deck); },
  async saveReviews(reviews) {
    await delay();
    const byWord = new Map(reviews.map((item) => [item.word.toLocaleLowerCase(), item]));
    state.vocab = state.vocab.map((item) => {
      const update = byWord.get(item.word.toLocaleLowerCase());
      return update ? { ...item, stage: update.stage, lastReviewed: update.lastReviewed, nextReviewDate: update.nextReviewDate } : item;
    });
    persist();
    return true;
  },
  async getStories() { await delay(); return clone(state.stories); },
  async saveStory(studySet, activeWords = []) {
    await delay();
    const studyRunId = `mock-run-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const story = {
      id: `mock-${Date.now()}`, studySet: clone(studySet),
      title: studySet.newWordsArticle?.title || studySet.reviewArticles?.[0]?.title || '單字學習故事',
      targetWords: [...new Set([...(studySet.newWords || []), ...(studySet.reviewWords || [])])],
      studyRunId, createdAt: new Date().toISOString(),
    };
    state.studyRuns[studyRunId] = { status: 'pending', words: clone(activeWords) };
    if (studySet.seriesState) state.settings.storySeriesState = clone(studySet.seriesState);
    state.stories.unshift(story);
    state.stories = state.stories.slice(0, 10);
    persist();
    return clone(story);
  },
  async completeStudyRun(studyRunId, forgottenIds = []) {
    await delay();
    const run = state.studyRuns[studyRunId];
    if (!run) throw new Error('找不到這次學習紀錄，請重新載入後再試。');
    if (run.status === 'completed') return { alreadyCompleted: true, updatedCount: 0 };
    const forgotten = new Set(forgottenIds);
    const updates = new Map(run.words.map((word) => [word.word.toLocaleLowerCase(), scheduleReview(word, forgotten.has(encodeURIComponent(word.word.toLocaleLowerCase())) ? 'forgot' : 'remembered', localDateKey())]));
    state.vocab = state.vocab.map((word) => {
      const next = updates.get(word.word.toLocaleLowerCase());
      return next ? { ...word, ...next } : word;
    });
    run.status = 'completed';
    persist();
    return { alreadyCompleted: false, updatedCount: updates.size };
  },
  generateStructured,
  async resetForDemo() { state = clone(SEED); persist(); },
});
