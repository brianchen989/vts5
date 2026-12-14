import { dataService } from './dataService.js';

const MODEL = 'gemini-3.5-flash-lite';
const CANDIDATE_COUNT = 12;

const responseSchema = {
  type: 'OBJECT',
  properties: {
    words: {
      type: 'ARRAY',
      items: {
        type: 'OBJECT',
        properties: {
          word: { type: 'STRING' },
          chinese: { type: 'STRING' },
          example: { type: 'STRING' },
        },
        required: ['word', 'chinese', 'example'],
      },
    },
  },
  required: ['words'],
};

function parseResponse(response) {
  const rawText = response?.candidates?.[0]?.content?.parts
    ?.map((part) => typeof part.text === 'string' ? part.text : '')
    .join('') || '';
  const cleaned = rawText.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '');
  if (!cleaned) throw new Error('AI 沒有回傳單字，請稍後再試。');
  try { return JSON.parse(cleaned); }
  catch { throw new Error('AI 回傳格式有誤，請再試一次。'); }
}

export async function generateAiWords(existingWords = [], count = 5) {
  const existing = new Set(existingWords.map((item) => String(item.word || '').trim().toLocaleLowerCase()));
  const result = await dataService.generateStructured({
    model: MODEL,
    prompt: [
      `你是台灣托福（TOEFL iBT）英文單字老師。請推薦 ${CANDIDATE_COUNT} 個適合學習者加入字庫的實用學術英文單字。`,
      '請涵蓋自然科學、社會科學、人文與校園等不同主題，難度以常見托福中高階字彙為主，避免冷僻專有名詞。',
      '每個項目必須包含：word（單一英文單字）、chinese（繁體中文釋義，附詞性）、example（簡短自然的英文例句）。',
      `${CANDIDATE_COUNT} 個單字不得重複，回傳 JSON，不要加入 Markdown 或其他說明。`,
    ].join('\n'),
    responseSchema,
  });

  const payload = parseResponse(result);
  const seen = new Set(existing);
  const suggestions = [];
  for (const candidate of Array.isArray(payload.words) ? payload.words : []) {
    const word = String(candidate?.word || '').trim().replace(/\s+/g, ' ');
    const key = word.toLocaleLowerCase();
    const chinese = String(candidate?.chinese || '').trim();
    if (!/^[a-z][a-z'-]{1,98}$/i.test(word) || !chinese || seen.has(key)) continue;
    seen.add(key);
    suggestions.push({
      word,
      chinese: chinese.slice(0, 500),
      example: String(candidate?.example || '').trim().slice(0, 2000),
      deck: 'TOEFL',
      source: 'AI 推薦',
    });
    if (suggestions.length === count) break;
  }

  return suggestions;
}
