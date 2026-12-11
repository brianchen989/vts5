/** Import helpers for CSV, TSV, and quick manual entry. Pure data transforms. */
function splitCsvLine(line) {
  const cells = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < line.length; i += 1) {
    const char = line[i];
    if (char === '"' && quoted && line[i + 1] === '"') { cell += '"'; i += 1; }
    else if (char === '"') quoted = !quoted;
    else if (char === ',' && !quoted) { cells.push(cell.trim()); cell = ''; }
    else cell += char;
  }
  cells.push(cell.trim());
  return cells;
}

export function parseVocabText(text, defaultDeck = 'TOEFL') {
  const lines = String(text || '').replace(/^\uFEFF/, '').split(/\r?\n/).map((line) => line.trim()).filter(Boolean);
  const rows = [];
  for (const line of lines) {
    const cells = line.includes('\t') ? line.split('\t').map((cell) => cell.trim()) : splitCsvLine(line);
    const word = String(cells[0] || '').trim();
    if (!word) continue;
    if (rows.length === 0 && /^(word|單字|vocabulary)$/i.test(word)) continue;
    rows.push({
      word,
      chinese: String(cells[1] || '').trim(),
      example: String(cells[2] || '').trim(),
      deck: String(cells[3] || defaultDeck).trim() || defaultDeck,
    });
  }
  return rows;
}

export function normalizeVocabRows(rows, deck = 'TOEFL') {
  const seen = new Set();
  return rows.map((item) => typeof item === 'string' ? { word: item } : item).filter((item) => {
    const word = String(item?.word || '').trim();
    const key = word.toLocaleLowerCase();
    if (!word || seen.has(key)) return false;
    seen.add(key);
    item.word = word;
    item.deck = String(item.deck || deck).trim() || deck;
    return true;
  });
}
