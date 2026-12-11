const API_ROOT = 'https://generativelanguage.googleapis.com/v1beta';

function apiMessage(payload, status) {
  const detail = payload?.error?.message;
  if (status === 400 || status === 403) {
    return `Gemini 拒絕此 Key 或請求（${status}）。請確認 Key 正確、Gemini API 已啟用，且 Key 限制允許 Gemini API。${detail ? ` 詳細資訊：${detail}` : ''}`;
  }
  if (status === 404) return `找不到 Gemini 模型。${detail ? ` 詳細資訊：${detail}` : ''}`;
  if (status === 429) return `Gemini 使用額度或速率已達上限，請稍後再試。${detail ? ` 詳細資訊：${detail}` : ''}`;
  return `Gemini API 回應錯誤（${status}）。${detail || '請稍後再試。'}`;
}

async function readJson(response) {
  let payload;
  try { payload = await response.json(); }
  catch { payload = {}; }
  if (!response.ok) throw new Error(apiMessage(payload, response.status));
  return payload;
}

export async function verifyGeminiApiKey(apiKey, model) {
  const key = String(apiKey || '').trim();
  if (!key) throw new Error('請先輸入 Gemini API Key。');
  const response = await fetch(`${API_ROOT}/models/${encodeURIComponent(model)}`, {
    headers: { 'x-goog-api-key': key },
  });
  const modelInfo = await readJson(response);
  if (!modelInfo.supportedGenerationMethods?.includes('generateContent')) {
    throw new Error(`此 Key 可連線，但模型 ${model} 不支援文章生成。`);
  }
  return true;
}

export async function generateGeminiContent({ apiKey, model, prompt, responseSchema }) {
  const response = await fetch(`${API_ROOT}/models/${encodeURIComponent(model)}:generateContent`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    body: JSON.stringify({
      contents: [{ role: 'user', parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        responseSchema,
      },
    }),
  });
  return readJson(response);
}
