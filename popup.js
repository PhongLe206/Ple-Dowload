const printButton = document.getElementById('printBtn');
const printLabel = document.getElementById('printLabel');
const restoreButton = document.getElementById('restoreBtn');
const clearButton = document.getElementById('clearBtn');
const secondaryActions = document.getElementById('secondaryActions');
const progressTrack = document.getElementById('progressTrack');
const progressBar = document.getElementById('progressBar');
const statusBox = document.getElementById('status');
const siteLabel = document.getElementById('siteLabel');
const speedGroup = document.getElementById('speedGroup');
const speedHint = document.getElementById('speedHint');
const langButton = document.getElementById('langBtn');
const langCode = document.getElementById('langCode');
const speedInputs = Array.from(speedGroup.querySelectorAll('input[name="speed"]'));

const SPEED_STORAGE_KEY = 'ple-download-speed';
const LEGACY_SPEED_STORAGE_KEY = 'studocu-print-speed';
const LANG_STORAGE_KEY = 'ple-download-lang';
const LEGACY_LANG_STORAGE_KEY = 'ple-lang';

const SPEEDS = {
  1: { scrollStep: 0.125, scribdFactor: 2.5, hintKey: 'hint1' },
  2: { scrollStep: 0.25, scribdFactor: 1, hintKey: 'hint2' },
  3: { scrollStep: 0.5, scribdFactor: 0.65, hintKey: 'hint3' },
  4: { scrollStep: 1, scribdFactor: 0.35, hintKey: 'hint4' }
};

const INDETERMINATE_KEYS = new Set([
  'studocu_activating',
  'studocu_hydrated_loading_images',
  'studocu_loading_images',
  'scribdPreparing',
  'cookiesClearing',
  'cookiesCleared'
]);

const I18N = {
  vi: {
    langCode: 'VI',
    langSwitchTitle: 'Chuyển sang Tiếng Anh',
    langSwitchAria: 'Ngôn ngữ: Tiếng Việt. Nhấn để chuyển sang Tiếng Anh',
    siteChecking: 'Đang kiểm tra',
    siteUnsupported: 'Chưa hỗ trợ',
    siteStudocu: 'Studocu',
    siteScribd: 'Scribd',
    speedLabel: 'Tốc độ',
    speed1: 'Chậm',
    speed2: 'Vừa',
    speed3: 'Nhanh',
    speed4: 'Rất nhanh',
    hint1: 'Ổn định',
    hint2: 'Cân bằng',
    hint3: 'Tối ưu',
    hint4: 'Tối đa',
    startBtn: 'Bắt đầu',
    preparingBtn: 'Đang chuẩn bị…',
    printingBtn: 'Đang in…',
    restoreBtn: 'Khôi phục trang',
    clearBtn: 'Xóa cookie & tải lại',
    clearBtnTitle: 'Xóa cookie Studocu và tải lại trang',
    statusChecking: 'Đang kiểm tra trang…',
    statusReady: 'Sẵn sàng',
    unsupportedError: 'Mở tài liệu trên Studocu hoặc Scribd trước khi dùng.',
    connectError: 'Không thể kết nối với trang.',
    prepareFailed: 'Không thể chuẩn bị trang.',
    restoreFailed: 'Không thể khôi phục trang.',
    scribdNotFound: 'Chưa tìm thấy trang tài liệu Scribd. Hãy mở tài liệu rồi thử lại.',
    scribdFound: ({ count }) => `Tìm thấy ${count} trang. Sẵn sàng bắt đầu.`,
    scribdPreparing: 'Đang nạp các trang và chuẩn bị bố cục…',
    scribdPrepareFailed: 'Không chuẩn bị được các trang Scribd.',
    scribdPrepared: ({ count }) => `Đã chuẩn bị ${count} trang. Đang mở hộp thoại in…`,
    scribdPrintFailed: 'Không mở được hộp thoại in.',
    scribdRestored: 'Đã khôi phục trang Scribd.',
    cookiesClearing: 'Đang quét và xóa cookie…',
    cookiesFailed: 'Không xóa được cookie.',
    cookiesCleared: ({ count }) => `Đã xóa ${count} cookie. Đang tải lại…`,
    errorPrefix: ({ error, errorKey, errorParams }) => `Lỗi: ${errorKey ? t(errorKey, errorParams) : error}`,
    studocuTextCount: ({ count }) => ` • Có chữ: ${count} trang`,
    studocu_restored: 'Đã khôi phục trang gốc.',
    studocu_print_closed: 'Đã đóng hộp thoại in.',
    studocu_no_pages_found: 'Không tìm thấy .page-content trong tài liệu.',
    studocu_activating: ({ total }) => `Đang kích hoạt nội dung ${total} trang…`,
    studocu_hydrating: ({ hydrated, total }) => `Đang nạp nội dung trang… ${hydrated}/${total}`,
    studocu_no_pages_to_print: 'Không còn trang Studocu để in.',
    studocu_hydrated_loading_images: ({ hydrated, total, timedOut }) =>
      `Đã nạp ${hydrated}/${total} trang${timedOut ? ' (hết thời gian chờ)' : ''} • Đang tải ảnh…`,
    studocu_loading_images: ({ count }) => `Đang tải ${count} ảnh…`,
    studocu_preparing_layout: ({ loaded, total }) => `Ảnh ${loaded}/${total} đã tải • Đang chuẩn bị bố cục in…`,
    studocu_zero_size: 'Không đo được kích thước trang (đều bằng 0).',
    studocu_no_valid_pages: 'Không còn trang hợp lệ để in.',
    studocu_printing: ({ pageCount, sizeCount, width, height, noTextCount, missing, missingMore }) => {
      let msg = `Đang in ${pageCount} trang`;
      msg += sizeCount === 1 ? ` • Khổ ${width}×${height}px` : ` • ${sizeCount} khổ khác nhau`;
      if (noTextCount > 0) msg += ` • Không có chữ: ${noTextCount}`;
      if (missing?.length) msg += ` • THIẾU index: ${missing.join(', ')}${missingMore ? '…' : ''}`;
      return msg;
    },
    scribd_loading_more: 'Scribd vẫn đang nạp thêm trang. Hãy thử lại.',
    scribd_no_pages: 'Không còn trang Scribd để in.',
    scribd_page_size_error: ({ index }) => `Không đọc được kích thước trang ${index}.`,
    scribd_no_container: 'Không tìm thấy .outer_page_container có trang Scribd.',
    scribd_not_prepared: 'Trang chưa được chuẩn bị.'
  },
  en: {
    langCode: 'EN',
    langSwitchTitle: 'Switch to Vietnamese',
    langSwitchAria: 'Language: English. Click to switch to Vietnamese',
    siteChecking: 'Checking',
    siteUnsupported: 'Unsupported',
    siteStudocu: 'Studocu',
    siteScribd: 'Scribd',
    speedLabel: 'Speed',
    speed1: 'Slow',
    speed2: 'Medium',
    speed3: 'Fast',
    speed4: 'Very fast',
    hint1: 'Stable',
    hint2: 'Balanced',
    hint3: 'Optimal',
    hint4: 'Maximum',
    startBtn: 'Start',
    preparingBtn: 'Preparing…',
    printingBtn: 'Printing…',
    restoreBtn: 'Restore page',
    clearBtn: 'Clear cookies & reload',
    clearBtnTitle: 'Clear Studocu cookies and reload page',
    statusChecking: 'Checking page…',
    statusReady: 'Ready',
    unsupportedError: 'Open a Studocu or Scribd document first.',
    connectError: 'Could not connect to the page.',
    prepareFailed: 'Could not prepare the page.',
    restoreFailed: 'Could not restore the page.',
    scribdNotFound: 'No Scribd document pages found. Open a document and try again.',
    scribdFound: ({ count }) => `Found ${count} pages. Ready to start.`,
    scribdPreparing: 'Loading pages and preparing layout…',
    scribdPrepareFailed: 'Could not prepare Scribd pages.',
    scribdPrepared: ({ count }) => `Prepared ${count} pages. Opening print dialog…`,
    scribdPrintFailed: 'Could not open print dialog.',
    scribdRestored: 'Scribd page restored.',
    cookiesClearing: 'Scanning and clearing cookies…',
    cookiesFailed: 'Could not clear cookies.',
    cookiesCleared: ({ count }) => `Cleared ${count} cookies. Reloading…`,
    errorPrefix: ({ error, errorKey, errorParams }) => `Error: ${errorKey ? t(errorKey, errorParams) : error}`,
    studocuTextCount: ({ count }) => ` • Text: ${count} pages`,
    studocu_restored: 'Original page restored.',
    studocu_print_closed: 'Print dialog closed.',
    studocu_no_pages_found: 'No .page-content found in this document.',
    studocu_activating: ({ total }) => `Activating ${total} pages…`,
    studocu_hydrating: ({ hydrated, total }) => `Loading page content… ${hydrated}/${total}`,
    studocu_no_pages_to_print: 'No Studocu pages left to print.',
    studocu_hydrated_loading_images: ({ hydrated, total, timedOut }) =>
      `Loaded ${hydrated}/${total} pages${timedOut ? ' (timed out)' : ''} • Loading images…`,
    studocu_loading_images: ({ count }) => `Loading ${count} images…`,
    studocu_preparing_layout: ({ loaded, total }) => `Images ${loaded}/${total} loaded • Preparing print layout…`,
    studocu_zero_size: 'Could not measure page dimensions (all zero).',
    studocu_no_valid_pages: 'No valid pages left to print.',
    studocu_printing: ({ pageCount, sizeCount, width, height, noTextCount, missing, missingMore }) => {
      let msg = `Printing ${pageCount} pages`;
      msg += sizeCount === 1 ? ` • Size ${width}×${height}px` : ` • ${sizeCount} page sizes`;
      if (noTextCount > 0) msg += ` • No text: ${noTextCount}`;
      if (missing?.length) msg += ` • Missing index: ${missing.join(', ')}${missingMore ? '…' : ''}`;
      return msg;
    },
    scribd_loading_more: 'Scribd is still loading more pages. Please try again.',
    scribd_no_pages: 'No Scribd pages left to print.',
    scribd_page_size_error: ({ index }) => `Could not read size of page ${index}.`,
    scribd_no_container: 'No .outer_page_container with Scribd pages found.',
    scribd_not_prepared: 'Pages have not been prepared yet.'
  }
};

function readPref(key, legacyKey) {
  try {
    return localStorage.getItem(key) ?? (legacyKey ? localStorage.getItem(legacyKey) : null);
  } catch {
    return null;
  }
}

function writePref(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {}
}

let currentLang = readPref(LANG_STORAGE_KEY, LEGACY_LANG_STORAGE_KEY) === 'en' ? 'en' : 'vi';
let currentTab;
let site = 'checking';
let scribdFrameId;
let pollTimer = 0;
let pollGeneration = 0;
let currentPrintLabelKey = 'startBtn';
let lastStatus = { key: 'statusChecking', params: null, fallback: '', error: false, state: 'busy' };
let lastStudocuState = null;

function t(key, params) {
  const dict = I18N[currentLang] || I18N.vi;
  const entry = dict[key];
  if (typeof entry === 'function') return entry(params || {});
  if (typeof entry === 'string') return entry;
  return '';
}

function createAppError(key, params = null, fallback = '') {
  const err = new Error(fallback || t(key, params));
  err.i18nKey = key;
  err.i18nParams = params;
  return err;
}

function extractError(error, fallbackKey) {
  return {
    key: error?.i18nKey || (error?.message ? null : fallbackKey),
    params: error?.i18nParams || null,
    fallback: error?.message || t(fallbackKey)
  };
}

function updateProgress({ visible = false, percent = 0, indeterminate = false } = {}) {
  progressTrack.hidden = !visible;
  progressBar.dataset.indeterminate = visible && indeterminate ? 'true' : 'false';
  if (!visible || indeterminate) {
    progressBar.style.width = '0%';
    return;
  }
  const clamped = Math.max(0, Math.min(100, Math.round(percent)));
  progressBar.style.width = `${clamped}%`;
}

function computeProgressState() {
  if (lastStatus.error || lastStatus.state !== 'busy') return { visible: false };

  const key = lastStudocuState && site === 'studocu' ? lastStudocuState.messageKey : lastStatus.key;
  const params = lastStudocuState && site === 'studocu' ? lastStudocuState.messageParams : lastStatus.params;

  if (key === 'studocu_hydrating' && params?.total > 0) {
    return { visible: true, percent: (params.hydrated / params.total) * 100 };
  }
  if (key === 'studocu_preparing_layout' && params?.total > 0) {
    return { visible: true, percent: (params.loaded / params.total) * 100 };
  }
  if (key && INDETERMINATE_KEYS.has(key)) {
    return { visible: true, indeterminate: true };
  }
  return { visible: false };
}

function renderSiteBadge() {
  siteLabel.dataset.site = site;
  if (site === 'studocu') siteLabel.textContent = t('siteStudocu');
  else if (site === 'scribd') siteLabel.textContent = t('siteScribd');
  else if (site === 'unsupported') siteLabel.textContent = t('siteUnsupported');
  else siteLabel.textContent = t('siteChecking');
}

function renderStatus() {
  let message = '';
  if (lastStudocuState && site === 'studocu') {
    const base = lastStudocuState.messageKey
      ? t(lastStudocuState.messageKey, lastStudocuState.messageParams)
      : (lastStudocuState.message || t('statusReady'));
    const textCount = lastStudocuState.phase === 'printing'
      ? t('studocuTextCount', { count: lastStudocuState.textPageCount })
      : '';
    message = base + textCount;
  } else if (lastStatus.key) {
    message = t(lastStatus.key, lastStatus.params) || lastStatus.fallback;
  } else {
    message = lastStatus.fallback;
  }

  statusBox.textContent = message;
  statusBox.dataset.state = lastStatus.error ? 'error' : lastStatus.state;
  updateProgress(computeProgressState());
}

function applyLanguage() {
  document.documentElement.lang = currentLang;

  for (const el of document.querySelectorAll('[data-i18n]')) {
    const text = t(el.dataset.i18n);
    if (text) el.textContent = text;
  }

  langCode.textContent = t('langCode');
  langButton.title = t('langSwitchTitle');
  langButton.setAttribute('aria-label', t('langSwitchAria'));
  clearButton.title = t('clearBtnTitle');

  renderSiteBadge();
  updateSpeedHint(getSelectedSpeedValue());
  printLabel.textContent = t(currentPrintLabelKey);
  renderStatus();
}

function getSelectedSpeedValue() {
  const checked = speedInputs.find(input => input.checked);
  return SPEEDS[checked?.value] ? checked.value : '2';
}

function getSelectedSpeed() {
  return SPEEDS[getSelectedSpeedValue()] || SPEEDS[2];
}

function updateSpeedHint(value) {
  const target = SPEEDS[value] ? value : '2';
  speedHint.textContent = t(SPEEDS[target].hintKey);
}

function setSelectedSpeed(value) {
  const target = SPEEDS[value] ? String(value) : '2';
  for (const input of speedInputs) {
    input.checked = input.value === target;
  }
  updateSpeedHint(target);
}

function setSpeedDisabled(disabled) {
  for (const input of speedInputs) {
    input.disabled = disabled;
  }
}

function setBusy(busy, labelKey = busy ? 'preparingBtn' : 'startBtn') {
  currentPrintLabelKey = labelKey;
  printButton.disabled = busy;
  printButton.dataset.busy = busy ? 'true' : 'false';
  printLabel.textContent = t(labelKey);
  setSpeedDisabled(busy);
  clearButton.disabled = busy;
  restoreButton.disabled = busy && labelKey !== 'printingBtn';
}

function syncSecondaryVisibility() {
  secondaryActions.hidden = clearButton.hidden && restoreButton.hidden;
}

function setStatus({ key = null, params = null, fallback = '', error = false, state = 'ready' }) {
  lastStudocuState = null;
  lastStatus = { key, params, fallback, error, state };
  renderStatus();
}

function stopStudocuPoll() {
  clearTimeout(pollTimer);
  pollTimer = 0;
  pollGeneration++;
}

function startStudocuPoll() {
  if (pollTimer || site !== 'studocu') return;
  const generation = pollGeneration;
  pollTimer = setTimeout(async () => {
    pollTimer = 0;
    if (generation !== pollGeneration || site !== 'studocu') return;
    try {
      const state = await chrome.tabs.sendMessage(currentTab.id, { type: 'STUDOCU_STATUS' });
      if (generation !== pollGeneration || !state) return;
      showStudocu(state);
    } catch {
      stopStudocuPoll();
    }
  }, 500);
}

function showStudocu(state) {
  const busy = state.phase === 'printing' || state.phase === 'preparing';
  const statusState = state.phase === 'preparing' ? 'busy' : 'ready';
  const labelKey = state.phase === 'preparing'
    ? 'preparingBtn'
    : state.phase === 'printing'
      ? 'printingBtn'
      : 'startBtn';

  lastStudocuState = state;
  lastStatus = {
    key: state.messageKey || null,
    params: state.messageParams || null,
    fallback: state.message || '',
    error: state.phase === 'error',
    state: statusState
  };
  renderStatus();
  setBusy(busy, labelKey);
  restoreButton.hidden = state.phase !== 'printing';
  syncSecondaryVisibility();

  if (busy) startStudocuPoll();
  else stopStudocuPoll();
}

async function sendStudocu(type, options) {
  const msg = { type, options };
  try {
    return await chrome.tabs.sendMessage(currentTab.id, msg);
  } catch {
    const target = { tabId: currentTab.id };
    await chrome.scripting.insertCSS({ target, files: ['native-print.css'] });
    await chrome.scripting.executeScript({ target, files: ['native-print.js'] });
    return chrome.tabs.sendMessage(target.tabId, msg);
  }
}

async function connectStudocu() {
  stopStudocuPoll();
  showStudocu(await sendStudocu('STUDOCU_STATUS'));
}

function reloadAndWait(tabId, timeoutMs = 20000) {
  return new Promise(resolve => {
    let sawLoading = false;
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      chrome.tabs.onUpdated.removeListener(listener);
      clearTimeout(timer);
      resolve();
    };
    const listener = (id, info) => {
      if (id !== tabId) return;
      if (info.status === 'loading') sawLoading = true;
      if (info.status === 'complete' && sawLoading) done();
    };
    const timer = setTimeout(done, timeoutMs);
    chrome.tabs.onUpdated.addListener(listener);
    Promise.resolve(chrome.tabs.reload(tabId)).catch(done);
  });
}

function sendScribd(type, options, frameId = scribdFrameId) {
  return chrome.tabs.sendMessage(currentTab.id, { type, options }, { frameId });
}

async function getFrames() {
  return (await chrome.webNavigation.getAllFrames({ tabId: currentTab.id })) || [];
}

async function findScribdViewer() {
  const frames = await getFrames();
  const responses = await Promise.allSettled(frames.map(({ frameId }) => sendScribd('SNP_PING', undefined, frameId)));
  let viewer = null;
  responses.forEach((result, index) => {
    if (result.status !== 'fulfilled') return;
    const pageCount = result.value?.pageCount || 0;
    if (pageCount > (viewer?.pageCount || 0)) {
      viewer = {
        frameId: frames[index].frameId,
        pageCount,
        prepared: Boolean(result.value?.prepared)
      };
    }
  });
  return viewer;
}

async function connectScribd() {
  let viewer = await findScribdViewer();
  if (!viewer) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: currentTab.id, allFrames: true },
        files: ['content.js']
      });
    } catch {}
    viewer = await findScribdViewer();
  }
  if (!viewer) throw createAppError('scribdNotFound');

  scribdFrameId = viewer.frameId;
  setStatus({ key: 'scribdFound', params: { count: viewer.pageCount }, state: 'ready' });
  printButton.disabled = false;
  restoreButton.hidden = !viewer.prepared;
  syncSecondaryVisibility();
}

async function initialize() {
  setSelectedSpeed(readPref(SPEED_STORAGE_KEY, LEGACY_SPEED_STORAGE_KEY));
  applyLanguage();

  [currentTab] = await chrome.tabs.query({ active: true, currentWindow: true });
  const url = currentTab?.url || '';

  if (/^https?:\/\/(?:[^/]+\.)?studocu\.(?:com|vn)(?:\/|$)/i.test(url)) {
    site = 'studocu';
    renderSiteBadge();
    clearButton.hidden = false;
    syncSecondaryVisibility();
    await connectStudocu();
  } else if (/^https:\/\/(?:[^/]+\.)?scribd\.com(?:\/|$)/i.test(url)) {
    site = 'scribd';
    renderSiteBadge();
    await connectScribd();
  } else {
    site = 'unsupported';
    renderSiteBadge();
    printButton.disabled = true;
    setSpeedDisabled(true);
    setStatus({ key: 'unsupportedError', state: 'warn' });
  }
}

langButton.addEventListener('click', () => {
  currentLang = currentLang === 'vi' ? 'en' : 'vi';
  writePref(LANG_STORAGE_KEY, currentLang);
  applyLanguage();
});

speedGroup.addEventListener('change', event => {
  const value = event.target?.value;
  if (SPEEDS[value]) {
    writePref(SPEED_STORAGE_KEY, value);
    updateSpeedHint(value);
  }
});

printButton.addEventListener('click', async () => {
  setBusy(true, 'preparingBtn');
  try {
    const selected = getSelectedSpeed();
    if (site === 'studocu') {
      startStudocuPoll();
      showStudocu(await sendStudocu('STUDOCU_START', { scrollStep: selected.scrollStep }));
    } else {
      setStatus({ key: 'scribdPreparing', state: 'busy' });
      const prepared = await sendScribd('SNP_START', { speedFactor: selected.scribdFactor });
      if (!prepared?.ok) {
        throw createAppError(
          prepared?.errorKey || (prepared?.error ? null : 'scribdPrepareFailed'),
          prepared?.errorParams || null,
          prepared?.error || ''
        );
      }
      restoreButton.hidden = false;
      syncSecondaryVisibility();
      setStatus({ key: 'scribdPrepared', params: { count: prepared.pageCount }, state: 'ready' });
      const printed = await sendScribd('SNP_PRINT');
      if (printed && printed.ok === false) {
        throw createAppError(
          printed.errorKey || (printed.error ? null : 'scribdPrintFailed'),
          printed.errorParams || null,
          printed.error || ''
        );
      }
      setBusy(false, 'startBtn');
    }
  } catch (error) {
    setStatus({ ...extractError(error, 'prepareFailed'), error: true });
    setBusy(false, 'startBtn');
  }
});

restoreButton.addEventListener('click', async () => {
  restoreButton.disabled = true;
  try {
    if (site === 'studocu') {
      showStudocu(await sendStudocu('STUDOCU_RESTORE'));
    } else if (site === 'scribd') {
      const frames = await getFrames();
      await Promise.allSettled(frames.map(({ frameId }) => sendScribd('SNP_RESTORE', undefined, frameId)));
      restoreButton.hidden = true;
      syncSecondaryVisibility();
      setStatus({ key: 'scribdRestored', state: 'ready' });
    }
  } catch (error) {
    setStatus({ ...extractError(error, 'restoreFailed'), error: true });
  } finally {
    restoreButton.disabled = false;
  }
});

clearButton.addEventListener('click', async () => {
  setBusy(true, 'startBtn');
  setStatus({ key: 'cookiesClearing', state: 'busy' });
  try {
    const result = await chrome.runtime.sendMessage({ type: 'CLEAR_STUDOCU_COOKIES' });
    if (!result?.ok) {
      throw createAppError(result?.error ? null : 'cookiesFailed', null, result?.error || '');
    }
    stopStudocuPoll();
    setStatus({ key: 'cookiesCleared', params: { count: result.count }, state: 'busy' });
    await reloadAndWait(currentTab.id);
    await connectStudocu();
  } catch (error) {
    const extracted = extractError(error, 'cookiesFailed');
    setStatus({
      key: 'errorPrefix',
      params: { error: extracted.fallback, errorKey: extracted.key, errorParams: extracted.params },
      fallback: extracted.fallback,
      error: true
    });
    setBusy(false, 'startBtn');
  }
});

window.addEventListener('pagehide', stopStudocuPoll);

initialize().catch(error => {
  printButton.disabled = true;
  setSpeedDisabled(true);
  setStatus({ ...extractError(error, 'connectError'), error: true });
});
