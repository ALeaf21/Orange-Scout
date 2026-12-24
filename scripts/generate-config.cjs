const fs = require('node:fs');

const fields = {
  apiKey: 'FIREBASE_API_KEY',
  authDomain: 'FIREBASE_AUTH_DOMAIN',
  projectId: 'FIREBASE_PROJECT_ID',
  storageBucket: 'FIREBASE_STORAGE_BUCKET',
  messagingSenderId: 'FIREBASE_MESSAGING_SENDER_ID',
  appId: 'FIREBASE_APP_ID',
};
const required = [...Object.values(fields), 'GOOGLE_CLIENT_ID'];
const missing = required.filter(name => !process.env[name]);
if (missing.length) {
  console.error(`Missing configuration: ${missing.join(', ')}`);
  process.exit(1);
}
if (!process.argv[2]) {
  console.error('Usage: node scripts/generate-config.cjs <output path>');
  process.exit(1);
}

const firebaseConfig = Object.fromEntries(
  Object.entries(fields).map(([field, name]) => [field, process.env[name]])
);
if (process.env.FIREBASE_MEASUREMENT_ID) {
  firebaseConfig.measurementId = process.env.FIREBASE_MEASUREMENT_ID;
}
const output = `export const firebaseConfig = ${JSON.stringify(firebaseConfig, null, 2)};\n`
  + `export const googleClientId = ${JSON.stringify(process.env.GOOGLE_CLIENT_ID)};\n`;
fs.writeFileSync(process.argv[2], output);
