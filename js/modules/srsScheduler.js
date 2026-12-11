/** Pure SRS date and queue rules. No browser UI or DOM access. */
export const REVIEW_INTERVAL_DAYS = Object.freeze([1, 3, 7, 21]);

export function localDateKey(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Taipei', year: 'numeric', month: '2-digit', day: '2-digit',
  }).format(date);
}

export function addDays(dateKey, days) {
  const [year, month, day] = dateKey.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day + days));
  return date.toISOString().slice(0, 10);
}

export function scheduleReview(vocab, result, dateKey = localDateKey()) {
  const stage = result === 'forgot' ? 1 : Math.min(5, Math.max(0, Number(vocab.stage) || 0) + 1);
  const nextReviewDate = stage === 5 ? null : addDays(dateKey, result === 'forgot' ? 1 : REVIEW_INTERVAL_DAYS[stage - 1]);
  return { ...vocab, stage, lastReviewed: dateKey, nextReviewDate };
}

export function pickNewWords(words, { drawMode = 'random', limit = 5, random = Math.random } = {}) {
  const candidates = words.filter((word) => Number(word.stage) === 0);
  if (drawMode === 'alphabetical') candidates.sort((a, b) => a.word.localeCompare(b.word));
  else candidates.sort((a, b) => (Number(a.randomKey) || random()) - (Number(b.randomKey) || random()));
  return candidates.slice(0, Math.max(0, Math.min(5, limit)));
}

export function getDueWords(words, dateKey = localDateKey()) {
  return words.filter((word) => Number(word.stage) > 0 && Number(word.stage) < 5 && word.nextReviewDate && word.nextReviewDate <= dateKey);
}
