import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithCredential, linkWithCredential, EmailAuthProvider, updatePassword, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { initializeFirestore, persistentLocalCache, doc, collection, getDoc, getDocFromServer, getDocs, setDoc, updateDoc, deleteDoc, writeBatch } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import * as cfg from "./config.js";
const { firebaseConfig } = cfg;

const fb = initializeApp(firebaseConfig), auth = getAuth(fb);
const db = initializeFirestore(fb, { localCache: persistentLocalCache() });
const $ = s => document.querySelector(s);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const id = () => Math.random().toString(36).slice(2, 10);
const toast = m => { $('#toast').textContent = m; setTimeout(() => $('#toast').textContent = '', 3500); };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('Device storage is full. Submit entries or remove photos.'); return false; } };
const ref = (...p) => doc(db, ...p);
const all = async (...p) => (await getDocs(collection(db, ...p))).docs.map(d => ({ id: d.id, ...d.data() }));
let user, T; // T = open team

const F = (id, type, label, options, width = 'full') => ({ id, type, label, options: options || [], width, required: false });
const DEFAULT = [
  F('alliance','buttons','Alliance',['Red','Blue'],'half'),
  F('start','dropdown','Starting position',['Trench L','Trench R','Bump L','Bump R','Center'],'half'),
  F('autoFuel','counter','Auto fuel scored',null,'half'),
  F('autoClimb','buttons','Auto climb',['No climb','Failed','L1'],'half'),
  F('cycleFuel','number','Fuel per cycle',null,'half'),
  F('cycles','counter','Cycles per match',null,'half'),
  F('defense','rating','Defense (1 none, 5 shut down)'),
  F('endgame','buttons','Endgame',['None','Failed','L1','L2','L3']),
  F('broke','yesno','Broke down?'),
  F('notes','paragraph','Notes'),
  F('photo','photo','Photo')
];
const TYPES = { heading:'Section title', divider:'Divider', text:'Short answer', paragraph:'Paragraph', number:'Number', counter:'Counter', dropdown:'Dropdown', buttons:'Multiple choice', checks:'Checkboxes', yesno:'Yes / No', timer:'Stopwatch', rating:'1–5 rating', slider:'Slider 0–10', photo:'Photo' };
const HASOPT = ['dropdown','buttons','checks'], LAYOUT = ['heading','divider'];
const boss = () => T.role !== 'member';
// 8x8 pixel icons, one hex byte per row.
const ICON = { scout:'183C5AE7E75A3C18', entries:'00DF00DF00DF0000', form:'060F1E3C78F0E0C0', people:'6666006 6FFFFFF00'.replace(' ',''), analysis:'03031B1BDBDBDBFF', crown:'0099DBFFFFFF00FF' };
const svg = hex => `<svg class="i" viewBox="0 0 8 8" aria-hidden="true"><path d="${hex.match(/../g).map((r, y) => [...parseInt(r, 16).toString(2).padStart(8, '0')].map((b, x) => +b ? `M${x} ${y}h1v1h-1z` : '').join('')).join('')}"/></svg>`;
const prefs = load('prefs', {});
function theme() {
  const r = document.documentElement, c = prefs.accent || '#ffd400';
  r.style.setProperty('--acc', c);
  r.style.setProperty('--on', ink(c));
  r.dataset.theme = prefs.theme || '';
  r.dataset.size = prefs.size || '';
}
function ink(c) { const [x, y, z] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return x * .299 + y * .587 + z * .114 > 140 ? '#000' : '#fff'; }

/* ---------- Rewards ---------- */
const RANKS = ['Rookie','Spotter','Analyst','Strategist','Drive Coach','Legend'];
const stats = () => load('xp:' + user.uid, { xp: 0, saved: 0, sent: 0 });
function meter() {
  const g = stats(), lv = Math.floor(g.xp / 100) + 1;
  const badges = [['First scout', g.saved >= 1], ['10 matches', g.saved >= 10], ['50 matches', g.saved >= 50], ['Uploader', g.sent >= 1]];
  return `<div class="win"><h3>Level ${lv}: ${RANKS[Math.min(lv - 1, RANKS.length - 1)]}</h3><div class="meter"><i style="width:${g.xp % 100}%"></i></div><p>${100 - g.xp % 100} XP to next level</p><div class="row">${badges.map(([n, got]) => `<span class="badge ${got ? 'got' : ''}">${n}${got ? '' : ' (locked)'}</span>`).join('')}</div></div>`;
}
let audio;
function blip(notes) {
  if (prefs.sound === 'off') return;
  try {
    audio ||= new AudioContext(); audio.resume();
    notes.forEach((hz, i) => {
      const o = audio.createOscillator(), v = audio.createGain(), t = audio.currentTime + i * .07;
      o.type = 'square'; o.frequency.value = hz; v.gain.setValueAtTime(.04, t); v.gain.exponentialRampToValueAtTime(.001, t + .07);
      o.connect(v).connect(audio.destination); o.start(t); o.stop(t + .08);
    });
  } catch {}
}
function reward(kind, n) {
  const g = stats(), before = Math.floor(g.xp / 100);
  const bonus = Math.random() < .2 ? 10 : 0, gain = (kind === 'saved' ? 10 : 15) * n + bonus;
  g.xp += gain; g[kind] += n; save('xp:' + user.uid, g);
  const up = Math.floor(g.xp / 100) > before;
  blip(up || bonus ? [523, 659, 784, 1047] : [660, 880]);
  navigator.vibrate?.(30);
  toast(`${up ? 'Level up! ' : bonus ? 'Lucky bonus! ' : ''}+${gain} XP`);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  for (let i = 0; i < (up ? 70 : 24); i++) {
    const p = document.body.appendChild(document.createElement('b'));
    p.className = 'bit';
    p.style.cssText = `left:${Math.random() * 100}vw;background:${i % 2 ? 'var(--acc)' : 'var(--fg)'};animation-delay:${Math.random() * .3}s`;
    setTimeout(() => p.remove(), 1600);
  }
}
theme();
const key = () => `e:${user.uid}:${T.id}`;

$('#home').onclick = () => user && home();
$('#out').onclick = () => signOut(auth);
$('#out').insertAdjacentHTML('beforebegin', '<button id="acct" hidden>Account</button>');
$('#acct').onclick = () => account();

// Accounts without email use a hidden address on your own Firebase domain.
const FAKE = `@${firebaseConfig.projectId}.firebaseapp.com`;
const toEmail = v => v.includes('@') ? v : v.toLowerCase() + FAKE;
const MSG = { 'auth/invalid-credential': 'Wrong username, email or password.', 'auth/email-already-in-use': 'That username or email is taken. Try signing in.', 'auth/weak-password': 'Use at least 6 characters.', 'auth/invalid-email': 'Check the username or email.', 'auth/credential-already-in-use': 'That Google account already has its own Orange-Scout account.', 'auth/requires-recent-login': 'Sign out, sign in again, then retry.' };
const fail = e => toast(MSG[e.code] || e.message);

// Google's own button: works without the firebaseapp.com redirect that fails on iPhone.
function googleButton(el, use) {
  if (!cfg.googleClientId) return el.textContent = 'Google sign-in is not set up yet.';
  const render = () => {
    if (!el.isConnected) return;
    google.accounts.id.initialize({ client_id: cfg.googleClientId, callback: r => use(GoogleAuthProvider.credential(r.credential)).catch(fail) });
    google.accounts.id.renderButton(el, { theme: 'outline', size: 'large', width: 280 });
  };
  if (window.google?.accounts) return render();
  const tag = Object.assign(document.createElement('script'), { src: 'https://accounts.google.com/gsi/client', onload: render, onerror: () => el.textContent = 'Google sign-in needs an internet connection.' });
  document.head.append(tag);
}

function forgot(prefill) {
  $('#app').innerHTML = `<h1>Reset password</h1><form class="panel" id="rf"><p>Enter your account email and we will send a reset link.</p>
  <input id="re" type="email" required placeholder="you@example.com" value="${esc(prefill.includes('@') ? prefill : '')}"><button class="primary">Send reset link</button></form>
  <p>Username accounts have no email, so they cannot be reset here. Ask your app admin.</p><button id="back">Back to sign in</button>`;
  $('#back').onclick = () => location.reload();
  $('#rf').onsubmit = e => { e.preventDefault(); sendPasswordResetEmail(auth, $('#re').value.trim()).then(() => toast('If that account exists, a link was sent. Check spam.')).catch(fail); };
}

function account() {
  T = null; theme();
  const has = p => user.providerData.some(x => x.providerId === p);
  const nameOnly = user.email.endsWith(FAKE);
  const pick = (k, label, o) => `<label>${label}<select data-p="${k}">${Object.entries(o).map(([v, t]) => `<option value="${v}" ${(prefs[k] || '') === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>`;
  $('#app').innerHTML = `<h1>Settings</h1><p>${nameOnly ? 'Username: <b>' + esc(user.email.replace(FAKE, '')) : 'Email: <b>' + esc(user.email)}</b></p>
  <h2>Look</h2><div class="panel grid">${pick('theme', 'Theme', { '': 'Lofi day', night: 'Lofi night', light: 'Black on white', dark: 'White on black', contrast: 'High contrast' })}${pick('size', 'Text size', { '': 'Standard', large: 'Large', huge: 'Extra large' })}
  ${pick('sound', 'Sounds', { '': 'On', off: 'Off' })}<label>Your accent color<input type="color" id="ac" value="${prefs.accent || '#ffd400'}"></label><button id="rc">Reset to yellow</button></div>
  <h2>Profile</h2><form class="panel" id="nf"><input id="dn" required maxlength="40" value="${esc(user.displayName)}" aria-label="Display name"><button>Save name</button></form>
  <h2>Sign-in</h2><div class="panel"><p>${has('google.com') ? 'Google is linked.' : 'Link Google to sign in with one tap.'}</p><div id="g"></div></div>
  <form class="panel" id="pwf"><input id="np" type="password" minlength="6" required placeholder="${has('password') ? 'New password' : 'Add a password'}" autocomplete="new-password"><button>Save password</button></form>
  <h2>Data</h2><button id="bk">Download a backup of entries on this device</button>`;
  document.querySelectorAll('[data-p]').forEach(el => el.onchange = () => { prefs[el.dataset.p] = el.value; save('prefs', prefs); theme(); });
  $('#ac').oninput = e => { prefs.accent = e.target.value; save('prefs', prefs); theme(); };
  $('#rc').onclick = () => { delete prefs.accent; save('prefs', prefs); account(); };
  $('#nf').onsubmit = async e => {
    e.preventDefault();
    const name = $('#dn').value.trim();
    try {
      await updateProfile(user, { displayName: name });
      for (const t of load('teams:' + user.uid, [])) await updateDoc(ref('teams', t.id, 'members', user.uid), { name });
      toast('Name saved');
    } catch (err) { fail(err); }
  };
  $('#bk').onclick = () => {
    const data = Object.keys(localStorage).filter(k => k.startsWith(`e:${user.uid}:`)).map(k => ({ team: k.split(':')[2], entries: load(k, []) }));
    Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' })), download: 'scout-backup.json' }).click();
  };
  if (!has('google.com')) googleButton($('#g'), async c => { await linkWithCredential(user, c); toast('Google linked'); account(); });
  $('#pwf').onsubmit = async e => {
    e.preventDefault();
    const pw = $('#np').value;
    try {
      if (has('password')) await updatePassword(user, pw);
      else await linkWithCredential(user, EmailAuthProvider.credential(user.email, pw));
      toast('Password saved'); account();
    } catch (err) { fail(err); }
  };
}

onAuthStateChanged(auth, u => {
  user = u; $('#out').hidden = $('#acct').hidden = !u;
  if (u) return home();
  $('#app').innerHTML = `<h1>Scout with your team, even without Wi-Fi.</h1>
  <form class="box" id="login"><p><input id="em" placeholder="Username or email" autocomplete="username" autocapitalize="none" required></p>
  <p><input id="pw" type="password" placeholder="Password (6+ characters)" autocomplete="current-password" required></p>
  <p><input id="nm" placeholder="Your name (new accounts only)" autocomplete="name"></p>
  <div class="row"><button class="primary">Sign in</button><button type="button" id="new">Create account</button><button type="button" id="reset">Forgot password</button></div></form>
  <div id="g"></div>`;
  const em = () => $('#em').value.trim(), pw = () => $('#pw').value;
  $('#login').onsubmit = e => { e.preventDefault(); signInWithEmailAndPassword(auth, toEmail(em()), pw()).catch(fail); };
  $('#new').onclick = async () => {
    const id = em(), name = $('#nm').value.trim();
    if (!name) return toast('Enter your name.');
    if (!id.includes('@') && !/^[a-z0-9_.]{3,20}$/i.test(id)) return toast('Username: 3 to 20 letters, numbers, _ or .');
    try { const c = await createUserWithEmailAndPassword(auth, toEmail(id), pw()); await updateProfile(c.user, { displayName: name }); } catch (e) { fail(e); }
  };
  $('#reset').onclick = () => forgot(em());
  googleButton($('#g'), c => signInWithCredential(auth, c));
});

async function home() {
  T = null; theme();
  const ck = 'teams:' + user.uid;
  const draw = list => {
    const mine = list.map(t => ({ ...t, e: load(`e:${user.uid}:${t.id}`, []) }));
    const total = mine.reduce((n, t) => n + t.e.length, 0), wait = mine.reduce((n, t) => n + t.e.filter(x => !x.synced).length, 0);
    const last = mine.find(t => t.id === prefs.last);
    $('#app').innerHTML = `<section class="hero"><p class="kicker">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p><h1>${esc(user.displayName || 'Scout')}</h1>
    ${last ? `<button class="primary" data-t="${esc(last.id)}">${svg(ICON.scout)} Scout for ${esc(last.name)}</button>` : ''}</section>${meter()}
    <dl class="stats"><div><dt>Teams</dt><dd>${list.length}</dd></div><div><dt>Entries on this device</dt><dd>${total}</dd></div><div class="${wait ? 'hot' : ''}"><dt>Waiting to submit</dt><dd>${wait}</dd></div></dl>
    <h2>Your teams</h2>${mine.map((t, i) => `<button class="line" data-t="${esc(t.id)}"><i>${String(i + 1).padStart(2, '0')}</i><span>${esc(t.name)}</span><small>${t.e.filter(x => !x.synced).length} waiting</small></button>`).join('') || '<p>No teams yet. Start one or enter a code below.</p>'}
    <div class="grid"><div class="panel"><h3>Start a team</h3><input id="tname" placeholder="Team name" maxlength="40"><button class="primary" id="make">Create team</button></div>
    <div class="panel"><h3>Join a team</h3><input id="code" placeholder="6-character code" autocapitalize="characters"><button id="join">Join team</button></div></div>
    <h2>Before an event</h2><ol class="steps"><li>Open each team once while online.</li><li>Add the app to your home screen.</li><li>Scout offline, then submit on Wi-Fi.</li></ol>`;
    $('#make').onclick = () => create().catch(e => toast(e.message));
    $('#join').onclick = () => join().catch(() => toast('Could not join. Check the code and your connection.'));
    document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => open(b.dataset.t));
  };
  draw(load(ck, []));
  try { const l = await all('users', user.uid, 'teams'); save(ck, l); if (!T && $('#make')) draw(l); } catch {}
}

async function create() {
  const name = $('#tname').value.trim();
  if (!name || !navigator.onLine) return toast('Enter a name while online.');
  const tid = id() + id(), code = id().slice(0, 6).toUpperCase(), b = writeBatch(db);
  b.set(ref('teams', tid), { name, code, owner: user.uid, allowCustom: true, form: DEFAULT });
  b.set(ref('teams', tid, 'members', user.uid), { name: user.displayName || user.email, role: 'owner', code });
  b.set(ref('codes', code), { teamId: tid });
  b.set(ref('users', user.uid, 'teams', tid), { name });
  await b.commit(); open(tid);
}

async function join() {
  const code = $('#code').value.trim().toUpperCase();
  const c = await getDoc(ref('codes', code));
  if (!c.exists()) return toast('No team has that code.');
  const tid = c.data().teamId, m = ref('teams', tid, 'members', user.uid);
  if (!(await getDocFromServer(m)).exists()) await setDoc(m, { name: user.displayName || user.email, role: 'member', code });
  const name = (await getDoc(ref('teams', tid))).data().name;
  await setDoc(ref('users', user.uid, 'teams', tid), { name });
  open(tid);
}

async function open(tid, tab = 'scout') {
  const ck = `team:${user.uid}:${tid}`;
  let c = load(ck);
  if (navigator.onLine) try {
    const m = await getDocFromServer(ref('teams', tid, 'members', user.uid));
    if (!m.exists()) { await deleteDoc(ref('users', user.uid, 'teams', tid)); localStorage.removeItem(ck); toast('You are no longer on that team.'); return home(); }
    const t = await getDoc(ref('teams', tid));
    const f = await getDoc(ref('teams', tid, 'forms', user.uid));
    c = { id: tid, ...t.data(), role: m.data().role, custom: f.data()?.form || null };
    save(ck, c);
  } catch (e) { console.warn(e); }
  if (!c) return toast('Open this team once while online first.');
  T = c; show(tab);
}

function show(tab, arg) {
  theme(); prefs.last = T.id; save('prefs', prefs);
  const tabs = { scout:'Scouting', entries:'Entries', form:'Edit form', ...(boss() && { people:'People', analysis:'Analysis' }) };
  $('#app').innerHTML = `<div class="teamhead win" style="--team:${esc(T.color || '#000000')};--tink:${ink(T.color || '#000000')}"><h1>${boss() ? svg(ICON.crown) : ''} ${esc(T.name)}</h1><button id="copy">Code <b>${esc(T.code)}</b> · Copy</button>
  ${boss() ? `<label>Team color <input type="color" id="tc" value="${esc(T.color || '#000000')}"></label>` : ''}</div>
  <nav>${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${svg(ICON[k])}<span>${v}</span></button>`).join('')}</nav><section id="v"></section>`;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => open(T.id, b.dataset.tab));
  $('#copy').onclick = () => navigator.clipboard.writeText(T.code).then(() => toast('Code copied'));
  if ($('#tc')) $('#tc').onchange = async e => {
    try { if (!navigator.onLine) throw 0; await updateDoc(ref('teams', T.id), { color: e.target.value }); T.color = e.target.value; show(tab, arg); toast('Team color saved'); }
    catch { toast('Could not save. Check connection and rules.'); }
  };
  ({ scout, entries, form: editForm, people, analysis })[tab](arg);
}

/* ---------- Scouting ---------- */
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
const fields = (form, vals) => form.map(f => `<div class="field ${f.width === 'half' ? '' : 'full'}">${input(f, vals[f.id])}</div>`).join('');

const shrink = async file => {
  const img = await createImageBitmap(file), s = Math.min(1, 800 / Math.max(img.width, img.height));
  const c = Object.assign(document.createElement('canvas'), { width: img.width * s, height: img.height * s });
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return c.toDataURL('image/jpeg', .6);
};

function scout(entry) {
  const useCustom = T.allowCustom && T.custom && load('use:' + key()) === true;
  const form = entry?.form || (useCustom ? T.custom : T.form);
  $('#v').innerHTML = `${!entry && T.allowCustom && T.custom ? `<div class="row"><button id="d" class="${useCustom ? '' : 'on'}">Default form</button><button id="c" class="${useCustom ? 'on' : ''}">Custom form</button></div>` : ''}
  <div class="meter sticky" aria-label="Form progress"><i id="bar"></i></div><form class="box grid"><div class="full row chips" role="radiogroup" aria-label="Match type">${['Qual','Playoff','Practice'].map(x => `<label><input type="radio" name="type" value="${x}" ${(entry?.type || 'Qual') === x ? 'checked' : ''}>${x}</label>`).join('')}</div>
  <label>Match #<input name="match" type="number" min="1" required value="${esc(entry?.match)}"></label>
  <label class="full">Team number<input name="team" type="number" min="1" required value="${esc(entry?.team)}"></label>
  ${fields(form, entry?.values || {})}<button class="primary full">Save entry</button></form>`;
  if ($('#d')) [['#d', false], ['#c', true]].forEach(([s, v]) => $(s).onclick = () => { save('use:' + key(), v); show('scout'); });
  const el = $('#v form');
  const progress = () => {
    const all = new Set(), done = new Set();
    el.querySelectorAll('[data-f]').forEach(i => { all.add(i.dataset.f); if (i.type === 'radio' || i.type === 'checkbox' ? i.checked : i.value && i.value !== '0') done.add(i.dataset.f); });
    $('#bar').style.width = (all.size ? done.size / all.size * 100 : 0) + '%';
  };
  el.oninput = progress; progress();
  el.onclick = e => {
    const dd = e.target.closest('.dd label');
    if (dd && e.detail) setTimeout(() => dd.closest('.dd').open = false);
    if ('timer' in e.target.dataset) {
      const b = e.target, i = b.parentNode.querySelector('input');
      if (b.tick) { clearInterval(b.tick); b.tick = 0; b.classList.remove('on'); }
      else { const t = Date.now() - i.value * 1000; b.classList.add('on'); b.tick = setInterval(() => i.value = ((Date.now() - t) / 1000).toFixed(1), 100); }
    }
    const s = e.target.dataset.step;
    if (s) { const i = e.target.parentNode.querySelector('input'); i.value = Math.max(0, +i.value + +s); blip([+s > 0 ? 880 : 330]); i.classList.remove('bump'); void i.offsetWidth; i.classList.add('bump'); progress(); }
  };
  el.onchange = async e => {
    const dd = e.target.closest('.dd');
    if (dd) dd.querySelector('summary').textContent = e.target.value;
    progress();
    const p = e.target.dataset.photo;
    if (!p || !e.target.files[0]) return;
    const url = await shrink(e.target.files[0]);
    el.querySelector(`[data-f="${p}"]`).value = url;
    toast('Photo added');
  };
  el.onsubmit = e => {
    e.preventDefault();
    const values = {};
    for (const f of form) {
      if (LAYOUT.includes(f.type)) continue;
      const els = [...el.querySelectorAll(`[data-f="${f.id}"]`)];
      let v = els[0]?.type === 'radio' || els[0]?.type === 'checkbox' ? els.filter(x => x.checked).map(x => x.value) : els[0]?.value ?? '';
      if (Array.isArray(v) && f.type !== 'checks') v = v[0] || '';
      if (f.required && !String(v)) return toast('Please fill in: ' + f.label);
      values[f.id] = v;
    }
    const list = load(key(), []);
    const rec = { id: entry?.id || id() + id(), type: el.type.value, match: el.match.value, team: String(+el.team.value), values, form, synced: false, at: Date.now() };
    const i = list.findIndex(x => x.id === rec.id);
    i < 0 ? list.push(rec) : list[i] = rec;
    if (save(key(), list)) { entry ? toast('Changes saved') : reward('saved', 1); show(entry ? 'entries' : 'scout'); }
  };
}

function entries() {
  const list = load(key(), []), wait = list.filter(x => !x.synced);
  $('#v').innerHTML = list.sort((a, b) => a.match - b.match).map(x => `<button class="box" style="display:block;width:100%" data-e="${x.id}">${esc(x.type)} match ${esc(x.match)}, team ${esc(x.team)}: ${x.synced ? 'submitted' : 'not submitted'}</button>`).join('') || '<p>No entries yet. Save one in Scouting.</p>';
  $('#v').insertAdjacentHTML('beforeend', `<button class="primary" id="send" ${wait.length ? '' : 'disabled'}>Submit ${wait.length} entries</button>`);
  document.querySelectorAll('[data-e]').forEach(b => b.onclick = () => show('scout', list.find(x => x.id === b.dataset.e)));
  $('#send').onclick = async () => {
    if (!navigator.onLine) return toast('Connect to Wi-Fi to submit.');
    $('#send').disabled = true;
    try {
      for (const x of wait) {
        const { synced, ...data } = x;
        await setDoc(ref('teams', T.id, 'entries', x.id), { ...data, uid: user.uid, by: user.displayName || user.email });
        x.synced = true; save(key(), list);
      }
      reward('sent', wait.length);
    } catch (e) { toast('Submit failed: ' + e.message); }
    show('entries');
  };
}

/* ---------- Form builder ---------- */
function editForm(mode) {
  mode = mode || (boss() ? 'default' : 'custom');
  const locked = mode === 'custom' && !T.allowCustom;
  let form = structuredClone(mode === 'default' ? T.form : T.custom || T.form), from = null, gone = null;
  $('#v').innerHTML = `${boss() ? `<div class="row"><button id="md" class="${mode === 'default' ? 'on' : ''}">Team default</button><button id="mc" class="${mode === 'custom' ? 'on' : ''}">My custom</button><label><input type="checkbox" id="allow" ${T.allowCustom ? 'checked' : ''}> Members can use custom forms</label></div>` : ''}<div id="b"></div>`;
  if (boss()) {
    $('#md').onclick = () => show('form', 'default');
    $('#mc').onclick = () => show('form', 'custom');
    $('#allow').onchange = async e => {
      try { if (!navigator.onLine) throw 0; await updateDoc(ref('teams', T.id), { allowCustom: e.target.checked }); open(T.id, 'form'); }
      catch { e.target.checked = T.allowCustom; toast('Go online to change this.'); }
    };
  }
  if (locked) return $('#b').textContent = 'Your manager turned custom forms off.';
  const draw = () => {
    $('#b').innerHTML = `<p>Drag a block onto the form, or tap it to add.</p><div class="row">${Object.entries(TYPES).map(([k, v]) => `<button draggable="true" data-new="${k}">+ ${v}</button>`).join('')}</div>
    <div id="canvas" class="grid">${form.map((f, i) => `<div class="box drag ${f.width === 'half' ? '' : 'full'}" draggable="true" data-i="${i}"><small>${TYPES[f.type]}</small>
    ${f.type === 'divider' ? '<hr>' : `<input data-k="label" value="${esc(f.label)}" aria-label="Question">`}
    ${HASOPT.includes(f.type) ? `<input data-k="options" value="${esc(f.options.join(', '))}" aria-label="Options, comma separated">` : ''}
    ${LAYOUT.includes(f.type) ? '' : `<input data-k="hint" value="${esc(f.hint)}" placeholder="Help text for scouts (optional)">`}
    ${f.type === 'counter' ? `<label>Count by<input type="number" min="1" data-k="step" value="${esc(f.step || 1)}"></label>` : ''}${f.type === 'slider' ? `<label>Highest value<input type="number" min="1" data-k="max" value="${esc(f.max || 10)}"></label>` : ''}
    <div class="row"><button data-a="up">↑</button><button data-a="down">↓</button><button data-a="width">${f.width === 'half' ? 'Half' : 'Full'} width</button><button data-a="copy">Copy</button><button data-a="del">Delete</button>
    ${LAYOUT.includes(f.type) ? '' : `<label><input type="checkbox" data-k="required" ${f.required ? 'checked' : ''}> Required</label>`}</div></div>`).join('')}</div>
    <div class="row"><button class="primary" id="sf">Save form</button><button id="pv">Preview</button><button id="std">Load standard form</button>${gone ? '<button id="undo">Undo delete</button>' : ''}</div><div id="pre" class="grid panel" hidden></div>`;
    $('#pv').onclick = () => { $('#pre').hidden = !$('#pre').hidden; $('#pre').innerHTML = fields(form, {}); };
    $('#std').onclick = () => { form = structuredClone(DEFAULT); draw(); };
    if (gone) $('#undo').onclick = () => { form.splice(gone[0], 0, gone[1]); gone = null; draw(); };
    $('#sf').onclick = async () => {
      if (!navigator.onLine) return toast('Go online to save the form.');
      try {
        if (mode === 'default') await updateDoc(ref('teams', T.id), { form });
        else await setDoc(ref('teams', T.id, 'forms', user.uid), { form });
        toast('Form saved'); open(T.id, 'scout');
      } catch (e) { toast(e.message); }
    };
  };
  const add = (type, at = form.length) => { form.splice(at, 0, F(id(), type, TYPES[type], HASOPT.includes(type) ? ['Option 1','Option 2'] : [])); draw(); };
  const move = (a, b) => { if (b < 0 || b >= form.length) return; form.splice(b, 0, ...form.splice(a, 1)); draw(); };
  const b = $('#b'), at = e => e.target.closest('[data-i]');
  b.onclick = e => {
    const { new: type, a } = e.target.dataset;
    if (type) return add(type);
    if (!a) return;
    const i = +at(e).dataset.i;
    if (a === 'up') move(i, i - 1);
    else if (a === 'down') move(i, i + 1);
    else {
      if (a === 'del') gone = [i, ...form.splice(i, 1)];
      if (a === 'copy') form.splice(i + 1, 0, { ...structuredClone(form[i]), id: id() });
      if (a === 'width') form[i].width = form[i].width === 'half' ? 'full' : 'half';
      draw();
    }
  };
  b.oninput = e => {
    const k = e.target.dataset.k;
    if (!k) return;
    form[+at(e).dataset.i][k] = k === 'required' ? e.target.checked : k === 'options' ? e.target.value.split(',').map(s => s.trim()).filter(Boolean) : e.target.value;
  };
  b.ondragstart = e => { from = e.target.dataset.new || +e.target.dataset.i; e.dataTransfer.setData('text', ''); };
  b.ondragover = e => e.preventDefault();
  b.ondrop = e => {
    e.preventDefault();
    const to = at(e) ? +at(e).dataset.i : form.length;
    if (typeof from === 'string') add(from, to);
    else if (from !== null) move(from, Math.min(to, form.length - 1));
    from = null;
  };
  draw();
}

/* ---------- People ---------- */
async function people() {
  try {
    const list = await all('teams', T.id, 'members');
    $('#v').innerHTML = list.map(m => `<div class="box row"><span>${m.role === 'member' ? '' : svg(ICON.crown)} ${esc(m.name)} (${esc(m.role)})</span>
    ${m.role === 'owner' || m.id === user.uid ? '' : `<button data-r="${m.id}" data-to="${m.role === 'member' ? 'manager' : 'member'}">${m.role === 'member' ? 'Make manager' : 'Make member'}</button><button data-k="${m.id}">Remove</button>`}</div>`).join('');
    const act = async (b, fn) => {
      if (!navigator.onLine) return toast('Go online to manage people.');
      try { await fn(); open(T.id, 'people'); } catch (e) { toast(e.message); }
    };
    document.querySelectorAll('[data-r]').forEach(b => b.onclick = () => act(b, () => updateDoc(ref('teams', T.id, 'members', b.dataset.r), { role: b.dataset.to })));
    document.querySelectorAll('[data-k]').forEach(b => b.onclick = () => {
      if (b.textContent !== 'Tap again to remove') return b.textContent = 'Tap again to remove';
      act(b, () => deleteDoc(ref('teams', T.id, 'members', b.dataset.k)));
    });
  } catch { $('#v').textContent = 'Could not load people. Check your connection.'; }
}

/* ---------- Analysis ---------- */
async function analysis() {
  let data;
  try { data = await all('teams', T.id, 'entries'); } catch { return $('#v').textContent = 'Could not load data. Check your connection.'; }
  // Default questions share a column by id; custom ones merge by label.
  const base = new Set(T.form.map(f => f.id)), cols = new Map();
  const col = f => base.has(f.id) ? f.id : 'x:' + f.label.trim().toLowerCase();
  T.form.filter(f => !LAYOUT.includes(f.type)).forEach(f => cols.set(f.id, { ...f, count: 0, base: true }));
  data.forEach(e => e.form.filter(f => !LAYOUT.includes(f.type)).forEach(f => {
    const k = col(f);
    if (!cols.has(k)) cols.set(k, { ...f, count: 0 });
    if (String(e.values[f.id] ?? '')) cols.get(k).count++;
  }));
  const order = [...cols].sort(([, a], [, b]) => a.base || b.base ? !!b.base - !!a.base : b.count - a.count);
  let sort = 0, dir = 1, rows = [];
  $('#v').innerHTML = `<div class="row"><input id="q" placeholder="Team numbers, e.g. 254, 2583"><select id="mt"><option value="">All match types</option><option>Qual</option><option>Playoff</option><option>Practice</option></select><input id="cq" placeholder="Filter columns by name"><button id="csv">Download CSV</button></div><div class="scroll" id="tb"></div>`;
  const summary = (vals, type) => {
    if (!vals.length) return '';
    if (type === 'photo') return vals.length + ' photos';
    if (['number','counter','rating','slider','timer'].includes(type)) return +(vals.reduce((s, v) => s + +v, 0) / vals.length).toFixed(2);
    if (['text','paragraph'].includes(type)) return vals.join(' | ');
    const n = {};
    vals.flat().forEach(v => n[v] = (n[v] || 0) + 1);
    return Object.entries(n).sort((a, b) => b[1] - a[1]).map(([v, c]) => `${v} ×${c}`).join(', ');
  };
  const draw = () => {
    const q = $('#q').value.split(/[ ,]+/).filter(Boolean), type = $('#mt').value, cq = $('#cq').value.toLowerCase();
    const shown = order.filter(([, c]) => c.label.toLowerCase().includes(cq));
    const d = data.filter(e => (!q.length || q.includes(e.team)) && (!type || e.type === type));
    rows = [...new Set(d.map(e => e.team))].map(t => {
      const mine = d.filter(e => e.team === t);
      return [t, mine.length, ...shown.map(([k, c]) => summary(mine.flatMap(e => e.form.filter(f => col(f) === k).map(f => e.values[f.id]).filter(v => String(v ?? ''))), c.type))];
    });
    rows.sort((a, b) => dir * String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), undefined, { numeric: true }));
    const head = ['Team', 'Entries', ...shown.map(([, c]) => c.label)];
    $('#tb').innerHTML = `<table><tr>${head.map((h, i) => `<th data-s="${i}">${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(v => `<td title="${esc(v)}">${esc(v)}</td>`).join('')}</tr>`).join('')}</table>`;
    rows.unshift(head);
  };
  $('#q').oninput = $('#mt').onchange = $('#cq').oninput = draw;
  $('#tb').onclick = e => { const s = e.target.dataset.s; if (s === undefined) return; dir = sort === +s ? -dir : 1; sort = +s; draw(); };
  $('#csv').onclick = () => {
    const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(new Blob([rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' })), download: 'scouting.csv' });
    a.click();
  };
  draw();
}