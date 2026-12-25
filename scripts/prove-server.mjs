// prove-server.mjs — le prove del server di un lavoro server, da sole: lo stesso passo di finish:check, col registro che
// la critica porta al server (#3970). Uscita 1 con rossi del ramo. Regole: tests/unit/proveDelServer.test.mjs.
// Uso: node scripts/prove-server.mjs

import { gitIn } from './lib/git-main.mjs';
import { provaDelServer } from './lib/prove-del-server.mjs';
import { absolutizeOutput, repoDelLavoro } from './lib/tools-pin.mjs';

const root = repoDelLavoro();
absolutizeOutput(root);
const e = provaDelServer({ root, app: gitIn(root)(['rev-parse', 'HEAD']).out, dire: (t) => console.log(`▸ ${t}`) });
if (!e) console.log('Questo lavoro non ha una parte nel server: niente da correre.');
else (e.rosso ? console.error : console.log)(e.testo);
process.exit(e && e.rosso ? 1 : 0);
