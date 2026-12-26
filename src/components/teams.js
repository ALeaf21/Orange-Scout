export async function deleteTeam(db, teamId, ownerId, api) {
  const teamRef = api.doc(db, 'teams', teamId);
  await api.runTransaction(db, async tx => {
    const snapshot = await tx.get(teamRef);
    if (!snapshot.exists()) throw new Error('This team no longer exists.');
    const team = snapshot.data();
    if (team.owner !== ownerId) throw new Error('Only the team owner can delete it.');
    if (typeof team.code !== 'string' || !/^[a-zA-Z0-9_-]{1,128}$/.test(team.code)) {
      throw new Error('The team has an invalid join code. Contact an administrator.');
    }
    if (!team.deleting) tx.update(teamRef, { deleting: true });
  });

  for (const name of ['entries', 'forms']) {
    while (true) {
      const page = await api.getDocsFromServer(api.query(api.collection(db, 'teams', teamId, name), api.limit(10)));
      if (page.empty) break;
      const batch = api.writeBatch(db);
      for (const document of page.docs) batch.delete(document.ref);
      await batch.commit();
    }
  }

  while (true) {
    const page = await api.getDocsFromServer(api.query(api.collection(db, 'teams', teamId, 'members'), api.limit(10)));
    const members = page.docs.filter(member => member.id !== ownerId);
    if (!members.length) break;
    const batch = api.writeBatch(db);
    for (const member of members) {
      batch.delete(api.doc(db, 'users', member.id, 'teams', teamId));
      batch.delete(member.ref);
    }
    await batch.commit();
  }

  await api.runTransaction(db, async tx => {
    const snapshot = await tx.get(teamRef);
    if (!snapshot.exists() || snapshot.data().owner !== ownerId || snapshot.data().deleting !== true) {
      throw new Error('Team deletion was interrupted.');
    }
    const codeRef = api.doc(db, 'codes', snapshot.data().code);
    const code = await tx.get(codeRef);
    if (code.exists() && code.data().teamId === teamId) tx.delete(codeRef);
    tx.delete(api.doc(db, 'teams', teamId, 'members', ownerId));
    tx.delete(api.doc(db, 'users', ownerId, 'teams', teamId));
    tx.set(teamRef, { deleted: true });
  });
}
