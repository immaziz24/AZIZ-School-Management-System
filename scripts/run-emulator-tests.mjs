// Starts the Firebase emulators and runs every emulator test inside them. Changes nothing in your real project.
// Run:  node scripts\run-emulator-tests.mjs     (takes several minutes; needs Java, which you already used for the earlier emulator run)
import { spawnSync } from 'node:child_process';
const cmd = 'firebase emulators:exec --only firestore,storage --project demo-aziz "node scripts/emu-runner.mjs"';
const r = spawnSync(cmd, { stdio: 'inherit', shell: true });
process.exit(r.status || 0);
