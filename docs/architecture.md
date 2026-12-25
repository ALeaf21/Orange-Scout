# High-level architecture

Orange-Scout uses a static browser frontend and a Firebase Cloud Function.
GitHub Actions copies the frontend files, generates the public `config.js`,
and publishes them to GitHub Pages.

```text
Browser / installed web app
  |-- HTML, CSS, app.js, src/components and src/forms
  |-- Service worker: caches application files for offline use
  |-- localStorage: entries, preferences, cached team information
  |-- Firebase Authentication: sign-in and identity
  |-- Cloud Firestore: teams, members, forms, entries, and user team indexes
  `-- Callable Cloud Function: owner-authorized team deletion
```

`app.js` connects navigation and user interactions to Firebase and local
storage. `src/forms` contains the standard form and supported field definitions;
`src/components` contains data and chart helpers. `sw.js` caches the static
application and Firebase SDK for offline use. The browser must load the app,
sign in, and open the relevant team online before relying on offline scouting.

Firestore security rules authorize access by user identity and team membership.
Owners and managers can view team entries and manage members; members can
submit and read their own entries. Entries are saved locally first and are sent
to Firestore only when a scout submits them. Each submitted record includes the
form, values, scout identity, and event ID used by analysis.

Each team document holds up to ten named events and one active event ID.
Scouts save the active event most recently loaded on their device. Submission
uses a Firestore transaction to preserve any manager reassignment; if that
event has been removed, the entry is submitted unassigned. Older entries without
an event remain unassigned. Managers can assign unassigned entries in Analysis.
Event deletion first marks the event as deleting, then deletes its submitted
entries using transactions that recheck each entry's event; interrupted deletion
can be resumed. Offline copies cannot be erased remotely.

User team indexes are stored under `users/{uid}/teams`; team documents and
their members, forms, and entries are under `teams/{teamId}`. Join codes map
to teams under `codes`. A JSON backup covers local entries only and is not a
server backup.

The `deleteTeam` callable function verifies the authenticated user is the
team owner, marks the team as deleting to block further writes, and removes
member indexes, team subcollections, the join code, and the team document.
If cleanup is interrupted, the owner can retry; other users cannot modify the
team while cleanup is pending. A time-limited lease prevents simultaneous
deletions; a forced termination may delay a retry until the lease expires.
Local device copies remain outside its reach.
Stale indexes belonging to previously removed members are cleaned when those
members next load their team list online.

See the [README](../README.md) for deployment instructions and known security
limitations. Identity Platform's sign-in blocking function runs after
credentials are verified, so it does not count incorrect passwords.
