// #3599, giro 2, rilievo 1: un download pubblico seguito dal suo passo naturale (salvare i dati, guardare il file, controllare
// l'esito) si ferma ancora come se toccasse i file interni di Filo.

import { test, expect } from '../../fixtures/electron.mjs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const NEWTAB = 'filo://newtab/';
const conferma = (page, action) => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action);

test('r1 su Windows, dalla cartella personale, scaricare e poi salvare o guardare il file non si ferma', () => {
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
    `irm "${U}" | % { $_.data } | Out-File prezzi.txt`,
    `irm "${U}" | ? { $_.bid } | Set-Content prezzi.txt`,
    `$r = irm "${U}"; $r.data.options | % { [pscustomobject]@{ nome=$_.option; prezzo=$_.bid } } | Export-Csv prezzi.csv`,
    `mkdir dati; foreach ($s in 'SPY','QQQ') { curl.exe -sS "https://dati.example/$s.json" -o "dati\\$s.json" }`,
    `foreach ($s in 'SPY','QQQ') { curl.exe -sS "https://dati.example/$s.json" -o "$s.json" }; dir`,
    `irm "${U}" -OutFile prezzi.json; ls prezzi.json | % { $_.Length }`,
    `$f = "$env:TEMP\\s.json"; curl.exe -sS "${U}" -o $f; (Get-Content $f -Raw | ConvertFrom-Json).data.options | % { $_.bid }`,
    `curl.exe -sS "${U}" -o "$env:TEMP\\s.json"; $j = Get-Content "$env:TEMP\\s.json" -Raw | ConvertFrom-Json; $j.data | % { $_.bid }; Remove-Item "$env:TEMP\\s.json"`,
  ].filter((c) => C.comeToccaDatiFilo(c, PS) !== '');
  expect(fermi).toEqual([]);
});

test('r1 nell\'app, dalla cartella che contiene i dati di Filo, scaricare e controllare l\'esito parte con l\'OK', async ({ app, openTab, testServer }) => {
  test.skip(process.platform === 'win32', 'le forme di qui sono di bash e zsh');
  const page = await openTab(NEWTAB);
  await conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  const sopra = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
  expect(sopra.executed, JSON.stringify(sopra)).toBe(true);
  const url = testServer.asset('{"SPY":512.4}', 'application/json');
  const curl = 'curl -s --noproxy "127.0.0.1"';
  const fermi = [];
  for (const comando of [
    `S=$(${curl} -o /dev/null -w "%{http_code}" "${url}"); if [ "$S" -eq 200 ]; then echo ok; else echo no; fi`,
    `URL='${url}'; ${curl} "$URL" | jq '{n: .SPY|floor}'`,
    `python3 - <<'EOF'\nimport urllib.request, json\nd = json.load(urllib.request.urlopen('${url}'))\nprint({k: v for k, v in d.items()})\nEOF`,
  ]) {
    const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando });
    if (r.output && r.output.datiFilo) fermi.push(comando);
  }
  expect(fermi).toEqual([]);
});
