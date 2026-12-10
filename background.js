const STUDOCU_DOMAINS = ['studocu.com', 'studocu.vn'];

async function getCookiesForDomain(domain) {
  try {
    return await chrome.cookies.getAll({ domain, partitionKey: {} });
  } catch {
    return chrome.cookies.getAll({ domain });
  }
}

async function clearStudocuCookies() {
  const groups = await Promise.all(STUDOCU_DOMAINS.map(getCookiesForDomain));
  const seen = new Set();
  const tasks = [];

  for (const cookies of groups) {
    for (const cookie of cookies) {
      const cleanDomain = cookie.domain.replace(/^\./, '');
      const protocol = cookie.secure ? 'https:' : 'http:';
      const url = `${protocol}//${cleanDomain}${cookie.path}`;
      const partition = cookie.partitionKey
        ? `${cookie.partitionKey.topLevelSite || ''}:${cookie.partitionKey.hasCrossSiteAncestor ? '1' : '0'}`
        : '';
      const key = `${cookie.storeId}|${partition}|${url}|${cookie.name}`;
      if (seen.has(key)) continue;
      seen.add(key);

      const details = {
        url,
        name: cookie.name,
        storeId: cookie.storeId
      };
      if (cookie.partitionKey) {
        details.partitionKey = cookie.partitionKey;
      }

      tasks.push(chrome.cookies.remove(details));
    }
  }

  const results = await Promise.allSettled(tasks);
  return results.filter(result => result.status === 'fulfilled' && result.value).length;
}

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender?.id && sender.id !== chrome.runtime.id) return;
  if (message?.type === 'CLEAR_STUDOCU_COOKIES') {
    clearStudocuCookies()
      .then(count => sendResponse({ ok: true, count }))
      .catch(error => sendResponse({ ok: false, error: error?.message || String(error) }));
    return true;
  }
});
