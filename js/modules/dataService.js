import { isFirebaseConfigured } from '../firebase-config.js';
import { dataService as previewService } from './mockDataService.js';
import { generateDefaultGeminiContent, generateGeminiContent } from './geminiService.js';
import { getGeminiApiKey } from '../utils/storage.js';

let cloudService = null;
let cloudError = null;
let mode = 'preview';

async function activeService() {
  if (mode === 'cloud' && cloudService) return cloudService;
  return previewService;
}

export const dataService = Object.freeze({
  isFirebaseConfigured,
  isGeminiConfigured() { return true; },
  async initialize() {
    if (!isFirebaseConfigured) return null;
    try {
      const module = await import('./firebaseService.js');
      cloudService = module.firebaseService;
      const user = await cloudService.waitForAuth();
      mode = user ? 'cloud' : 'preview';
      return user;
    } catch (error) {
      cloudError = error;
      return null;
    }
  },
  getSetupError() { return cloudError; },
  isCloudMode() { return mode === 'cloud' && Boolean(cloudService?.isSignedIn()); },
  isSignedIn() { return mode === 'cloud' && cloudService ? cloudService.isSignedIn() : previewService.isSignedIn(); },
  async signInGoogle() {
    if (!isFirebaseConfigured) throw new Error('尚未填入 Firebase 網頁設定，請先完成 README 的設定步驟。');
    if (cloudError || !cloudService) throw cloudError || new Error('Firebase 初始化失敗，請確認 Firebase 設定與網路連線。');
    await cloudService.signInGoogle();
    mode = 'cloud';
    return cloudService.getMe();
  },
  async signInMock() {
    if (cloudService?.isSignedIn()) await cloudService.signOut();
    mode = 'preview';
    return previewService.signInMock();
  },
  async signOut() {
    if (mode === 'cloud' && cloudService?.isSignedIn()) await cloudService.signOut();
    else await previewService.signOutMock();
    mode = 'preview';
    return true;
  },
  async getMe() { return (await activeService()).getMe(); },
  async saveSettings(...args) { return (await activeService()).saveSettings(...args); },
  async getVocab(...args) { return (await activeService()).getVocab(...args); },
  async getVocabLists(...args) { return (await activeService()).getVocabLists(...args); },
  async createVocabList(...args) { return (await activeService()).createVocabList(...args); },
  async renameVocabList(...args) { return (await activeService()).renameVocabList(...args); },
  async deleteVocabList(...args) { return (await activeService()).deleteVocabList(...args); },
  async importVocab(...args) { return (await activeService()).importVocab(...args); },
  async addWord(...args) { return (await activeService()).addWord(...args); },
  async saveReviews(...args) { return (await activeService()).saveReviews(...args); },
  async completeStudyRun(...args) { return (await activeService()).completeStudyRun(...args); },
  async getStories(...args) { return (await activeService()).getStories(...args); },
  async saveStory(...args) { return (await activeService()).saveStory(...args); },
  generateStructured: ({ model, prompt, responseSchema }) => {
    const apiKey = getGeminiApiKey();
    return apiKey
      ? generateGeminiContent({ apiKey, model, prompt, responseSchema })
      : generateDefaultGeminiContent({ model, prompt, responseSchema });
  },
});
