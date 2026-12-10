(() => {
  if (globalThis.__pleStudocuInstalled) return;
  globalThis.__pleStudocuInstalled = true;

  const PAGE_SELECTOR = '.page-content';
  const MEDIA_SELECTOR = 'table,img,svg,canvas,pre,figure,video,iframe,object,embed';
  const MATERIALIZED_SELECTOR = 'img,picture,svg,canvas,table,figure,video,iframe,object,embed';
  const HYDRATION_TIMEOUT_MS = 120_000;
  const HYDRATION_SAMPLE_MS = 100;
  const BOTTOM_STABLE_MS = 1500;
  const IMAGE_TIMEOUT_MS = 15_000;
  const FONT_TIMEOUT_MS = 5_000;
  const PAGE_SIZE_PAD = 2;
  const ZERO_BOX_PROPERTIES = [
    'margin-top', 'margin-right', 'margin-bottom', 'margin-left',
    'padding-top', 'padding-right', 'padding-bottom', 'padding-left',
    'border-top-width', 'border-right-width', 'border-bottom-width', 'border-left-width'
  ];
  const PAGE_CSS_DEFAULTS = [
    ['min-width', '0px'],
    ['max-width', 'none'],
    ['min-height', '0px'],
    ['max-height', 'none'],
    ['margin-top', '0px'],
    ['margin-right', '0px'],
    ['margin-bottom', '0px'],
    ['margin-left', '0px'],
    ['break-inside', 'avoid-page']
  ];
  const state = { phase: 'idle', message: '', messageKey: 'statusReady', messageParams: null, pageCount: 0, textPageCount: 0 };

  function createLocalizedError(message, messageKey, messageParams = null) {
    const error = new Error(message);
    error.messageKey = messageKey;
    error.messageParams = messageParams;
    return error;
  }

  const frame = () => new Promise(resolve => requestAnimationFrame(() => resolve()));
  const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
  const hasText = page => Boolean(page.textContent.trim());
  const hasMaterializedContent = page => hasText(page) || Boolean(page.querySelector(MATERIALIZED_SELECTOR));

  let activeRun = null;

  function addClass(run, element, name) {
    if (element.classList.contains(name)) return;
    if (!run.classes.has(element)) {
      run.classes.set(element, { hadAttribute: element.hasAttribute('class'), names: new Set() });
    }
    run.classes.get(element).names.add(name);
    element.classList.add(name);
  }

  function removeTrackedClass(run, element, name) {
    element.classList.remove(name);
    const tracked = run.classes.get(element);
    if (!tracked) return;
    tracked.names.delete(name);
    if (!tracked.names.size && !tracked.hadAttribute && !element.classList.length) {
      element.removeAttribute('class');
      run.classes.delete(element);
    }
  }

  function setAttribute(run, element, name, value) {
    if (element.getAttribute(name) === value) return;
    if (!run.attributes.has(element)) run.attributes.set(element, new Map());
    const attributes = run.attributes.get(element);
    const original = attributes.has(name) ? attributes.get(name).original : element.getAttribute(name);
    attributes.set(name, { original, value });
    element.setAttribute(name, value);
  }

  function setStyle(run, element, name, value, priority = '') {
    const { style } = element;
    if (!run.styles.has(element)) {
      run.styles.set(element, { hadAttribute: element.hasAttribute('style'), properties: new Map() });
    }
    const { properties } = run.styles.get(element);
    if (!properties.has(name)) {
      properties.set(name, {
        original: style.getPropertyValue(name),
        originalPriority: style.getPropertyPriority(name)
      });
    }
    style.setProperty(name, value, priority);
    Object.assign(properties.get(name), { value: style.getPropertyValue(name), priority });
  }

  function restoreStyles(run, element) {
    const saved = run.styles.get(element);
    if (!saved) return;
    const { style } = element;
    for (const [name, entry] of saved.properties) {
      if (style.getPropertyValue(name) !== entry.value || style.getPropertyPriority(name) !== entry.priority) continue;
      if (entry.original) style.setProperty(name, entry.original, entry.originalPriority);
      else style.removeProperty(name);
    }
    if (!saved.hadAttribute && !style.length) element.removeAttribute('style');
    run.styles.delete(element);
  }

  function clearStrayTextNode(run, node) {
    if (node.nodeType !== Node.TEXT_NODE || !node.nodeValue || !node.nodeValue.trim()) return;
    if (!run.textNodes.has(node)) run.textNodes.set(node, node.nodeValue);
    node.nodeValue = '';
  }

  function hideSibling(run, element) {
    if (element.nodeType !== Node.ELEMENT_NODE) return;
    addClass(run, element, 'sn-hide');
    setStyle(run, element, 'display', 'none', 'important');
  }

  function restore(messageKey = 'studocu_restored') {
    const run = activeRun;
    activeRun = null;
    if (run) {
      run.controller.abort();
      run.observer?.disconnect();
      cancelAnimationFrame(run.printFrame);
      run.pageStyle?.remove();

      for (const [node, original] of run.textNodes) {
        if (node.nodeValue === '') node.nodeValue = original;
      }
      for (const [element, { hadAttribute, names }] of run.classes) {
        element.classList.remove(...names);
        if (!hadAttribute && !element.classList.length) element.removeAttribute('class');
      }
      for (const element of Array.from(run.styles.keys())) restoreStyles(run, element);
      for (const [element, attributes] of run.attributes) {
        for (const [name, { original, value }] of attributes) {
          if (element.getAttribute(name) !== value) continue;
          if (original === null) element.removeAttribute(name);
          else element.setAttribute(name, original);
        }
      }
      window.scrollTo({ ...run.scroll, behavior: 'instant' });
    }
    Object.assign(state, { phase: 'idle', message: '', messageKey, messageParams: null, pageCount: 0, textPageCount: 0 });
  }

  function readIndex(page) {
    const indexed = page.closest('[data-page-index]') || page.querySelector('[data-page-index]');
    const raw = indexed?.getAttribute('data-page-index');
    const index = Number(raw);
    return raw?.trim() && Number.isSafeInteger(index) ? index : null;
  }

  function collectPages() {
    const byIndex = new Map();
    let position = 0;
    for (const page of document.querySelectorAll(PAGE_SELECTOR)) {
      if (page.parentElement?.closest(PAGE_SELECTOR)) continue;
      const index = readIndex(page) ?? position;
      position++;
      const previous = byIndex.get(index);
      if (!previous || (!hasText(previous) && hasText(page))) byIndex.set(index, page);
    }
    return byIndex;
  }

  function describePages(byIndex) {
    const indexes = Array.from(byIndex.keys()).sort((a, b) => a - b);
    const missing = [];
    for (let position = 1; position < indexes.length && missing.length <= 10; position++) {
      for (let index = indexes[position - 1] + 1; index < indexes[position] && missing.length <= 10; index++) {
        missing.push(index);
      }
    }
    return { pages: indexes.map(index => byIndex.get(index)), missing };
  }

  function markLayout(run, pages) {
    const keep = new Set();
    const pageSet = new Set(pages);
    for (const page of pages) {
      for (let ancestor = page.parentElement; ancestor && ancestor !== document.documentElement; ancestor = ancestor.parentElement) {
        if (keep.has(ancestor)) break;
        keep.add(ancestor);
      }
    }
    run.keep = keep;
    run.pageSet = pageSet;

    for (const ancestor of keep) {
      if (ancestor !== document.body) addClass(run, ancestor, 'sn-anc');
      for (const child of ancestor.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          clearStrayTextNode(run, child);
        } else if (child.nodeType === Node.ELEMENT_NODE && !keep.has(child) && !pageSet.has(child)) {
          hideSibling(run, child);
        }
      }
    }
    for (const page of pages) addClass(run, page, 'studocu-valid-page');
    addClass(run, document.body, 'studocu-native-print');

    run.observer = new MutationObserver(mutations => {
      if (activeRun !== run) return;
      for (const mutation of mutations) {
        if (mutation.type === 'childList') {
          for (const node of mutation.addedNodes) {
            if (node.nodeType === Node.TEXT_NODE) {
              clearStrayTextNode(run, node);
            } else if (node.nodeType === Node.ELEMENT_NODE && !run.keep.has(node) && !run.pageSet.has(node)) {
              hideSibling(run, node);
            }
          }
        } else if (mutation.type === 'attributes') {
          const target = mutation.target;
          if (target === document.body) addClass(run, target, 'studocu-native-print');
          else if (run.keep.has(target)) addClass(run, target, 'sn-anc');
          else if (run.pageSet.has(target)) addClass(run, target, 'studocu-valid-page');
        }
      }
    });
    for (const ancestor of keep) {
      run.observer.observe(ancestor, { childList: true, attributes: true, attributeFilter: ['class'] });
    }
    for (const page of pages) {
      run.observer.observe(page, { attributes: true, attributeFilter: ['class'] });
    }
  }

  function neutralizeAncestors(run) {
    const targets = [document.documentElement, ...run.keep];
    const writes = [];

    // Read phase: compute needed overrides before mutating styles to avoid layout thrashing
    for (const element of targets) {
      const computed = getComputedStyle(element);
      const isRoot = element === document.documentElement || element === document.body;
      const props = [];

      for (const property of ZERO_BOX_PROPERTIES) {
        if (computed.getPropertyValue(property) !== '0px' || element.style.getPropertyPriority(property) === 'important') {
          props.push([property, '0px']);
        }
      }

      if (isRoot) {
        if (element.style.getPropertyPriority('height') === 'important') props.push(['height', 'auto']);
        if (element.style.getPropertyPriority('min-height') === 'important' || computed.minHeight !== '0px') {
          props.push(['min-height', '0px']);
        }
        if (element.style.getPropertyPriority('max-height') === 'important' || computed.maxHeight !== 'none') {
          props.push(['max-height', 'none']);
        }
      } else {
        props.push(['height', 'auto'], ['min-height', '0px'], ['max-height', 'none']);
      }

      if (computed.display !== 'block' || element.style.getPropertyPriority('display') === 'important') {
        props.push(['display', 'block']);
      }
      props.push(['break-before', 'auto'], ['break-after', 'auto'], ['break-inside', 'auto']);
      writes.push([element, props]);
    }

    // Write phase
    for (const [element, props] of writes) {
      for (const [property, value] of props) {
        setStyle(run, element, property, value, 'important');
      }
    }
  }

  async function hydrateAllPages(run, initial, scrollStep) {
    const { signal } = run.controller;
    const scroller = document.scrollingElement || document.documentElement;
    setStyle(run, scroller, 'scroll-behavior', 'auto', 'important');
    const startedAt = performance.now();
    let lastSample = -Infinity;
    let stableSince = startedAt;
    let lastHydrated = -1;
    let lastTotal = -1;
    let lastBottomTarget = null;

    try {
      if (window.scrollY > 0 &&
          Array.from(initial.values()).some(page => !hasMaterializedContent(page) && page.getBoundingClientRect().bottom <= 0)) {
        window.scrollTo({ left: 0, top: 0, behavior: 'instant' });
        await frame();
        signal.throwIfAborted();
      }

      while (performance.now() - startedAt < HYDRATION_TIMEOUT_MS) {
        const maxY = Math.max(0, scroller.scrollHeight - window.innerHeight);
        const scrollY = window.scrollY;
        const reachedBottom = scrollY >= maxY - 1;
        if (reachedBottom && scrollY < maxY && lastBottomTarget !== maxY) {
          lastBottomTarget = maxY;
          window.scrollTo({ left: 0, top: maxY, behavior: 'instant' });
          await sleep(10);
          signal.throwIfAborted();
          continue;
        }
        const now = performance.now();
        if (now - lastSample >= HYDRATION_SAMPLE_MS || (reachedBottom && now - stableSince >= BOTTOM_STABLE_MS)) {
          const collection = collectPages();
          const total = collection.size;
          let hydrated = 0;
          for (const page of collection.values()) {
            if (hasMaterializedContent(page)) hydrated++;
          }
          lastSample = now;
          if (hydrated !== lastHydrated || total !== lastTotal) {
            Object.assign(state, {
              message: '',
              messageKey: 'studocu_hydrating',
              messageParams: { hydrated, total },
              pageCount: total
            });
            lastHydrated = hydrated;
            lastTotal = total;
            stableSince = now;
          }
          if (reachedBottom && now - stableSince >= BOTTOM_STABLE_MS) {
            return { collection, hydrated, timedOut: false };
          }
        }

        if (!reachedBottom) {
          const nextY = Math.min(scrollY + window.innerHeight * scrollStep, maxY);
          window.scrollTo({ left: 0, top: nextY, behavior: 'instant' });
        }
        const delay = reachedBottom ? Math.min(HYDRATION_SAMPLE_MS, Math.max(0, BOTTOM_STABLE_MS - (performance.now() - stableSince))) : 10;
        await sleep(delay);
        signal.throwIfAborted();
      }

      const collection = collectPages();
      let hydrated = 0;
      for (const page of collection.values()) {
        if (hasMaterializedContent(page)) hydrated++;
      }
      return { collection, hydrated, timedOut: true };
    } finally {
      restoreStyles(run, scroller);
    }
  }

  function waitForImages(images, signal) {
    const pending = new Set(images.filter(image => !image.complete));
    if (!pending.size) return Promise.resolve();

    return new Promise(resolve => {
      let finished = false;
      const removeListeners = image => {
        image.removeEventListener('load', settled);
        image.removeEventListener('error', settled);
      };
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        for (const image of pending) removeListeners(image);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const settled = event => {
        removeListeners(event.target);
        pending.delete(event.target);
        if (!pending.size) finish();
      };
      const timer = setTimeout(finish, IMAGE_TIMEOUT_MS);
      signal.addEventListener('abort', finish, { once: true });
      for (const image of pending) {
        image.addEventListener('load', settled);
        image.addEventListener('error', settled);
      }
    });
  }

  async function forceEagerImages(run, pages) {
    const images = new Set();
    for (const page of pages) {
      for (const element of page.querySelectorAll('img, source')) {
        const lazySrcset = element.dataset.srcset || element.getAttribute('data-lazy-srcset');
        if (lazySrcset && !element.getAttribute('srcset')) setAttribute(run, element, 'srcset', lazySrcset);
        if (element.localName !== 'img') continue;

        images.add(element);
        setAttribute(run, element, 'loading', 'eager');
        setAttribute(run, element, 'fetchpriority', 'auto');

        const lazySrc = element.dataset.src || element.getAttribute('data-lazy-src') ||
          element.getAttribute('data-original') || element.getAttribute('data-url');
        const src = element.getAttribute('src');
        if (lazySrc && (!src || src.startsWith('data:'))) setAttribute(run, element, 'src', lazySrc);
      }
    }

    await Promise.resolve();
    const { signal } = run.controller;
    signal.throwIfAborted();
    const loadable = Array.from(images).filter(img => img.currentSrc || img.getAttribute('src') || img.getAttribute('srcset'));
    Object.assign(state, {
      message: '',
      messageKey: 'studocu_loading_images',
      messageParams: { count: loadable.length }
    });
    await waitForImages(loadable, signal);
    signal.throwIfAborted();
    const loaded = loadable.filter(img => img.complete && img.naturalWidth > 0).length;
    return { total: loadable.length, loaded };
  }

  function waitForFonts(signal) {
    if (!document.fonts || document.fonts.status === 'loaded') return Promise.resolve();
    return new Promise(resolve => {
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timer);
        signal.removeEventListener('abort', finish);
        resolve();
      };
      const timer = setTimeout(finish, FONT_TIMEOUT_MS);
      signal.addEventListener('abort', finish, { once: true });
      document.fonts.ready.then(finish, finish);
    });
  }

  function measure(page, range = document.createRange()) {
    const pageRect = page.getBoundingClientRect();
    const originalW = Math.ceil(Math.max(page.offsetWidth, page.scrollWidth, pageRect.width));
    const h = Math.ceil(Math.max(page.offsetHeight, page.scrollHeight, pageRect.height));
    const threshold = originalW - 16;
    let contentRight = 0;
    const visibility = new Map();
    const isVisible = element => {
      if (!visibility.has(element)) {
        const style = getComputedStyle(element);
        visibility.set(element, style.display !== 'none' && style.visibility !== 'hidden');
      }
      return visibility.get(element);
    };
    const includeRect = rect => {
      if (rect.width > 0 && rect.height > 0) {
        contentRight = Math.max(contentRight, rect.right - pageRect.left);
      }
    };

    for (const element of page.querySelectorAll(MEDIA_SELECTOR)) {
      if (isVisible(element)) {
        includeRect(element.getBoundingClientRect());
        if (contentRight >= threshold) break;
      }
    }

    if (contentRight < threshold) {
      const walker = document.createTreeWalker(page, NodeFilter.SHOW_TEXT);
      for (let node = walker.nextNode(); node; node = walker.nextNode()) {
        if (!node.nodeValue || !node.nodeValue.trim() || (node.parentElement && !isVisible(node.parentElement))) continue;
        range.selectNodeContents(node);
        for (const rect of range.getClientRects()) includeRect(rect);
        if (contentRight >= threshold) break;
      }
    }

    const croppedW = contentRight > 0 ? Math.ceil(contentRight + 16) : originalW;
    return { w: Math.min(originalW, croppedW), h };
  }

  async function prepare(run, { pages, missing }) {
    const { signal } = run.controller;
    markLayout(run, pages);
    await frame();
    await frame();
    signal.throwIfAborted();
    await waitForFonts(signal);
    signal.throwIfAborted();

    const measureRange = document.createRange();
    const measured = pages.map(page => ({ page, size: measure(page, measureRange) }));
    const reference = measured.find(({ size: { w, h } }) => w > 0 && h > 0)?.size;
    if (!reference) throw createLocalizedError('Không đo được kích thước trang (đều bằng 0).', 'studocu_zero_size');

    const printable = [];
    for (const entry of measured) {
      const { page, size } = entry;
      if (size.w <= 0 && size.h <= 0 && !hasMaterializedContent(page)) {
        run.pageSet.delete(page);
        removeTrackedClass(run, page, 'studocu-valid-page');
        hideSibling(run, page);
        continue;
      }
      printable.push({
        page,
        w: size.w > 0 && size.h > 0 ? size.w : reference.w,
        h: size.w > 0 && size.h > 0 ? size.h : reference.h
      });
    }
    if (!printable.length) throw createLocalizedError('Không còn trang hợp lệ để in.', 'studocu_no_valid_pages');

    neutralizeAncestors(run);

    const printablePages = printable.map(entry => entry.page);
    const firstPage = document.querySelector('.studocu-native-print .page-content.studocu-valid-page') || printablePages[0];
    const lastEntry = printable[printable.length - 1];
    const defaultKey = lastEntry.w + 'x' + lastEntry.h;
    const sizesByName = new Map();

    for (const { page, w, h } of printable) {
      const key = w + 'x' + h;
      const name = 'sn-' + key;
      sizesByName.set(name, { w, h, isDefault: key === defaultKey });
      setStyle(run, page, 'width', w + 'px', 'important');
      setStyle(run, page, 'height', h + 'px', 'important');
      for (const [property, value] of PAGE_CSS_DEFAULTS) {
        if (page.style.getPropertyPriority(property) === 'important') {
          setStyle(run, page, property, value, 'important');
        }
      }
      setStyle(run, page, 'page', key === defaultKey ? 'auto' : name, 'important');
      setStyle(run, page, 'break-before', page === firstPage ? 'auto' : 'page', 'important');
      setStyle(run, page, 'break-after', 'auto', 'important');
    }

    run.pageStyle = document.createElement('style');
    const pageRules = [
      '@page { size: ' + (lastEntry.w + PAGE_SIZE_PAD) + 'px ' + (lastEntry.h + PAGE_SIZE_PAD) + 'px; margin: 0; }'
    ];
    for (const [name, { w, h, isDefault }] of sizesByName) {
      if (isDefault) continue;
      pageRules.push('@page ' + name + ' { size: ' + (w + PAGE_SIZE_PAD) + 'px ' + (h + PAGE_SIZE_PAD) + 'px; margin: 0; }');
    }
    run.pageStyle.textContent = '@media print {\n' + pageRules.join('\n') + '\n}';
    (document.head || document.documentElement).appendChild(run.pageStyle);
    await frame();
    signal.throwIfAborted();

    const textPageCount = printablePages.filter(hasText).length;
    Object.assign(state, {
      phase: 'printing',
      message: '',
      messageKey: 'studocu_printing',
      messageParams: {
        pageCount: printablePages.length,
        sizeCount: sizesByName.size,
        width: lastEntry.w,
        height: lastEntry.h,
        noTextCount: Math.max(0, printablePages.length - textPageCount),
        missing: missing.slice(0, 10),
        missingMore: missing.length > 10
      },
      pageCount: printablePages.length,
      textPageCount
    });
    run.printFrame = requestAnimationFrame(() => {
      if (activeRun !== run) return;
      window.addEventListener('afterprint', () => restore('studocu_print_closed'), { once: true, signal });
      try {
        window.print();
      } catch (error) {
        fail(run, error);
      }
    });
  }

  function fail(run, error) {
    if (activeRun !== run) return;
    restore();
    Object.assign(state, {
      phase: 'error',
      message: error?.message || String(error),
      messageKey: error?.messageKey || null,
      messageParams: error?.messageParams || null
    });
  }

  async function start(options = {}) {
    if (activeRun) return { ...state };

    const initial = collectPages();
    if (!initial.size) {
      Object.assign(state, {
        phase: 'error',
        message: '',
        messageKey: 'studocu_no_pages_found',
        messageParams: null
      });
      return { ...state };
    }

    const requestedStep = Number(options.scrollStep);
    const scrollStep = Number.isFinite(requestedStep) ? Math.min(1, Math.max(0.05, requestedStep)) : 0.25;
    const run = {
      controller: new AbortController(),
      classes: new Map(),
      styles: new Map(),
      attributes: new Map(),
      textNodes: new Map(),
      keep: new Set(),
      pageSet: new Set(),
      observer: null,
      scroll: { left: window.scrollX, top: window.scrollY },
      pageStyle: null,
      printFrame: 0
    };
    activeRun = run;
    Object.assign(state, {
      phase: 'preparing',
      message: '',
      messageKey: 'studocu_activating',
      messageParams: { total: initial.size },
      pageCount: initial.size
    });

    try {
      const { collection, hydrated, timedOut } = await hydrateAllPages(run, initial, scrollStep);
      run.controller.signal.throwIfAborted();
      const documentPages = describePages(collection);
      if (!documentPages.pages.length) throw createLocalizedError('Không còn trang Studocu để in.', 'studocu_no_pages_to_print');
      Object.assign(state, {
        message: '',
        messageKey: 'studocu_hydrated_loading_images',
        messageParams: { hydrated, total: documentPages.pages.length, timedOut },
        pageCount: documentPages.pages.length
      });

      const imageResult = await forceEagerImages(run, documentPages.pages);
      run.controller.signal.throwIfAborted();
      Object.assign(state, {
        message: '',
        messageKey: 'studocu_preparing_layout',
        messageParams: { loaded: imageResult.loaded, total: imageResult.total }
      });
      await prepare(run, documentPages);
    } catch (error) {
      fail(run, error);
    }
    return { ...state };
  }

  chrome.runtime.onMessage.addListener((message, _sender, respond) => {
    if (message?.type === 'STUDOCU_START') {
      start(message.options).then(respond);
      return true;
    }
    if (message?.type === 'STUDOCU_RESTORE') restore();
    if (message?.type === 'STUDOCU_STATUS' || message?.type === 'STUDOCU_RESTORE') respond({ ...state });
  });
})();
