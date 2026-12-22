// Verifica #2394.2, giro 1 — i comandi del riquadro coi clic dell'utente, su un Windows dove accendere un PowerShell
// costa AVVIO_MS: main, riquadro e lettore sono quelli veri, solo «powershell.exe» è un programma finto nel PATH.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { cartellaTemporanea } from '../../helpers/percorsi.mjs';
import { writeFileSync, readFileSync } from 'node:fs';
import { delimiter, join } from 'node:path';

test.skip(process.platform === 'win32', 'il PowerShell finto è uno script eseguibile di Unix');

const AVVIO_MS = 8000;
const CARTELLA = cartellaTemporanea('ps-finto-');
const AVVII = join(CARTELLA, 'avvii.txt');
const STATO = join(CARTELLA, 'stato.json');

// Scrive una riga quando qualcosa cambia, guardando ogni 2 secondi come il lettore vero; un comando lo esegue subito.
const PROGRAMMA = `#!${process.execPath}
const fs = require('node:fs');
const lettore = process.argv.at(-1).includes('$genitore');
// La ricerca dei dispositivi nuovi parte da sé con l'app Bluetooth e sta apposta in un processo suo: non ha parametri.
const comando = Object.keys(process.env).filter((k) => k.startsWith('FILO_SIS_')).join(' ');
fs.appendFileSync(${JSON.stringify(AVVII)}, (lettore ? 'lettore' : comando ? 'a parte ' + comando : 'ricerca') + '\\n');
const pc = () => JSON.parse(fs.readFileSync(${JSON.stringify(STATO)}, 'utf8'));
const cambia = (f) => { const s = pc(); f(s); fs.writeFileSync(${JSON.stringify(STATO)}, JSON.stringify(s)); return s; };
const esegui = (e) => {
  if (e.FILO_SIS_RADIO) { const v = e.FILO_SIS_ACCESO === '1'; cambia((s) => { s[e.FILO_SIS_RADIO] = v; }); return 'FILO:acceso=' + e.FILO_SIS_ACCESO; }
  if (e.FILO_SIS_COLLEGA) { cambia((s) => { s.collegato = e.FILO_SIS_COLLEGA === '1'; }); return 'FILO:collegato=' + e.FILO_SIS_COLLEGA; }
  if (e.FILO_SIS_LIVELLO || e.FILO_SIS_MUTO) {
    const s = cambia((x) => { if (e.FILO_SIS_LIVELLO) x.volume = Number(e.FILO_SIS_LIVELLO); if (e.FILO_SIS_MUTO) x.muto = e.FILO_SIS_MUTO === '1'; });
    return 'FILO:prima=1\\nFILO:volume=' + s.volume + '\\nFILO:muto=' + (s.muto ? 1 : 0);
  }
  return 'FILO:errore=nessuna-uscita';
};
const riga = (o) => process.stdout.write(JSON.stringify(o) + '\\n');
setTimeout(() => {
  if (!lettore) { process.stdout.write(esegui(process.env) + '\\n'); process.exit(0); }
  let ultima = '';
  const giro = () => {
    const s = pc();
    const o = { batteria: null, rete: null, volume: { livello: s.volume, muto: s.muto }, bluetooth: { acceso: s.bluetooth, dispositivi: s.bluetooth && s.collegato ? ['Cuffie'] : [] }, wifi: { acceso: s.wifi } };
    if (JSON.stringify(o) !== ultima) { ultima = JSON.stringify(o); riga(o); }
  };
  giro(); setInterval(giro, 2000);
  let buf = '';
  process.stdin.on('data', (d) => {
    buf += d;
    const righe = buf.split('\\n'); buf = righe.pop();
    for (const r of righe) {
      if (r === 'bluetooth') riga({ elenco: { cosa: 'bluetooth', acceso: pc().bluetooth, dispositivi: [{ indirizzo: '001122aabbcc', nome: 'Cuffie', collegato: pc().collegato, le: false, contenitore: 'c1' }] } });
      else if (r.startsWith('comando ')) {
        const c = JSON.parse(r.slice(8));
        riga({ elenco: { cosa: 'comando', id: c.id, fase: 'parte' } });
        setTimeout(() => riga({ elenco: { cosa: 'comando', id: c.id, fase: 'fine', uscita: esegui(c.ambiente) } }), 300);
      }
    }
  });
  process.stdin.on('end', () => process.exit(0));
}, ${AVVIO_MS});
`;
writeFileSync(join(CARTELLA, 'powershell.exe'), PROGRAMMA, { mode: 0o755 });

test.use({ envInPiu: { PATH: `${CARTELLA}${delimiter}${process.env.PATH}` } });

const voce = (page, v) => page.locator(`#altro .dash-sis-voce[data-voce="${v}"]`);
const riquadro = (page) => page.locator('.dash-sis-box');
const opzione = (page, testo) => riquadro(page).locator('.sn-select-option', { hasText: testo });
const pc = () => JSON.parse(readFileSync(STATO, 'utf8'));
const aParte = () => readFileSync(AVVII, 'utf8').split('\n').filter((r) => r.startsWith('a parte'));

test('dal riquadro e in fila: Bluetooth, Wi-Fi, volume e cuffie rispondono senza accendere un altro PowerShell', async ({ app }) => {
  test.setTimeout(120_000);
  writeFileSync(AVVII, '');
  writeFileSync(STATO, JSON.stringify({ volume: 40, muto: false, bluetooth: true, wifi: true, collegato: false }));
  const page = await home(app);
  await app.evaluate(async () => {
    delete process.env.NODE_ENV;
    Object.defineProperty(process, 'platform', { value: 'win32' });
    globalThis.SN_SISTEMA_MAIN.richiedi();
    globalThis.SN_SISTEMA_MAIN.leggiAdesso();
  });
  await expect(voce(page, 'volume')).toContainText('40', { timeout: AVVIO_MS + 15_000 });

  // Quanto passa dal clic al computer cambiato, e quando la home lo dice.
  const tempi = {};
  const clic = async (nome, gesto, fatto, detto) => {
    const da = Date.now();
    await gesto();
    await expect.poll(fatto, { intervals: [20], timeout: AVVIO_MS * 3 }).toBe(true);
    tempi[nome] = [Date.now() - da];
    await detto();
    tempi[nome].push(Date.now() - da);
  };
  // Prima il volume: l'app Bluetooth prende la colonna e copre le altre voci.
  await voce(page, 'volume').click();
  await page.evaluate(() => {
    window.__viste = [];
    const da = performance.now();
    setInterval(() => {
      const v = document.querySelector('#altro .dash-sis-voce[data-voce="volume"]');
      const m = [...document.querySelectorAll('.dash-sis-box .sn-select-option')].map((x) => x.textContent).filter((t) => /muto/i.test(t)).join();
      const t = `${v && v.getAttribute('aria-label')} · ${m}`;
      if (!window.__viste.length || window.__viste.at(-1)[1] !== t) window.__viste.push([Math.round(performance.now() - da), t]);
    }, 10);
  });
  await clic('muto', () => opzione(page, 'Metti muto').click(), () => pc().muto === true, () => expect(opzione(page, 'Togli il muto')).toBeVisible());
  await page.waitForTimeout(3000);
  const cursore = riquadro(page).locator('input[type="range"]');
  await clic('volume', () => cursore.evaluate((el) => { el.value = '60'; el.dispatchEvent(new Event('input')); el.dispatchEvent(new Event('change')); }),
    () => pc().volume === 60, () => expect(voce(page, 'volume')).toContainText('60'));
  await page.waitForTimeout(3000);
  console.log(JSON.stringify(await page.evaluate(() => window.__viste)));
  await page.keyboard.press('Escape');
  await voce(page, 'bluetooth').click();
  await clic('spegni bluetooth', () => opzione(page, 'Spegni il Bluetooth').click(), () => pc().bluetooth === false,
    () => expect(opzione(page, 'Accendi il Bluetooth')).toBeVisible());
  await clic('accendi bluetooth', () => opzione(page, 'Accendi il Bluetooth').click(), () => pc().bluetooth === true,
    () => expect(opzione(page, 'Spegni il Bluetooth')).toBeVisible());
  const cuffie = riquadro(page).locator('.dash-sis-disp', { hasText: 'Cuffie' });
  await clic('collega', () => cuffie.click(), () => pc().collegato === true, () => expect(cuffie).toHaveAttribute('data-collegato', '1'));
  console.log(JSON.stringify(tempi));
  for (const [nome, [fatto]] of Object.entries(tempi)) expect(fatto, `«${nome}» ha aspettato un avvio`).toBeLessThan(AVVIO_MS / 2);
  expect(aParte(), 'PowerShell accesi oltre a quello della home').toBe(0);
});
