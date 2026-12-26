import { before, beforeEach, after, test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocsFromServer, setDoc, updateDoc, deleteDoc, runTransaction, query, where, limit, writeBatch } from 'firebase/firestore';
import { deleteEvent, eventForSubmission } from '../src/components/events.js';

let environment;
const teamPath = 'teams/team1';
const events = {
  regional: { name: 'Regional', state: 'ready' },
  other: { name: 'Other', state: 'ready' },
  deleting: { name: 'Deleting', state: 'deleting' }
};
const team = { name: 'Team', owner: 'owner', allowCustom: true, form: [], events, activeEventId: 'regional' };
const entry = { uid: 'scout', by: 'Scout', team: '222', match: '1', form: [], values: {}, eventId: 'regional' };
const db = uid => environment.authenticatedContext(uid).firestore();
const teamRef = uid => doc(db(uid), teamPath);
const entryRef = (uid, id) => doc(db(uid), teamPath, 'entries', id);

before(async () => {
  environment = await initializeTestEnvironment({
    projectId: 'demo-orange-scout',
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') }
  });
});
after(async () => { if (environment) await environment.cleanup(); });
beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await setDoc(doc(admin, teamPath), team);
    for (const [uid, role] of [['owner', 'owner'], ['manager', 'manager'], ['scout', 'member'], ['other-scout', 'member']]) {
      await setDoc(doc(admin, teamPath, 'members', uid), { role, name: uid });
    }
    await setDoc(doc(admin, teamPath, 'entries', 'existing'), entry);
  });
});

test('team creation and joining still work with deletion rules', async () => {
  const creator = db('creator'), created = doc(creator, 'teams', 'new-team');
  const batch = writeBatch(creator);
  batch.set(created, { name: 'New', owner: 'creator', code: 'NEW123', form: [], allowCustom: true });
  batch.set(doc(creator, 'teams', 'new-team', 'members', 'creator'), { role: 'owner', name: 'Creator', code: 'NEW123' });
  batch.set(doc(creator, 'codes', 'NEW123'), { teamId: 'new-team' });
  batch.set(doc(creator, 'users', 'creator', 'teams', 'new-team'), { name: 'New' });
  await assertSucceeds(batch.commit());
  const scout = db('new-scout');
  await assertSucceeds(setDoc(doc(scout, 'teams', 'new-team', 'members', 'new-scout'), {
    role: 'member', name: 'Scout', code: 'NEW123'
  }));
  await assertSucceeds(getDoc(doc(scout, 'teams', 'new-team')));
});

test('only managers can manage events and no team can exceed ten', async () => {
  await assertFails(updateDoc(teamRef('scout'), { activeEventId: 'other' }));
  await assertSucceeds(updateDoc(teamRef('manager'), { activeEventId: 'other' }));
  const tooMany = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [`e${i}`, { name: `Event ${i}`, state: 'ready' }]));
  await assertFails(updateDoc(teamRef('owner'), { events: tooMany, activeEventId: 'e0' }));
  await assertFails(setDoc(doc(db('scout'), 'teams', 'too-many'), { owner: 'scout', events: tooMany }));
  await assertFails(updateDoc(teamRef('owner'), { activeEventId: 'deleting' }));
});

test('scouts can submit to ready or unassigned events, but not deleted events', async () => {
  await assertSucceeds(setDoc(entryRef('scout', 'new'), entry));
  await assertSucceeds(setDoc(entryRef('scout', 'unassigned'), { ...entry, eventId: null }));
  await assertFails(setDoc(entryRef('scout', 'deleted'), { ...entry, eventId: 'deleting' }));
  await assertFails(setDoc(entryRef('scout', 'missing-event'), { ...entry, eventId: 'missing' }));
  await assertSucceeds(getDoc(entryRef('scout', 'not-yet-created')));
  await assertFails(getDoc(entryRef('other-scout', 'existing')));
});

test('only managers can reassign another scout’s entry without changing its contents', async () => {
  await assertFails(updateDoc(entryRef('scout', 'existing'), { eventId: 'other' }));
  await assertSucceeds(updateDoc(entryRef('manager', 'existing'), { eventId: 'other' }));
  await assertFails(updateDoc(entryRef('manager', 'existing'), { eventId: null, uid: 'manager' }));
  await assertSucceeds(deleteDoc(entryRef('owner', 'existing')));
});

test('deleting events reject new entries but preserve offline entries as unassigned', async () => {
  await assertSucceeds(updateDoc(teamRef('manager'), {
    events: { ...events, regional: { ...events.regional, state: 'deleting' } },
    activeEventId: null
  }));
  await assertFails(setDoc(entryRef('scout', 'offline'), entry));
  await assertSucceeds(setDoc(entryRef('scout', 'offline'), { ...entry, eventId: null }));
  await assertSucceeds(updateDoc(entryRef('scout', 'existing'), { eventId: null }));
});

test('transactional resubmission preserves a manager’s event reassignment', async () => {
  await assertSucceeds(updateDoc(entryRef('manager', 'existing'), { eventId: 'other' }));
  const scoutDb = db('scout');
  await assertSucceeds(runTransaction(scoutDb, async transaction => {
    const teamDoc = await transaction.get(doc(scoutDb, teamPath));
    const ref = doc(scoutDb, teamPath, 'entries', 'existing');
    const saved = await transaction.get(ref);
    const current = saved.data().eventId;
    transaction.set(ref, { ...entry, eventId: teamDoc.data().events[current]?.state === 'ready' ? current : null });
  }));
});

test('old entries remain unassigned until a manager assigns them', async () => {
  const { eventId, ...legacy } = entry;
  await assertSucceeds(setDoc(entryRef('scout', 'legacy'), legacy));
  await assertSucceeds(updateDoc(entryRef('manager', 'legacy'), { eventId: 'other' }));
});

test('event deletion can resume after interruption without deleting other entries', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore(), batch = writeBatch(admin);
    for (let i = 0; i < 105; i++) batch.set(doc(admin, teamPath, 'entries', `bulk${i}`), entry);
    batch.set(doc(admin, teamPath, 'entries', 'keep-other'), { ...entry, eventId: 'other' });
    batch.set(doc(admin, teamPath, 'entries', 'keep-legacy'), { ...entry, eventId: null });
    await batch.commit();
  });
  const manager = db('manager');
  const api = { doc, collection, getDocsFromServer, runTransaction, query, where, limit };
  let transactions = 0;
  const interrupted = { ...api, runTransaction: (...args) => ++transactions === 3
    ? Promise.reject(new Error('Simulated interruption'))
    : runTransaction(...args) };
  await assert.rejects(deleteEvent(manager, 'team1', 'regional', interrupted), /Simulated interruption/);
  const pending = await getDoc(doc(manager, teamPath));
  assert.equal(pending.data().events.regional.state, 'deleting');
  assert.equal(pending.data().activeEventId, null);
  await deleteEvent(manager, 'team1', 'regional', api);
  const remaining = await getDocsFromServer(query(collection(manager, teamPath, 'entries'), where('eventId', '==', 'regional')));
  assert.equal(remaining.size, 0);
  assert.equal((await getDoc(doc(manager, teamPath))).data().events.regional, undefined);
  assert.equal((await getDoc(doc(manager, teamPath, 'entries', 'keep-other'))).exists(), true);
  assert.equal((await getDoc(doc(manager, teamPath, 'entries', 'keep-legacy'))).exists(), true);

  const scoutDb = db('scout');
  await runTransaction(scoutDb, async transaction => {
    const teamDoc = await transaction.get(doc(scoutDb, teamPath));
    const ref = doc(scoutDb, teamPath, 'entries', 'offline-after-deletion');
    const previous = await transaction.get(ref);
    const original = previous.exists() ? previous.data().eventId : 'regional';
    transaction.set(ref, { ...entry, eventId: eventForSubmission(teamDoc.data(), original) });
  });
  assert.equal((await getDoc(doc(scoutDb, teamPath, 'entries', 'offline-after-deletion'))).data().eventId, null);
});

test('deletion does not remove an entry moved to unassigned during deletion', async () => {
  const manager = db('manager');
  let moved = false;
  const api = {
    doc, collection, runTransaction, query, where, limit,
    getDocsFromServer: async ref => {
      const page = await getDocsFromServer(ref);
      if (!moved && !page.empty) {
        moved = true;
        await updateDoc(doc(manager, teamPath, 'entries', 'existing'), { eventId: null });
      }
      return page;
    }
  };
  await deleteEvent(manager, 'team1', 'regional', api);
  const saved = await getDoc(doc(manager, teamPath, 'entries', 'existing'));
  assert.equal(saved.exists(), true);
  assert.equal(saved.data().eventId, null);
});
