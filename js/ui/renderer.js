/** View rendering only. All content is escaped before insertion. */
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }
function safeTextWithBold(value) {
  return escapeHtml(String(value ?? '')).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/\r?\n/g, '<br>');
}
export function renderStatusMessage(element, message, type = 'info') {
  if (!element) return;
  element.textContent = message;
  element.className = `notice${type === 'error' ? ' error' : ''}`;
  element.hidden = !message;
}
export function renderLoading(container, message = '正在準備今日學習內容…') {
  if (container) container.innerHTML = `<div class="loading-box"><span class="spinner" aria-hidden="true"></span>${escapeHtml(message)}</div>`;
}
export function renderError(container, message) {
  if (container) container.innerHTML = `<div class="error-banner"><strong>目前無法完成</strong><p>${escapeHtml(message)}</p></div>`;
}
export function clearContainer(container) { if (container) container.replaceChildren(); }

export function renderTodayList(container, newWords, dueWords) {
  if (!container) return;
  const rows = [
    ...newWords.map((item) => ({ ...item, kind: 'new', label: '新單字' })),
    ...dueWords.map((item) => ({ ...item, kind: 'review', label: '到期複習' })),
  ];
  if (!rows.length) {
    container.innerHTML = '<div class="empty-state"><span><b>今天的清單已完成 ✨</b>加入更多單字，明天繼續累積。</span></div>';
    return;
  }
  container.innerHTML = rows.map((item) => `<div class="daily-item"><span class="daily-type ${item.kind === 'review' ? 'review' : ''}">${item.label}</span><span><strong>${escapeHtml(item.word)}</strong><small>${escapeHtml(item.chinese || (item.kind === 'review' ? `第 ${item.stage} 階段複習` : item.deck || 'TOEFL'))}</small></span><span class="daily-arrow">→</span></div>`).join('');
}

export function renderVocabTable(container, words) {
  if (!container) return;
  if (!words.length) { container.innerHTML = '<div class="empty-state"><span><b>還沒有符合條件的單字</b>調整搜尋或匯入單字開始建立字庫。</span></div>'; return; }
  const stageText = (stage) => Number(stage) === 0 ? '新字' : Number(stage) === 5 ? '已熟練' : `複習 ${stage}/4`;
  container.innerHTML = `<div class="table-scroll"><table><thead><tr><th>單字</th><th>中文意思</th><th>分類</th><th>熟練度</th><th>下次複習</th></tr></thead><tbody>${words.map((word) => `<tr><td class="word-cell">${escapeHtml(word.word)}</td><td>${escapeHtml(word.chinese || '—')}</td><td><small>${escapeHtml(word.deck || 'TOEFL')}</small></td><td><span class="stage-badge ${Number(word.stage) === 5 ? 'mastered' : ''}">${stageText(word.stage)}</span></td><td><small>${escapeHtml(word.nextReviewDate || '—')}</small></td></tr>`).join('')}</tbody></table></div>`;
}

function renderArticle({ badgeText, title, content, targetWords = [], missingWords = [] }) {
  const pills = targetWords.map((word) => `<span class="word-pill">${escapeHtml(word)}</span>`).join('');
  return `<article class="article-card"><div class="article-header"><span class="section-badge">${escapeHtml(badgeText)}</span><h3 class="article-title">${escapeHtml(title)}</h3></div><div class="article-meta"><span class="meta-label">目標單字</span><div class="pill-group">${pills}</div></div><div class="article-body"><p class="article-paragraph">${safeTextWithBold(content)}</p></div>${missingWords.length ? `<p class="missing-words">漏字提醒：${escapeHtml(missingWords.join('、'))}</p>` : ''}</article>`;
}
export function renderStudySet(container, studySet) {
  if (!container || !studySet) return;
  const sections = [];
  const generationLabel = studySet.generationSource === 'gemini' ? 'Gemini 生成' : '模擬內容';
  if (studySet.seriesId) {
    const chapters = [studySet.newWordsArticle, ...(studySet.reviewArticles || [])].filter((article) => article?.seriesChapter).map((article) => article.seriesChapter);
    const chapterLabel = chapters.length ? `本次第 ${chapters[0]}${chapters.length > 1 ? `–${chapters[chapters.length - 1]}` : ''} 章` : '';
    sections.push(`<section class="series-banner"><span>連載故事</span><strong>${escapeHtml(studySet.seriesTitle || '故事系列')}</strong><small>${chapterLabel}</small></section>`);
  }
  if (studySet.newWordCards?.length) sections.push(`<section class="result-section"><div class="result-section__header"><h2>新單字學習卡</h2><span class="count-chip">${studySet.newWordCards.length} 張</span></div><div class="vocab-grid">${studySet.newWordCards.map((card, i) => `<article class="vocab-card"><div class="vocab-card__header"><span class="vocab-card__index">#${i + 1}</span><h3 class="vocab-card__word">${escapeHtml(card.word)}</h3></div><p class="vocab-card__chinese">${escapeHtml(card.chinese)}</p><div class="vocab-card__block"><span class="vocab-card__label">記憶聯想</span><p class="vocab-card__text">${escapeHtml(card.mnemonic)}</p></div><div class="vocab-card__block"><span class="vocab-card__label">托福例句</span><p class="vocab-card__example">${escapeHtml(card.example)}</p></div></article>`).join('')}</div></section>`);
  if (studySet.newWordsArticle) sections.push(`<section class="result-section"><div class="result-section__header"><h2>新單字閱讀故事</h2><span class="count-chip">${generationLabel}</span></div>${renderArticle({ badgeText: studySet.newWordsArticle.seriesChapter ? `第 ${studySet.newWordsArticle.seriesChapter} 章` : '新單字故事', ...studySet.newWordsArticle })}</section>`);
  if (studySet.reviewArticles?.length) sections.push(`<section class="result-section"><div class="result-section__header"><h2>複習閱讀故事</h2><span class="count-chip">${studySet.reviewArticles.length} 批 · ${generationLabel}</span></div>${studySet.reviewArticles.map((article) => renderArticle({ badgeText: article.seriesChapter ? `第 ${article.seriesChapter} 章 · 複習第 ${article.batchIndex} 批` : `複習第 ${article.batchIndex} 批`, ...article })).join('')}</section>`);
  container.innerHTML = sections.join('') || '<div class="empty-state">尚未有學習內容。</div>';
}
export function renderReviewOutcomes(container, words, forgotten = new Set(), remembered = new Set()) {
  if (!container) return;
  container.innerHTML = words.map((item) => {
    const key = item.id || encodeURIComponent(String(item.word).toLocaleLowerCase());
    const status = forgotten.has(key) ? 'forgotten' : remembered.has(key) ? 'remembered' : 'unselected';
    const kind = item.studyKind || (Number(item.stage) > 0 ? '到期複習' : '新單字');
    return `<article class="review-outcome ${status === 'unselected' ? '' : `is-${status}`}" data-review-outcome="${escapeHtml(key)}"><div class="review-outcome-info"><strong>${escapeHtml(item.word)}</strong><small>${escapeHtml(kind)}</small></div><div class="review-outcome-actions" role="group" aria-label="${escapeHtml(item.word)} 記憶狀態"><button type="button" class="review-choice review-choice-remembered ${status === 'remembered' ? 'is-selected' : ''}" data-review-choice="remembered" data-review-word="${escapeHtml(key)}" aria-pressed="${status === 'remembered'}">✓ 記得</button><button type="button" class="review-choice review-choice-forgotten ${status === 'forgotten' ? 'is-selected' : ''}" data-review-choice="forgotten" data-review-word="${escapeHtml(key)}" aria-pressed="${status === 'forgotten'}">× 還不熟</button></div></article>`;
  }).join('');
}
export function renderStories(container, stories) {
  if (!container) return;
  if (!stories.length) { container.innerHTML = '<div class="empty-state"><span><b>故事收藏即將開始</b>完成一次學習後，故事會保存在這裡。</span></div>'; return; }
  container.innerHTML = stories.map((story, index) => {
    const set = story.studySet || {};
    const title = set.newWordsArticle?.title || set.reviewArticles?.[0]?.title || set.newWords?.join(', ') || '單字學習故事';
    const words = [...(set.newWords || []), ...(set.reviewWords || [])];
    const series = set.seriesId ? `《${set.seriesTitle || '故事系列'}》· 第 ${set.seriesState?.chapterCount || ''} 章` : '';
    return `<button class="history-card" data-story-index="${index}"><span class="history-icon">▤</span><strong>${escapeHtml(title)}</strong><small>${escapeHtml(series ? `${series} · ` : '')}${escapeHtml(words.join('、') || '學習紀錄')} · ${escapeHtml(story.createdAt ? new Date(story.createdAt).toLocaleDateString('zh-TW') : '')}</small></button>`;
  }).join('');
}
