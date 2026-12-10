(() => {
  if (globalThis.__pleScribdInstalled) return;
  globalThis.__pleScribdInstalled = true;

  const ROOT_SELECTOR = '.outer_page_container';
  const PAGE_SELECTOR = '.outer_page[id^="outer_page_"]';
  const STATE_KEY = '__scribdNativePrinterStateV1';
  const PRINT_STYLE_ID = 'scribd-native-printer-style';
  const PAGE_PAD = 4;

  const IMAGE_SELECTOR = '.image_layer img';
  const PAGE_TIMEOUT_MS = 700;
  const ASSET_TIMEOUT_MS = 2500;
  const LATE_BITMAP_GRACE_MS = 250;
  function createLocalizedError(message, errorKey, errorParams = null) {
    const error = new Error(message);
    error.errorKey = errorKey;
    error.errorParams = errorParams;
    return error;
  }
  const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
  const parsePositiveFloat = value => {
    const n = Number.parseFloat(value || '');
    return Number.isFinite(n) && n > 0 ? n : 0;
  };
  const pagesIn = root => Array.from(root.querySelectorAll(PAGE_SELECTOR))
    .map(el => ({ el, index: Number((el.id.match(/^outer_page_(\d+)$/) || [])[1]) }))
    .filter(item => Number.isFinite(item.index))
    .sort((a, b) => a.index - b.index);

  function findViewer() {
    const roots = Array.from(document.querySelectorAll(ROOT_SELECTOR));
    return roots.map(root => ({ root, pages: pagesIn(root) }))
      .filter(item => item.pages.length)
      .sort((a, b) => b.pages.length - a.pages.length)[0] || null;
  }

  function pageSize(page) {
    let width = parsePositiveFloat(page.style.width);
    let height = parsePositiveFloat(page.style.height);
    if (!width || !height) {
      const computed = getComputedStyle(page);
      width ||= parsePositiveFloat(computed.width) || page.offsetWidth;
      height ||= parsePositiveFloat(computed.height) || page.offsetHeight;
    }
    if (!width || !height) {
      const inner = page.querySelector('.newpage');
      if (inner) {
        const scaleMatch = (inner.style.transform || '').match(/scale\(([^)]+)\)/);
        const scale = scaleMatch ? parsePositiveFloat(scaleMatch[1]) : 1;
        width ||= parsePositiveFloat(inner.style.width) * scale;
        height ||= parsePositiveFloat(inner.style.height) * scale;
      }
    }
    return { width: Math.round(width * 100) / 100, height: Math.round(height * 100) / 100 };
  }

  function addClass(state, element, className) {
    if (!element) return;
    if (!state.addedClasses.has(element)) {
      state.addedClasses.set(element, { hadAttribute: element.hasAttribute('class'), names: new Set() });
    }
    state.addedClasses.get(element).names.add(className);
    element.classList.add(className);
  }

  function snapshotAttr(state, element, name) {
    if (!state.attrSnapshots.has(element)) state.attrSnapshots.set(element, new Map());
    const attrs = state.attrSnapshots.get(element);
    if (!attrs.has(name)) attrs.set(name, element.getAttribute(name));
  }

  function neutralizeBreaks(state, element) {
    snapshotAttr(state, element, 'style');
    for (const property of ['break-before', 'break-after']) {
      element.style.setProperty(property, 'auto', 'important');
    }
  }

  function pageReady(page, visited = false) {
    const images = Array.from(page.querySelectorAll(IMAGE_SELECTOR));
    const text = page.querySelector('.text_layer')?.textContent.trim();
    const canvas = page.querySelector('.image_layer canvas');
    if (images.some(img => !img.complete || (!img.naturalWidth &&
      !(img.currentSrc || img.getAttribute('src') || img.getAttribute('srcset'))))) return false;
    if (canvas && (!visited || !canvas.width || !canvas.height)) return false;
    if (visited) return Boolean(text || images.some(img => img.naturalWidth) || canvas);
    return !page.classList.contains('not_visible') && images.length > 0 &&
      images.every(img => img.naturalWidth && !(img.currentSrc.startsWith('data:') &&
        (img.dataset.src || img.dataset.srcset || img.dataset.lazySrc || img.dataset.lazySrcset)));
  }

  function makeImagesEager(state, root) {
    for (const img of root.querySelectorAll(IMAGE_SELECTOR)) {
      if (img.loading !== 'lazy') continue;
      snapshotAttr(state, img, 'loading');
      img.loading = 'eager';
    }
  }

  function waitForPage(page, signal, settleMs, timeoutMs) {
    if (pageReady(page) || signal.aborted) return Promise.resolve();
    return new Promise(resolve => {
      let viewportSettled = false;
      let finished = false;
      const check = () => {
        if (!finished && pageReady(page, viewportSettled)) finish();
      };
      const finish = () => {
        if (finished) return;
        finished = true;
        observer.disconnect();
        page.removeEventListener('load', check, true);
        page.removeEventListener('error', check, true);
        signal.removeEventListener('abort', finish);
        clearInterval(poll);
        clearTimeout(settle);
        clearTimeout(deadline);
        resolve();
      };
      const observer = new MutationObserver(check);
      observer.observe(page, { childList: true, subtree: true, characterData: true, attributes: true,
        attributeFilter: ['src', 'srcset', 'width', 'height'] });
      page.addEventListener('load', check, true);
      page.addEventListener('error', check, true);
      signal.addEventListener('abort', finish, { once: true });
      const poll = setInterval(check, 100);
      const settle = setTimeout(() => {
        viewportSettled = true;
        check();
      }, settleMs);
      const deadline = setTimeout(finish, timeoutMs);
      check();
    });
  }

  function waitForPendingAssets(root, pending, signal, timeoutMs, graceMs) {
    return new Promise(resolve => {
      let fontsReady = !document.fonts || document.fonts.status === 'loaded';
      let graceDone = graceMs <= 0;
      let finished = false;
      if (!pending.size && fontsReady && graceDone) {
        resolve();
        return;
      }
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(deadline);
        clearTimeout(grace);
        root.removeEventListener('load', settled, true);
        root.removeEventListener('error', settled, true);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const settled = event => {
        pending.delete(event.target);
        check();
      };
      const check = () => {
        if (!finished && !pending.size && fontsReady && graceDone) finish();
      };
      const deadline = setTimeout(finish, timeoutMs);
      const grace = graceDone ? null : setTimeout(() => {
        graceDone = true;
        check();
      }, graceMs);
      root.addEventListener('load', settled, true);
      root.addEventListener('error', settled, true);
      signal.addEventListener('abort', finish, { once: true });
      if (!fontsReady) {
        document.fonts.ready.catch(() => {}).finally(() => {
          fontsReady = true;
          check();
        });
      }
    });
  }

  async function waitForAssets(state, root, deadline, graceUntil) {
    const signal = state.controller.signal;
    const scan = () => {
      makeImagesEager(state, root);
      return new Set(Array.from(root.querySelectorAll(IMAGE_SELECTOR)).filter(img => !img.complete));
    };
    let pending = scan();
    do {
      const now = performance.now();
      await waitForPendingAssets(root, pending, signal, Math.max(0, deadline - now), Math.max(0, graceUntil - now));
      signal.throwIfAborted();
      await frame();
      signal.throwIfAborted();
      pending = scan();
    } while (pending.size && performance.now() < deadline);
  }

  async function hydrate(viewer, state, speedFactor = 1) {
    const { scrollX, scrollY } = window;
    state.scroll = { x: scrollX, y: scrollY };
    const hydrationStyle = document.createElement('style');
    hydrationStyle.textContent = '.snp-hydrate-page{display:block!important;visibility:visible!important;opacity:1!important}';
    (document.head || document.documentElement).appendChild(hydrationStyle);
    state.hydrationStyle = hydrationStyle;
    const signal = state.controller.signal;
    const visited = new Set();
    const settleMs = Math.round(80 * speedFactor);
    let graceUntil = 0;
    const visit = async (page, timeoutMs = PAGE_TIMEOUT_MS) => {
      addClass(state, page, 'snp-hydrate-page');
      page.scrollIntoView({ block: 'center', behavior: 'instant' });
      makeImagesEager(state, page);
      visited.add(page);
      await waitForPage(page, signal, Math.min(settleMs, timeoutMs), timeoutMs);
      signal.throwIfAborted();
      if (!pageReady(page)) graceUntil = performance.now() + LATE_BITMAP_GRACE_MS;
    };
    for (const { el: page } of viewer.pages) {
      signal.throwIfAborted();
      if (pageReady(page)) addClass(state, page, 'snp-hydrate-page');
      else await visit(page);
    }
    const deadline = performance.now() + ASSET_TIMEOUT_MS;
    let pages = pagesIn(viewer.root);
    const needsVisit = ({ el }) => !visited.has(el) && !pageReady(el);
    do {
      for (const { el: page } of pages.filter(needsVisit)) {
        const remaining = deadline - performance.now();
        if (remaining <= 0) throw createLocalizedError('Scribd vẫn đang nạp thêm trang. Hãy thử lại.', 'scribd_loading_more');
        await visit(page, Math.min(PAGE_TIMEOUT_MS, remaining));
      }
      await waitForAssets(state, viewer.root, deadline, graceUntil);
      pages = pagesIn(viewer.root);
    } while (pages.some(needsVisit));
    signal.throwIfAborted();
    window.scrollTo({ left: scrollX, top: scrollY, behavior: 'instant' });
    hydrationStyle.remove();
    viewer.pages = pages;
    if (!viewer.pages.length) throw createLocalizedError('Không còn trang Scribd để in.', 'scribd_no_pages');
  }

  function isolateContainer(state, root) {
    const moved = root.closest('.document_container') || root;
    state.moved = { node: moved, parent: moved.parentNode, next: moved.nextSibling };
    addClass(state, moved, 'snp-printwrap');
    neutralizeBreaks(state, moved);
    for (const child of moved.children) {
      if (child !== root && !child.contains(root)) addClass(state, child, 'snp-hide');
    }
    document.body.appendChild(moved);

    const observedBodyChildren = new WeakSet();
    const hideBodyChild = el => {
      if (el === moved || el.nodeType !== 1) return;
      snapshotAttr(state, el, 'style');
      if (el.style.getPropertyValue('display') !== 'none' || el.style.getPropertyPriority('display') !== 'important') {
        el.style.setProperty('display', 'none', 'important');
      }
      if (!observedBodyChildren.has(el)) {
        observedBodyChildren.add(el);
        state.bodyObserver.observe(el, { attributes: true, attributeFilter: ['style'] });
      }
    };
    state.bodyObserver = new MutationObserver(mutations => {
      for (const m of mutations) {
        if (m.type === 'childList') m.addedNodes.forEach(hideBodyChild);
        else hideBodyChild(m.target);
      }
    });
    state.bodyObserver.observe(document.body, { childList: true });
    Array.from(document.body.children).forEach(hideBodyChild);
  }

  function cleanRoot(state, root, pages) {
    addClass(state, root, 'snp-root');
    neutralizeBreaks(state, root);

    const wrappers = new Set();
    for (const { el } of pages) {
      for (let n = el.parentElement; n && n !== root; n = n.parentElement) wrappers.add(n);
    }
    for (const wrapper of wrappers) {
      addClass(state, wrapper, 'snp-wrap');
      neutralizeBreaks(state, wrapper);
    }
    for (const parent of [root, ...wrappers]) {
      if (parent !== root && parent.closest(PAGE_SELECTOR)) continue;
      for (const child of parent.children) {
        if (!wrappers.has(child) && !child.matches(PAGE_SELECTOR)) addClass(state, child, 'snp-hide');
      }
    }
  }

  function preparePages(state, pages) {
    const sizes = pages.map(({ el: page }) => pageSize(page));
    for (const [position, { el: page, index }] of pages.entries()) {
      const size = sizes[position];
      if (!size.width || !size.height) throw createLocalizedError(`Không đọc được kích thước trang ${index}.`, 'scribd_page_size_error', { index });
      const width = Math.floor(size.width);
      const height = Math.floor(size.height);
      const isLast = position === pages.length - 1;

      snapshotAttr(state, page, 'style');
      addClass(state, page, 'snp-page');
      if (isLast) addClass(state, page, 'snp-last-page');
      const set = (property, value) => page.style.setProperty(property, value, 'important');
      set('width', `${width}px`);
      set('height', `${height}px`);
      set('overflow', 'hidden');
      set('break-before', 'auto');
      set('break-inside', 'avoid');
      set('break-after', isLast ? 'auto' : 'page');
      state.pageSizes.set(index, { width, height });
    }
  }

  function injectPrintStyle(state, pages) {
    const sizes = new Map();
    for (const { index } of pages) {
      const { width, height } = state.pageSizes.get(index);
      const key = `${width}x${height}`;
      if (!sizes.has(key)) sizes.set(key, { width, height, name: `snp_size_${key}` });
    }
    const list = Array.from(sizes.values());
    let pageRules;
    if (list.length > 1) {
      for (const { el: page, index } of pages) {
        const { width, height } = state.pageSizes.get(index);
        snapshotAttr(state, page, 'data-snp-page-type');
        page.setAttribute('data-snp-page-type', sizes.get(`${width}x${height}`).name);
      }
      pageRules = '@page{margin:0}\n' + list.map(({ name, width, height }) =>
        `@page ${name}{size:${width + PAGE_PAD}px ${height + PAGE_PAD}px;margin:0}` +
        `.snp-page[data-snp-page-type="${name}"]{page:${name}!important;width:${width}px!important;height:${height}px!important}`
      ).join('\n');
    } else {
      pageRules = `@page{size:${list[0].width + PAGE_PAD}px ${list[0].height + PAGE_PAD}px;margin:0}`;
    }

    const style = document.createElement('style');
    style.id = PRINT_STYLE_ID;
    style.textContent = `
      @media print {
        ${pageRules}
        html, body { margin:0!important; padding:0!important; width:auto!important; height:auto!important; min-height:0!important; overflow:visible!important; background:#fff!important; }
        html, body, .snp-printwrap, .snp-wrap, .snp-root { break-before:auto!important; break-after:auto!important; }
        html::before, html::after, body::before, body::after,
        .snp-printwrap::before, .snp-printwrap::after, .snp-wrap::before, .snp-wrap::after,
        .snp-root::before, .snp-root::after, .snp-page::before, .snp-page::after { display:none!important; content:none!important; }
        html > body > :not(.snp-printwrap) { display:none!important; }
        .snp-printwrap, .snp-root, .snp-wrap { display:block!important; visibility:visible!important; position:static!important; inset:auto!important; width:auto!important; height:auto!important; min-width:0!important; min-height:0!important; max-width:none!important; max-height:none!important; margin:0!important; padding:0!important; border:0!important; overflow:visible!important; transform:none!important; filter:none!important; }
        .snp-root * { visibility:visible!important; }
        .snp-page { display:block!important; position:relative!important; box-sizing:border-box!important; margin:0!important; padding:0!important; border:0!important; overflow:hidden!important; opacity:1!important; visibility:visible!important; break-before:auto!important; break-inside:avoid!important; break-after:page!important; }
        .snp-last-page { break-after:auto!important; }
        .snp-hide, .snp-page :is(.b_tl,.b_tr,.b_br,.b_bl,.b_t,.b_r,.b_b,.b_l,.highlighter_canvas) { display:none!important; }
      }
    `;
    (document.head || document.documentElement).appendChild(style);
    state.style = style;
  }

  function guardClasses(state) {
    state.observer = new MutationObserver(mutations => {
      for (const { target } of mutations) {
        for (const name of state.addedClasses.get(target)?.names || []) {
          if (!target.classList.contains(name)) target.classList.add(name);
        }
      }
    });
    for (const element of state.addedClasses.keys()) {
      state.observer.observe(element, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function installPrintMode(viewer, state) {
    const { root, pages } = viewer;
    isolateContainer(state, root);
    cleanRoot(state, root, pages);
    preparePages(state, pages);
    injectPrintStyle(state, pages);
    guardClasses(state);
    window.addEventListener('afterprint', () => restore(), { once: true, signal: state.controller.signal });
  }

  function restore() {
    const state = window[STATE_KEY];
    if (!state) return { restored: false };
    delete window[STATE_KEY];
    state.controller.abort();
    state.observer?.disconnect();
    state.bodyObserver?.disconnect();
    state.style?.remove();
    state.hydrationStyle?.remove();
    if (state.moved) {
      const { node, parent, next } = state.moved;
      if (parent?.isConnected) {
        if (next && next.parentNode === parent) parent.insertBefore(node, next);
        else parent.appendChild(node);
      }
    }
    for (const [element, { hadAttribute, names }] of state.addedClasses) {
      element.classList.remove(...names);
      if (!hadAttribute && !element.classList.length) element.removeAttribute('class');
    }
    for (const [element, attrs] of state.attrSnapshots) {
      for (const [name, originalValue] of attrs) {
        if (name === 'loading' && element.getAttribute(name) !== 'eager') continue;
        if (originalValue === null) element.removeAttribute(name);
        else element.setAttribute(name, originalValue);
      }
    }
    if (state.scroll) window.scrollTo({ left: state.scroll.x, top: state.scroll.y, behavior: 'instant' });
    return { restored: true };
  }

  async function start(options = {}) {
    const current = window[STATE_KEY];
    if (current) {
      if (current.prepared) return { ok: true, pageCount: current.pageCount, alreadyPrepared: true };
      return current.preparation;
    }
    const viewer = findViewer();
    if (!viewer) return { ok: false, error: 'Không tìm thấy .outer_page_container có trang Scribd.', errorKey: 'scribd_no_container' };

    const state = {
      controller: new AbortController(),
      prepared: false,
      pageCount: 0,
      addedClasses: new Map(),
      attrSnapshots: new Map(),
      pageSizes: new Map(),
      observer: null,
      bodyObserver: null,
      moved: null,
      scroll: null,
      style: null,
      hydrationStyle: null
    };
    window[STATE_KEY] = state;
    const speedFactor = Number.isFinite(options.speedFactor) ? options.speedFactor : 1;
    state.preparation = prepare(viewer, state, Math.min(2.5, Math.max(0.35, speedFactor)));
    return state.preparation;
  }

  async function prepare(viewer, state, speedFactor) {
    try {
      await hydrate(viewer, state, speedFactor);
      state.controller.signal.throwIfAborted();
      installPrintMode(viewer, state);
      state.prepared = true;
      state.pageCount = viewer.pages.length;
      return { ok: true, pageCount: state.pageCount };
    } catch (error) {
      if (window[STATE_KEY] === state) restore();
      return {
        ok: false,
        error: error.message || String(error),
        errorKey: error?.errorKey || null,
        errorParams: error?.errorParams || null
      };
    }
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (message?.type === 'SNP_PING') {
      const viewer = findViewer();
      sendResponse({
        pageCount: viewer ? viewer.pages.length : 0,
        prepared: Boolean(window[STATE_KEY]?.prepared)
      });
      return;
    }
    if (message?.type === 'SNP_START') {
      start(message.options || {})
        .then(sendResponse)
        .catch(error => sendResponse({
          ok: false,
          error: error.message,
          errorKey: error?.errorKey || null,
          errorParams: error?.errorParams || null
        }));
      return true;
    }
    if (message?.type === 'SNP_PRINT') {
      try {
        if (!window[STATE_KEY]?.prepared) throw createLocalizedError('Trang chưa được chuẩn bị.', 'scribd_not_prepared');
        window.print();
        sendResponse({ ok: true });
      } catch (error) {
        if (window[STATE_KEY]?.prepared) restore();
        sendResponse({
          ok: false,
          error: error.message,
          errorKey: error?.errorKey || null,
          errorParams: error?.errorParams || null
        });
      }
      return;
    }
    if (message?.type === 'SNP_RESTORE') {
      sendResponse(restore());
    }
  });
})();
