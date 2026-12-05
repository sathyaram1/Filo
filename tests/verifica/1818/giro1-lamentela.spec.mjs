// #1818 giro 1 — la lamentela di #1427 coi passi dell'utente: archive.org e huggingface.co scritti fra i siti fidati per
// i programmi vengono rifiutati col perché, e un elenco salvato prima del fix non fa aprire senza domanda il file altrui.

import { test, expect } from '../../fixtures/electron.mjs';

test('archive.org e huggingface.co fra i fidati: rifiutati in Sicurezza, il programma di un estraneo chiede', async ({ app, openTab }) => {
  const sec = await openTab('filo://security/');
  await sec.locator('#sec-dl-trusted').fill('archive.org\nhuggingface.co\nmozilla.org');
  await sec.locator('#sec-dl-trusted').press('Tab');
  await expect.poll(() => sec.evaluate(() => window.SN_STORAGE.getSettings().then((x) => x.security.downloads.trustedSites)),
    { timeout: 10000 }).toEqual(['mozilla.org']);
  await expect(sec.locator('#sec-dl-trusted-error')).toContainText('archive.org');
  await expect(sec.locator('#sec-dl-trusted-error')).toContainText('huggingface.co');

  const esito = await app.evaluate(async () => {
    const rq = process.mainModule.require;
    const path = rq('node:path');
    const fs = rq('node:fs');
    const DL = rq(path.join(process.cwd(), 'src/main/services/downloads.js'));
    const { shell } = rq('electron');
    const aperti = [];
    shell.openPath = (p) => { aperti.push(p); return Promise.resolve(''); };
    // Un elenco salvato prima del fix, quando archive.org e huggingface.co entravano.
    DL.configureFromSettings({ security: { downloads: { confirmExecutables: true, trustedSites: ['archive.org', 'huggingface.co', 'mozilla.org'] } } });
    const voce = (id, url, site) => {
      fs.mkdirSync(DL.downloadsDir(), { recursive: true });
      const file = path.join(DL.downloadsDir(), `${id}.exe`);
      fs.writeFileSync(file, 'MZ');
      DL._records.set(id, {
        id, filename: `${id}.exe`, url, exe: true, state: 'completed', savePath: file, site,
        siteUncertain: false, servedBy: '', startedAt: new Date().toISOString(), endedAt: new Date().toISOString(),
      });
    };
    voce('ia', 'https://archive.org/download/voce-altrui/setup.exe', 'archive.org');
    voce('iaserver', 'https://ia800.us.archive.org/1/items/voce-altrui/setup.exe', 'ia800.us.archive.org');
    voce('hf', 'https://huggingface.co/estraneo/repo/resolve/main/x.exe', 'huggingface.co');
    voce('hfcdn', 'https://cdn-lfs.huggingface.co/repos/ab/cd/x.exe', 'cdn-lfs.huggingface.co');
    voce('moz', 'https://download.mozilla.org/firefox.exe', 'download.mozilla.org');
    const t0 = Date.now();
    const r = {};
    for (const id of ['ia', 'iaserver', 'hf', 'hfcdn', 'moz']) r[id] = await DL.openFile(id);
    return { r, aperti: aperti.map((p) => path.basename(p)), ms: Date.now() - t0 };
  });
  for (const id of ['ia', 'iaserver', 'hf', 'hfcdn']) expect(esito.r[id].needsConfirm, id).toBe(true);
  expect(esito.r.moz.ok).toBe(true);
  expect(esito.aperti).toEqual(['moz.exe']);
  expect(esito.ms).toBeLessThan(2000);
});
