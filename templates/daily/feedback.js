const outcomeNames = {{ feedback_outcomes|tojson }};
const savingJobs = new Set();
const forJob = (selector,id) => all(selector).filter(box => box.dataset.jobId === id);

function updateFeedbackView(record, pending) {
  const id = record.job_id;
  const outcome = record.feedback_outcome;
  for (const box of forJob('[data-feedback-box]',id)) {
    get('[data-feedback-label]',box).textContent = outcomeNames[outcome];
    get('[data-feedback-time]',box).textContent = '刚刚更新';
    all('[data-outcome]',box).forEach(b => b.setAttribute('aria-pressed',String(b.dataset.outcome === outcome)));
    all('[data-reject-reason]',box).forEach(input => { input.checked = (record.rejection_reasons || []).includes(input.value); });
    get('details.reasons',box).open = outcome === 'rejected';
    get('[data-feedback-note]',box).value = record.feedback_note || '';
  }
  for (const badge of forJob('[data-record-status]',id)) {
    badge.textContent = outcomeNames[outcome];
    badge.dataset.state = outcome;
  }
  if (pending && get('[data-pending-count]')) {
    all('[data-pending-count]').forEach(counter => { counter.textContent = pending.total; });
    if (outcome !== 'unknown') forJob('[data-pending-card]',id).forEach(card => card.remove());
    const empty = get('[data-queue-empty]');
    if (empty) empty.hidden = !!get('[data-pending-card]');
    const open = get('[data-open="pending-queue"]');
    if (open) open.hidden = pending.total === 0;
  }
}

async function saveFeedback(box, outcome, isPending) {
  const id = box.dataset.jobId;
  if (savingJobs.has(id)) return;
  const selector = isPending ? '[data-pending-reason]' : '[data-reject-reason]';
  const reasons = outcome === 'rejected' ? all(selector+':checked',box).map(input => input.value) : [];
  if (outcome === 'rejected' && !reasons.length) {
    get('.reasons',box).open = true;
    get(selector,box)?.focus();
    notify('请选择至少一个不合适原因，未知时可选“原因未说明”。');
    return;
  }
  const note = get(isPending ? '[data-pending-note]' : '[data-feedback-note]',box);
  savingJobs.add(id);
  note.readOnly = true;
  try {
    const result = await post('/api/applications/'+encodeURIComponent(id), {
      feedback_outcome:outcome, rejection_reasons:reasons, feedback_note:note.value
    });
    updateFeedbackView(result.record,result.pending_feedback);
    notify('反馈已保存');
  } finally {
    note.readOnly = false;
    savingJobs.delete(id);
  }
}

document.addEventListener('click',event => {
  const button = event.target.closest('button');
  if (!button) return;
  const pending = button.closest('[data-pending-card]');
  const box = button.closest('[data-feedback-box]');
  if (pending && button.matches('[data-pending-outcome],[data-pending-reject]')) {
    busy(button,() => saveFeedback(pending,button.dataset.pendingOutcome || 'rejected',true));
  } else if (box && button.matches('[data-outcome],[data-save-feedback],[data-confirm-rejection]')) {
    const active = get('[data-outcome][aria-pressed=true]',box);
    const outcome = button.hasAttribute('data-confirm-rejection') ? 'rejected' : button.dataset.outcome || active?.dataset.outcome || 'unknown';
    busy(button,() => saveFeedback(box,outcome,false));
  } else if (box && button.matches('[data-use-last-recruiter]')) {
    const text = all('.bubble.recruiter .bubble-text').at(-1)?.textContent.trim();
    if (!text) { notify('尚无对方消息，请先读取最近聊天。'); return; }
    const note = get('[data-feedback-note]',box);
    note.value = text;
    note.focus();
  }
});
