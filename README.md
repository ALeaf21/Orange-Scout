# Orange-Scout

## Security after an exposure

Treat credentials previously committed to a public repository as exposed, even
after removing the file. Rotate or revoke any genuinely secret credentials
immediately, check their usage, and review Git history and published deployments.
Deleting a file in a new commit does not remove it from history.

Firebase's web configuration (including its API key) and the Google OAuth
client ID are **public client configuration**, not server credentials. This
app must deliver them to every browser. GitHub Secrets keep these values out of
the source tree, but the generated `config.js` is publicly accessible on
GitHub Pages. Never put private keys, OAuth client secrets, service account
credentials, or other confidential values in these settings.

Use Firebase Authentication and carefully reviewed Firestore Security Rules to
protect data. Restrict the Firebase API key to the necessary APIs and HTTP
referrers in Google Cloud, and restrict OAuth authorized JavaScript origins to
the intended site. API key restrictions are not a substitute for authorization.

## Setup
1. In the Firebase console, create a project and register a web app.
2. Enable Google and email/password sign-in in Authentication. Add
   `aleaf21.github.io` under Authentication > Settings > Authorized domains.
   Configure a Google OAuth web client with `https://aleaf21.github.io` as an
   authorized JavaScript origin.
3. Create a Firestore database and publish the rules in `firestore.rules` after
   reviewing them for your project.
4. In GitHub repository settings, under Secrets and variables > Actions, add
   these **repository secrets** using the Firebase web app's configuration:

   | Secret | Web configuration field |
   | --- | --- |
   | `FIREBASE_API_KEY` | `apiKey` |
   | `FIREBASE_AUTH_DOMAIN` | `authDomain` |
   | `FIREBASE_PROJECT_ID` | `projectId` |
   | `FIREBASE_STORAGE_BUCKET` | `storageBucket` |
   | `FIREBASE_MESSAGING_SENDER_ID` | `messagingSenderId` |
   | `FIREBASE_APP_ID` | `appId` |
   | `FIREBASE_MEASUREMENT_ID` | `measurementId` (optional) |
   | `GOOGLE_CLIENT_ID` | Google OAuth web client ID |

5. In Settings > Pages, select **GitHub Actions** as the build and deployment
   source. Push to `main` or run the deploy workflow manually. The workflow
   generates the public configuration and deploys the site.

For local development, create an untracked `config.js` exporting
`firebaseConfig` and `googleClientId`, or run `node scripts/generate-config.cjs
config.js` with the same environment variables set locally. Serve the root
directory over HTTP; the file is ignored by Git and must not contain genuine
secrets. An existing local `config.js` can continue to be used.

## Using it
Open the site once online, sign in, and open your team. Then install it
(Add to Home Screen). Scouting works offline; press Submit in Entries when on Wi-Fi.
Unsubmitted entries live only on that device, so don't clear browser data first.
