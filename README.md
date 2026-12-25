# Orange-Scout

Orange-Scout is an installable, offline-capable scouting app for robotics teams.
Scouts record match observations on their own devices and submit them to their
team when connected. Managers can customize forms and analyze submitted data.

- [User guide](docs/user-guide.md)
- [High-level architecture](docs/architecture.md)

## What is implemented

- Google and email/password sign-in, with optional username-only accounts.
- Create or join teams with a code; owners and managers can manage members.
- Owners can delete their teams and shared data from the home page.
- Up to 10 named events per team, with manager-controlled active event and
  event filtering and assignment in Analysis.
- A team default scouting form and optional personal custom forms.
- Local entry storage, offline scouting after initial setup, and manual submission.
- Required fields, photos, timers, counters, ratings, and other form controls.
- Team-number prefix filtering, analysis tables, scout names, charts, and CSV export.
- Device backup and restore, themes, fonts, text sizes, colors, and rewards.
- GitHub Pages deployment using Firebase Authentication, Cloud Firestore, and
  a Firebase Cloud Function for owner-only team deletion.

## Run locally

1. Install a recent version of Python 3 and a browser. Node.js is needed only
   for the configuration generator and tests.
2. Create a Firebase project and register a web app. Enable Google and
   email/password in Firebase Authentication and create a Firestore database.
   Review and publish [firestore.rules](firestore.rules).
3. Add `localhost` to Firebase Authentication's authorized domains and add
   `http://localhost:8000` as an authorized JavaScript origin for the Google
   OAuth web client. Use the same host and port in your browser.
4. Create `config.js` in the project root using your Firebase web app
   configuration and Google OAuth web client ID:

   ```js
   export const firebaseConfig = {
     apiKey: 'YOUR_FIREBASE_API_KEY',
     authDomain: 'YOUR_AUTH_DOMAIN',
     projectId: 'YOUR_PROJECT_ID',
     storageBucket: 'YOUR_STORAGE_BUCKET',
     messagingSenderId: 'YOUR_SENDER_ID',
     appId: 'YOUR_APP_ID'
   };
   export const googleClientId = 'YOUR_GOOGLE_WEB_CLIENT_ID';
   ```

5. In a terminal opened in the project directory, start an HTTP server:

   ```powershell
   # Windows
   py -m http.server 8000 --bind 127.0.0.1
   ```

   ```sh
   # macOS or Linux
   python3 -m http.server 8000 --bind 127.0.0.1
   ```

   Open `http://localhost:8000`. Stop the server with Ctrl+C. A network
   connection is needed for the initial load, authentication, and setup.
   Opening `index.html` directly does not provide the required web origin.

`config.js` is ignored by Git. Alternatively, set the environment variables
listed below and run `node scripts/generate-config.cjs config.js`.
For tests, install Node.js 22 or newer and run `npm ci`, then `npm test`.
To test Firestore rules and event deletion, also install Java 21 or newer and
run `npm run test:rules`. To test team deletion, first run `npm ci` in the
`functions` directory, then run `npm run test:teams` from the project root.
These commands use local emulators and a demo project, not your Firebase project.

## GitHub Pages deployment

In repository settings, add these Actions repository secrets from the Firebase
web configuration:

| Secret | Configuration field |
| --- | --- |
| `FIREBASE_API_KEY` | `apiKey` |
| `FIREBASE_AUTH_DOMAIN` | `authDomain` |
| `FIREBASE_PROJECT_ID` | `projectId` |
| `FIREBASE_STORAGE_BUCKET` | `storageBucket` |
| `FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
| `FIREBASE_APP_ID` | `appId` |
| `FIREBASE_MEASUREMENT_ID` | `measurementId` (optional) |
| `GOOGLE_CLIENT_ID` | Google OAuth web client ID |

Select **GitHub Actions** as the Pages deployment source. Add the Pages host
to Firebase Authentication's authorized domains and its origin to the Google
OAuth client. Push to `main` or run the deploy workflow manually. Deploying
the site does not publish Firestore rules or Cloud Functions.

**Deploy the updated Firestore rules before publishing the app changes.** The
event and deletion features require them. Publish the contents of
`firestore.rules` in Firebase Console, or use
`npx firebase deploy --only firestore:rules --project YOUR_PROJECT_ID`.
Review the rules and confirm the project ID before deploying.

Team deletion also requires deploying the callable Cloud Function separately.
Firebase Cloud Functions deployment requires the Blaze billing plan and may
incur charges. Install Node.js 22, run `npm ci` in the project root and in
`functions`, and sign in using `npx firebase login`. From the project root run
`npx firebase deploy --only functions:deleteTeam --project YOUR_PROJECT_ID`.
Deploy the rules first, then the function, and finally the Pages app. Without
the function, the Delete team action will report an error.

After deploying the app, have every scout reload it online; older versions
cannot attach new entries to events.

## Security

Firebase web configuration, including its API key, and the Google OAuth client
ID are public client configuration: the browser must receive them. GitHub
Secrets keep them out of the source tree, but the deployed `config.js` is
public. Never put private keys, OAuth client secrets, or service account
credentials there. Restrict the Firebase API key to the necessary APIs and HTTP
referrers, and restrict OAuth JavaScript origins. Neither restriction replaces
authorization rules.

Treat genuinely secret credentials previously committed publicly as exposed:
rotate or revoke them, review their usage, Git history, and published sites.
Deleting a file in a later commit does not erase its history.

Firebase applies its own abuse protections. This app does **not** currently
enforce CAPTCHA or a configurable 10-attempt, 30-minute account lockout.
Those protections cannot be securely added solely in browser code.
For email/password bot protection, an administrator can evaluate
[Identity Platform's reCAPTCHA integration](https://cloud.google.com/identity-platform/docs/recaptcha-enterprise):
upgrade the Firebase project if appropriate, authorize the web domains, start
in audit mode, and review traffic before enabling enforcement. The upgrade
and reCAPTCHA usage may affect pricing. No CAPTCHA enforcement is enabled by
this repository or its deployment workflow.

## Roadmap / not yet implemented

- Server-enforced three-team limit per user.
- CAPTCHA and a server-enforced sign-in lockout policy, subject to Firebase
  configuration and an authentication design that cannot be bypassed.
