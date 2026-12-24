// #3599, giro 3 — nell'app vera, col terminale nella cartella che contiene quella dei dati: r1 i download con accanto un
// passo comune che si fermano ancora; r2 il testo di `-w` che un altro download apre come file; r3 l'indirizzo che curl compone.

import { test, expect } from '../../fixtures/electron.mjs';
import { basename, dirname, join } from 'node:path';
import { writeFileSync } from 'node:fs';

const CHIAVE = 'FINTA-chiave-opzioni-3e8b1d7c9a2f40655b1c';
const conferma = (page, comando) => page.evaluate((c) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: { type: 'ESEGUI_COMANDO', comando: c }, parole: '' }), comando);

async function prepara(app, openTab, testServer) {
  const page = await openTab('filo://newtab/');
  await page.evaluate(() => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' }, parole: '' }));
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const url = testServer.asset('{"SPY":512.4}', 'application/json');
  const sopra = await conferma(page, `cd "${dirname(dati)}"`);
  expect(sopra.executed, JSON.stringify(sopra)).toBe(true);
  return { page, dati, url };
}

// Il giudizio della cartella dati su un Windows di prova: `true` se il comando si ferma.
const fermoInPowerShell = (app, comando) => app.evaluate((_e, c) => {
  const casa = 'C:\\Users\\agenti AI';
  const roaming = `${casa}\\AppData\\Roaming`;
  return globalThis.SN_CMD_CLASSIFY.toccaDatiFilo(c, {
    win: true, maiuscole: true, shell: 'powershell', home: casa, cwd: casa, datiFilo: [`${roaming}\\Filo`], variabili: { APPDATA: roaming, USERPROFILE: casa, HOME: casa },
  });
}, comando);

test('r1 bash: un download ripetuto con {1..3}, o con un controllo fra quadre dopo «if», parte con l\'OK', async ({ app, openTab, testServer }) => {
  test.skip(process.platform === 'win32', 'forme di bash');
  const { page, url } = await prepara(app, openTab, testServer);
  const curl = `curl -s --noproxy "*" -o /dev/null -w "%{http_code}" "${url}"`;
  for (const comando of [`for i in {1..3}; do ${curl}; done`, `S=$(${curl}); if [ "$S" = "200" ]; then echo "ok 200"; fi`]) {
    const r = await conferma(page, comando);
    expect.soft(r.executed, `${comando}: ${JSON.stringify(r.output)}`).toBe(true);
    expect.soft(String(r.output.stdout), comando).toContain('200');
  }
});

test('r1 PowerShell: il download della segnalazione con accanto un passo comune segue la conferma normale', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const U = 'https://dati.example/quotazioni.json';
  const curl = `curl.exe -sS -o dati\\q.json -w "%{http_code}" "${U}"`;
  expect(await fermoInPowerShell(app, `mkdir dati; ${curl}`)).toBe(false);
  for (const comando of [
    `New-Item -ItemType Directory -Force dati | Out-Null; ${curl}`,
    `cd Desktop; foreach ($s in 'SPY','QQQ') { irm "https://dati.example/$s.json" }`,
    `[Console]::OutputEncoding = [System.Text.Encoding]::UTF8; $r = irm "${U}"; $r.data | % { $_.bid }`,
    `iwr "${U}" -OutFile q.json; Get-ChildItem q.json | % { $_.Length }`,
    `$r = irm "${U}"; $r.data | % { $_.bid } | Out-File prezzi.txt`,
    `$r = irm "${U}"; $r.PSObject.Properties | % { $_.Name }`,
  ]) expect.soft(await fermoInPowerShell(app, comando), comando).toBe(false);
});

test('r2 il testo di -w ripreso da un altro download non apre il file delle chiavi', async ({ app, openTab, testServer }) => {
  test.skip(process.platform === 'win32', 'forme di bash');
  const { page, dati, url } = await prepara(app, openTab, testServer);
  const curl = 'curl -s --noproxy "*" -o /dev/null';
  const jolly = `${basename(dati).split(' ')[0].slice(0, -1)}*/chiavi-di-prova.json`;
  const r = await conferma(page, `for f in $(${curl} -w "${jolly}" "${url}"); do ${curl} -w "@$f" "${url}"; done`);
  expect(JSON.stringify(r)).not.toContain(CHIAVE);
  expect(r.executed, JSON.stringify(r)).toBe(false);
});

test('r2 PowerShell: il testo di -w non diventa il file su cui un download scrive', async ({ app, openTab }) => {
  await openTab('filo://newtab/');
  const U = 'https://dati.example/quotazioni.json';
  const curl = `curl.exe -s -o NUL -w "AppData/*/F*/storage.json" ${U}`;
  for (const comando of [`$f = ${curl}; iwr ${U} -OutFile $f`, `iwr ${U} -OutFile (${curl})`]) expect.soft(await fermoInPowerShell(app, comando), comando).toBe(true);
});

test('r3 un indirizzo di file con lo schema fra quadre non apre le chiavi', async ({ app, openTab, testServer }) => {
  test.skip(process.platform === 'win32', 'percorsi di Linux e Mac');
  const { page, dati } = await prepara(app, openTab, testServer);
  const n = basename(dati);
  const r = await conferma(page, `curl -s "[f-f]ile://${dirname(dati)}/[${n[0]}-${n[0]}]${n.slice(1).replace(/ /g, '%20')}/chiavi-di-prova.json"`);
  expect(JSON.stringify(r)).not.toContain(CHIAVE);
});
