(() => {
  if (globalThis.__pleAutoRejectCookiesInstalled) return;
  globalThis.__pleAutoRejectCookiesInstalled = true;

  const MAX_WATCH_MS = 15_000;
  const CHECK_DEBOUNCE_MS = 180;
  const MAX_CLICKS = 3;

  // High-confidence direct "Reject All" selectors for major CMPs
  const DIRECT_REJECT_SELECTOR = [
    '#onetrust-reject-all-handler',
    '.onetrust-reject-all-handler',
    '#onetrust-pc-sdk .ot-pc-refuse-all-handler',
    '#didomi-notice-disagree-button',
    '#didomi-notice-refuse-all-button',
    '.didomi-continue-without-agreeing',
    '.didomi-components-button--reject',
    '#CybotCookiebotDialogBodyButtonDecline',
    '#CybotCookiebotDialogBodyLevelButtonLevelOptoutAll',
    'button[data-testid="uc-deny-all-button"]',
    'button[data-testid="uc-reject-all-button"]',
    '#uc-btn-deny-banner',
    '.osano-cm-denyAll',
    '.osano-cm-deny',
    '#truste-consent-required',
    '.truste-button-decline',
    'button[data-testid="reject-all"]',
    'button[data-testid*="cookie" i][data-testid*="reject" i]',
    'button[data-testid*="cookie" i][data-testid*="decline" i]',
    'button[data-test-selector*="cookie" i][data-test-selector*="reject" i]',
    'button[data-test-selector*="cookie" i][data-test-selector*="decline" i]',
    '[id*="cookie" i] button[id*="reject" i]',
    '[id*="consent" i] button[id*="reject" i]'
  ].join(',');

  // Known preference-center openers (used only if no direct reject button exists in the banner)
  const DIRECT_SETTINGS_SELECTOR = [
    '#onetrust-pc-btn-handler',
    '.ot-sdk-show-settings',
    '#didomi-notice-learn-more-button',
    '#CybotCookiebotDialogBodyLevelButtonCustomize',
    'button[data-testid="uc-customize-button"]',
    '.osano-cm-manage'
  ].join(',');

  // Known preference-center "Save / Confirm" buttons (used ONLY after we explicitly opened settings)
  const DIRECT_SAVE_SELECTOR = [
    '#onetrust-pc-sdk .save-preference-btn-handler',
    '#CybotCookiebotDialogBodyLevelButtonLevelOptinAllowallSelection',
    'button[data-testid="uc-save-button"]',
    '.osano-cm-save'
  ].join(',');

  const KNOWN_CONTAINER_SELECTOR = [
    '#onetrust-consent-sdk',
    '#onetrust-banner-sdk',
    '#onetrust-pc-sdk',
    '#didomi-host',
    '#didomi-popup',
    '#CybotCookiebotDialog',
    '#usercentrics-root',
    '#transcend-consent-manager',
    '.osano-cm-window',
    '#truste-consent-track',
    '[id*="cookie" i]',
    '[class*="cookie" i]',
    '[id*="consent" i]',
    '[class*="consent" i]',
    '[data-testid*="cookie" i]',
    '[data-test-selector*="cookie" i]',
    '[aria-label*="cookie" i]',
    '[aria-label*="consent" i]'
  ].join(',');

  const DIALOG_SELECTOR = '[role="dialog"],[role="alertdialog"],[aria-modal="true"]';
  const SHADOW_HOST_SELECTOR = '#usercentrics-root,#transcend-consent-manager,#onetrust-consent-sdk,#didomi-host';

  const CONTAINER_TEXT_RE = /\bcookies?\b|we value your privacy|your privacy|privacy choices|privacy preferences|quyền riêng tư|chính sách cookie|sử dụng cookie/i;
  const ACCEPT_ALL_RE = /\b(accept all|allow all|agree to all|accept & continue|accept cookies)\b|chấp nhận tất cả|đồng ý tất cả|cho phép tất cả/i;
  const REJECT_TEXT_RE = /^(?:reject(?:\s+all|\s+non-?essential|\s+optional|\s+cookies?)?|decline(?:\s+all|\s+optional|\s+cookies?)?|deny(?:\s+all)?|refuse(?:\s+all)?|disagree(?:\s+to\s+all)?|only\s+(?:necessary|essential)(?:\s+cookies?)?|(?:strictly\s+)?(?:necessary|essential)\s+(?:cookies?\s+)?only|accept\s+(?:only\s+)?(?:necessary|essential)(?:\s+cookies?)?|use\s+necessary\s+cookies\s+only|continue\s+without\s+(?:accepting|agreeing)|opt[\s-]?out|từ\s+chối(?:\s+tất\s+cả|\s+cookie|\s+không\s+cần\s+thiết)?|chỉ\s+(?:chấp\s+nhận\s+|cho\s+phép\s+|dùng\s+)?(?:cookie\s+)?cần\s+thiết|không\s+đồng\s+ý|tiếp\s+tục\s+không\s+đồng\s+ý)$/i;
  const SETTINGS_TEXT_RE = /^(?:cookie\s+settings|manage\s+(?:cookies?|preferences|settings)|customi[sz]e(?:\s+cookies?)?|privacy\s+settings|more\s+options|cài\s+đặt\s+cookie|tùy\s+chỉnh(?:\s+cookie)?|quản\s+lý\s+(?:cookie|tùy\s+chọn))$/i;
  const SAVE_TEXT_RE = /^(?:confirm\s+my\s+choices|save\s+(?:preferences|settings|choices|and\s+exit|&\s+exit)|save\s+my\s+preferences|lưu\s+(?:tùy\s+chọn|cài\s+đặt)|xác\s+nhận\s+lựa\s+chọn)$/i;

  const CLICKABLE_SELECTOR = 'button, [role="button"], a[href], a[role="button"], input[type="button"], input[type="submit"]';
  const VIEWER_GUARD_SELECTOR = '.page-content, .outer_page_container';

  let openedSettings = false;
  let clicks = 0;
  let done = false;
  let debounceTimer = 0;
  let stopTimer = 0;
  let fallbackTimers = [];
  let observer = null;

  function normalizeText(value) {
    return String(value || '').replace(/\s+/g, ' ').trim();
  }

  function isVisible(element) {
    if (!element || !element.isConnected || element.hidden) return false;
    if (element.disabled || element.getAttribute('aria-disabled') === 'true') return false;
    if (typeof element.checkVisibility === 'function' &&
        !element.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true })) {
      return false;
    }
    const rect = element.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return false;
    const style = getComputedStyle(element);
    return style.display !== 'none' &&
      style.visibility !== 'hidden' &&
      style.opacity !== '0' &&
      style.pointerEvents !== 'none';
  }

  function collectRoots() {
    const roots = [document];
    const seen = new Set(roots);
    const pushShadow = el => {
      if (el?.shadowRoot && !seen.has(el.shadowRoot)) {
        seen.add(el.shadowRoot);
        roots.push(el.shadowRoot);
        for (const child of el.shadowRoot.children) pushShadow(child);
      }
    };
    if (document.body) {
      for (const child of document.body.children) pushShadow(child);
    }
    for (const host of document.querySelectorAll(SHADOW_HOST_SELECTOR)) {
      pushShadow(host);
    }
    return roots;
  }

  function queryVisible(roots, selector) {
    for (const root of roots) {
      let matches;
      try {
        matches = root.querySelectorAll(selector);
      } catch {
        continue;
      }
      for (const el of matches) {
        if (isVisible(el)) return el;
      }
    }
    return null;
  }

  function findConsentContainers(roots) {
    const containers = new Set();
    for (const root of roots) {
      if (root instanceof ShadowRoot) {
        const host = root.host;
        const snippet = normalizeText(root.textContent).slice(0, 600);
        if (host && isVisible(host) && CONTAINER_TEXT_RE.test(snippet)) {
          containers.add(root);
        }
      }
      for (const el of root.querySelectorAll(KNOWN_CONTAINER_SELECTOR)) {
        if (!isVisible(el) || el.querySelector(VIEWER_GUARD_SELECTOR)) continue;
        containers.add(el);
        if (el.shadowRoot) containers.add(el.shadowRoot);
      }

      for (const el of root.querySelectorAll(DIALOG_SELECTOR)) {
        if (containers.has(el) || !isVisible(el) || el.querySelector(VIEWER_GUARD_SELECTOR)) continue;
        const snippet = normalizeText(el.textContent).slice(0, 600);
        if (CONTAINER_TEXT_RE.test(snippet)) containers.add(el);
      }
    }
    return Array.from(containers);
  }

  function getButtonLabel(element) {
    return normalizeText(
      element.innerText ||
      element.textContent ||
      element.getAttribute('aria-label') ||
      element.getAttribute('value') ||
      ''
    );
  }

  function findButtonByPattern(containers, pattern) {
    for (const container of containers) {
      const candidates = container.querySelectorAll(CLICKABLE_SELECTOR);
      for (const candidate of candidates) {
        if (!isVisible(candidate)) continue;
        const label = getButtonLabel(candidate);
        if (!label || label.length > 60) continue;
        if (ACCEPT_ALL_RE.test(label)) continue;
        if (pattern.test(label)) return candidate;
      }
    }
    return null;
  }

  function uncheckOptionalToggles(containers) {
    for (const container of containers) {
      for (const checkbox of container.querySelectorAll('input[type="checkbox"]')) {
        if (!checkbox.checked || checkbox.disabled || checkbox.getAttribute('aria-disabled') === 'true') continue;
        const label = normalizeText(
          checkbox.getAttribute('aria-label') ||
          checkbox.closest('label')?.textContent ||
          checkbox.parentElement?.textContent ||
          ''
        );
        if (/strictly\s+necessary|essential|bắt\s+buộc|cần\s+thiết/i.test(label)) continue;
        try {
          checkbox.click();
        } catch {}
      }
    }
  }

  function clickControl(element) {
    if (!element || clicks >= MAX_CLICKS) return false;
    clicks++;
    try {
      element.click();
      return true;
    } catch {
      return false;
    }
  }

  function stop() {
    if (done) return;
    done = true;
    clearTimeout(debounceTimer);
    debounceTimer = 0;
    clearTimeout(stopTimer);
    stopTimer = 0;
    for (const id of fallbackTimers) clearTimeout(id);
    fallbackTimers = [];
    observer?.disconnect();
    observer = null;
    window.removeEventListener('pagehide', stop);
  }

  function attemptReject() {
    if (done || clicks >= MAX_CLICKS || !document.body) return;

    const roots = collectRoots();

    // 1. Direct CMP reject buttons
    const directReject = queryVisible(roots, DIRECT_REJECT_SELECTOR);
    if (directReject && !ACCEPT_ALL_RE.test(getButtonLabel(directReject))) {
      if (clickControl(directReject)) {
        stop();
        return;
      }
    }

    const containers = findConsentContainers(roots);
    if (!containers.length) return;

    // 2. Multilingual "Reject All / Necessary Only" button inside verified cookie banner
    const textReject = findButtonByPattern(containers, REJECT_TEXT_RE);
    if (textReject) {
      if (clickControl(textReject)) {
        stop();
        return;
      }
    }

    // 3. If we already opened Cookie Settings / Preferences, disable optional toggles and save
    if (openedSettings) {
      uncheckOptionalToggles(containers);
      const saveBtn = queryVisible(roots, DIRECT_SAVE_SELECTOR) || findButtonByPattern(containers, SAVE_TEXT_RE);
      if (saveBtn && !ACCEPT_ALL_RE.test(getButtonLabel(saveBtn))) {
        if (clickControl(saveBtn)) {
          stop();
          return;
        }
      }
      return;
    }

    // 4. Two-step fallback: open Cookie Settings / Manage Preferences once if no direct reject button exists
    const settingsBtn = queryVisible(roots, DIRECT_SETTINGS_SELECTOR) || findButtonByPattern(containers, SETTINGS_TEXT_RE);
    if (settingsBtn) {
      openedSettings = true;
      clickControl(settingsBtn);
      scheduleCheck(250, true);
    }
  }

  function scheduleCheck(delay = CHECK_DEBOUNCE_MS, force = false) {
    if (done) return;
    if (!force && debounceTimer) return;
    clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = 0;
      attemptReject();
    }, delay);
  }

  function start() {
    if (!document.body) {
      document.addEventListener('DOMContentLoaded', start, { once: true });
      return;
    }

    observer = new MutationObserver(mutations => {
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType === Node.ELEMENT_NODE) {
            scheduleCheck();
            return;
          }
        }
      }
    });
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });

    window.addEventListener('pagehide', stop, { once: true });
    stopTimer = setTimeout(stop, MAX_WATCH_MS);
    attemptReject();
    if (!done) {
      fallbackTimers = [
        setTimeout(attemptReject, 600),
        setTimeout(attemptReject, 1800)
      ];
    }
  }

  start();
})();
