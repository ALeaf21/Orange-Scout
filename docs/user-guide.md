# Orange-Scout user guide

## Sign in

Use Google, or enter an email and password. To create an account, enter a
display name as well and select **Create account**. You can use a username
instead of an email, but username-only accounts cannot receive password-reset
emails. For an email account, choose **Forgot password** and enter its email.

## Set up for an event

While online, create a team or join one using its six-character code. Open each
team at least once while connected. Install the site from your browser's
**Add to Home Screen** or install option, and keep the same browser and device
when scouting offline.

The team owner or a manager can use **People** to manage members and roles.

## Delete a team

Only the team owner sees **Delete team** next to their team on the home page.
While online, select it and type the exact team name to confirm. This
permanently deletes the shared team, members, submitted entries, forms, events,
and join code for everyone. Members lose access; a manager cannot delete the
team. The administrator must first publish the Firestore rules described in
the README. No Cloud Function or Blaze plan is required.

Offline entries and cached copies on devices cannot be remotely erased. Save
any needed backups before deletion; those entries cannot be submitted to the
deleted team. If deletion is interrupted, the owner can choose **Resume
deletion** on the home page. The team is unavailable during cleanup. A minimal
deleted marker remains to prevent the team ID from being reused. Subcollections
added outside the app require an administrator to remove them separately.

## Events

Owners and managers have an **Events** tab. Enter a name and choose **Create
and start scouting** to create an event and make it active for the whole team.
There can be at most 10 events per team. Use **Start scouting** on another event
to switch the team's active event. Scouts see the event name but cannot change
it. If no event is active, new entries are unassigned.

Open the team online to refresh the active event before scouting. An offline
device uses its last loaded event. After an app update, reload online on each
scouting device; older app versions cannot tag new entries with an event. If
that event is deleted before its unsent
entries are submitted, the entries are submitted as **Unassigned** instead.
Managers can select and assign unassigned submitted entries in Analysis.

Deleting an event permanently deletes its submitted Firestore entries, not
unassigned entries or entries from other events. The confirmation warns about
this. Copies and unsent entries on other devices cannot be remotely erased. If
deletion is interrupted, an owner or manager can select **Resume deletion**;
the event cannot be used while deletion is in progress. Existing entries from
before events were introduced remain unassigned until a manager assigns them.

## Scout and submit entries

1. Open a team and choose **Scouting**. If a custom form is available, choose
   the default or your custom form.
2. Enter the qualification match and robot team numbers, and complete fields
   marked `*`. Save the entry.
3. Saved entries remain on this device until submitted. Under **Entries**, you
   can find an entry by typing the beginning of its team number and open it to
   edit it. Editing a submitted entry makes it unsubmitted again.
4. Connect to the internet and select **Submit** in Entries. Wait for
   submission to finish; managers can analyze submitted entries.

Do not clear browser data before submitting or backing up entries. Offline
storage is specific to the browser, device, account, and team.

## Forms

Managers edit the team default form and choose whether members can use custom
forms. When enabled, each member may edit their own custom form. A form can
contain required questions, choices, numbers, photos, and layout blocks.
Managers can access saved custom forms and every submitted entry includes the
form used, so members do not need a separate sharing step.

## Analysis

Managers see submitted entries in **Analysis**. Filter team numbers by prefix,
optionally using comma-separated prefixes; filter columns by question name.
The table lists scouts who submitted each team's entries. Sort by clicking a
column heading and export the displayed table as CSV.

Use the event checkboxes to view one event, several events, or unassigned
entries. Under **Assign unassigned entries**, select individual entries or
select all, choose an event, and assign them. This changes their event for the
team. A scout's local copy may still show its previous event name; editing and
resubmitting it preserves the manager's server-side assignment.

When custom forms are enabled, default and custom submissions appear in
separate tabs. Older entries whose form type cannot be determined appear under
**Older / unclassified**. When custom forms are disabled, all submissions appear
without tabs. The default charts show average auto fuel by team and match and
the red/blue alliance distribution, when those fields have data.

## Account, backup, and restore

**Account** contains theme name, font, text size, sound and accent settings,
profile name, linked Google sign-in, and password options. Expand **Change
password** to show the password field.

Select **Download backup** to save this device's entries as JSON. To restore,
sign in to the intended account and select that file under **Restore backup**.
Existing local entries with the same IDs are kept; missing entries are added
as unsubmitted, even if the backup said they had been submitted. Re-submit
them when online. Backups do not restore team membership, account settings,
or data that was only on another device. Avoid sharing backups because they may
contain scouting notes and photos.
