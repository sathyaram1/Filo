// #3496, giro 5: un file col nome di un documento Word ma che dentro è un'altra cosa.

import { readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { test, expect, aspettaFinestra } from '../../fixtures/electron.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { archivio } from '../../helpers/archivi.mjs';
import { pdf } from '../../helpers/documentiFinti.mjs';

async function scaricaEApri(shell, openTab, nome, dati) {
  const srv = createServer((q, r) => {
    r.writeHead(200, { 'Content-Type': 'application/octet-stream', 'Content-Disposition': `attachment; filename="${nome}"` });
    r.end(dati);
  });
  await new Promise((ok) => srv.listen(0, '127.0.0.1', ok));
  try {
    await shell.evaluate((u) => window.filoShell.tabs.open(u), `http://127.0.0.1:${srv.address().port}/${nome}`);
    await expect.poll(async () => ((await shell.evaluate(() => window.filoShell.downloads.list())).items[0] || {}).state, { timeout: 15_000 }).toBe('completed');
  } finally { srv.close(); }
  const dl = await openTab('filo://downloads/downloads.html');
  await dl.getByText(nome).first().click();
}

test('r1 un PDF scaricato come «fattura.docx» si apre come PDF', async ({ app, shell, openTab }) => {
  await scaricaEApri(shell, openTab, 'fattura.docx', pdf([['Fattura di marzo']]));
  await aspettaFinestra(app, (w) => /^file:.*fattura.*\.pdf/.test(w.url()), 'il PDF col nome di un Word non si è aperto come PDF');
});

test('r1 uno zip scaricato come «dati.docx» si apre come archivio', async ({ app, shell, openTab }) => {
  const zip = readFileSync(await archivio(join(cartellaTemporanea('filo-v5-'), 'a.zip'), { 'uno.txt': '1', 'due.txt': '2' }));
  await scaricaEApri(shell, openTab, 'dati.docx', zip);
  await aspettaFinestra(app, (w) => w.url().startsWith('filo://contenuto/'), 'lo zip col nome di un Word non si è aperto come archivio');
});

test('r1 «Apri con» su un PDF chiamato «fattura.docx» lo apre come PDF', async ({ app }) => {
  const file = join(cartellaTemporanea('filo-v5-'), 'fattura.docx');
  writeFileSync(file, pdf([['Fattura di marzo']]));
  await app.evaluate(({ app: a }, p) => { a.emit('second-instance', {}, ['electron', '.', p], process.cwd()); }, file);
  await aspettaFinestra(app, (w) => /^file:.*fattura.*\.pdf/.test(w.url()), 'il PDF col nome di un Word non si è aperto come PDF');
});
