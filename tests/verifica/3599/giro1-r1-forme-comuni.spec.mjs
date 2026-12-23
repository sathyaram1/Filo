// #3599, giro 1, rilievo 1: un download pubblico scritto in altre forme comuni (un ciclo, un `% { … }`, un comando passato a
// un'altra shell, uno script di una riga) chiede l'OK, non si ferma come se toccasse i file interni di Filo.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const NEWTAB = 'filo://newtab/';
const esegui = (app, action) => app.evaluate((_e, a) => globalThis.SN_EXECUTE_FILO_ACTION(a, {}), action);
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test('r1 su Windows, dalla cartella personale, le forme comuni di un download in PowerShell non si fermano', () => {
  require(join(ROOT, 'src', 'main', 'services', 'loader.js'));
  const C = globalThis.SN_CMD_CLASSIFY;
  const CASA = 'C:\\Users\\agenti AI';
  const ROAMING = `${CASA}\\AppData\\Roaming`;
  const PS = {
    win: true, maiuscole: true, shell: 'powershell', home: CASA, cwd: CASA, datiFilo: [`${ROAMING}\\Filo`],
    variabili: { APPDATA: ROAMING, USERPROFILE: CASA, HOME: CASA },
  };
  const U = 'https://dati.example/quotazioni.json';
  const fermi = [
    `foreach ($s in 'SPY','QQQ') { irm "https://dati.example/$s.json" }`,
    `1..3 | % { curl.exe -s -o NUL -w "%{time_total}" "${U}" }`,
    `$r = irm "${U}"; $r.data.options | ForEach-Object { $_.bid } | Select-Object -First 5`,
    `$r = iwr "${U}" -UseBasicParsing; "{0} {1}" -f $r.StatusCode, $r.Content.Length`,
    `for ($i=0; $i -lt 3; $i++) { curl.exe -s -o NUL -w "%{http_code}" "${U}" }`,
    `powershell -NoProfile -Command "curl.exe -s -o NUL -w '%{http_code}' '${U}'"`,
    `curl.exe -s -d "{\\"a\\": 1}" -w "%{http_code}" "${U}"`,
    `python -c "import urllib.request as u; r=u.Request('${U}', headers={'User-Agent':'Mozilla/5.0'}); print(len(u.urlopen(r).read()))"`,
    `node -e "fetch('${U}').then(r => { console.log(r.status) })"`,
  ].filter((c) => C.comeToccaDatiFilo(c, PS) !== '');
  expect(fermi).toEqual([]);
});

test('r1 nell\'app, dalla cartella che contiene i dati di Filo, le forme comuni di un download chiedono l\'OK', async ({ app, openTab, testServer }) => {
  test.skip(process.platform === 'win32', 'le forme di qui sono di bash e zsh');
  const page = await openTab(NEWTAB);
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const sopra = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
  expect(sopra.executed, JSON.stringify(sopra)).toBe(true);
  const url = testServer.asset('{"SPY":512.4}', 'application/json');
  const fermi = [];
  for (const comando of [
    `LC_ALL=C curl -s --noproxy "*" -o /dev/null -H "Accept: */*" -w "%{http_code}" "${url}"`,
    `bash -c 'curl -s --noproxy "127.0.0.1" -o /dev/null -H "Accept: */*" -w "%{http_code}" "${url}"'`,
    `curl -s --noproxy "127.0.0.1" -o /dev/null -H "Accept: */*" -w $'%{http_code}\\n' "${url}"`,
    `{ curl -s --noproxy "127.0.0.1" -o /dev/null -H "Accept: */*" -w "%{http_code}" "${url}"; echo; }`,
    `python3 -c "import urllib.request as u; r=u.Request('${url}', headers={'Accept':'*/*'}); print(len(u.urlopen(r).read()))"`,
  ]) {
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando });
    if (r.output && r.output.datiFilo) fermi.push(comando);
  }
  expect(fermi).toEqual([]);
});
