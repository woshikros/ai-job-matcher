(() => {
  'use strict';
  const get = (selector, root = document) => root.querySelector(selector);
  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const rows = all('.row');
  const readers = all('.reader');
  const groups = all('[data-group]');
  const mobile = matchMedia('(max-width:760px)');
  const list = get('.list-pane');
  const filters = get('#filters');
  const source = get('#source');
  const search = get('#search');
  const calendar = get('#date');
  const day = get('time').dateTime;
  const filterFields = all('#filters select');
  const isOnline = ['http:', 'https:'].includes(location.protocol);
  const names = {pending:'未处理', applied:'已投递', dismissed:'不考虑'};
  let group = 'visible';
  let selected = null;
  let lastListScroll = 0;
  let toastTimer;
  const normalize = value => value.toLocaleLowerCase().replace(/\s+/g, '');
  const titles = rows.map(row => normalize(get('.row-title',row).textContent + get('.row-company',row).textContent));
  const localFilters = {};
  const date = new Date(day + 'T00:00:00');
  if (!Number.isNaN(date.getTime())) {
    const formatted = date.toLocaleDateString('zh-CN', {year:'numeric',month:'long',day:'numeric'});
    get('time').textContent = formatted + '　' + date.toLocaleDateString('zh-CN',{weekday:'long'});
  }

  function notify(message) {
    const toast = get('#toast');
    const host = get('dialog[open]') || document.body;
    host.appendChild(toast);
    toast.textContent = message;
    toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => { toast.hidden = true; }, 3000);
  }
  all('[data-open]').forEach(button => button.addEventListener('click', () => {
    get('#' + button.dataset.open).showModal();
  }));
  if (['#statistics', '#tools'].includes(location.hash)) {
    get(location.hash)?.showModal();
    history.replaceState(null, '', location.pathname + location.search);
  }
  all('dialog').forEach(dialog => {
    get('[data-close]',dialog).addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', event => {
      if (event.target !== dialog) return;
      const rect = dialog.getBoundingClientRect();
      if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
    });
    dialog.addEventListener('close', () => {
      if (dialog.id === 'filter-dialog') filterFields.forEach(field => { field.value = localFilters[field.name]; });
    });
  });

  function select(row, openReader = false) {
    selected = row;
    rows.forEach(item => item.setAttribute('aria-current', String(item === row)));
    readers.forEach(reader => { reader.hidden = !row || reader.dataset.index !== row.dataset.index; });
    if (!row) {
      document.body.classList.remove('reading');
      return;
    }
    const visible = rows.filter(item => !item.hidden);
    get('#mobile-position').textContent = (visible.indexOf(row)+1) + ' / ' + visible.length;
    if (openReader && mobile.matches) {
      lastListScroll = window.scrollY;
      document.body.classList.add('reading');
      window.scrollTo(0,0);
      get('[data-back]').focus({preventScroll:true});
    } else if (openReader && get('.workspace').getBoundingClientRect().top < 0) {
      get('.workspace').scrollIntoView({block:'start'});
    }
  }
  function back() {
    document.body.classList.remove('reading');
    window.scrollTo(0,lastListScroll);
    selected?.focus({preventScroll:true});
  }
  get('[data-back]').addEventListener('click',back);
  mobile.addEventListener('change', () => document.body.classList.remove('reading'));
  rows.forEach(row => {
    row.addEventListener('click', () => select(row,true));
    row.addEventListener('keydown', event => {
      if (!['ArrowDown','ArrowUp'].includes(event.key)) return;
      event.preventDefault();
      const visible = rows.filter(item => !item.hidden);
      const next = visible[visible.indexOf(row)+(event.key==='ArrowDown' ? 1 : -1)];
      if (next) { next.focus(); select(next); }
    });
  });
  function matches(row) {
    const d = row.dataset;
    const f = localFilters;
    if (source.value !== 'all' && source.value !== d.platform) return false;
    if (f.status !== 'all' && f.status !== d.status) return false;
    if (f.recruiter_type !== 'all' && f.recruiter_type !== d.type) return false;
    if (f.freshness === 'new' && d.new !== '1') return false;
    if (f.freshness === '3d') {
      const diff = (Date.parse(day) - Date.parse(d.first.slice(0,10))) / 86400000;
      if (!Number.isFinite(diff) || diff < 0 || diff > 2) return false;
    }
    return titles[d.index].includes(normalize(search.value));
  }
  function refresh() {
    const totals = {visible:0,excluded:0};
    rows.forEach(row => {
      const match = matches(row);
      if (match) totals[row.dataset.section]++;
      row.hidden = row.dataset.section !== group || !match;
    });
    groups.forEach(button => {
      button.setAttribute('aria-pressed', String(group === button.dataset.group));
      get('span',button).textContent = totals[button.dataset.group];
    });
    const count = Object.values(localFilters).filter(value => value !== 'all').length;
    const badge = get('#filter-count');
    badge.hidden = count === 0;
    badge.textContent = count;
    const empty = !totals[group];
    const filtered = Boolean(count || search.value || source.value !== 'all');
    get('.empty').hidden = !empty;
    get('.empty [data-reset]').hidden = !filtered;
    get('#empty-title').textContent = filtered ? '没有符合筛选条件的岗位' : group === 'excluded' ? '本期没有已排除岗位' : '本期暂无精选岗位';
    list.hidden = empty;
    get('.detail-stack').hidden = empty;
    select(selected && !selected.hidden ? selected : rows.find(row => !row.hidden));
  }
  groups.forEach(btn => btn.addEventListener('click', () => {
    group = btn.dataset.group;
    list.scrollTop = 0;
    refresh();
  }));
  function applyFilters() {
    filterFields.forEach(field => { localFilters[field.name] = field.value; });
    refresh();
  }
  function submitFilters() {
    if (calendar) {
      const params = new URLSearchParams(new FormData(filters));
      for (const [key,value] of Array.from(params)) if (value === 'all') params.delete(key);
      location.assign('/?' + params.toString());
    } else {
      get('#filter-dialog').close();
      applyFilters();
    }
  }
  filters.addEventListener('submit', event => {event.preventDefault();submitFilters();});
  calendar?.addEventListener('change',submitFilters);
  source.addEventListener('change',submitFilters);
  search.addEventListener('input',refresh);
  all('[data-reset]').forEach(btn => btn.addEventListener('click', () => {
    search.value = '';
    source.value = 'all';
    filterFields.forEach(field => {field.value = 'all';});
    submitFilters();
  }));
  applyFilters();
  const deepLink = rows.find(row => '#' + row.getAttribute('aria-controls') === location.hash);
  if (deepLink && !deepLink.hidden) select(deepLink, true);

  function showTab(tab) {
    const reader = tab.closest('article');
    all('[data-panel]',reader).forEach(panel => { panel.hidden = panel.dataset.panel !== tab.dataset.tab; });
    all('[data-tab]',reader).forEach(item => {
      item.setAttribute('aria-selected',String(item === tab));
      item.tabIndex = item === tab ? 0 : -1;
    });
  }
  all('.reading-tabs').forEach(bar => {
    const tabs = all('[data-tab]',bar);
    showTab(tabs[0]);
    tabs.forEach((tab,index) => {
      tab.addEventListener('click', () => showTab(tab));
      tab.addEventListener('keydown', event => {
        if (!['ArrowLeft','ArrowRight'].includes(event.key)) return;
        const next = tabs[(index+tabs.length+(event.key === 'ArrowLeft' ? -1 : 1)) % tabs.length];
        next.focus();
        showTab(next);
      });
    });
  });

  async function post(url,payload) {
    const response = await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(payload)});
    const result = await response.json();
    if (!response.ok || !result.ok) throw new Error(result.error || '本机面板未能保存，请重试');
    return result;
  }
  function node(name,text,style) {
    const el = document.createElement(name);
    if (style) el.className = style;
    el.textContent = text;
    return el;
  }
  function updateStats(stats) {
    if (!stats || !get('[data-stat-daily]')) return;
    get('[data-stat-today]').textContent = stats.today;
    get('[data-stat-total]').textContent = stats.total;
    get('[data-stat-progress]').textContent = stats.review_progress + '/50';
    const chart = get('[data-stat-daily]');
    chart.replaceChildren();
    for (const item of stats.daily) {
      const column = node('div','','daily-item');
      column.title = item.date + ' · ' + item.count + ' 份';
      const track = node('div','','daily-track');
      const bar = node('div','','daily-bar');
      bar.style.height = (stats.max_daily ? Math.round(100*item.count/stats.max_daily) : 0)+'%';
      track.append(bar);
      column.append(node('b',item.count),track,node('small',item.label));
      chart.append(column);
    }
  }
  all('[data-status-action]').forEach(button => button.addEventListener('click',async () => {
    const box = button.closest('.actions');
    const buttons = all('button',box);
    const status = button.dataset.statusAction;
    const row = rows[box.closest('article').dataset.index];
    buttons.forEach(item => {item.disabled=true;});
    try {
      const result = await post('/api/jobs/'+encodeURIComponent(box.dataset.jobId)+'/status',
        {status,fingerprint:box.dataset.fingerprint,source:box.dataset.source});
      row.dataset.status = status;
      const mark = get('.row-mark',row);
      mark.hidden = status==='pending' && row.dataset.new!=='1';
      mark.textContent = status==='pending' ? '当日新增' : names[status];
      get('[data-status-label]',box).textContent = names[status];
      buttons.forEach(item => {item.hidden = item.dataset.statusAction === status;});
      updateStats(result.statistics);
      if (isOnline && localFilters.status !== 'all') location.reload();
      notify('已在本机标记为「'+names[status]+'」');
    } catch (e) { notify(e.message); }
    finally { buttons.forEach(item => {item.disabled=false;}); }
  }));
  all('[data-recruiter-select]').forEach(control => control.addEventListener('change',async () => {
    control.disabled=true;
    try {
      await post('/api/jobs/'+encodeURIComponent(control.dataset.jobId)+'/recruiter',
        {fingerprint:control.dataset.fingerprint,recruiter_type:control.value});
      location.reload();
    } catch(e) {
      control.value=get('option[selected]',control)?.value || 'unknown';
      control.disabled=false;
      notify(e.message);
    }
  }));
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); }
    catch {
      const area = node('textarea',text);
      area.style.position='fixed';
      area.style.opacity='0';
      document.body.appendChild(area);
      area.select();
      const copied = document.execCommand('copy');
      area.remove();
      if (!copied) throw new Error('请选中文字后手动复制');
    }
  }
  document.addEventListener('click',async event => {
    const copy = event.target.closest('[data-copy]');
    if (copy) {
      try { await copyText(copy.dataset.copy); notify('招呼语已复制'); }
      catch(e) { notify(e.message); }
      return;
    }
    const button = event.target.closest('[data-greeting-generate],[data-greeting-regenerate]');
    if (!button) return;
    const box = button.closest('[data-greeting-box]');
    button.disabled=true;
    try {
      const result=await post('/api/jobs/'+encodeURIComponent(box.dataset.jobId)+'/greeting',
        {fingerprint:box.dataset.fingerprint,regenerate:button.hasAttribute('data-greeting-regenerate')});
      const panel=node('div','','greeting');
      const heading=node('div','','greeting-title');
      const copyButton=node('button','复制','copy');
      copyButton.dataset.copy=result.greeting;
      const rewrite=node('button','重新生成','copy');
      rewrite.dataset.greetingRegenerate='';
      heading.append(node('h3','本地备用招呼语 · '+Array.from(result.greeting).length+' 字'), copyButton, rewrite);
      const body=node('p','');
      body.dataset.greetingText='';
      body.append(node('strong',result.greeting.slice(0,20)),result.greeting.slice(20));
      panel.append(heading,body);
      if (result.template_id) panel.append(node('p','本地备用模板 '+result.template_id+' · '+(result.match_reason || result.template_name || '按岗位匹配'),'hint'));
      box.replaceChildren(panel);
      const tab=get('[data-tab=greeting]',box.closest('article'));
      if (!get('.dot',tab)) tab.append(node('i','','dot'));
    } catch(e) {button.disabled=false;notify(e.message);}
  });
  get('#restore').addEventListener('submit',event => {
    if (!confirm('确认使用所选文件恢复本机历史记录？')) event.preventDefault();
  });
})();
