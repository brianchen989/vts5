/** One-time migration helpers for legacy browser settings. New secrets are never written here. */
export const STORAGE_KEYS = Object.freeze({
  GEMINI_API_KEY: 'toefl_story_gemini_api_key',
  STYLE_PROMPT: 'toefl_story_style_prompt',
});
const USER_GEMINI_API_KEY = 'vocatale_gemini_api_key_v1';

function read(key) {
  try { return globalThis.localStorage?.getItem(key) || ''; }
  catch { return ''; }
}
function remove(key) {
  try { globalThis.localStorage?.removeItem(key); return true; }
  catch { return false; }
}

export const getApiKey = () => read(STORAGE_KEYS.GEMINI_API_KEY);
export const clearApiKey = () => remove(STORAGE_KEYS.GEMINI_API_KEY);
export function getGeminiApiKey() {
  try { return globalThis.sessionStorage?.getItem(USER_GEMINI_API_KEY) || globalThis.localStorage?.getItem(USER_GEMINI_API_KEY) || ''; }
  catch { return ''; }
}
export function isGeminiApiKeyRemembered() {
  try { return Boolean(globalThis.localStorage?.getItem(USER_GEMINI_API_KEY)); }
  catch { return false; }
}
export function saveGeminiApiKey(value, remember = false) {
  const key = String(value || '').trim();
  if (!key) throw new Error('請先輸入 Gemini API Key。');
  clearGeminiApiKey();
  try {
    const storage = remember ? globalThis.localStorage : globalThis.sessionStorage;
    if (!storage) throw new Error('目前瀏覽器不支援儲存設定。');
    storage.setItem(USER_GEMINI_API_KEY, key);
  } catch (error) {
    throw new Error(`無法儲存 API Key：${error.message || '瀏覽器儲存空間不可用'}`);
  }
}
export function clearGeminiApiKey() {
  let cleared = false;
  for (const storage of [globalThis.sessionStorage, globalThis.localStorage]) {
    try { storage?.removeItem(USER_GEMINI_API_KEY); cleared = true; } catch {}
  }
  return cleared;
}
export const getStylePrompt = () => read(STORAGE_KEYS.STYLE_PROMPT);
export const clearStylePrompt = () => remove(STORAGE_KEYS.STYLE_PROMPT);
