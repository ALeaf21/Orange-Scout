import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { doc, collection, getDoc, getDocsFromServer, setDoc, updateDoc, deleteDoc, runTransaction, query, limit, writeBatch } from 'firebase/firestore';
import { deleteTeam } from '../src/components/teams.js';

let environment;
const teamId = 'team1';
const api = { doc, collection, getDocsFromServer, runTransaction, query, limit, writeBatch };
const db = uid => environment.authenticatedContext(uid).firestore();
const teamRef = uid => doc(db(uid), 'teams', teamId);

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
    const admin = context.firestore(), batch = writeBatch(admin);
    batch.set(doc(admin, 'teams', teamId), { name: 'Team', owner: 'owner', code: 'ABC123', form: [], allowCustom: true });
    batch.set(doc(admin, 'codes', 'ABC123'), { teamId });
    for (const [uid, role] of [['owner', 'owner'], ['manager', 'manager'], ['member', 'member']]) {
      batch.set(doc(admin, 'teams', teamId, 'members', uid), { role, name: role });
      batch.set(doc(admin, 'users', uid, 'teams', teamId), { name: 'Team' });
    }
    batch.set(doc(admin, 'teams', teamId, 'entries', 'entry1'), { uid: 'member' });
    batch.set(doc(admin, 'teams', teamId, 'forms', 'member'), { form: [] });
    await batch.commit();
  });
});

test('only the owner can start deletion and no one can delete the team document', async () => {
  const anonymous = environment.unauthenticatedContext().firestore();
  await assertFails(updateDoc(doc(anonymous, 'teams', teamId), { deleting: true }));
  await assertFails(updateDoc(teamRef('outsider'), { deleting: true }));
  await assertFails(updateDoc(teamRef('manager'), { deleting: true }));
  await assertFails(updateDoc(teamRef('member'), { deleting: true }));
  await assertFails(updateDoc(teamRef('owner'), { deleting: true, owner: 'manager' }));
  await assertFails(deleteDoc(teamRef('owner')));
  await assertSucceeds(updateDoc(teamRef('owner'), { deleting: true }));
  await assertFails(deleteDoc(teamRef('owner')));
  await assertFails(updateDoc(teamRef('owner'), { deleting: false }));
  await assertFails(setDoc(doc(db('member'), 'teams', teamId, 'entries', 'new'), { uid: 'member' }));
  await assertFails(deleteDoc(doc(db('manager'), 'users', 'member', 'teams', teamId)));
  await assertFails(deleteDoc(doc(db('manager'), 'codes', 'ABC123')));
});

test('a deleted marker blocks access even if a member document was left behind', async () => {
  await updateDoc(teamRef('owner'), { deleting: true });
  await setDoc(teamRef('owner'), { deleted: true });
  await assertFails(getDoc(doc(db('member'), 'teams', teamId, 'entries', 'entry1')));
  await assertFails(setDoc(doc(db('member'), 'teams', teamId, 'entries', 'new'), { uid: 'member' }));
  await assertFails(setDoc(teamRef('member'), { owner: 'member', name: 'Reused' }));
});

test('owner deletion removes team data and member indexes without affecting another team', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore(), batch = writeBatch(admin);
    for (let i = 0; i < 25; i++) {
      const uid = `extra${i}`;
      batch.set(doc(admin, 'teams', teamId, 'members', uid), { role: 'member' });
      batch.set(doc(admin, 'users', uid, 'teams', teamId), { name: 'Team' });
      batch.set(doc(admin, 'teams', teamId, 'entries', `entry${i + 2}`), { uid });
    }
    batch.set(doc(admin, 'teams', 'other'), { owner: 'other-owner', name: 'Other' });
    batch.set(doc(admin, 'users', 'member', 'teams', 'other'), { name: 'Other' });
    await batch.commit();
  });
  await deleteTeam(db('owner'), teamId, 'owner', api);
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    assert.deepEqual((await getDoc(doc(admin, 'teams', teamId))).data(), { deleted: true });
    for (const path of [
      ['codes', 'ABC123'], ['teams', teamId, 'members', 'owner'],
      ['teams', teamId, 'members', 'manager'], ['teams', teamId, 'members', 'extra24'],
      ['users', 'owner', 'teams', teamId], ['users', 'manager', 'teams', teamId],
      ['users', 'member', 'teams', teamId], ['users', 'extra24', 'teams', teamId],
      ['teams', teamId, 'entries', 'entry1'], ['teams', teamId, 'entries', 'entry26'],
      ['teams', teamId, 'forms', 'member']
    ]) assert.equal((await getDoc(doc(admin, ...path))).exists(), false, path.join('/'));
    assert.equal((await getDoc(doc(admin, 'teams', 'other'))).exists(), true);
    assert.equal((await getDoc(doc(admin, 'users', 'member', 'teams', 'other'))).exists(), true);
  });
  await assertFails(setDoc(teamRef('member'), { owner: 'member', name: 'Reused' }));
});

test('interrupted deletion keeps the owner able to resume and blocks other writes', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore(), batch = writeBatch(admin);
    for (let i = 0; i < 12; i++) {
      const uid = `extra${String(i).padStart(2, '0')}`;
      batch.set(doc(admin, 'teams', teamId, 'members', uid), { role: 'member' });
      batch.set(doc(admin, 'users', uid, 'teams', teamId), { name: 'Team' });
    }
    await batch.commit();
  });
  let commits = 0;
  const interrupted = { ...api, writeBatch: store => {
    const batch = writeBatch(store);
    return {
      delete: ref => batch.delete(ref),
      commit: () => ++commits === 4 ? Promise.reject(new Error('Simulated interruption')) : batch.commit()
    };
  } };
  await assert.rejects(deleteTeam(db('owner'), teamId, 'owner', interrupted), /Simulated interruption/);
  assert.equal((await getDoc(teamRef('owner'))).data().deleting, true);
  assert.equal((await getDoc(doc(db('owner'), 'users', 'owner', 'teams', teamId))).exists(), true);
  assert.equal((await getDoc(doc(db('owner'), 'teams', teamId, 'members', 'owner'))).exists(), true);
  await environment.withSecurityRulesDisabled(async context => {
    assert.equal((await getDoc(doc(context.firestore(), 'teams', teamId, 'members', 'extra00'))).exists(), false);
  });
  await assertFails(getDoc(teamRef('member')));
  await assertFails(setDoc(doc(db('member'), 'teams', teamId, 'entries', 'new'), { uid: 'member' }));
  await assertFails(updateDoc(doc(db('member'), 'teams', teamId, 'members', 'member'), { name: 'Changed' }));
  await deleteTeam(db('owner'), teamId, 'owner', api);
  await environment.withSecurityRulesDisabled(async context => {
    assert.deepEqual((await getDoc(doc(context.firestore(), 'teams', teamId))).data(), { deleted: true });
  });
});

test('only the owner can run cleanup, and a join code reassigned to another team is preserved', async () => {
  await assert.rejects(deleteTeam(db('manager'), teamId, 'manager', api), /Only the team owner/);
  await assert.rejects(deleteTeam(db('member'), teamId, 'member', api), /Only the team owner/);
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'codes', 'ABC123'), { teamId: 'another-team' });
  });
  await deleteTeam(db('owner'), teamId, 'owner', api);
  assert.equal((await getDoc(doc(db('owner'), 'codes', 'ABC123'))).data().teamId, 'another-team');
});

test('deletion succeeds if the join code or a member index is already missing', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    const admin = context.firestore();
    await deleteDoc(doc(admin, 'codes', 'ABC123'));
    await deleteDoc(doc(admin, 'users', 'member', 'teams', teamId));
  });
  await deleteTeam(db('owner'), teamId, 'owner', api);
  await environment.withSecurityRulesDisabled(async context => {
    assert.deepEqual((await getDoc(doc(context.firestore(), 'teams', teamId))).data(), { deleted: true });
  });
});
