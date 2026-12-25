export function usableEvents(team) {
  return Object.entries(team.events || {}).filter(([, event]) => event.state === 'ready');
}

export function eventForSubmission(team, eventId) {
  return eventId && team.events?.[eventId]?.state === 'ready' ? eventId : null;
}

export function eventName(team, eventId) {
  if (!eventId) return 'Unassigned';
  return team.events?.[eventId]?.name || 'Deleted event';
}

export function addEvent(events, eventId, name) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.length > 60) throw new Error('Enter an event name of up to 60 characters.');
  if (Object.keys(events).length >= 10) throw new Error('A team can have at most 10 events.');
  if (Object.hasOwn(events, eventId)) throw new Error('Event ID already exists. Try again.');
  if (Object.values(events).some(event => event.name.toLowerCase() === trimmed.toLowerCase())) {
    throw new Error('An event already has that name.');
  }
  return { ...events, [eventId]: { name: trimmed, state: 'ready' } };
}

export async function deleteEvent(db, teamId, eventId, api) {
  const teamRef = api.doc(db, 'teams', teamId);
  await api.runTransaction(db, async tx => {
    const snap = await tx.get(teamRef);
    if (!snap.exists() || !snap.data().events?.[eventId]) throw new Error('This event no longer exists.');
    const team = snap.data(), next = { ...team.events, [eventId]: { ...team.events[eventId], state: 'deleting' } };
    tx.update(teamRef, { events: next, activeEventId: team.activeEventId === eventId ? null : team.activeEventId ?? null });
  });
  while (true) {
    const page = await api.getDocsFromServer(api.query(api.collection(db, 'teams', teamId, 'entries'), api.where('eventId', '==', eventId), api.limit(50)));
    if (page.empty) break;
    for (const entry of page.docs) {
      await api.runTransaction(db, async tx => {
        const current = await tx.get(entry.ref);
        if (current.exists() && current.data().eventId === eventId) tx.delete(entry.ref);
      });
    }
  }
  await api.runTransaction(db, async tx => {
    const snap = await tx.get(teamRef);
    if (!snap.exists()) throw new Error('This team no longer exists.');
    const team = snap.data(), next = { ...team.events };
    if (!next[eventId]) return;
    if (next[eventId].state !== 'deleting') throw new Error('Event deletion was interrupted.');
    delete next[eventId];
    tx.update(teamRef, { events: next, activeEventId: team.activeEventId === eventId ? null : team.activeEventId ?? null });
  });
}
