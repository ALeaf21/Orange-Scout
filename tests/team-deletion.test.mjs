import { before, beforeEach, after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { initializeTestEnvironment, assertFails, assertSucceeds } from '@firebase/rules-unit-testing';
import { initializeApp, deleteApp } from 'firebase/app';
import { getAuth, connectAuthEmulator, createUserWithEmailAndPassword } from 'firebase/auth';
import { getFunctions, connectFunctionsEmulator, httpsCallable } from 'firebase/functions';
import { doc, getDoc, setDoc, updateDoc, writeBatch } from 'firebase/firestore';

let environment, owner, manager, member, unauthenticated;
const apps = [];
const projectId = 'demo-orange-scout';
const teamId = 'team1';
const config = { projectId, apiKey: 'demo-key', authDomain: `${projectId}.firebaseapp.com`, appId: 'demo-app' };

async function account(name) {
  const app = initializeApp(config, name);
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, `http://${process.env.FIREBASE_AUTH_EMULATOR_HOST}`, { disableWarnings: true });
  const credential = await createUserWithEmailAndPassword(auth, `${name}@example.test`, 'test-password-123');
  const functions = getFunctions(app, 'us-central1');
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  return { uid: credential.user.uid, call: httpsCallable(functions, 'deleteTeam', { timeout: 60000 }) };
}

before(async () => {
  environment = await initializeTestEnvironment({
    projectId,
    firestore: { rules: readFileSync(new URL('../firestore.rules', import.meta.url), 'utf8') }
  });
  [owner, manager, member] = await Promise.all(['owner', 'manager', 'member'].map(account));
  const anonymousApp = initializeApp(config, 'unauthenticated');
  apps.push(anonymousApp);
  const functions = getFunctions(anonymousApp, 'us-central1');
  connectFunctionsEmulator(functions, '127.0.0.1', 5001);
  unauthenticated = httpsCallable(functions, 'deleteTeam', { timeout: 60000 });
});
after(async () => {
  if (environment) await environment.cleanup();
  await Promise.all(apps.map(deleteApp));
});
beforeEach(async () => {
  await environment.clearFirestore();
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore(), batch = writeBatch(db);
    batch.set(doc(db, 'teams', teamId), { name: 'Team', owner: owner.uid, code: 'ABC123', form: [], allowCustom: true });
    batch.set(doc(db, 'codes', 'ABC123'), { teamId });
    for (const [uid, role] of [[owner.uid, 'owner'], [manager.uid, 'manager'], [member.uid, 'member']]) {
      batch.set(doc(db, 'teams', teamId, 'members', uid), { role, name: role });
      batch.set(doc(db, 'users', uid, 'teams', teamId), { name: 'Team' });
    }
    batch.set(doc(db, 'teams', teamId, 'entries', 'entry1'), { uid: member.uid });
    batch.set(doc(db, 'teams', teamId, 'forms', member.uid), { form: [] });
    await batch.commit();
  });
});

test('only the owner can delete a team', async () => {
  await assert.rejects(unauthenticated({ teamId }), error => error.code === 'functions/unauthenticated');
  await assert.rejects(manager.call({ teamId }), error => error.code === 'functions/permission-denied');
  await assert.rejects(member.call({ teamId }), error => error.code === 'functions/permission-denied');
  await assert.rejects(owner.call({ teamId: '../other' }), error => error.code === 'functions/invalid-argument');
  await environment.withSecurityRulesDisabled(async context => {
    const saved = await getDoc(doc(context.firestore(), 'teams', teamId));
    assert.equal(saved.data().deleting, undefined);
  });
});

test('owner deletion removes team data, join code, and every member index', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore(), batch = writeBatch(db);
    for (let i = 0; i < 205; i++) {
      const uid = `extra${i}`;
      batch.set(doc(db, 'teams', teamId, 'members', uid), { role: 'member' });
      batch.set(doc(db, 'users', uid, 'teams', teamId), { name: 'Team' });
    }
    batch.set(doc(db, 'teams', teamId, 'entries', 'entry1', 'nested', 'child'), { value: 1 });
    batch.set(doc(db, 'teams', teamId, 'entries', 'missing-parent', 'nested', 'child'), { value: 1 });
    batch.set(doc(db, 'teams', teamId, 'members', owner.uid, 'nested', 'child'), { value: 1 });
    batch.set(doc(db, 'teams', teamId, 'members', manager.uid, 'nested', 'child'), { value: 1 });
    await batch.commit();
  });
  const result = await owner.call({ teamId });
  assert.equal(result.data.deleted, true);
  await environment.withSecurityRulesDisabled(async context => {
    const db = context.firestore();
    for (const path of [
      ['teams', teamId], ['codes', 'ABC123'], ['teams', teamId, 'members', owner.uid],
      ['teams', teamId, 'members', manager.uid], ['teams', teamId, 'members', 'extra204'],
      ['teams', teamId, 'members', owner.uid, 'nested', 'child'],
      ['teams', teamId, 'members', manager.uid, 'nested', 'child'],
      ['users', owner.uid, 'teams', teamId], ['users', manager.uid, 'teams', teamId],
      ['users', member.uid, 'teams', teamId], ['users', 'extra204', 'teams', teamId],
      ['teams', teamId, 'entries', 'entry1'], ['teams', teamId, 'entries', 'entry1', 'nested', 'child'],
      ['teams', teamId, 'entries', 'missing-parent', 'nested', 'child'],
      ['teams', teamId, 'forms', member.uid]
    ]) assert.equal((await getDoc(doc(db, ...path))).exists(), false, path.join('/'));
  });
});

test('interrupted deletion blocks writes and the owner can resume it', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'teams', teamId), { deleting: true });
  });
  const ownerDb = environment.authenticatedContext(owner.uid).firestore();
  const memberDb = environment.authenticatedContext(member.uid).firestore();
  await assertSucceeds(getDoc(doc(ownerDb, 'teams', teamId)));
  await assertFails(getDoc(doc(memberDb, 'teams', teamId)));
  await assertFails(setDoc(doc(memberDb, 'teams', teamId, 'entries', 'new'), { uid: member.uid }));
  await assertFails(updateDoc(doc(memberDb, 'teams', teamId, 'members', member.uid), { name: 'Changed' }));
  await assertFails(setDoc(doc(ownerDb, 'codes', 'OTHER'), { teamId }));
  assert.equal((await owner.call({ teamId })).data.deleted, true);
});

test('an active deletion lease blocks concurrent deletion and an expired lease can be resumed', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'teams', teamId), {
      deleting: true, deletionLease: { token: 'other-worker', until: Date.now() + 60000 }
    });
  });
  await assert.rejects(owner.call({ teamId }), error => error.code === 'functions/resource-exhausted');
  await environment.withSecurityRulesDisabled(async context => {
    await updateDoc(doc(context.firestore(), 'teams', teamId), {
      deletionLease: { token: 'old-worker', until: Date.now() - 1 }
    });
  });
  assert.equal((await owner.call({ teamId })).data.deleted, true);
});

test('deletion preserves a join code that points to a different team', async () => {
  await environment.withSecurityRulesDisabled(async context => {
    await setDoc(doc(context.firestore(), 'codes', 'ABC123'), { teamId: 'another-team' });
  });
  assert.equal((await owner.call({ teamId })).data.deleted, true);
  await environment.withSecurityRulesDisabled(async context => {
    const code = await getDoc(doc(context.firestore(), 'codes', 'ABC123'));
    assert.equal(code.data().teamId, 'another-team');
  });
});
