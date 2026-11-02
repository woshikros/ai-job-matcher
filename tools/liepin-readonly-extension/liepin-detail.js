// Normal page navigation only. No cookies, platform API calls or chat actions.
async function waitForJobDetail(tabId, target, reader, platform, timeoutMs, previousUrl) {
  const deadline = Date.now() + timeoutMs;
  let last;
  while (Date.now() < deadline) {
    const tab = await chrome.tabs.get(tabId);
    const current = new URL(tab.url || 'about:blank');
    const previousDocument = current.href === previousUrl && current.pathname !== target.pathname;
    if (!previousDocument && current.href !== 'about:blank' && (!tab.pendingUrl || tab.pendingUrl === tab.url)) {
      if (current.origin !== target.origin || current.pathname !== target.pathname) {
        return {url:current.href, description:'', login_required:/login|passport|\/web\/user\//i.test(current.host + current.pathname),
          security_check:/verify|captcha|security/i.test(current.pathname), evidence:'目标页发生跳转', tab_id:tabId};
      }
      const results = await chrome.scripting.executeScript({target:{tabId}, func:reader, args:[target.origin + target.pathname]});
      const value = results[0]?.result;
      if (value?.url && new URL(value.url).origin + new URL(value.url).pathname === target.origin + target.pathname) {
        last = {...value, tab_id:tabId};
        if (last.security_check || last.environment_risk || last.login_required || last.description?.trim().length >= 80) return last;
      }
    }
    await new Promise(resolve => setTimeout(resolve, 250));
  }
  if (last) return last;
  throw new Error(platform + '详情页未就绪：尚未确认目标岗位，标签 ' + tabId);
}

function readLiepinDetail(expected) {
  if (location.origin + location.pathname !== expected) return {url:location.href};
  const text = document.body?.innerText || '';
  return {
    url: location.href, title: document.title || '',
    description: (document.querySelector('[data-selector="job-intro-content"]')?.innerText || '').trim(),
    update_text: (document.querySelector('.update-time')?.innerText || ''),
    login_required: /登录.{0,6}查看.{0,6}职位|登录查看完整|登录后查看|请先登录/.test(text)
      || /passport|login/.test(location.hostname + location.pathname),
    security_check: /请完成安全验证|人机验证|访问过于频繁|访问受限|访问异常/.test(text)
      || /verify|captcha|security/.test(location.pathname),
  };
}

async function extractLiepinDetail(url) {
  const target = new URL(url);
  if (target.protocol !== 'https:' || target.hostname !== 'www.liepin.com'
      || !/^\/(job|a)\/\d+\.shtml$/.test(target.pathname)) {
    throw new Error('Only Liepin job detail pages are allowed');
  }
  const tabs = await chrome.tabs.query({});
  const anchor = tabs.find(tab => {
    try { const u = new URL(tab.url || ''); return u.protocol === 'https:' && ['www.liepin.com','c.liepin.com'].includes(u.hostname); }
    catch (_) { return false; }
  });
  if (!anchor) throw new Error('请先在Chrome中打开并登录猎聘，详情备用读取需要正常猎聘页面');
  const tab = await chrome.tabs.create({url:'about:blank', active:false, windowId:anchor.windowId});
  try {
    await chrome.tabs.update(tab.id, {url, active:false});
    return await waitForJobDetail(tab.id, target, readLiepinDetail, '猎聘', 18000);
  } finally {
    try { await chrome.tabs.remove(tab.id); } catch (_) {}
  }
}
