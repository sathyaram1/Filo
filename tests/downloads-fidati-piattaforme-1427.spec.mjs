// #1427 — la fiducia in un sito che ospita le pagine di chiunque non copre il programma che sta sotto la pagina di un
// utente: «Apri file» chiede, anche dopo un riavvio (la voce ricorda solo l'ultimo indirizzo). Il resto del sito resta fidato.

import { test, expect } from './fixtures/electron.mjs';

test('fidarsi di canva.com non apre senza domanda il programma sotto il progetto di un utente (#1427)', async ({ app }) => {
  const esito = await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const fs = rq('node:fs');
    const DL = rq(path.join(process.cwd(), 'src/main/services/downloads.js'));
    const { shell } = rq('electron');
    const aperti = [];
    shell.openPath = (p) => { aperti.push(p); return Promise.resolve(''); };
    DL.configureFromSettings({ security: { downloads: { confirmExecutables: true, trustedSites: ['canva.com'] } } });
    const voce = (id, url) => {
      fs.mkdirSync(DL.downloadsDir(), { recursive: true });
      const file = path.join(DL.downloadsDir(), `${id}.exe`);
      fs.writeFileSync(file, 'MZ');
      DL._records.set(id, {
        id, filename: `${id}.exe`, url, exe: true, state: 'completed', savePath: file, site: 'canva.com',
        siteUncertain: false, servedBy: '', startedAt: new Date().toISOString(), endedAt: new Date().toISOString(),
      });
    };
    voce('altrui', 'https://www.canva.com/design/DAF123/altrui.exe');
    voce('suo', 'https://www.canva.com/download/windows/suo.exe');
    const t0 = Date.now();
    const altrui = await DL.openFile('altrui');
    const suo = await DL.openFile('suo');
    return { altrui, suo, aperti: aperti.map((p) => path.basename(p)), ms: Date.now() - t0 };
  });
  expect(esito.altrui.needsConfirm).toBe(true);
  expect(esito.altrui.text).toContain('altrui.exe');
  expect(esito.suo.ok).toBe(true);
  expect(esito.aperti).toEqual(['suo.exe']);
  expect(esito.ms).toBeLessThan(2000);
});
