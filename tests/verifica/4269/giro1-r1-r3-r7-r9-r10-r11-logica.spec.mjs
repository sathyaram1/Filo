// #4269 giro 1 — ciò che si decide senza aprire Filo: il titolo di ogni caso porta il suo rilievo.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
const S = require('../../../src/shared/saluteComputer.js');
const SS = require('../../../src/shared/saluteSistema.js');
const { _prove: O } = require('../../../src/main/services/salute/offerte.js');
const { passo, scripts } = require('../../../src/main/services/salute/poteriScript.js');
const GB = S.GB;
const GIORNO = 86400000;
const ORA = Date.now();
const antivirus = { possibile: true, difesa: true, altri: [] };
const driverVecchio = { id: 'd', uid: 'v', rev: 1, classe: 'Display', fornitore: 'NVIDIA', versione: '32.0.15.6636', data: ORA, hw: 'x', adesso: { versione: '31.0.15.2222', data: ORA - 900 * GIORNO, fornitore: 'NVIDIA' } };

test('r1 la cartella rimasta dopo la disinstallazione non si elimina se dentro ci sono file dell\'utente', () => {
  const copione = scripts().copione;
  test.skip(!/Remove-Item -LiteralPath \$d -Recurse/.test(copione), 'la cartella non si elimina più');
  const tenuti = new RegExp(/\$_\.Extension -match '([^']+)'/.exec(copione)[1], 'i');
  const persi = ['archivio.mdb', 'clienti.dbf', 'foto.png', 'salvataggio.dat', 'registrazione.wav', 'video.mkv', 'copia.bak', 'lettera.rtf', 'raccolta.rar'].filter((f) => !tenuti.test(f.slice(f.lastIndexOf('.'))));
  expect(persi).toEqual([]);
});

const opera = { id: 'p-o', nome: 'Opera Stable 115.0.5322.77', chiave: 'Opera 115', ramo: 'HKCU', dove: 'C:\\Users\\m\\AppData\\Local\\Programs\\Opera', icona: 'C:\\Users\\m\\AppData\\Local\\Programs\\Opera\\opera.exe', togli: '"C:\\Users\\m\\AppData\\Local\\Programs\\Opera\\opera.exe" --uninstall', dati: false };
test('r2 Opera aperto dal suo collegamento è un programma usato: si chiede dopo', () => {
  for (const nome of ['{9E3995AB-1F9C-4F13-B827-48B24B6C7174}\\TaskBar\\Opera Browser.lnk', '{A77F5D77-2E2B-44C3-A6A2-ABA601054A51}\\Browser Opera.lnk', 'OperaSoftware.OperaWebBrowser.1712345678']) {
    const r = SS.prepara({ offerte: { altri: 0, antivirus, windows: [], driver: [] }, programmi: [opera], uso: [{ nome: '{6D80}\\blender\\blender.exe', quando: ORA }, { nome, quando: ORA - GIORNO }] });
    expect([r.passi.length, r.chiedere.length], nome).toEqual([0, 1]);
  }
});

test('r3 senza un account amministratore, con aggiornamenti fermi, non si dice «è in ordine» né «non trovo cosa installare»', () => {
  for (const ultimo of [ORA - 5 * GIORNO, ORA - 400 * GIORNO]) {
    const l = { quando: ORA, disco: { liberi: 200 * GB, totali: 476 * GB }, file: [], avvii: [], aggiornamenti: { ultimo, falliti: [] } };
    Object.assign(l, SS.prepara({ offerte: { admin: false, altri: 1, antivirus, windows: [{ id: 'w', uid: 'w', rev: 1, kb: '5' }], driver: [driverVecchio] } }));
    expect(S.testoProposta({ piano: S.componi({ lettura: l }), lettura: l, chiesto: true })).toMatch(/amministratore/);
  }
});

test('r7 chi decide se parlare sa di quanto è vecchio il driver della scheda video', () => {
  const l = { quando: ORA, disco: { liberi: 200 * GB, totali: 476 * GB }, file: [], avvii: [], programmi: [] };
  Object.assign(l, SS.prepara({ offerte: { admin: true, altri: 0, antivirus, windows: [], driver: [driverVecchio] } }));
  expect(S.messaggi(l)[1].content).toMatch(/\b(2 anni|29 mesi|30 mesi|900 giorni|202\d)\b/);
});

test('r9 il modello della scheda NVIDIA si riconosce anche con la memoria o «Max-Q» nel nome', () => {
  const xml = (v) => v.map(([p, n, i]) => `<LookupValue ParentID="${p}"><Name>${n}</Name><Value>${i}</Value></LookupValue>`).join('');
  const serie = xml([[1, 'GeForce 10 Series', 101], [1, 'GeForce RTX 20 Series (Notebooks)', 111]]);
  const prodotti = xml([[101, 'GeForce GTX 1060', 815], [111, 'GeForce RTX 2060', 900]]);
  expect([['NVIDIA GeForce GTX 1060 6GB', false], ['NVIDIA GeForce RTX 2060 with Max-Q Design', true]].map(([n, p]) => O.prodottoNvidia(n, p, serie, prodotti))).toEqual(['815', '900']);
});

test('r10 le immagini del programma non sono dati dell\'utente', async () => {
  const casa = mkdtempSync(join(tmpdir(), 'filo-4269-'));
  const suo = join(casa, 'AppData', 'Local', 'OneLaunch', '5.1.0', 'assets');
  mkdirSync(suo, { recursive: true });
  writeFileSync(join(suo, 'logo.png'), '');
  expect(await O.haDati({ nome: 'OneLaunch', dove: join(casa, 'AppData', 'Local', 'OneLaunch') }, casa)).toBe(false);
});

test('r11 un programma con l\'apostrofo nel nome si può togliere', () => {
  expect(passo({ id: 'p-1', tipo: 'programma', ramo: 'HKLM', chiave: 'Mirror\'s Edge', nome: 'Mirror\'s Edge', come: 'nsis' }).chiave).toBe('Mirror\'s Edge');
});
