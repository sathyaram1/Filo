// Verifica #3577, giro 1, rilievo 1: ogni comando che tocca la chiave dell'app Android, o gira coi segreti della
// pubblicazione, è fra quelli che senza il sì dell'owner non cambiano (filo-security, functions/src/l5/gates.js).
import { test, expect } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';

const ROOT = resolve(process.cwd());
const CANCELLO = join(process.env.FILO_SECURITY_DIR || join(homedir(), 'filo-security'), 'functions', 'src', 'l5', 'gates.js');
// Senza il clone del server valgono le due regole che coprono i comandi di rilascio, copiate da lì il 23/12/2026.
const protetti = existsSync(CANCELLO)
  ? createRequire(import.meta.url)(CANCELLO).PROTECTED_PATTERNS
  : [/(^|\/)scripts\/release-[^/]+\.m?js$/, /(^|\/)scripts\/lib\//, /(^|\/)scripts\/build-alarm\.mjs$/];

test('r1 i comandi che vedono la chiave o i segreti non cambiano senza il sì dell\'owner', () => {
  const wf = readFileSync(join(ROOT, '.github/workflows/android.yml'), 'utf8');
  const lavori = wf.split(/^jobs:$/m)[1].split(/^ {2}(?=[a-z_-]+:$)/m).filter((l) => /\$\{\{[^}]*secrets\./.test(l));
  const comandi = new Set(lavori.flatMap((l) => [...l.matchAll(/node (scripts\/[\w./-]+\.mjs)/g)].map((m) => m[1])));
  expect(comandi.size, 'la lettura del workflow trova i comandi').toBeGreaterThan(0);
  // Il comando con cui l'owner crea la chiave gira sul suo PC, col suo accesso a GitHub.
  comandi.add(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).scripts['android:chiave'].match(/scripts\/\S+/)[0]);
  expect([...comandi].filter((f) => !protetti.some((re) => re.test(f)))).toEqual([]);
});
