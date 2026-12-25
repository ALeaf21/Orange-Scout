import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import { getAuth, GoogleAuthProvider, signInWithCredential, linkWithCredential, EmailAuthProvider, updatePassword, signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail, updateProfile, signOut, onAuthStateChanged } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import { getFunctions, httpsCallable } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-functions.js";
import { initializeFirestore, persistentLocalCache, doc, collection, getDoc, getDocFromServer, getDocs, getDocsFromServer, setDoc, updateDoc, deleteDoc, writeBatch, runTransaction, query, where, limit } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";
import * as cfg from "./config.js";
import { F, DEFAULT, TYPES, HASOPT, LAYOUT } from "./src/forms/definitions.js";
import { teamMatches, formKind, parseBackup, mergeBackup } from "./src/components/data.js";
import { charts } from "./src/components/charts.js";
import { esc, fields, shrink } from "./src/forms/render.js";
import { addEvent, deleteEvent, eventForSubmission, eventName, usableEvents } from "./src/components/events.js";
const { firebaseConfig } = cfg;

const fb = initializeApp(firebaseConfig), auth = getAuth(fb);
const db = initializeFirestore(fb, { localCache: persistentLocalCache() });
const removeTeam = httpsCallable(getFunctions(fb), 'deleteTeam', { timeout: 600000 });
const $ = s => document.querySelector(s);
const id = () => Math.random().toString(36).slice(2, 10);
const toast = m => { $('#toast').textContent = m; setTimeout(() => $('#toast').textContent = '', 3500); };
const load = (k, d) => { try { return JSON.parse(localStorage.getItem(k)) ?? d; } catch { return d; } };
const save = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch { toast('Device storage is full. Submit entries or remove photos.'); return false; } };
const ref = (...p) => doc(db, ...p);
const all = async (...p) => (await getDocs(collection(db, ...p))).docs.map(d => ({ id: d.id, ...d.data() }));
let user, T; // T = open team

const boss = () => T.role !== 'member';
// 8x8 pixel icons, one hex byte per row.
const ICON = { scout:'183C5AE7E75A3C18', entries:'00DF00DF00DF0000', form:'060F1E3C78F0E0C0', people:'6666006 6FFFFFF00'.replace(' ',''), analysis:'03031B1BDBDBDBFF', events:'247EFFFFC3C3FF00', crown:'0099DBFFFFFF00FF' };
const svg = hex => `<svg class="i" viewBox="0 0 8 8" aria-hidden="true"><path d="${hex.match(/../g).map((r, y) => [...parseInt(r, 16).toString(2).padStart(8, '0')].map((b, x) => +b ? `M${x} ${y}h1v1h-1z` : '').join('')).join('')}"/></svg>`;
const prefs = load('prefs', {});
function theme() {
  const r = document.documentElement, c = prefs.accent || '#ff7a00';
  r.style.setProperty('--acc', c);
  r.style.setProperty('--on', ink(c));
  r.dataset.theme = prefs.theme || '';
  r.dataset.size = prefs.size || '';
  r.dataset.font = prefs.font || '';
}
function ink(c) { const [x, y, z] = [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); return x * .299 + y * .587 + z * .114 > 140 ? '#000' : '#fff'; }

/* ---------- Rewards ---------- */
const TEAM = '#ff7a00'; // default team color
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
if ('serviceWorker' in navigator) {
  navigator.serviceWorker.register('./sw.js').catch(error => {
    console.error('Service worker registration failed:', error);
    toast('Offline support could not be enabled. Check your connection and reload.');
  });
}
const key = () => `e:${user.uid}:${T.id}`;

$('#home').onclick = () => user && home();
$('#out').onclick = () => signOut(auth);
$('#out').insertAdjacentHTML('beforebegin', '<button id="acct" hidden>Account</button>');
$('#acct').onclick = () => account();

// Accounts without email use a hidden address on your own Firebase domain.
const FAKE = `@${firebaseConfig.projectId}.firebaseapp.com`;
const toEmail = v => v.includes('@') ? v : v.toLowerCase() + FAKE;
const MSG = { 'auth/invalid-credential': 'Wrong username, email or password.', 'auth/email-already-in-use': 'That username or email is taken. Try signing in.', 'auth/weak-password': 'Use at least 6 characters.', 'auth/invalid-email': 'Check the username or email.', 'auth/too-many-requests': 'Too many attempts. Try again later or reset your password if you have an email account.', 'auth/credential-already-in-use': 'That Google account already has its own Orange-Scout account.', 'auth/requires-recent-login': 'Sign out, sign in again, then retry.' };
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
  <h2>Theme</h2><div class="panel grid">${pick('theme', 'Name', { '': 'Lofi day', night: 'Lofi night', light: 'Black on white', dark: 'White on black', contrast: 'High contrast' })}${pick('font', 'Font', { '': 'Default', sans: 'Sans serif', serif: 'Serif', mono: 'Monospace' })}${pick('size', 'Text size', { '': 'Standard', large: 'Large', huge: 'Extra large' })}
  ${pick('sound', 'Sounds', { '': 'On', off: 'Off' })}<label>Your accent color<input type="color" id="ac" value="${prefs.accent || '#ff7a00'}"></label><button id="rc">Reset to orange</button></div>
  <h2>Profile</h2><form class="panel" id="nf"><input id="dn" required maxlength="40" value="${esc(user.displayName)}" aria-label="Display name"><button>Save name</button></form>
  <h2>Sign-in</h2><div class="panel"><p>${has('google.com') ? 'Google is linked.' : 'Link Google to sign in with one tap.'}</p><div id="g"></div></div>
  <details class="panel"><summary>${has('password') ? 'Change password' : 'Add password'}</summary><form id="pwf"><input id="np" type="password" minlength="6" required placeholder="New password" autocomplete="new-password"><button>Save password</button></form></details>
  <h2>Data</h2><p>Backups contain entries from this device. Restored entries not already on this device will need to be submitted again.</p><div class="row"><button id="bk">Download backup</button><label>Restore backup <input id="restore" type="file" accept=".json,application/json"></label></div>`;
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
    const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
    Object.assign(document.createElement('a'), { href: url, download: 'scout-backup.json' }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  $('#restore').onchange = async e => {
    const file = e.target.files[0];
    if (!file) return;
    let restored = 0;
    try {
      const groups = parseBackup(await file.text());
      for (const group of groups) {
        const k = `e:${user.uid}:${group.team}`;
        const merged = mergeBackup(load(k, []), group.entries);
        if (merged.added && !save(k, merged.entries)) throw new Error('Device storage is full.');
        restored += merged.added;
      }
      toast(`Restored ${restored} entries. Submit them when online.`);
    } catch (err) {
      toast(`Restore failed after ${restored} entries: ${err.message}`);
    } finally { e.target.value = ''; }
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
  $('#reset').onclick = () => {
    if (em() && !em().includes('@')) return toast('Username-only accounts have no email address for password reset.');
    forgot(em());
  };
  googleButton($('#g'), c => signInWithCredential(auth, c));
});

async function home() {
  T = null; theme();
  const uid = user.uid, ck = 'teams:' + uid;
  const draw = list => {
    const mine = list.map(t => ({ ...t, e: load(`e:${uid}:${t.id}`, []) }));
    const total = mine.reduce((n, t) => n + t.e.length, 0), wait = mine.reduce((n, t) => n + t.e.filter(x => !x.synced).length, 0);
    const last = mine.find(t => t.id === prefs.last && !t.deleting);
    $('#app').innerHTML = `<section class="hero"><p class="kicker">${new Date().toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}</p><h1>${esc(user.displayName || 'Scout')}</h1>
    ${last ? `<button class="primary" data-t="${esc(last.id)}">${svg(ICON.scout)} Scout for ${esc(last.name)}</button>` : ''}</section>${meter()}
    <dl class="stats"><div><dt>Teams</dt><dd>${list.length}</dd></div><div><dt>Entries on this device</dt><dd>${total}</dd></div><div class="${wait ? 'hot' : ''}"><dt>Waiting to submit</dt><dd>${wait}</dd></div></dl>
    <h2>Your teams</h2>${mine.map((t, i) => `<div class="team-row"><button class="line" style="--team:${esc(t.color || TEAM)}" data-t="${esc(t.id)}" ${t.deleting ? 'disabled' : ''}><i>${String(i + 1).padStart(2, '0')}</i><span>${esc(t.name)}</span><small>${t.deleting ? 'Deletion incomplete' : t.e.filter(x => !x.synced).length + ' waiting'}</small></button>${t.owner === uid ? `<button data-delete-team="${esc(t.id)}">${t.deleting ? 'Resume deletion' : 'Delete team'}</button>` : ''}</div>`).join('') || '<p>No teams yet. Start one or enter a code below.</p>'}
    <div class="grid"><div class="panel"><h3>Start a team</h3><input id="tname" placeholder="Team name" maxlength="40"><button class="primary" id="make">Create team</button></div>
    <div class="panel"><h3>Join a team</h3><input id="code" placeholder="6-character code" autocapitalize="characters"><button id="join">Join team</button></div></div>
    <h2>Before an event</h2><ol class="steps"><li>Open each team once while online.</li><li>Add the app to your home screen.</li><li>Scout offline, then submit on Wi-Fi.</li></ol>`;
    $('#make').onclick = () => create().catch(e => toast(e.message));
    $('#join').onclick = () => join().catch(() => toast('Could not join. Check the code and your connection.'));
    document.querySelectorAll('[data-t]').forEach(b => b.onclick = () => open(b.dataset.t));
    document.querySelectorAll('[data-delete-team]').forEach(button => button.onclick = async () => {
      if (!navigator.onLine) return toast('Connect to the internet to delete a team.');
      const team = mine.find(t => t.id === button.dataset.deleteTeam);
      if (!team) return toast('Team not found. Reload and try again.');
      const answer = prompt(`Permanently delete "${team.name}" for everyone? Its members, submitted entries, forms and events will be removed. Offline copies remain on devices.\n\nType the team name to confirm:`);
      if (answer === null) return;
      if (answer !== team.name) return toast('Team name did not match. Nothing was deleted.');
      document.querySelectorAll('[data-delete-team]').forEach(b => b.disabled = true);
      try {
        await removeTeam({ teamId: team.id });
      } catch (error) {
        if (user?.uid === uid && $('#make')) await home();
        return toast('Team deletion failed. Retry if deletion was interrupted: ' + error.message);
      }
      let cacheSaved = true;
      try {
        cacheSaved = save(ck, load(ck, []).filter(t => t.id !== team.id));
        localStorage.removeItem(`team:${uid}:${team.id}`);
        if (prefs.last === team.id) { delete prefs.last; cacheSaved = save('prefs', prefs) && cacheSaved; }
      } catch (error) { console.warn('Could not clear the deleted team from this device:', error); cacheSaved = false; }
      if (user?.uid === uid && $('#make')) await home();
      toast(cacheSaved ? 'Team deleted. Offline copies remain on devices.' : 'Team deleted, but this device could not clear its cached team list.');
    });
  };
  draw(load(ck, []));
  try {
    const l = await all('users', uid, 'teams');
    const checked = await Promise.all(l.map(async t => {
      try {
        const memberRef = ref('teams', t.id, 'members', uid);
        const membership = await getDocFromServer(memberRef);
        if (!membership.exists()) {
          const stillMember = await runTransaction(db, async tx => {
            const current = await tx.get(memberRef);
            if (!current.exists()) tx.delete(ref('users', uid, 'teams', t.id));
            return current.exists();
          });
          if (!stillMember) return null;
        }
        const snapshot = await getDocFromServer(ref('teams', t.id));
        if (!snapshot.exists()) throw new Error('Team not found.');
        return { ...t, color: snapshot.data().color || '', owner: snapshot.data().owner, deleting: snapshot.data().deleting === true };
      } catch (error) { console.warn('Could not refresh team:', error); return t; }
    }));
    if (user?.uid !== uid) return;
    const current = checked.filter(Boolean);
    save(ck, current); if (!T && $('#make') && !$('#tname').value && !$('#code').value) draw(current);
  } catch (error) { console.warn('Could not refresh teams:', error); }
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
    if (t.data()?.deleting) { toast('Team deletion is in progress.'); return home(); }
    const f = await getDoc(ref('teams', tid, 'forms', user.uid));
    c = { id: tid, ...t.data(), role: m.data().role, custom: f.data()?.form || null };
    save(ck, c);
  } catch (e) { console.warn(e); }
  if (!c) return toast('Open this team once while online first.');
  T = c; show(tab);
}

function show(tab, arg) {
  theme(); prefs.last = T.id; save('prefs', prefs);
  const tabs = { scout:'Scouting', entries:'Entries', form:'Edit form', ...(boss() && { people:'People', analysis:'Analysis', events:'Events' }) };
  $('#app').innerHTML = `<div class="teamhead win" style="--team:${esc(T.color || TEAM)};--tink:${ink(T.color || TEAM)}"><h1>${boss() ? svg(ICON.crown) : ''} ${esc(T.name)}</h1><button id="copy">Code <b>${esc(T.code)}</b> · Copy</button>
  <span>Active event: ${esc(eventName(T, T.activeEventId))}</span>${boss() ? `<label>Team color <input type="color" id="tc" value="${esc(T.color || TEAM)}"></label>` : ''}</div>
  <nav>${Object.entries(tabs).map(([k, v]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${svg(ICON[k])}<span>${v}</span></button>`).join('')}</nav><section id="v"></section>`;
  document.querySelectorAll('[data-tab]').forEach(b => b.onclick = () => open(T.id, b.dataset.tab));
  $('#copy').onclick = () => navigator.clipboard.writeText(T.code).then(() => toast('Code copied'));
  if ($('#tc')) $('#tc').onchange = async e => {
    try { if (!navigator.onLine) throw 0; await updateDoc(ref('teams', T.id), { color: e.target.value }); T.color = e.target.value; show(tab, arg); toast('Team color saved'); }
    catch { toast('Could not save. Check connection and rules.'); }
  };
  ({ scout, entries, form: editForm, people, analysis, events })[tab](arg);
}

/* ---------- Scouting ---------- */
function scout(entry) {
  const useCustom = T.allowCustom && T.custom && load('use:' + key()) === true;
  const form = entry?.form || (useCustom ? T.custom : T.form);
  const eventId = entry ? entry.eventId ?? null : eventForSubmission(T, T.activeEventId);
  const tc = T.color || TEAM;
  $('#v').className = 'scouting';
  $('#v').style.cssText = `--acc:${tc};--on:${ink(tc)}`;
  $('#v').innerHTML = `${!entry && T.allowCustom && T.custom ? `<div class="row"><button id="d" class="${useCustom ? '' : 'on'}">Default form</button><button id="c" class="${useCustom ? 'on' : ''}">Custom form</button></div>` : ''}
  <p>Event: <b>${esc(eventName(T, eventId))}</b> &middot; * Required</p><div class="meter sticky" aria-label="Form progress"><i id="bar"></i></div><form class="box grid"><label>Qual match # *<input name="match" type="number" min="1" required value="${esc(entry?.match)}"></label>
  <label class="full">Team number *<input name="team" type="number" min="1" required value="${esc(entry?.team)}"></label>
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
    const rec = { id: entry?.id || id() + id(), match: el.match.value, team: String(+el.team.value), values, form, eventId, formKind: entry ? formKind(entry, T.form) : useCustom ? 'custom' : 'default', synced: false, at: Date.now() };
    const i = list.findIndex(x => x.id === rec.id);
    i < 0 ? list.push(rec) : list[i] = rec;
    if (save(key(), list)) { if (!entry) reward('saved', 1); show(entry ? 'entries' : 'scout'); toast('Saved on this device. This entry has not been submitted.'); }
  };
}

function entries() {
  const list = load(key(), []), wait = list.filter(x => !x.synced);
  $('#v').innerHTML = '<label>Filter by team number<input id="entry-filter" inputmode="numeric" placeholder="Start of team number"></label><div id="entry-list"></div>';
  const draw = () => {
    const shown = list.filter(x => teamMatches(x.team, $('#entry-filter').value));
    $('#entry-list').innerHTML = shown.sort((a, b) => a.match - b.match).map(x => `<button class="box" style="display:block;width:100%" data-e="${esc(x.id)}">Qual ${esc(x.match)}, team ${esc(x.team)} &middot; ${esc(eventName(T, x.eventId))}: ${x.synced ? 'submitted' : 'not submitted'}</button>`).join('') || '<p>No matching entries.</p>';
    $('#entry-list').querySelectorAll('[data-e]').forEach(b => b.onclick = () => show('scout', list.find(x => x.id === b.dataset.e)));
  };
  $('#entry-filter').oninput = draw;
  draw();
  $('#v').insertAdjacentHTML('beforeend', `<button class="primary" id="send" ${wait.length ? '' : 'disabled'}>Submit ${wait.length} entries</button>`);
  $('#send').onclick = async () => {
    if (!navigator.onLine) return toast('Connect to Wi-Fi to submit.');
    $('#send').disabled = true;
    const teamId = T.id, account = user, storageKey = key();
    let unassigned = 0, submitted = 0, failure = null;
    try {
      for (const x of wait) {
        const { synced, ...data } = x;
        const teamRef = ref('teams', teamId), entryRef = ref('teams', teamId, 'entries', x.id);
        const result = await runTransaction(db, async tx => {
          const team = await tx.get(teamRef), existing = await tx.get(entryRef);
          if (!team.exists()) throw new Error('This team no longer exists.');
          const original = existing.exists() ? existing.data().eventId ?? null : x.eventId ?? null;
          const eventId = eventForSubmission(team.data(), original);
          tx.set(entryRef, { ...data, eventId, uid: account.uid, by: account.displayName || account.email });
          return { eventId, moved: !!original && !eventId };
        });
        x.eventId = result.eventId; x.synced = true;
        submitted++;
        if (!save(storageKey, list)) throw new Error('Entry submitted, but its local status could not be saved.');
        if (result.moved) unassigned++;
      }
      if (user?.uid === account.uid) reward('sent', submitted);
    } catch (e) { failure = e; }
    if (T?.id === teamId && user?.uid === account.uid && $('#entry-filter')) show('entries');
    if (failure) toast(`Submit stopped after ${submitted} entries: ${failure.message}`);
    else if (unassigned) toast(`${unassigned} entries were submitted as unassigned because their event was deleted.`);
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

/* ---------- Events ---------- */
function events() {
  const teamId = T.id, teamRef = ref('teams', teamId), items = Object.entries(T.events || {});
  $('#v').innerHTML = `<h2>Events</h2><p>Up to 10 events per team. Starting an event changes it for the entire team; offline scouts use their last loaded event.</p>
    <form class="panel" id="new-event"><label>Event name<input id="event-name" maxlength="60" required></label><button class="primary">Create and start scouting</button></form>
    <div id="event-list">${items.map(([eventId, event]) => `<div class="box"><b>${esc(event.name)}</b> ${event.state === 'deleting' ? '(deletion incomplete)' : eventId === T.activeEventId ? '(active)' : ''}
      <div class="row">${event.state === 'ready' && eventId !== T.activeEventId ? `<button data-start="${esc(eventId)}">Start scouting</button>` : ''}
      <button data-delete="${esc(eventId)}">${event.state === 'deleting' ? 'Resume deletion' : 'Delete event'}</button></div></div>`).join('') || '<p>No events yet. New entries are unassigned.</p>'}</div>`;
  const refresh = async () => {
    if (T?.id === teamId && $('#event-list')) await open(teamId, 'events');
  };
  const action = async fn => {
    if (!navigator.onLine) return toast('Connect to the internet to manage events.');
    $('#v').querySelectorAll('button').forEach(button => button.disabled = true);
    try { await fn(); await refresh(); }
    catch (error) { await refresh(); toast('Event operation failed: ' + error.message); }
  };
  $('#new-event').onsubmit = e => {
    e.preventDefault();
    const name = $('#event-name').value, eventId = id() + id();
    action(() => runTransaction(db, async tx => {
      const snap = await tx.get(teamRef);
      if (!snap.exists()) throw new Error('This team no longer exists.');
      const next = addEvent(snap.data().events || {}, eventId, name);
      tx.update(teamRef, { events: next, activeEventId: eventId });
    }));
  };
  $('#event-list').onclick = e => {
    const start = e.target.dataset.start, remove = e.target.dataset.delete;
    if (start) return action(() => runTransaction(db, async tx => {
      const snap = await tx.get(teamRef);
      if (!snap.exists() || snap.data().events?.[start]?.state !== 'ready') throw new Error('This event is no longer available.');
      tx.update(teamRef, { activeEventId: start });
    }));
    if (!remove) return;
    if (!confirm('Permanently delete this event and its submitted entries? Offline entries remain on their devices and will submit as unassigned.')) return;
    action(() => deleteEvent(db, teamId, remove, { doc, collection, getDocsFromServer, runTransaction, query, where, limit }));
  };
}

/* ---------- Analysis ---------- */
async function analysis() {
  const teamId = T.id;
  let data;
  try { data = await all('teams', teamId, 'entries'); } catch {
    if (T?.id === teamId && $('[data-tab="analysis"].on')) $('#v').textContent = 'Could not load data. Check your connection.';
    return;
  }
  if (T?.id !== teamId || !$('[data-tab="analysis"].on')) return;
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
  let sort = 0, dir = 1, rows = [], kind = 'default';
  const hasUnknown = data.some(e => formKind(e, T.form) === 'unknown');
  const eventList = Object.entries(T.events || {}), choices = usableEvents(T);
  const unassigned = data.filter(e => !e.eventId || !T.events?.[e.eventId]);
  $('#v').innerHTML = `${T.allowCustom ? `<div class="row" id="form-tabs"><button data-kind="default" class="on">Default forms</button><button data-kind="custom">Custom forms</button>${hasUnknown ? '<button data-kind="unknown">Older / unclassified</button>' : ''}</div>` : ''}
  <fieldset id="event-filter"><legend>Filter events</legend><label><input type="checkbox" data-event="" checked> Unassigned</label>
  ${eventList.map(([eventId, event]) => `<label><input type="checkbox" data-event="${esc(eventId)}" checked> ${esc(event.name)}${event.state === 'deleting' ? ' (deleting)' : ''}</label>`).join('')}</fieldset>
  <div class="row"><input id="q" placeholder="Team number prefixes, e.g. 25, 2583"><input id="cq" placeholder="Filter columns by name"><button id="csv">Download CSV</button></div><div class="scroll" id="tb"></div><div id="charts"></div>
  <section class="panel"><h2>Assign unassigned entries</h2>${unassigned.length && choices.length ? `<label><input type="checkbox" id="select-unassigned"> Select all</label>
    <div id="unassigned-list">${unassigned.map(entry => `<label class="assignment"><input type="checkbox" data-assign="${esc(entry.id)}"> Qual ${esc(entry.match)}, team ${esc(entry.team)} &middot; ${esc(entry.by || 'Unknown')}</label>`).join('')}</div>
    <label>Move selected entries to <select id="assignment-event">${choices.map(([eventId, event]) => `<option value="${esc(eventId)}">${esc(event.name)}</option>`).join('')}</select></label>
    <button id="assign-selected">Assign selected</button>` : `<p>${unassigned.length ? 'Create an event before assigning entries.' : 'No unassigned submitted entries.'}</p>`}</section>`;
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
    const q = $('#q').value, cq = $('#cq').value.toLowerCase();
    const shown = order.filter(([, c]) => c.label.toLowerCase().includes(cq));
    const selected = new Set([...$('#event-filter').querySelectorAll('[data-event]:checked')].map(input => input.dataset.event));
    const d = data.filter(e => selected.has(e.eventId && T.events?.[e.eventId] ? e.eventId : '') && teamMatches(e.team, q) && (!T.allowCustom || formKind(e, T.form) === kind));
    rows = [...new Set(d.map(e => e.team))].map(t => {
      const mine = d.filter(e => e.team === t);
      return [t, mine.length, [...new Set(mine.map(e => e.by || 'Unknown'))].join(', '), ...shown.map(([k, c]) => summary(mine.flatMap(e => e.form.filter(f => col(f) === k).map(f => e.values[f.id]).filter(v => String(v ?? ''))), c.type))];
    });
    rows.sort((a, b) => dir * String(a[sort] ?? '').localeCompare(String(b[sort] ?? ''), undefined, { numeric: true }));
    const head = ['Team', 'Entries', 'Scouts', ...shown.map(([, c]) => c.label)];
    $('#tb').innerHTML = `<table><tr>${head.map((h, i) => `<th data-s="${i}">${esc(h)}</th>`).join('')}</tr>${rows.map(r => `<tr>${r.map(v => `<td title="${esc(v)}">${esc(v)}</td>`).join('')}</tr>`).join('')}</table>`;
    $('#charts').innerHTML = charts(d, esc);
    rows.unshift(head);
  };
  $('#q').oninput = $('#cq').oninput = draw;
  $('#event-filter').onchange = draw;
  if ($('#form-tabs')) $('#form-tabs').onclick = e => {
    const selected = e.target.dataset.kind;
    if (!selected) return;
    kind = selected;
    $('#form-tabs').querySelectorAll('[data-kind]').forEach(b => b.classList.toggle('on', b.dataset.kind === kind));
    draw();
  };
  $('#tb').onclick = e => { const s = e.target.dataset.s; if (s === undefined) return; dir = sort === +s ? -dir : 1; sort = +s; draw(); };
  if ($('#assign-selected')) {
    $('#select-unassigned').onchange = e => $('#unassigned-list').querySelectorAll('[data-assign]').forEach(input => input.checked = e.target.checked);
    $('#assign-selected').onclick = async () => {
      const selected = [...$('#unassigned-list').querySelectorAll('[data-assign]:checked')].map(input => input.dataset.assign);
      if (!selected.length) return toast('Select at least one entry.');
      const target = $('#assignment-event').value;
      $('#assign-selected').disabled = true;
      let assigned = 0, failure = null;
      try {
        for (const entryId of selected) {
          await runTransaction(db, async tx => {
            const team = await tx.get(ref('teams', teamId));
            const entryRef = ref('teams', teamId, 'entries', entryId), entry = await tx.get(entryRef);
            if (!team.exists() || !eventForSubmission(team.data(), target)) throw new Error('The selected event is no longer available.');
            if (!entry.exists()) throw new Error('An entry no longer exists.');
            if (entry.data().eventId && team.data().events?.[entry.data().eventId]) throw new Error('An entry was already assigned. Refresh and try again.');
            tx.update(entryRef, { eventId: target });
          });
          assigned++;
        }
      } catch (error) { failure = error; }
      if (T?.id === teamId && $('[data-tab="analysis"].on')) await open(teamId, 'analysis');
      toast(failure ? `Assigned ${assigned} entries before an error: ${failure.message}` : `Assigned ${assigned} entries.`);
    };
  }
  $('#csv').onclick = () => {
    const cell = v => `"${String(v).replace(/^[=+\-@]/, "'$&").replace(/"/g, '""')}"`;
    const url = URL.createObjectURL(new Blob([rows.map(r => r.map(cell).join(',')).join('\n')], { type: 'text/csv' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: 'scouting.csv' });
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  draw();
}