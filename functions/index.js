import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { randomUUID } from 'node:crypto';

initializeApp();
const db = getFirestore();

export const deleteTeam = onCall({ region: 'us-central1', timeoutSeconds: 540 }, async request => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in to delete a team.');
  const teamId = request.data?.teamId;
  if (typeof teamId !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(teamId)) {
    throw new HttpsError('invalid-argument', 'Invalid team ID.');
  }

  const ownerId = request.auth.uid, teamRef = db.doc(`teams/${teamId}`), lease = randomUUID();
  await db.runTransaction(async tx => {
    const team = await tx.get(teamRef);
    if (!team.exists) throw new HttpsError('not-found', 'This team no longer exists.');
    if (team.data().owner !== ownerId) throw new HttpsError('permission-denied', 'Only the team owner can delete it.');
    const code = team.data().code;
    if (typeof code !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(code)) {
      throw new HttpsError('failed-precondition', 'The team has an invalid join code. Contact an administrator.');
    }
    if (team.data().deletionLease?.until > Date.now()) {
      throw new HttpsError('resource-exhausted', 'Team deletion is already running. Try again later.');
    }
    tx.update(teamRef, { deleting: true, deletionLease: { token: lease, until: Date.now() + 660000 } });
  });

  const checkLease = async tx => {
    const team = await tx.get(teamRef);
    if (!team.exists || team.data().owner !== ownerId || team.data().deleting !== true || team.data().deletionLease?.token !== lease) {
      throw new HttpsError('aborted', 'Team deletion was interrupted. Retry from the home page.');
    }
  };
  const deleteCollection = async collection => {
    const documents = await collection.listDocuments();
    for (let i = 0; i < documents.length; i += 20) {
      await Promise.all(documents.slice(i, i + 20).map(async document => {
        for (const child of await document.listCollections()) await deleteCollection(child);
      }));
    }
    for (let i = 0; i < documents.length; i += 200) {
      const page = documents.slice(i, i + 200);
      await db.runTransaction(async tx => {
        await checkLease(tx);
        for (const document of page) tx.delete(document);
      });
    }
  };

  try {
    while (true) {
      const page = await teamRef.collection('members').limit(200).get();
      const members = page.docs.filter(member => member.id !== ownerId);
      if (!members.length) break;
      for (let i = 0; i < members.length; i += 20) {
        await Promise.all(members.slice(i, i + 20).map(async member => {
          for (const child of await member.ref.listCollections()) await deleteCollection(child);
        }));
      }
      await db.runTransaction(async tx => {
        await checkLease(tx);
        for (const member of members) {
          tx.delete(db.doc(`users/${member.id}/teams/${teamId}`));
          tx.delete(member.ref);
        }
      });
    }

    const collections = await teamRef.listCollections();
    for (const subcollection of collections) {
      if (subcollection.id !== 'members') await deleteCollection(subcollection);
    }
    for (const child of await teamRef.collection('members').doc(ownerId).listCollections()) {
      await deleteCollection(child);
    }

    await db.runTransaction(async tx => {
      const team = await tx.get(teamRef);
      if (!team.exists) throw new HttpsError('not-found', 'This team no longer exists.');
      if (team.data().owner !== ownerId || team.data().deleting !== true || team.data().deletionLease?.token !== lease) {
        throw new HttpsError('permission-denied', 'Team deletion was interrupted.');
      }
      const codeRef = db.doc(`codes/${team.data().code}`), code = await tx.get(codeRef);
      if (code.exists && code.data().teamId === teamId) tx.delete(codeRef);
      tx.delete(teamRef.collection('members').doc(ownerId));
      tx.delete(db.doc(`users/${ownerId}/teams/${teamId}`));
      tx.delete(teamRef);
    });
  } catch (error) {
    try {
      await db.runTransaction(async tx => {
        const team = await tx.get(teamRef);
        if (team.exists && team.data().deletionLease?.token === lease) {
          tx.update(teamRef, { deletionLease: FieldValue.delete() });
        }
      });
    } catch (releaseError) { console.error('Could not release the team deletion lease:', releaseError); }
    throw error;
  }
  return { deleted: true };
});
