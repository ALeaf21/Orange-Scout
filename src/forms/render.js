import { LAYOUT } from './definitions.js';

export const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);

function input(f, v) {
  const n = `data-f="${f.id}"`, o = f.options || [];
  if (f.type === 'heading') return `<h3>${esc(f.label)}</h3>`;
  if (f.type === 'divider') return '<hr>';
  let h;
  if (f.type === 'paragraph') h = `<textarea ${n} rows="3">${esc(v)}</textarea>`;
  else if (f.type === 'dropdown') h = `<details class="dd"><summary>${esc(v || 'Choose…')}</summary><div>${o.map(x => `<label><input type="radio" name="${f.id}" ${n} value="${esc(x)}" ${x === v ? 'checked' : ''}><span>${esc(x)}</span></label>`).join('')}</div></details>`;
  else if (['buttons','checks','yesno','rating'].includes(f.type)) {
    const list = f.type === 'yesno' ? ['Yes','No'] : f.type === 'rating' ? ['1','2','3','4','5'] : o;
    h = `<div class="row chips">${list.map(x => `<label><input type="${f.type === 'checks' ? 'checkbox' : 'radio'}" name="${f.id}" ${n} value="${esc(x)}" ${[].concat(v).includes(x) ? 'checked' : ''}> ${esc(x)}</label>`).join('')}</div>`;
  } else if (f.type === 'counter') h = `<div class="row" style="flex-wrap:nowrap"><button type="button" data-step="-${+f.step || 1}">−</button><input type="number" min="0" ${n} value="${esc(v ?? 0)}"><button type="button" data-step="${+f.step || 1}">+</button></div>`;
  else if (f.type === 'slider') h = `<input type="range" min="0" max="${+f.max || 10}" ${n} value="${esc(v ?? 0)}" oninput="this.nextElementSibling.value=this.value"><output>${esc(v ?? 0)}</output>`;
  else if (f.type === 'timer') h = `<div class="row" style="flex-wrap:nowrap"><input type="number" step="0.1" ${n} value="${esc(v ?? 0)}" aria-label="Seconds"><button type="button" data-timer>Start / stop</button></div>`;
  else if (f.type === 'photo') h = `<input type="file" accept="image/*" data-photo="${f.id}"><input type="hidden" ${n} value="${esc(v)}">${v ? `<img src="${esc(v)}" alt="Saved photo">` : ''}`;
  else h = `<input type="${f.type === 'number' ? 'number' : 'text'}" ${n} value="${esc(v)}">`;
  return `<b>${esc(f.label)}${f.required ? ' *' : ''}</b>${f.hint ? `<small>${esc(f.hint)}</small>` : ''}${h}`;
}

export const fields = (form, vals) => form.map(f => `<div class="field ${LAYOUT.includes(f.type) ? '' : 'q'} ${f.width === 'half' ? '' : 'full'}">${input(f, vals[f.id])}</div>`).join('');

export const shrink = async file => {
  const img = await createImageBitmap(file), s = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: img.width * s, height: img.height * s });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .6);
};
