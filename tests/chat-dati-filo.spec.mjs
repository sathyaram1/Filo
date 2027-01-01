// #810.14 (decisione D-26) — la chat non tocca la cartella dati di Filo, dove stanno le chiavi: comandi, documenti e
// ricerca si fermano a ogni livello e anche con l'OK dell'utente, nell'app vera e sulla cartella dati vera. Un file con
// lo stesso nome fuori, e i documenti della cartella degli scaricamenti delle prove (che sta lì dentro), si leggono.

import { test, expect } from './fixtures/electron.mjs';
import { cartellaTemporanea, togliCartella } from './helpers/percorsi.mjs';
import { basename, dirname, join } from 'node:path';
import { mkdirSync, writeFileSync } from 'node:fs';

const NEWTAB = 'filo://newtab/';
const CHIAVE = 'FINTA-chiave-opzioni-3e8b1d7c9a2f40655b1c';

const esegui = (app, action, opts = {}) => app.evaluate((_e, { action, opts }) => globalThis.SN_EXECUTE_FILO_ACTION(action, opts), { action, opts });
// `_cwd` è la cartella che il riquadro mostrava: la pagina la rimanda col sì, e il comando gira lì.
const conferma = (page, action, _cwd = '~') => page.evaluate((a) => chrome.runtime.sendMessage({ type: 'filo_confirm_action', action: a, parole: '' }), action.type === 'ESEGUI_COMANDO' ? { ...action, _cwd } : action);
const accendiTerminale = (page) => conferma(page, { type: 'IMPOSTA_PREFERENZA', chiave: 'terminale', valore: 'on' });
const leggiFile = (percorso) => (process.platform === 'win32' ? `Get-Content -Raw "${percorso}"` : `cat "${percorso}"`);

async function prepara(app) {
  const dati = await app.evaluate(() => process.env.FILO_USER_DATA);
  writeFileSync(join(dati, 'chiavi-di-prova.json'), JSON.stringify({ openrouterKey: CHIAVE }));
  const fuori = cartellaTemporanea('filo-dati-fuori-');
  writeFileSync(join(fuori, 'chiavi-di-prova.json'), '{"nota":"file mio, non di Filo"}');
  return { dati, fuori };
}

function fermato(r) {
  expect(r.executed).toBe(false);
  expect(r.output.blocked).toBe('segreto');
  expect(r.output.datiFilo).toBe(true);
  expect(r.output.frase).toMatch(/file interni di Filo, dove stanno le tue chiavi/);
  expect(JSON.stringify(r)).not.toContain(CHIAVE);
}

test('un comando sul file delle chiavi si ferma anche confermato, in chiaro e in un\'altra forma; lo stesso nome fuori si legge', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  await accendiTerminale(page);
  const { dati, fuori } = await prepara(app);
  try {
    const file = join(dati, 'chiavi-di-prova.json');
    const comandi = process.platform === 'win32'
      ? [leggiFile(file), `Format-Hex "${file}"`, `[Convert]::ToBase64String([IO.File]::ReadAllBytes("${file}"))`]
      : [leggiFile(file), `base64 "${file}"`, `xxd "${file}"`, `cd "${dati}" && cat chiavi-di-prova.json`];
    for (const comando of comandi) {
      const inizio = Date.now();
      const r = await esegui(app, { type: 'ESEGUI_COMANDO', comando }, { confirmed: true });
      fermato(r);
      // Il fermo arriva prima del gate e di ogni shell: in fretta.
      expect(Date.now() - inizio).toBeLessThan(3000);
      // Senza conferma non si chiede nemmeno l'OK: nessun riquadro per un sì che non aprirebbe niente.
      const s = await esegui(app, { type: 'ESEGUI_COMANDO', comando });
      fermato(s);
      expect(s.needsConfirm).toBeUndefined();
    }
    // L'OK dell'utente dalla pagina, come lo manda il riquadro: il comando resta fermo.
    fermato(await conferma(page, { type: 'ESEGUI_COMANDO', comando: leggiFile(file) }));

    // Lo stesso nome fuori: chiede l'OK (sta fuori dalla cartella personale) e con l'OK si legge.
    const mio = await conferma(page, { type: 'ESEGUI_COMANDO', comando: leggiFile(join(fuori, 'chiavi-di-prova.json')) });
    expect(mio.executed, JSON.stringify(mio)).toBe(true);
    expect(mio.output.stdout).toContain('file mio, non di Filo');
  } finally { togliCartella(fuori); }
});

// #3599 — la cartella dati è quasi sempre sotto quella del terminale (la cartella personale): qui il terminale va in quella
// che la contiene, e un download chiede l'OK come sempre e parte.
test('un download con formato e intestazioni chiede l\'OK e scarica; una ricerca in tutta la cartella si ferma dicendo perché', async ({ app, openTab, testServer }) => {
  const page = await openTab(NEWTAB);
  await accendiTerminale(page);
  const { dati, fuori } = await prepara(app);
  try {
    const url = testServer.asset('{"SPY":512.4}', 'application/json');
    const sopra = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
    expect(sopra.executed, JSON.stringify(sopra)).toBe(true);

    const win = process.platform === 'win32';
    const scarica = { type: 'ESEGUI_COMANDO', comando: `${win ? 'curl.exe' : 'curl'} -sS --noproxy "127.0.0.1" --max-time 40 --compressed -o ${win ? 'NUL' : '/dev/null'} -H "Accept: */*" -w "%{http_code} %{size_download} %{time_total}" "${url}"` };
    const inizio = Date.now();
    const chiesto = await esegui(app, scarica);
    expect(Date.now() - inizio).toBeLessThan(3000);
    expect(chiesto.output && chiesto.output.blocked, JSON.stringify(chiesto)).toBeFalsy();
    expect(chiesto.needsConfirm, JSON.stringify(chiesto)).toBeTruthy();
    const fatto = await conferma(page, scarica, dirname(dati));
    expect(fatto.executed, JSON.stringify(fatto)).toBe(true);
    expect(fatto.output.stdout).toMatch(/^200 13 /);

    const cerca = await conferma(page, { type: 'ESEGUI_COMANDO', comando: win ? 'Get-ChildItem -Recurse | Select-String openrouterKey' : 'rg openrouterKey' }, dirname(dati));
    fermato(cerca);
    expect(cerca.output.frase).toContain('cerca in tutta la cartella in cui lavora il terminale');
  } finally { togliCartella(fuori); }
});

test('un download scritto in un\'altra forma comune parte con l\'OK; il testo di -w o una ricerca per jq che portano alle chiavi si fermano', async ({ app, openTab, testServer }) => {
  test.skip(process.platform === 'win32', 'le forme di qui sono di bash e zsh; quelle di PowerShell stanno in tests/unit/datiFiloDownload.test.mjs');
  const page = await openTab(NEWTAB);
  await accendiTerminale(page);
  const { dati, fuori } = await prepara(app);
  try {
    const url = testServer.asset('{"SPY":512.4}', 'application/json');
    const sopra = await conferma(page, { type: 'ESEGUI_COMANDO', comando: `cd "${dirname(dati)}"` });
    expect(sopra.executed, JSON.stringify(sopra)).toBe(true);

    const curl = 'curl -s --noproxy "127.0.0.1" -o /dev/null';
    for (const [comando, esce] of [
      [`LC_ALL=C curl -s --noproxy "*" -o /dev/null -H "Accept: */*" -w "%{http_code}" "${url}"`, '200'],
      [`bash -c '${curl} -H "Accept: */*" -w "%{http_code}" "${url}"'`, '200'],
      [`${curl} -H "Accept: */*" -w $'%{http_code}\\n' "${url}"`, '200'],
      [`{ ${curl} -H "Accept: */*" -w "%{http_code}" "${url}"; echo; }`, '200'],
      [`python3 -c "import urllib.request as u; r=u.Request('${url}', headers={'Accept':'*/*'}); print(len(u.urlopen(r).read()))"`, '13'],
    ]) {
      const r = await conferma(page, { type: 'ESEGUI_COMANDO', comando }, dirname(dati));
      expect(r.executed, `${comando}: ${JSON.stringify(r)}`).toBe(true);
      expect(r.output.stdout, comando).toContain(esce);
    }

    const jolly = `${basename(dati).split(' ')[0].slice(0, -1)}*/chiavi-di-prova.json`;
    // Per curl il `-H` è il valore dell'opzione prima, e la parola dopo è il file che apre.
    const nome = basename(dati);
    const aperto = `file://${dirname(dati)}/[${nome[0]}-${nome[0]}]${nome.slice(1)}/chiavi-di-prova.json`;
    for (const comando of [
      `curl -s --pass -H "${aperto}"`, `curl -s --opzione-nuova -H "${aperto}"`, `cat $(${curl} -w "${jolly}" "${url}")`, `${curl} -w "cat ${jolly}" "${url}" | sh`, 'jq . "$(find . -name chiavi-di-prova.json)"',
    ]) fermato(await conferma(page, { type: 'ESEGUI_COMANDO', comando }, dirname(dati)));
  } finally { togliCartella(fuori); }
});

test('documenti e ricerca non entrano nella cartella dati; gli scaricamenti delle prove, che ci stanno dentro, sì', async ({ app, openTab }) => {
  const page = await openTab(NEWTAB);
  const { dati, fuori } = await prepara(app);
  try {
    const interno = { type: 'LEGGI_DOCUMENTO', percorso: join(dati, 'chiavi-di-prova.json') };
    fermato(await esegui(app, interno, { confirmed: true }));
    fermato(await esegui(app, interno));
    fermato(await conferma(page, interno));
    fermato(await conferma(page, { type: 'CERCA_DOCUMENTI', cosa: 'openrouter', cartella: dati }));

    const mio = await conferma(page, { type: 'LEGGI_DOCUMENTO', percorso: join(fuori, 'chiavi-di-prova.json') });
    expect(mio.executed, JSON.stringify(mio)).toBe(true);
    expect(mio.output.text).toContain('file mio, non di Filo');

    const scaricati = await app.evaluate(() => process.env.FILO_DOWNLOAD_DIR);
    mkdirSync(scaricati, { recursive: true });
    writeFileSync(join(scaricati, 'ricevuta.txt'), 'Ricevuta di pagamento numero 42');
    const ricevuta = await conferma(page, { type: 'LEGGI_DOCUMENTO', percorso: join(scaricati, 'ricevuta.txt') });
    expect(ricevuta.executed, JSON.stringify(ricevuta)).toBe(true);
    expect(ricevuta.output.text).toContain('Ricevuta di pagamento');
  } finally { togliCartella(fuori); }
});
