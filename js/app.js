/** DOM-owning application shell. Feature/data modules stay DOM-free. */
import { dataService } from './modules/dataService.js';
import { generateStudySet, DEFAULT_STYLE_PROMPT, STYLE_PRESETS } from './modules/storyGenerator.js';
import { localDateKey, pickNewWords, getDueWords } from './modules/srsScheduler.js';
import { parseVocabTextDetailed, normalizeVocabRows } from './modules/vocabImporter.js';
import { renderTodayList, renderVocabTable, renderStudySet, renderStories, renderReviewOutcomes, renderLoading, renderError, renderStatusMessage } from './ui/renderer.js';
import { getApiKey, clearApiKey, getGeminiApiKey, isGeminiApiKeyRemembered, saveGeminiApiKey, clearGeminiApiKey, getStylePrompt, clearStylePrompt } from './utils/storage.js';
import { verifyGeminiApiKey, askDefaultGeminiHelp } from './modules/geminiService.js';
import { generateAiWords } from './modules/aiWordGenerator.js';

const titles = { today: '今日學習', vocab: '我的單字庫', study: '今日學習內容', history: '故事紀錄', settings: '偏好設定' };
const helpFaq = {
  start: {
    title: '怎麼開始學習？',
    steps: ['先在「我的單字庫」新增單字；也可以從今日學習頁右側的「新增學習單字」快速加入。', '回到「今日學習」，確認今日新字與待複習清單。', '按「開始今日學習」，閱讀字卡和故事，完成最後的複習標記。'],
    action: '前往今日學習', view: 'today', target: 'start-study',
  },
  'add-word': {
    title: '怎麼新增單字？',
    steps: ['在今日學習頁的「新增學習單字」輸入英文單字和選填的中文意思，再按「加入單字」。', '或前往「我的單字庫」，選擇「匯入單字」用 CSV／TXT 匯入，也可以手動新增多個單字。', '需要推薦單字時，可在單字庫按「AI 新增 5 個單字」；共享服務會受用量限制。'],
    action: '前往我的單字庫', view: 'vocab', target: 'open-import',
  },
  'api-key': {
    title: '如何設定自己的 API Key？',
    steps: ['開啟「偏好設定」，找到 Gemini API Key 區塊。', '在 Google AI Studio 建立 Key，貼到輸入欄；可選擇是否記住在這台裝置。', '按「測試並儲存」。個人 Key 儲存在此瀏覽器，之後生成會優先使用；不設定時會使用網站共享服務。'],
    action: '前往偏好設定', view: 'settings', target: 'gemini-key-input',
  },
  'story-style': {
    title: '如何調整故事風格？',
    steps: ['前往「偏好設定」，找到「故事風格」。', '點選風格標籤即可選取或取消，最多可同時選 3 種；設定會自動儲存。', '想指定主題或氛圍，可填寫「自訂故事提示」；要設定世界觀或角色，請展開「進階故事設定」。'],
    action: '前往故事風格設定', view: 'settings', target: 'style-options',
  },
};
let user, settings, vocab = [], stories = [], vocabLists = [], activeVocabListId = 'default', currentStudySet, currentStudyRunId, activeWords = [], forgottenWordIds = new Set(), rememberedWordIds = new Set(), toastTimer, vocabListDialogMode;
let settingsSaveQueue = Promise.resolve(), pendingSettingsPatch = {}, settingsSaveRevision = 0;
let storyStyleDraft = new Set(), onboardingHiddenThisSession = false;
const byId = (id) => document.getElementById(id);
const dueToday = () => getDueWords(vocab, localDateKey());
const newToday = () => pickNewWords(vocab, { drawMode: settings.drawMode });

function toast(message) {
  const node = byId('toast'); node.textContent = message; node.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => node.classList.remove('show'), 2400);
}
function setAssistantImageState(state) {
  document.querySelectorAll('[data-assistant-image]').forEach((image) => {
    const imageState = image.classList.contains('help-toggle-image')
      ? 'idle'
      : (state === 'open' || state === 'thinking' ? 'thinking' : state);
    image.dataset.assistantState = imageState;
    image.src = `./assets/assistant/${imageState}.png`;
  });
}
function showHelpFaq(key) {
  const item = helpFaq[key];
  if (!item) return;
  const answer = byId('help-faq-answer');
  answer.replaceChildren();
  const heading = document.createElement('h3');
  heading.textContent = item.title;
  const steps = document.createElement('ol');
  item.steps.forEach((step) => {
    const li = document.createElement('li');
    li.textContent = step;
    steps.append(li);
  });
  const action = document.createElement('button');
  action.type = 'button';
  action.className = 'button button-primary';
  action.dataset.helpGo = item.view;
  action.dataset.helpTarget = item.target;
  action.textContent = item.action;
  answer.append(heading, steps, action);
  answer.hidden = false;
}
function appendHelpMessage(text, role, withSettingsLink = false) {
  const message = document.createElement('div');
  message.className = `help-message help-message-${role}`;
  const paragraph = document.createElement('p');
  paragraph.textContent = text;
  message.append(paragraph);
  if (withSettingsLink) {
    const link = document.createElement('button');
    link.type = 'button';
    link.className = 'help-inline-link';
    link.dataset.helpGo = 'settings';
    link.dataset.helpTarget = 'gemini-key-input';
    link.textContent = '查看偏好設定';
    message.append(link);
  }
  byId('help-chat-messages').append(message);
  message.scrollIntoView({ block: 'end', behavior: 'smooth' });
}
function navigate(view) {
  if (!titles[view]) return;
  document.querySelectorAll('.view').forEach((node) => node.classList.toggle('is-visible', node.id === `view-${view}`));
  document.querySelectorAll('.nav-item').forEach((node) => node.classList.toggle('is-active', node.dataset.view === view));
  byId('page-title').textContent = titles[view];
  document.querySelector('.sidebar').classList.remove('is-open');
  if (view === 'vocab') refreshVocab();
  if (view === 'history') refreshStories();
  if (view === 'today') refreshDashboard();
  if (view === 'settings') refreshGeminiKeyUI();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function updateStats() {
  byId('stat-total').textContent = vocab.length;
  byId('stat-new').textContent = newToday().length;
  byId('stat-due').textContent = dueToday().length;
  byId('stat-mastered').textContent = vocab.filter((item) => Number(item.stage) === 5).length;
}
function refreshDashboard() {
  updateStats();
  const newWords = newToday(), due = dueToday();
  renderTodayList(byId('today-list'), newWords, due);
  const activeListName = vocabLists.find((list) => list.id === activeVocabListId)?.name;
  const hasStudyItems = newWords.length + due.length > 0;
  byId('daily-summary').textContent = hasStudyItems
    ? `${activeListName ? `「${activeListName}」· ` : ''}今日 ${newWords.length} 個新字、${due.length} 個待複習`
    : `${activeListName ? `「${activeListName}」目前沒有` : '目前沒有'}待學習單字；可先準備新單字。`;
  const startButton = byId('start-study');
  startButton.dataset.action = hasStudyItems ? 'study' : 'add-words';
  startButton.innerHTML = hasStudyItems
    ? `開始今日學習（${newWords.length + due.length}） <span>→</span>`
    : 'AI 新增 5 個單字 <span>→</span>';
  startButton.disabled = false;
  updateFirstUseGuide();
  byId('recent-stories').innerHTML = stories.slice(0, 3).map((story, index) => {
    const set = story.studySet || {};
    const title = set.newWordsArticle?.title || set.reviewArticles?.[0]?.title || set.newWords?.join(', ') || '單字學習故事';
    const series = set.seriesId ? `《${set.seriesTitle || '故事系列'}》· 第 ${set.seriesState?.chapterCount || ''} 章 · ` : '';
    return `<button class="recent-story" data-recent-index="${index}"><strong>${escapeHtml(title)}</strong><small>${escapeHtml(series)}${escapeHtml([...(set.newWords || []), ...(set.reviewWords || [])].join('、'))}</small></button>`;
  }).join('') || '<div class="empty-state"><span>完成一次學習，故事就會收藏在這裡。</span></div>';
}
function onboardingDismissed() {
  if (onboardingHiddenThisSession || !user) return onboardingHiddenThisSession;
  try { return globalThis.localStorage?.getItem(`vocatale-first-use-${user.uid}`) === 'dismissed'; }
  catch { return false; }
}
function updateFirstUseGuide() {
  const guide = byId('first-use-guide');
  if (!guide) return;
  guide.hidden = vocab.length > 0 || onboardingDismissed();
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]); }
function refreshVocab() {
  const query = byId('vocab-search').value.trim().toLowerCase();
  const deck = byId('deck-filter').value, stage = byId('stage-filter').value;
  const stages = stage ? stage.split(',').map(Number) : null;
  const filtered = vocab.filter((item) => (!query || `${item.word} ${item.chinese || ''}`.toLowerCase().includes(query)) && (!deck || item.deck === deck) && (!stages || stages.includes(Number(item.stage))));
  renderVocabTable(byId('vocab-table-wrap'), filtered);
  const decks = [...new Set(vocab.map((item) => item.deck || 'TOEFL'))].sort();
  const select = byId('deck-filter'), current = select.value;
  select.innerHTML = '<option value="">所有分類</option>' + decks.map((name) => `<option value="${escapeHtml(name)}">${escapeHtml(name)}</option>`).join('');
  select.value = decks.includes(current) ? current : '';
}
function refreshVocabLists() {
  const select = byId('vocab-list-select');
  select.innerHTML = vocabLists.map((list) => `<option value="${escapeHtml(list.id)}">${escapeHtml(list.name)}</option>`).join('');
  select.value = activeVocabListId;
  byId('rename-vocab-list').disabled = !vocabLists.some((list) => list.id === activeVocabListId);
  byId('delete-vocab-list').disabled = activeVocabListId === 'default' || !vocabLists.some((list) => list.id === activeVocabListId);
  const current = vocabLists.find((list) => list.id === activeVocabListId);
  byId('vocab-list-summary').textContent = current
    ? `目前單字庫：${current.name} · ${vocab.length} 個單字；複習進度各自保存。`
    : '正在載入單字庫…';
}
function renderStoryStylePicker() {
  const container = byId('story-style-options');
  container.innerHTML = STYLE_PRESETS.map((preset) => {
    const selected = storyStyleDraft.has(preset.id);
    return `<button type="button" class="style-option ${selected ? 'is-active' : ''}" data-story-style="${escapeHtml(preset.id)}" aria-pressed="${selected}">${escapeHtml(preset.label)}</button>`;
  }).join('');
  byId('story-style-dialog-error').textContent = '';
}
function openStoryStylePicker() {
  storyStyleDraft = new Set(settings.selectedTags || []);
  if (storyStyleDraft.size === 0) storyStyleDraft.add(STYLE_PRESETS[0].id);
  renderStoryStylePicker();
  byId('story-style-dialog').showModal();
}
function buildStoryStylePrompt(selectedTags) {
  const presetPrompt = (tags) => tags
    .map((tag) => STYLE_PRESETS.find((preset) => preset.id === tag)?.prompt)
    .filter(Boolean)
    .join('\n');
  const savedPrompt = String(settings.stylePrompt || '').trim();
  const oldPresetPrompt = presetPrompt(settings.selectedTags || []);
  const customPrompt = oldPresetPrompt && savedPrompt.startsWith(oldPresetPrompt)
    ? savedPrompt.slice(oldPresetPrompt.length).trim()
    : savedPrompt;
  return [presetPrompt(selectedTags), customPrompt].filter(Boolean).join('\n') || DEFAULT_STYLE_PROMPT;
}
function updateReviewSummary() {
  const forgottenCount = forgottenWordIds.size;
  const rememberedCount = rememberedWordIds.size;
  const unselectedCount = Math.max(0, activeWords.length - forgottenCount - rememberedCount);
  byId('review-selection-summary').textContent = `✓ 已記得 ${rememberedCount} 個　× 還不熟 ${forgottenCount} 個${unselectedCount ? `　尚未選 ${unselectedCount} 個（完成時視為記得）` : ''}`;
}
function renderStudyFailure(error, styleTags, generationFinished) {
  const container = byId('study-feedback');
  const message = error?.message || '無法準備學習內容，請再試一次。';
  const isBusy = /\b503\b/.test(message);
  const isLimited = /\b429\b/.test(message);
  const banner = document.createElement('div');
  banner.className = 'error-banner study-error-banner';
  const title = document.createElement('strong');
  title.textContent = generationFinished ? '故事已產生，但未完成儲存' : '目前無法完成';
  const description = document.createElement('p');
  description.textContent = generationFinished
    ? '請檢查網路後回到今日學習；系統未更新這次的複習進度。'
    : isBusy
      ? 'Gemini 暫時繁忙，文章尚未完成。你可以重試，或改用自己的 API Key。'
      : isLimited
        ? '目前生成次數已達暫時上限，請稍後重試，或使用自己的 API Key。'
        : '生成沒有完成，請重試或查看錯誤詳情。';
  banner.append(title, description);

  const details = document.createElement('details');
  const summary = document.createElement('summary');
  summary.textContent = '查看錯誤詳情';
  const detailText = document.createElement('p');
  detailText.textContent = message;
  details.append(summary, detailText);
  banner.append(details);

  const actions = document.createElement('div');
  actions.className = 'study-error-actions';
  if (!generationFinished) {
    const retry = document.createElement('button');
    retry.type = 'button';
    retry.className = 'button button-primary';
    retry.textContent = '重試生成';
    retry.addEventListener('click', () => startStudy(styleTags));
    actions.append(retry);
  }
  if (!getGeminiApiKey()) {
    const settingsLink = document.createElement('button');
    settingsLink.type = 'button';
    settingsLink.className = 'button button-quiet';
    settingsLink.textContent = '前往偏好設定輸入自己的 API Key';
    settingsLink.addEventListener('click', () => navigate('settings'));
    actions.append(settingsLink);
  }
  if (generationFinished) {
    const home = document.createElement('button');
    home.type = 'button';
    home.className = 'button button-quiet';
    home.textContent = '回今日總覽';
    home.addEventListener('click', () => navigate('today'));
    actions.append(home);
  }
  banner.append(actions);
  container.replaceChildren(banner);
}
function refreshStories() { renderStories(byId('history-list'), stories); }
async function syncData() {
  [vocab, stories] = await Promise.all([dataService.getVocab(activeVocabListId), dataService.getStories()]);
  refreshVocabLists();
  refreshDashboard();
}
function updateStyles() {
  const chosen = new Set(settings.selectedTags || []);
  byId('style-options').innerHTML = STYLE_PRESETS.map((preset) => `<button class="style-option ${chosen.has(preset.id) ? 'is-active' : ''}" data-style="${preset.id}" aria-pressed="${chosen.has(preset.id)}">${escapeHtml(preset.label)}</button>`).join('');
  document.querySelectorAll('[data-draw-mode]').forEach((button) => button.classList.toggle('is-active', button.dataset.drawMode === settings.drawMode));
  byId('style-prompt').value = settings.stylePrompt || '';
  byId('advanced-story-world').value = settings.advancedStoryWorld || '';
  byId('advanced-story-characters').value = settings.advancedStoryCharacters || '';
  byId('story-continuity').checked = settings.storyContinuityEnabled === true;
  const series = settings.storySeriesState;
  byId('series-status').textContent = series
    ? `目前系列：《${series.title}》· 已完成 ${series.chapterCount || 0} 章。${settings.storyContinuityEnabled ? '下一篇會接續前情。' : '目前已關閉連載；重新開啟即可接續。'}`
    : settings.storyContinuityEnabled ? '尚未建立系列；下一篇故事會成為第 1 章。' : '目前尚未建立系列。';
  byId('new-story-series').hidden = !series;
}
async function saveSettings(patch) {
  settings = { ...settings, ...patch };
  pendingSettingsPatch = { ...pendingSettingsPatch, ...patch };
  const revision = ++settingsSaveRevision;
  updateStyles(); refreshDashboard();
  byId('settings-status').className = 'muted';
  byId('settings-status').textContent = '正在儲存…';
  byId('retry-settings').hidden = true;

  const operation = settingsSaveQueue.catch(() => {}).then(async () => {
    const batch = pendingSettingsPatch;
    pendingSettingsPatch = {};
    try {
      await dataService.saveSettings(batch);
    } catch (error) {
      pendingSettingsPatch = { ...batch, ...pendingSettingsPatch };
      throw error;
    }
  });
  settingsSaveQueue = operation;
  try {
    await operation;
    if (revision === settingsSaveRevision) {
      byId('settings-status').className = 'muted';
      byId('settings-status').textContent = dataService.isCloudMode() ? '設定已同步至雲端。' : '設定已儲存於此瀏覽器。';
      byId('retry-settings').hidden = true;
    }
    return settings;
  } catch (error) {
    if (revision === settingsSaveRevision) {
      byId('settings-status').className = 'notice error';
      byId('settings-status').textContent = `設定未儲存：${error.message || '發生錯誤'}。請檢查網路後重試。`;
      byId('retry-settings').hidden = false;
    }
    return null;
  }
}
function setUserUI() {
  const initial = (user.email || '學').slice(0, 1).toUpperCase();
  byId('profile-name').textContent = user.displayName || '學習者';
  byId('profile-email').textContent = user.email;
  byId('top-avatar').textContent = initial;
  document.querySelector('.avatar').textContent = initial;
  const cloud = dataService.isCloudMode();
  const label = cloud ? 'Google 帳號' : '模擬登入';
  byId('mode-pill').innerHTML = `<i></i>${label}`;
  byId('account-mode').innerHTML = `<i></i>${label}`;
  byId('account-description').textContent = cloud
    ? '已使用 Google 帳號登入。偏好設定、單字庫、複習進度與故事紀錄會儲存在雲端，登入同一帳號即可在其他裝置查看。'
    : '目前使用本機模擬帳號；設定、字庫、複習進度和故事僅保存在這個瀏覽器。';
  byId('switch-user').hidden = true;
}
function setGeminiKeyStatus(message, error = false) {
  const status = byId('gemini-key-status');
  status.textContent = message;
  status.classList.toggle('error', error);
}
function refreshAiKeyNotice() {
  const hasPersonalKey = Boolean(getGeminiApiKey());
  byId('ai-key-notice-text').textContent = hasPersonalKey
    ? '目前使用你在此瀏覽器設定的個人 API Key。'
    : '目前使用網站預設 API Key；尖峰時可能因共享額度已滿而無法生成。';
  byId('ai-key-settings-link').hidden = hasPersonalKey;
}
function refreshGeminiKeyUI() {
  const saved = Boolean(getGeminiApiKey());
  byId('remember-gemini-key').checked = isGeminiApiKeyRemembered();
  byId('clear-gemini-key').hidden = !saved;
  if (saved) setGeminiKeyStatus(`已在此瀏覽器設定 Gemini Key（${isGeminiApiKeyRemembered() ? '記住此裝置' : '僅此分頁工作階段'}）。Key 不會顯示在畫面，也不會同步到 Firebase。`);
  else setGeminiKeyStatus('尚未設定個人 Key；生成時會使用網站提供的 Gemini 服務，並受用量限制。');
  refreshAiKeyNotice();
}
function showAuthScreen(message = dataService.isFirebaseConfigured
  ? '使用 Google 帳號登入，讓你的設定、字庫、複習進度與故事紀錄在各裝置保持同步。'
  : '先以模擬帳號預覽操作。要啟用 Google 登入與跨裝置同步，請先依 README 設定 Firebase。') {
  byId('app-shell').hidden = true;
  byId('auth-screen').hidden = false;
  byId('auth-description').textContent = message;
  byId('auth-error').hidden = true;
  byId('google-sign-in').hidden = !dataService.isFirebaseConfigured;
  const hint = byId('firebase-setup-hint');
  hint.hidden = dataService.isFirebaseConfigured && !dataService.getSetupError();
  hint.textContent = dataService.isFirebaseConfigured
    ? (dataService.getSetupError()?.message || '')
    : '尚未設定 Firebase。Google 登入與跨裝置同步需先依 README 建立 Firebase 專案並填入網頁設定。';
}
async function migrateLegacyStyle() {
  const oldPrompt = getStylePrompt();
  if (!settings.stylePrompt && oldPrompt) {
    if (await saveSettings({ stylePrompt: oldPrompt })) clearStylePrompt();
  }
  byId('old-key-notice').hidden = !getApiKey();
}
async function openWorkspace(me) {
  user = me.user;
  settings = me.settings;
  activeVocabListId = settings.activeVocabListId || 'default';
  vocab = [];
  stories = [];
  byId('auth-screen').hidden = true;
  byId('app-shell').hidden = false;
  refreshAiKeyNotice();
  setUserUI(); updateStyles(); refreshDashboard();
  try {
    vocabLists = await dataService.getVocabLists();
    if (!vocabLists.some((list) => list.id === activeVocabListId)) {
      activeVocabListId = 'default';
      await saveSettings({ activeVocabListId });
    }
    refreshVocabLists();
    try { await migrateLegacyStyle(); }
    catch (error) { byId('settings-status').textContent = `舊風格設定尚未遷移：${error.message}`; }
    setUserUI(); updateStyles(); await syncData(); refreshVocab(); refreshStories();
  } catch (error) {
    byId('app-notice').hidden = false;
    byId('app-notice').classList.add('error');
    byId('app-notice').textContent = `無法載入帳號資料：${error.message}`;
  }
}
async function handleStartStudy() {
  if (!newToday().length && !dueToday().length) {
    navigate('vocab');
    await addAiWords();
    return;
  }
  openStoryStylePicker();
}
async function startStudy(styleTags = [...storyStyleDraft]) {
  const fresh = newToday(), due = dueToday();
  const newWords = fresh.map((item) => item.word), reviewWords = due.map((item) => item.word);
  if (!newWords.length && !reviewWords.length) { toast('今天的學習清單已完成'); return; }
  const selectedStyleTags = [...styleTags];
  const stylePrompt = buildStoryStylePrompt(selectedStyleTags);
  activeWords = [
    ...fresh.map((item) => ({ ...item, studyKind: '新單字' })),
    ...due.map((item) => ({ ...item, studyKind: '到期複習' })),
  ];
  forgottenWordIds = new Set();
  rememberedWordIds = new Set();
  currentStudyRunId = null;
  currentStudySet = null;
  navigate('study'); byId('review-actions').hidden = true;
  renderLoading(byId('study-feedback'), '正在準備單字卡與故事…');
  byId('study-content').replaceChildren();
  let generationFinished = false;
  try {
    currentStudySet = await generateStudySet(newWords, reviewWords, {
      stylePrompt,
      storyContinuityEnabled: settings.storyContinuityEnabled === true,
      storySeriesState: settings.storySeriesState || null,
      advancedStoryWorld: settings.advancedStoryWorld || '',
      advancedStoryCharacters: settings.advancedStoryCharacters || '',
      onProgress: (message) => renderLoading(byId('study-feedback'), message),
    });
    generationFinished = true;
    renderStudySet(byId('study-content'), currentStudySet);
    const savedStory = await dataService.saveStory(currentStudySet, activeWords);
    if (currentStudySet.seriesState) {
      settings = { ...settings, storySeriesState: currentStudySet.seriesState };
      updateStyles();
    }
    currentStudyRunId = savedStory.studyRunId;
    stories = await dataService.getStories();
    byId('study-feedback').replaceChildren();
    renderReviewOutcomes(byId('review-outcomes'), activeWords, forgottenWordIds, rememberedWordIds);
    byId('review-actions-title').textContent = reviewWords.length ? '完成今天的複習' : '完成本次學習';
    byId('complete-review').textContent = reviewWords.length ? '完成並更新複習進度' : '完成學習並更新進度';
    updateReviewSummary();
    byId('review-actions').hidden = false;
  } catch (error) { renderStudyFailure(error, selectedStyleTags, generationFinished); }
}
async function finishReviews() {
  if (!currentStudyRunId) { toast('找不到本次學習紀錄，請重新開始今日學習。'); return; }
  const button = byId('complete-review'); button.disabled = true;
  try {
    const result = await dataService.completeStudyRun(currentStudyRunId, [...forgottenWordIds]);
    vocab = await dataService.getVocab(activeVocabListId);
    byId('review-actions').hidden = true;
    toast(result.alreadyCompleted ? '這次學習已完成，進度沒有重複更新' : '完成了，單字複習進度已更新');
    navigate('today');
  } catch (error) {
    renderError(byId('study-feedback'), error.message || '更新複習進度失敗，請稍後重試。');
  } finally { button.disabled = false; }
}
async function addWords(rows, deck, source = '手動新增', parseIssues = { invalidCount: 0, duplicateCount: 0 }) {
  rows.forEach((row) => { row.source = source; });
  const normalized = normalizeVocabRows(rows, deck);
  if (!normalized.length) { byId('import-message').textContent = `找不到可匯入的單字；格式錯誤 ${parseIssues.invalidCount} 筆。請確認內容。`; return; }
  const result = await dataService.importVocab(normalized, deck, activeVocabListId);
  byId('import-message').textContent = `匯入完成：新增 ${result.addedCount} 個，略過重複 ${result.skippedCount + parseIssues.duplicateCount} 個，格式錯誤 ${parseIssues.invalidCount} 筆。`;
  vocab = await dataService.getVocab(activeVocabListId); refreshVocab(); refreshVocabLists(); refreshDashboard(); toast(`成功新增 ${result.addedCount} 個單字`);
}
async function addAiWords(button = byId('generate-ai-words'), status = byId('ai-word-status')) {
  const buttons = [...new Set([button, byId('generate-ai-words'), byId('quick-generate-ai-words')].filter(Boolean))];
  const buttonLabels = new Map(buttons.map((item) => [item, item.textContent]));
  buttons.forEach((item) => { item.disabled = true; });
  button.textContent = '✦ 正在生成…';
  status.classList.remove('error');
  status.textContent = 'AI 正在挑選 TOEFL 單字並撰寫中文解釋…';
  try {
    const suggestions = await generateAiWords(vocab, 5);
    if (!suggestions.length) {
      status.textContent = '這次推薦的單字都已在目前單字庫中，請再按一次取得不同單字。';
      return;
    }
    const result = await dataService.importVocab(suggestions, 'TOEFL', activeVocabListId);
    await syncData();
    refreshVocab();
    const added = result.addedCount;
    const message = added === 5
      ? `已新增 5 個 TOEFL 單字至「${vocabLists.find((list) => list.id === activeVocabListId)?.name || '目前單字庫'}」。`
      : `已新增 ${added} 個單字；其餘候選字已存在目前單字庫。`;
    status.textContent = message;
    toast(message);
  } catch (error) {
    status.classList.add('error');
    status.textContent = error.message || 'AI 單字生成失敗，請稍後再試。';
  } finally {
    buttons.forEach((item) => {
      item.disabled = false;
      item.textContent = buttonLabels.get(item);
    });
  }
}
function openVocabListDialog(mode) {
  vocabListDialogMode = mode;
  const current = vocabLists.find((list) => list.id === activeVocabListId);
  byId('vocab-list-dialog-title').textContent = mode === 'create' ? '建立單字庫' : '重新命名單字庫';
  byId('vocab-list-name').value = mode === 'rename' ? current?.name || '' : '';
  byId('vocab-list-dialog-error').textContent = '';
  byId('vocab-list-dialog').showModal();
  byId('vocab-list-name').focus();
}
async function saveVocabList(event) {
  event.preventDefault();
  const button = byId('save-vocab-list');
  button.disabled = true;
  try {
    const name = byId('vocab-list-name').value;
    if (vocabListDialogMode === 'create') {
      const list = await dataService.createVocabList(name);
      vocabLists = await dataService.getVocabLists();
      activeVocabListId = list.id;
      await saveSettings({ activeVocabListId });
      byId('vocab-search').value = '';
      byId('deck-filter').value = '';
      byId('stage-filter').value = '';
      await syncData(); refreshVocab();
      toast(`已建立「${list.name}」`);
    } else {
      const list = await dataService.renameVocabList(activeVocabListId, name);
      vocabLists = await dataService.getVocabLists();
      refreshVocabLists();
      toast(`已重新命名為「${list.name}」`);
    }
    byId('vocab-list-dialog').close();
  } catch (error) {
    byId('vocab-list-dialog-error').textContent = error.message || '無法儲存單字庫，請再試一次。';
  } finally { button.disabled = false; }
}
async function removeActiveVocabList() {
  const list = vocabLists.find((item) => item.id === activeVocabListId);
  if (!list || list.id === 'default') return;
  if (!window.confirm(`確定刪除「${list.name}」嗎？其中的單字與複習進度會一併刪除，未完成的複習也需要重新開始。`)) return;
  const button = byId('delete-vocab-list'); button.disabled = true;
  try {
    const result = await dataService.deleteVocabList(list.id);
    vocabLists = await dataService.getVocabLists();
    activeVocabListId = 'default';
    await saveSettings({ activeVocabListId });
    byId('deck-filter').value = '';
    await syncData(); refreshVocab();
    toast(`已刪除單字庫及 ${result.deletedCount} 個單字`);
  } catch (error) {
    toast(error.message || '無法刪除單字庫，請再試一次。');
  } finally { button.disabled = activeVocabListId === 'default'; }
}
function showRecentStory(index) {
  const story = stories[index]; if (!story) return;
  navigate('history'); const detail = byId('history-detail'); detail.hidden = false; renderStudySet(detail, story.studySet); detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
}
function escapeHtmlDate(date) { return date.toLocaleDateString('zh-TW', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'long' }); }

function bindEvents() {
  const helpPanel = byId('help-panel');
  const setHelpOpen = (open) => {
    helpPanel.hidden = !open;
    byId('help-toggle').setAttribute('aria-expanded', String(open));
    byId('help-toggle').setAttribute('aria-label', open ? '關閉 VocaTale 使用助手' : '開啟 VocaTale 使用助手');
    if (open) {
      setAssistantImageState('open');
      byId('help-faq-view').hidden = false;
      byId('help-chat-view').hidden = true;
      document.querySelector('.help-faq-list button')?.focus();
    } else {
      setAssistantImageState('idle');
      byId('help-toggle').focus();
    }
  };
  document.querySelectorAll('[data-assistant-image]').forEach((image) => {
    const fallback = image.parentElement.querySelector(image.classList.contains('help-toggle-image') ? '.help-toggle-fallback' : '.help-avatar-fallback');
    image.addEventListener('load', () => { image.hidden = false; if (fallback) fallback.hidden = true; });
    image.addEventListener('error', () => { image.hidden = true; if (fallback) fallback.hidden = false; });
    if (image.complete && image.naturalWidth > 0) { image.hidden = false; if (fallback) fallback.hidden = true; }
  });
  byId('help-toggle').addEventListener('click', () => setHelpOpen(helpPanel.hidden));
  byId('help-close').addEventListener('click', () => setHelpOpen(false));
  document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !helpPanel.hidden) setHelpOpen(false); });
  document.querySelector('.help-faq-list').addEventListener('click', (event) => {
    const button = event.target.closest('[data-help-faq]');
    if (button) showHelpFaq(button.dataset.helpFaq);
  });
  byId('help-ask-ai').addEventListener('click', () => {
    byId('help-faq-view').hidden = true;
    byId('help-chat-view').hidden = false;
    byId('help-question').focus();
  });
  byId('help-back-faq').addEventListener('click', () => {
    byId('help-chat-view').hidden = true;
    byId('help-faq-view').hidden = false;
    document.querySelector('.help-faq-list button')?.focus();
  });
  byId('help-chat-form').addEventListener('submit', async (event) => {
    event.preventDefault();
    const input = byId('help-question');
    const question = input.value.trim();
    if (!question) return;
    const send = byId('help-send');
    const currentView = document.querySelector('.view.is-visible')?.id.replace('view-', '') || 'today';
    const page = titles[currentView] || 'VocaTale';
    appendHelpMessage(question, 'user');
    input.value = '';
    send.disabled = true;
    input.disabled = true;
    setAssistantImageState('thinking');
    try {
      const answer = await askDefaultGeminiHelp({ question, page });
      setAssistantImageState('reply');
      appendHelpMessage(answer, 'assistant');
    } catch (error) {
      setAssistantImageState('open');
      appendHelpMessage(`${error.message || '目前無法回答。'}你可以稍後再試，或查看偏好設定；基本操作也可以從常見問題查詢。`, 'assistant', true);
    } finally {
      send.disabled = false;
      input.disabled = false;
      input.focus();
    }
  });
  byId('help-panel').addEventListener('click', (event) => {
    const button = event.target.closest('[data-help-go]');
    if (!button) return;
    const view = button.dataset.helpGo;
    const target = button.dataset.helpTarget;
    setHelpOpen(false);
    navigate(view);
    if (target === 'open-import') byId('open-import').click();
    requestAnimationFrame(() => {
      const targetNode = target === 'style-options'
        ? document.querySelector('#style-options .style-option')
        : byId(target);
      targetNode?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      targetNode?.focus({ preventScroll: true });
    });
  });
  byId('mock-sign-in').addEventListener('click', async () => {
    byId('mock-sign-in').disabled = true;
    try { await openWorkspace(await dataService.signInMock()); }
    catch (error) { byId('auth-error').textContent = error.message; byId('auth-error').hidden = false; }
    finally { byId('mock-sign-in').disabled = false; }
  });
  byId('google-sign-in').addEventListener('click', async () => {
    const button = byId('google-sign-in');
    button.disabled = true;
    byId('auth-error').hidden = true;
    try { await openWorkspace(await dataService.signInGoogle()); }
    catch (error) {
      const messages = {
        'auth/popup-closed-by-user': '登入視窗已關閉，想登入時可以再試一次。',
        'auth/unauthorized-domain': '這個網站網域尚未加入 Firebase 的授權網域。請依 README 將目前網址加入 Authorized domains。',
        'auth/popup-blocked': '瀏覽器擋住登入視窗了，請允許此網站開啟彈出視窗後重試。',
      };
      byId('auth-error').textContent = messages[error.code] || error.message || 'Google 登入失敗，請稍後再試。';
      byId('auth-error').hidden = false;
    } finally { button.disabled = false; }
  });
  byId('clear-old-api-key').addEventListener('click', () => {
    clearApiKey();
    byId('old-key-notice').hidden = true;
    toast('已清除舊版本機 Gemini API Key');
  });
  byId('toggle-gemini-key').addEventListener('click', (event) => {
    const input = byId('gemini-key-input');
    input.type = input.type === 'password' ? 'text' : 'password';
    event.currentTarget.textContent = input.type === 'password' ? '顯示' : '隱藏';
  });
  byId('test-save-gemini-key').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    const key = byId('gemini-key-input').value.trim();
    if (!key) { setGeminiKeyStatus('請先貼上你的 Gemini API Key。', true); return; }
    button.disabled = true;
    setGeminiKeyStatus('正在確認 Key 和 Gemini 模型連線…');
    try {
      await verifyGeminiApiKey(key, 'gemini-3.5-flash-lite');
      saveGeminiApiKey(key, byId('remember-gemini-key').checked);
      byId('gemini-key-input').value = '';
      refreshGeminiKeyUI();
      setGeminiKeyStatus('Key 測試成功並已儲存。之後生成文章會呼叫 Gemini，使用你的 Gemini 額度。');
    } catch (error) {
      setGeminiKeyStatus(error.message || 'Key 測試失敗，請確認 Key 和網路連線。', true);
    } finally { button.disabled = false; }
  });
  byId('clear-gemini-key').addEventListener('click', () => {
    clearGeminiApiKey();
    byId('gemini-key-input').value = '';
    refreshGeminiKeyUI();
    toast('已清除此瀏覽器的 Gemini Key');
  });
  byId('ai-key-settings-link').addEventListener('click', () => navigate('settings'));
  byId('vocab-list-select').addEventListener('change', async (event) => {
    const nextListId = event.currentTarget.value;
    try {
      const saved = await saveSettings({ activeVocabListId: nextListId });
      if (!saved) throw new Error('偏好設定尚未儲存，請重試後再切換單字庫。');
      activeVocabListId = nextListId;
      byId('vocab-search').value = '';
      byId('deck-filter').value = '';
      byId('stage-filter').value = '';
      await syncData(); refreshVocab();
    } catch (error) {
      byId('vocab-list-select').value = activeVocabListId;
      toast(error.message || '無法切換單字庫。');
    }
  });
  byId('create-vocab-list').addEventListener('click', () => openVocabListDialog('create'));
  byId('rename-vocab-list').addEventListener('click', () => openVocabListDialog('rename'));
  byId('delete-vocab-list').addEventListener('click', removeActiveVocabList);
  byId('vocab-list-form').addEventListener('submit', saveVocabList);
  byId('cancel-vocab-list').addEventListener('click', () => byId('vocab-list-dialog').close());
  byId('first-use-add-words').addEventListener('click', () => navigate('vocab'));
  byId('dismiss-first-use').addEventListener('click', () => {
    onboardingHiddenThisSession = true;
    try { globalThis.localStorage?.setItem(`vocatale-first-use-${user?.uid || 'preview'}`, 'dismissed'); } catch {}
    updateFirstUseGuide();
  });
  byId('story-style-options').addEventListener('click', (event) => {
    const button = event.target.closest('[data-story-style]');
    if (!button) return;
    const id = button.dataset.storyStyle;
    if (storyStyleDraft.has(id)) {
      if (storyStyleDraft.size === 1) {
        byId('story-style-dialog-error').textContent = '請至少選擇一種故事風格。';
        return;
      }
      storyStyleDraft.delete(id);
    } else if (storyStyleDraft.size < 3) storyStyleDraft.add(id);
    else {
      byId('story-style-dialog-error').textContent = '最多選擇 3 種故事風格。';
      return;
    }
    renderStoryStylePicker();
  });
  byId('cancel-story-style').addEventListener('click', () => byId('story-style-dialog').close());
  byId('confirm-story-style').addEventListener('click', async () => {
    if (!storyStyleDraft.size) {
      byId('story-style-dialog-error').textContent = '請至少選擇一種故事風格。';
      return;
    }
    const selected = [...storyStyleDraft];
    byId('story-style-dialog').close();
    await startStudy(selected);
  });
  document.querySelectorAll('.nav-item').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.view)));
  document.querySelectorAll('[data-go]').forEach((button) => button.addEventListener('click', () => navigate(button.dataset.go)));
  byId('mobile-menu').addEventListener('click', () => document.querySelector('.sidebar').classList.toggle('is-open'));
  byId('start-study').addEventListener('click', handleStartStudy);
  byId('generate-ai-words').addEventListener('click', () => addAiWords());
  byId('quick-generate-ai-words').addEventListener('click', (event) => addAiWords(event.currentTarget, byId('quick-ai-word-status')));
  byId('complete-review').addEventListener('click', () => finishReviews());
  byId('review-outcomes').addEventListener('click', (event) => {
    const button = event.target.closest('[data-review-choice]'); if (!button) return;
    const id = button.dataset.reviewWord;
    if (button.dataset.reviewChoice === 'forgotten') {
      rememberedWordIds.delete(id);
      forgottenWordIds.add(id);
    } else {
      forgottenWordIds.delete(id);
      rememberedWordIds.add(id);
    }
    renderReviewOutcomes(byId('review-outcomes'), activeWords, forgottenWordIds, rememberedWordIds);
    [...byId('review-outcomes').querySelectorAll('[data-review-choice]')]
      .find((choice) => choice.dataset.reviewWord === id && choice.dataset.reviewChoice === button.dataset.reviewChoice)
      ?.focus({ preventScroll: true });
    updateReviewSummary();
  });
  byId('quick-add-form').addEventListener('submit', async (event) => {
    event.preventDefault(); const form = new FormData(event.currentTarget);
    const result = await dataService.addWord({ word: String(form.get('word')).trim(), chinese: String(form.get('chinese')).trim(), deck: 'TOEFL', listId: activeVocabListId, source: '手動新增' });
    if (result.addedCount) { event.currentTarget.reset(); await syncData(); toast('已加入單字庫'); } else toast('這個單字已在字庫中');
  });
  byId('open-import').addEventListener('click', () => { byId('import-panel').hidden = false; byId('import-panel').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  byId('close-import').addEventListener('click', () => { byId('import-panel').hidden = true; });
  document.querySelectorAll('[data-import-tab]').forEach((button) => button.addEventListener('click', () => {
    document.querySelectorAll('[data-import-tab]').forEach((tab) => tab.classList.toggle('is-active', tab === button));
    byId('import-file-panel').hidden = button.dataset.importTab !== 'file'; byId('manual-import-panel').hidden = button.dataset.importTab !== 'manual';
  }));
  byId('import-file-button').addEventListener('click', async () => {
    const file = byId('vocab-file').files[0]; if (!file) { byId('import-message').textContent = '請先選擇 CSV 或 TXT 檔案。'; return; }
    try {
      const parsed = parseVocabTextDetailed(await file.text(), byId('import-deck').value.trim() || 'TOEFL', file.name);
      await addWords(parsed.rows, byId('import-deck').value.trim() || 'TOEFL', file.name, parsed);
    }
    catch { byId('import-message').textContent = '讀取檔案失敗，請再試一次。'; }
  });
  byId('manual-import-panel').addEventListener('submit', async (event) => {
    event.preventDefault();
    const parsed = parseVocabTextDetailed(byId('manual-words').value, byId('manual-deck').value.trim() || 'TOEFL', '手動輸入');
    await addWords(parsed.rows, byId('manual-deck').value.trim() || 'TOEFL', '手動輸入', parsed);
  });
  byId('vocab-search').addEventListener('input', refreshVocab); byId('deck-filter').addEventListener('change', refreshVocab); byId('stage-filter').addEventListener('change', refreshVocab);
  byId('history-list').addEventListener('click', (event) => { const button = event.target.closest('[data-story-index]'); if (!button) return; const story = stories[Number(button.dataset.storyIndex)]; if (story) { const detail = byId('history-detail'); detail.hidden = false; renderStudySet(detail, story.studySet); detail.scrollIntoView({ behavior: 'smooth', block: 'start' }); } });
  byId('recent-stories').addEventListener('click', (event) => { const button = event.target.closest('[data-recent-index]'); if (button) showRecentStory(Number(button.dataset.recentIndex)); });
  byId('style-options').addEventListener('click', async (event) => {
    const button = event.target.closest('[data-style]'); if (!button) return;
    const selected = new Set(settings.selectedTags || []), id = button.dataset.style;
    if (selected.has(id)) selected.delete(id); else if (selected.size < 3) selected.add(id); else { toast('故事風格最多選擇 3 種'); return; }
    const prompt = [...selected].map((key) => STYLE_PRESETS.find((item) => item.id === key)?.prompt).filter(Boolean).join('\n');
    await saveSettings({ selectedTags: [...selected], stylePrompt: prompt });
  });
  document.querySelectorAll('[data-draw-mode]').forEach((button) => button.addEventListener('click', () => saveSettings({ drawMode: button.dataset.drawMode })));
  byId('story-continuity').addEventListener('change', async (event) => {
    const enabled = event.currentTarget.checked;
    const saved = await saveSettings({ storyContinuityEnabled: enabled });
    toast(saved ? (enabled ? '已開啟故事連載' : '已關閉連載；系列進度已保留') : '設定尚未儲存，請使用「重試儲存設定」。');
  });
  byId('new-story-series').addEventListener('click', async () => {
    const saved = await saveSettings({ storySeriesState: null });
    toast(saved ? '已清除目前系列；下一篇將開始新系列' : '設定尚未儲存，請使用「重試儲存設定」。');
  });
  let promptTimer;
  byId('style-prompt').addEventListener('input', () => { clearTimeout(promptTimer); byId('settings-status').textContent = '正在儲存…'; promptTimer = setTimeout(() => saveSettings({ stylePrompt: byId('style-prompt').value }), 450); });
  let advancedStoryTimer;
  const saveAdvancedStorySettings = () => {
    clearTimeout(advancedStoryTimer);
    byId('settings-status').textContent = '正在儲存…';
    advancedStoryTimer = setTimeout(() => saveSettings({
      advancedStoryWorld: byId('advanced-story-world').value.trim(),
      advancedStoryCharacters: byId('advanced-story-characters').value.trim(),
    }), 450);
  };
  byId('advanced-story-world').addEventListener('input', saveAdvancedStorySettings);
  byId('advanced-story-characters').addEventListener('input', saveAdvancedStorySettings);
  byId('reset-settings').addEventListener('click', async () => {
    const saved = await saveSettings({ drawMode: 'random', selectedTags: ['toefl-academic'], stylePrompt: DEFAULT_STYLE_PROMPT, advancedStoryWorld: '', advancedStoryCharacters: '', storyContinuityEnabled: false });
    toast(saved ? '已恢復預設設定' : '預設值尚未儲存，請使用「重試儲存設定」。');
  });
  byId('retry-settings').addEventListener('click', async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    try { await saveSettings({}); }
    finally { button.disabled = false; }
  });
  byId('sign-out').addEventListener('click', async () => {
    await dataService.signOut();
    byId('app-shell').hidden = true;
    showAuthScreen();
  });
}
async function init() {
  byId('today-date').textContent = escapeHtmlDate(new Date());
  bindEvents();
  const signedInUser = await dataService.initialize();
  if (signedInUser && dataService.isCloudMode()) await openWorkspace(await dataService.getMe());
  else if (dataService.isSignedIn()) await openWorkspace(await dataService.getMe());
  else showAuthScreen(dataService.isFirebaseConfigured
    ? '使用 Google 帳號登入，讓你的設定、字庫、複習進度與故事紀錄在各裝置保持同步。'
    : '先以模擬帳號預覽操作。要啟用 Google 登入與跨裝置同步，請先依 README 設定 Firebase。');
}
init();
