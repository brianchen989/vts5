/** One-time migration helpers for legacy browser settings. New secrets are never written here. */
export const STORAGE_KEYS = Object.freeze({
  GEMINI_API_KEY: 'toefl_story_gemini_api_key',
  STYLE_PROMPT: 'toefl_story_style_prompt',
});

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
export const getStylePrompt = () => read(STORAGE_KEYS.STYLE_PROMPT);
export const clearStylePrompt = () => remove(STORAGE_KEYS.STYLE_PROMPT);
