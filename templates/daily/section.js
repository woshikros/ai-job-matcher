const get = (selector, parent = document) => parent.querySelector(selector);
const all = (selector, parent = document) => Array.from(parent.querySelectorAll(selector));
let toastTimeout;
function notify(message) {
  const toast = get('#toast');
  (get('dialog[open]') || document.body).append(toast);
  toast.textContent = message;
  toast.hidden = false;
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => { toast.hidden = true; }, 3500);
}
all('[data-open]').forEach(button => button.addEventListener('click', () => {
  get('#' + button.dataset.open).showModal();
}));
all('dialog').forEach(dialog => {
  get('[data-close]',dialog).addEventListener('click', () => dialog.close());
  dialog.addEventListener('click',event => {
    if (event.target !== dialog) return;
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right ||
        event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  });
});
async function post(url, payload) {
  const response = await fetch(url, {
    method:'POST',
    headers:{'Content-Type':'application/json'},
    body:JSON.stringify(payload)
  });
  const result = await response.json();
  if (!response.ok || !result.ok) throw new Error(result.error || '操作失败，请检查本机面板状态');
  return result;
}
async function busy(button, action) {
  if (button.disabled) return;
  button.disabled = true;
  button.setAttribute('aria-busy','true');
  try { await action(); }
  catch (error) { notify(error.message || '操作失败，请稍后重试'); }
  finally {
    button.disabled = false;
    button.removeAttribute('aria-busy');
  }
}
