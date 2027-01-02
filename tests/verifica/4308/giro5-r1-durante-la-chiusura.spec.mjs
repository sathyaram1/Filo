// #4308 giro 5 — mentre Filo aspetta che un programma si chiuda, l'utente può cominciare qualcosa in Filo.
import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { homeIntera } from '../../helpers/tastiHome.mjs';
import { davanti } from '../../helpers/menuContestuale.mjs';
import { primaFinestra } from '../../helpers/primaFinestra.mjs';

const windowsFinto = (app) => app.evaluate(() => {
  const f = (nome, p) => ({ h: `h${p}`, p, exe: `C:\\Programmi\\${nome}.exe`, app: '', titolo: nome, nome, appesa: false, chiede: false });
  const pc = globalThis.__pc = { finestre: [f('Excel', 11)], riavvii: 0, letture: 0 };
  globalThis.SN_RIAVVIO_PC_MAIN.imposta({
    adatto: () => true, aspetta: async () => ({ aspetta: true, quali: ['kb1'] }),
    stato: async () => {
      pc.letture += 1;
      return { aspetta: true, quali: ['kb1'], installa: false, scade: null, finestre: pc.finestre, copia: false, utenti: false, stampa: false, ascolta: false, corrente: true, password: true,
        misura: { ora: pc.letture * 60000, rete: 0, processi: [] } };
    },
    finestre: async () => ({ finestre: pc.finestre, copia: false }), ritorno: async () => ({ cartelle: [], recenti: [], vicino: [] }), esito: async () => ({ aspetta: false, male: 0 }), suona: async () => false,
    chiudi: async (w) => { pc.finestre = pc.finestre.map((x) => ({ ...x, chiede: true })); return Object.fromEntries(w.map((x) => [`${x.h}:${x.p}`, 'chiesto'])); },
    davanti: async () => {}, riavvia: async () => { pc.riavvii += 1; return true; }, riapriUnaVolta: async () => true, riapri: async () => true,
    apriCartella: async () => true, vicino: () => [], icona: async () => '', bios: async () => false, fermoS: () => 5, avviato: () => 0, notifica: () => {},
    pausa: (ms) => new Promise((r) => setTimeout(r, Math.min(ms, 120))),
  });
});

test('r1 un modulo compilato in Filo mentre Excel chiede se salvare: prima di riavviare lo si dice', async ({ app, testServer }) => {
  test.setTimeout(90_000);
  await homeIntera(app);
  const casa = await home(app);
  await windowsFinto(app);
  const url = testServer.html('<!doctype html><html><head><title>Domanda al Comune</title></head><body><form method="post"><input type="date" id="nato" name="nato"><select id="comune" name="c"><option>Scegli</option><option>Roma</option></select><button>Invia</button></form></body></html>');
  await (await primaFinestra(app)).evaluate((x) => window.filoShell.tabs.open(x), url);
  let sito;
  await expect.poll(() => { sito = app.windows().find((w) => w.url() === url); return !!sito; }, { timeout: 15_000 }).toBe(true);
  await sito.waitForFunction(() => document.documentElement.dataset.filoReady === '1');
  await davanti(app, casa);
  await app.evaluate(() => globalThis.SN_RIAVVIO_PC_MAIN.giro());
  const carta = casa.locator('#accade .dash-carta', { hasText: 'Windows' });
  await carta.getByRole('button', { name: 'Riavvia adesso' }).click();
  await expect(carta).not.toContainText('Domanda al Comune');
  await carta.getByRole('button', { name: 'Chiudi e riavvia' }).click();
  await expect(carta).toContainText('Excel ti chiede se salvare');
  // Excel aspetta; intanto l'utente compila il modulo in Filo.
  await davanti(app, sito);
  await sito.locator('#nato').focus();
  await sito.keyboard.type('02031990');
  await sito.locator('#comune').selectOption('Roma');
  await sito.waitForTimeout(1500);
  // Poi torna su Excel, risponde, ed Excel si chiude.
  await app.evaluate(() => { globalThis.__pc.finestre = []; });
  await sito.waitForTimeout(6000);
  expect(await app.evaluate(() => globalThis.__pc.riavvii), 'riavvia senza dire che il modulo si perde').toBe(0);
  await davanti(app, casa);
  await expect(carta).toContainText('Domanda al Comune');
});
