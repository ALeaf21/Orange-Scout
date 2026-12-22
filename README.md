# Orange-Scout

## Setup (once)
1. At console.firebase.google.com create a project (the free Spark plan is enough).
2. Authentication > Sign-in method: enable Google.
   Authentication > Settings > Authorized domains: add aleaf21.github.io
3. Project settings > Your apps > Web: register an app and copy its values into config.js.
4. Firestore Database: create it, open Rules, paste firestore.rules, Publish.
5. Put all files in the root of the Orange-Scout repo and push.

## Using it
Open the site once online, sign in, and open your team. Then install it
(Add to Home Screen). Scouting works offline; press Submit in Entries when on Wi-Fi.
Unsubmitted entries live only on that device, so don't clear browser data first.
