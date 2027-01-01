// #4308, giro 1 — un'app con identità dello Store (Blocco note, Paint, Foto di Windows 11) si riapre senza il documento che
// l'elenco e la riga nominano. Windows non c'è: si guarda con quali argomenti parte il programma.
import { test, expect } from '../../fixtures/electron.mjs';

test('r4 Paint con una foto aperta riparte con quella foto', async ({ app }) => {
  const lanci = await app.evaluate(async ({ shell }) => {
    const rq = process.mainModule.require;
    const cp = rq('node:child_process');
    const file = rq('node:path').join(process.cwd(), 'src/main/services/riavvioPc/sistema.js');
    const visti = [];
    const veri = [cp.spawn, shell.openPath, shell.openExternal];
    cp.spawn = (f, args) => { visti.push([f, ...args].join(' ')); const e = new (rq('node:events'))(); e.unref = () => {}; setImmediate(() => e.emit('spawn')); return e; };
    shell.openPath = async (p) => { visti.push(p); return ''; };
    delete rq('node:module')._cache[file];
    try {
      await rq(file).riapri({
        chiave: 'paint', nome: 'Paint', exe: 'C:\\Program Files\\WindowsApps\\Microsoft.Paint\\mspaint.exe',
        app: 'Microsoft.Paint_8wekyb3d8bbwe!App', documenti: ['C:\\Foto\\nonna.png'],
      });
    } finally { [cp.spawn, shell.openPath, shell.openExternal] = veri; }
    return visti;
  });
  expect(lanci.join('\n')).toContain('C:\\Foto\\nonna.png');
});
