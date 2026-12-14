'use strict';
const form = document.querySelector('[data-form]');
const fields = form.elements;
const service = fields.service;
const buttons = [...document.querySelectorAll('[data-choice]')];
const examples = document.querySelectorAll('[data-example]');
const statusLine = form.querySelector('[data-status]');
const submit = form.querySelector('button[type=submit]');
const label = submit.querySelector('span');
const endpoint = document.querySelector('meta[name=lead-endpoint]').content;
const params = new URLSearchParams(location.search);
const sources = new Map([['ig', 'Instagram'], ['instagram', 'Instagram'], ['tiktok', 'TikTok']]);
const source = sources.get(params.get('utm_source')?.toLowerCase());
const sourceLabel = fields.shareSource.closest('label');
if (source) {
  sourceLabel.hidden = false;
  sourceLabel.querySelector('span').textContent = 'Указать в заявке, что я из ' + source;
}
function choose(key) {
  if (!buttons.some(button => button.dataset.choice === key)) return;
  service.value = key;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.choice === key));
  for (const example of examples) example.hidden = example.dataset.example !== key;
}
for (const button of buttons) button.addEventListener('click', () => choose(button.dataset.choice));
service.addEventListener('change', () => choose(service.value));
document.querySelector('[data-choose]').addEventListener('click', () => {
  choose(document.querySelector('[data-choice][aria-pressed=true]').dataset.choice);
});
choose(params.get('service'));
window.addEventListener('pageshow', () => { if (service.value) choose(service.value); });

const film = document.querySelector('#film');
const video = film.querySelector('video');
document.querySelector('[data-play]').addEventListener('click', event => {
  if (!film.showModal) return;
  event.preventDefault();
  video.src = event.currentTarget.href;
  film.showModal();
  video.play().catch(() => { /* Keep native controls available if autoplay is blocked. */ });
});
film.querySelector('button').addEventListener('click', () => film.close());
film.addEventListener('click', event => {
  if (event.target === film) film.close();
});
film.addEventListener('close', () => {
  video.pause();
  video.removeAttribute('src');
  video.load();
});

function showStatus(message, type) {
  statusLine.textContent = message;
  statusLine.className = type;
}
function validateContacts() {
  fields.telegram.setCustomValidity(/^@?[a-zA-Z0-9_]{5,32}$/.test(fields.telegram.value.trim())
    ? '' : 'Введите имя пользователя Telegram, например @username');
  const phone = fields.phone.value.trim();
  fields.phone.setCustomValidity(/^\+?[0-9 ()-]{7,24}$/.test(phone) && phone.replace(/\D/g,'').length >= 7
    ? '' : 'Проверьте номер телефона и код страны');
  fields.quantity.setCustomValidity(fields.quantity.value.trim() ? '' : 'Укажите примерное количество');
}
form.addEventListener('input', event => {
  event.target.setCustomValidity('');
  if (!submit.disabled) showStatus('', '');
});
form.addEventListener('submit', async event => {
  event.preventDefault();
  if (submit.disabled || fields.company.value) return;
  validateContacts();
  if (!form.reportValidity()) return;
  const data = Object.fromEntries(new FormData(form));
  // The existing worker accepts a fixed list of services. Keep the specific request in its message.
  const notes = [];
  if (source && fields.shareSource.checked) notes.push('Источник — ' + source);
  delete data.shareSource;
  if (data.service === 'instagram') {
    data.service = 'other';
    notes.push('Переход в Instagram');
  }
  data.comment = [...notes, data.comment.trim()].filter(Boolean).join('\n');
  submit.disabled = true;
  label.textContent = 'Отправляем…';
  showStatus('', '');
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 20000);
  try {
    const response = await fetch(endpoint, {
      method:'POST', headers:{'content-type':'application/json'},
      body:JSON.stringify(data), signal:controller.signal
    });
    const result = await response.json();
    if (!response.ok || result.ok !== true) {
      showStatus(result.error || 'Не удалось отправить заявку. Проверьте поля и попробуйте ещё раз.', 'error');
      return;
    }
    form.reset();
    showStatus('Заявка отправлена. Свяжемся с вами для уточнения деталей.', 'success');
    window.dispatchEvent(new Event('onetap:accepted'));
  } catch {
    showStatus('Не получили подтверждение отправки. Проверьте подключение к интернету.', 'error');
  } finally {
    clearTimeout(timeout);
    submit.disabled = false;
    label.textContent = 'Отправить заявку';
  }
});
