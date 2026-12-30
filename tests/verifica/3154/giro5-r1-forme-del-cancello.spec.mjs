// Verifica #3154, giro 5: le forme di segreto che il controllo del server ferma prima della fusione e il salvataggio lascia
// partire. Senza Electron. I valori nascono a caso.

import '../../helpers/senzaSessione.mjs';
import { test, expect } from '@playwright/test';
import { randomBytes } from 'node:crypto';
import { appendFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git, mettiControlli, remoto, runHookRaw, scene, stdinEdit, togliScene } from '../../helpers/scenaHook.mjs';

const RAMO = 'worker/prova';
const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const aCaso = (n, a = ALFABETO) => [...randomBytes(n)].map((b) => a[b % a.length]).join('');
test.afterAll(togliScene);

const FORME = {
  'chiave temporanea di Amazon': () => ['ASIA' + aCaso(16, 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'), (v) => `const k = '${v}';\n`],
  'codice dopo Bearer': () => [aCaso(40), (v) => `const h = { Authorization: 'Bearer ${v}' };\n`],
  'valore casuale assegnato ad apiKey': () => [aCaso(40), (v) => `const apiKey = '${v}';\n`],
  'valore casuale in un file d\'ambiente': () => [aCaso(40), (v) => `API_KEY=${v}\n`],
};

for (const [nome, fa] of Object.entries(FORME)) {
  test(`r1 ${nome}: il file non parte finché il valore c'è`, () => {
    const s = scene();
    git(s.work, ['checkout', '-q', '-b', RAMO]);
    mettiControlli(s.work);
    appendFileSync(join(s.work, '.git', 'info', 'exclude'), '\n/.claude/\n');
    writeFileSync(join(s.work, '.claude', 'routine-beat-hook.stamp'), '');
    const [valore, riga] = fa();
    const f = join(s.work, 'x.txt');
    writeFileSync(f, riga(valore));
    const r = runHookRaw(s.work, stdinEdit(f));
    const storia = remoto(s.work, RAMO) ? git(s.origin, ['log', '-p', '--text', '--format=%B', RAMO]) : '';
    expect(storia.includes(valore), 'il valore è arrivato sul repo pubblico').toBe(false);
    expect(r.stdout).toContain('x.txt');
    writeFileSync(f, 'tolto\n');
    runHookRaw(s.work, stdinEdit(f));
    expect(git(s.origin, ['show', `${RAMO}:x.txt`])).toBe('tolto');
  });
}
