'use strict';
const form = document.querySelector('[data-form]');
const fields = form.elements;
const service = fields.service;
const product = fields.product;
const standDesign = fields.standDesign;
const standForService = new Map([
  ['reviews', 'contrast'], ['menu', 'menu'], ['instagram', 'social'],
  ['website', 'catalog'], ['other', 'custom']
]);
const serviceForStand = new Map([...standForService].map(([key, design]) => [design, key]));
const designs = [...document.querySelectorAll('[data-art]')];
const viewer = document.querySelector('[data-viewer]');
const buttons = [...document.querySelectorAll('[data-choice]')];
const examples = document.querySelectorAll('[data-example]');
const photos = document.querySelectorAll('[data-photo]');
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
  if (key === 'other') {
    service.value = key;
    return;
  }
  if (!buttons.some(button => button.dataset.choice === key)) return;
  service.value = key;
  for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.choice === key));
  for (const photo of photos) {
    photo.setAttribute('aria-hidden', String(photo.dataset.photo !== key));
  }
  for (const example of examples) example.hidden = example.dataset.example !== key;
}
function setProduct(value) {
  if (!submit.disabled) showStatus('', '');
  product.value = value;
  const isStand = value === 'stand';
  service.disabled = isStand;
  service.closest('label').hidden = isStand;
  standDesign.disabled = !isStand;
  standDesign.closest('label').hidden = !isStand;
}

function displayDesign(key) {
  // A custom request or a catalog has no stock artwork to preview.
  const selected = designs.find(button => button.dataset.art === key);
  if (!selected) return;
  for (const button of designs) button.setAttribute('aria-pressed', String(button === selected));
  for (const detail of document.querySelectorAll('[data-detail]')) detail.hidden = detail.dataset.detail !== key;
  viewer.dataset.face = key;
  const title = 'Деревянная табличка «' + selected.getAttribute('aria-label') + '»';
  viewer.querySelector('.stand-still').setAttribute('aria-label', title);
  viewer.querySelector('canvas').setAttribute('aria-label', '3D-модель. ' + title);
  viewer.dispatchEvent(new Event('designchange'));
}

function selectStand(key) {
  setProduct('stand');
  standDesign.value = key;
  displayDesign(key);
}

// Transfer the customer's intent only when changing formats. A missing
// equivalent requires a fresh choice, and switching back restores the original.
function switchProduct(value) {
  if (value === 'stand' && service.value) {
    selectStand(standForService.get(service.value) ?? '');
    return;
  }
  setProduct(value);
  if (value === 'sticker' && standDesign.value) {
    const key = serviceForStand.get(standDesign.value);
    if (key) choose(key);
    else service.value = '';
  }
}
for (const button of designs) {
  button.addEventListener('click', () => selectStand(button.dataset.art));
}
document.querySelector('[data-order-stand]').addEventListener('click', () => selectStand(viewer.dataset.face));
for (const button of buttons) {
  button.addEventListener('click', () => {
    setProduct('sticker');
    choose(button.dataset.choice);
  });
}
service.addEventListener('change', () => choose(service.value));
standDesign.addEventListener('change', () => displayDesign(standDesign.value));
for (const radio of product) radio.addEventListener('change', () => switchProduct(product.value));
document.querySelector('[data-choose]').addEventListener('click', () => {
  setProduct('sticker');
  choose(document.querySelector('[data-choice][aria-pressed=true]').dataset.choice);
});

function restoreOrder() {
  setProduct(product.value);
  if (service.value) choose(service.value);
  displayDesign(standDesign.value);
}
const requested = params.get('service');
if (params.get('product') === 'stand' || location.hash === '#stands') {
  setProduct('stand');
  if (requested) {
    choose(requested);
    standDesign.value = standForService.get(requested) ?? requested;
    if (!standDesign.value) standDesign.value = '';
  }
} else {
  choose(serviceForStand.get(requested) ?? requested);
}
restoreOrder();
window.addEventListener('pageshow', restoreOrder);
window.addEventListener('hashchange', () => {
  if (location.hash === '#stands' && product.value !== 'stand') switchProduct('stand');
  if (location.hash === '#solutions' && product.value !== 'sticker') switchProduct('sticker');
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
  if (data.product === 'stand') {
    // The deployed worker labels every standard service as stickers.
    data.service = 'other';
    notes.push('Табличка из дерева · ' + standDesign.selectedOptions[0].textContent);
  }
  delete data.product;
  delete data.standDesign;
  if (source && fields.shareSource.checked) notes.push('Источник — ' + source);
  delete data.shareSource;
  if (data.service === 'instagram' || data.service === 'booking') {
    notes.push(data.service === 'instagram' ? 'Переход в Instagram' : 'Онлайн-запись');
    data.service = 'other';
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
    const selectedProduct = product.value;
    const selectedDesign = standDesign.value;
    const selectedService = service.value;
    form.reset();
    setProduct(selectedProduct);
    standDesign.value = selectedDesign;
    service.value = selectedService;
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
