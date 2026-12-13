const list = get('[data-app-list]');
if (list) {
  const records = all('[data-record]');
  const rows = all('[data-select-record]');
  const mobile = matchMedia('(max-width:760px)');
  let lastPosition = 0;
  function selectRecord(row) {
    rows.forEach(item => item.setAttribute('aria-current',String(item === row)));
    records.forEach(record => { record.hidden = record.id !== row.getAttribute('aria-controls'); });
    if (mobile.matches) {
      lastPosition = window.scrollY;
      document.body.classList.add('in-record');
      window.scrollTo(0,0);
      get('[data-back]').focus({preventScroll:true});
    } else if (list.parentElement.getBoundingClientRect().top < 0) {
      list.parentElement.scrollIntoView({block:'start'});
    }
  }
  rows.forEach(row => row.addEventListener('click',()=>selectRecord(row)));
  get('[data-back]').addEventListener('click',()=>{
    document.body.classList.remove('in-record');
    window.scrollTo(0,lastPosition);
    get('[aria-current=true]',list)?.focus({preventScroll:true});
  });
  mobile.addEventListener('change',()=>document.body.classList.remove('in-record'));
}
all('[data-save-record]').forEach(button => button.addEventListener('click',()=>busy(button,async()=>{
  const box = button.closest('[data-record]');
  const greeting = get('[data-greeting]',box).value;
  const note = get('[data-note]',box).value;
  const result = await post('/api/applications/'+encodeURIComponent(box.dataset.jobId),{greeting_text:greeting,note});
  const preview = get('[data-actual-greeting]',box);
  preview.textContent = result.record.greeting_text || '投递时未记录话术。';
  preview.classList.toggle('missing-text',!result.record.greeting_text);
  notify('话术和备注已保存');
})));
get('#advanced').addEventListener('close',()=>{
  all('[form=record-filter]',get('#advanced')).forEach(input=>{
    if (input.tagName==='SELECT') input.value = get('option[selected]',input)?.value || 'all';
    else input.value = input.defaultValue;
  });
});
