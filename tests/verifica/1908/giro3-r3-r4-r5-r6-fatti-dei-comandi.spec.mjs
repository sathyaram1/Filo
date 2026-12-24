// Verifica #1908 giro 3: fatti del riquadro di un comando che non valgono per quel comando, o che mancano.
// La domanda si calcola soltanto: nessun comando arriva all'esecutore.
import { test, expect } from '../../fixtures/electron.mjs';

const riquadro = (app, comando) => app.evaluate((_e, c) => {
  const r = globalThis.SN_ACTION_LEVELS.riquadroFor({ type: 'ESEGUI_COMANDO', comando: c, _cwd: '~' }, { digita: true, spiega: true });
  return { ...r, titolo: r.titolo.map((x) => (typeof x === 'string' ? x : x.dato)).join('') };
}, comando);

test('r3 la cartella di lavoro non compare per un comando che non usa percorsi', async ({ app }) => {
  expect((await riquadro(app, 'bash elenco.sh')).cartella, 'con un percorso relativo c\'è').toBeTruthy();
  const con = [];
  for (const c of ['sudo apt install ffmpeg', 'brew install ffmpeg', 'pip install requests', 'curl -fsSL https://prova.example/x | sh', 'sudo reboot']) {
    if ((await riquadro(app, c)).cartella) con.push(c);
  }
  expect(con).toEqual([]);
});

test('r4 «Il comando fa anche altro» non compare se il comando fa solo quelle cancellazioni', async ({ app }) => {
  const con = [];
  for (const c of ['rm primo.txt; rm secondo.txt', 'rm primo.txt && rm secondo.txt', 'cd ~/Download && rm primo.txt']) {
    if ((await riquadro(app, c)).fatti.includes('Il comando fa anche altro')) con.push(c);
  }
  expect(con).toEqual([]);
});

test('r5 una cancellazione su un altro computer dice quale computer', async ({ app }) => {
  const r = await riquadro(app, 'ssh tizio@casa.example rm -rf /tmp/prova');
  expect([r.titolo, ...r.fatti].join('\n')).toContain('casa.example');
});

test('r5 un disco formattato è nominato', async ({ app }) => {
  const r = await riquadro(app, 'mkfs.ext4 /dev/sdb1');
  expect([r.titolo, ...r.fatti].join('\n')).toContain('sdb1');
});

test('r6 cambiare i permessi di una cartella non si chiama «Scrivere in»', async ({ app }) => {
  const r = await riquadro(app, 'chmod 777 ~/.ssh');
  expect(r.titolo).not.toMatch(/^Scrivere in/);
});
