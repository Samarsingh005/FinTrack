#!/usr/bin/env node
// Creates the salted hash that lets the app check your secret on the device.
//
//   npm run access:setup
//
// You type the secret here; it is never written to disk or sent anywhere. Only a random salt and a
// slow one-way hash are printed, and those go into .env.local (or GitHub Actions secrets).
import { webcrypto } from 'node:crypto';
import readline from 'node:readline';

const ITERATIONS = 310000;
const MIN = 8;

function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  return new Promise((resolve) => {
    // Hide what is typed.
    rl._writeToOutput = (text) => {
      if (text.includes(question)) rl.output.write(text);
      else rl.output.write('');
    };
    rl.question(question, (answer) => {
      rl.output.write('\n');
      rl.close();
      resolve(answer);
    });
  });
}

const b64 = (bytes) => Buffer.from(bytes).toString('base64');

async function main() {
  const secret = (process.env.ACCESS_SECRET ?? (await ask('Choose your secret (at least 8 characters, a long phrase is best): '))).trim();
  if (secret.length < MIN) {
    console.error(`\nToo short. Use at least ${MIN} characters.`);
    process.exit(1);
  }
  if (!process.env.ACCESS_SECRET) {
    const again = (await ask('Type it again to confirm: ')).trim();
    if (again !== secret) {
      console.error('\nThose did not match. Nothing was created.');
      process.exit(1);
    }
  }

  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const key = await webcrypto.subtle.importKey('raw', new TextEncoder().encode(secret), 'PBKDF2', false, ['deriveBits']);
  const bits = await webcrypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONS }, key, 256);

  console.log('\nAdd these three lines to .env.local (and as GitHub secrets with the same names):\n');
  console.log(`VITE_ACCESS_SALT=${b64(salt)}`);
  console.log(`VITE_ACCESS_HASH=${b64(new Uint8Array(bits))}`);
  console.log(`VITE_ACCESS_ITER=${ITERATIONS}`);
  console.log('\nAlso use this same secret as the password of your Supabase user (see README, step 2).');
}

main();
