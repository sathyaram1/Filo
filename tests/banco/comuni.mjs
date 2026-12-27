// Ciò che la corsa del banco e il profilo di un gesto fanno uguale: aspettare che Filo sia fermo e preparare il profilo
// finto. Le soglie stanno in scripts/lib/banco.mjs.
import { existsSync, readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chiudiApp } from '../fixtures/electron.mjs';
import { electron } from '../helpers/electronAlTurno.mjs';
import { argomentiScala } from '../helpers/scala.mjs';
import { primaFinestra } from '../helpers/primaFinestra.mjs';
import { QUIETE } from '../../scripts/lib/banco.mjs';

const richiedi = createRequire(import.meta.url);
const pausa = (ms) => new Promise((r) => setTimeout(r, ms));

/** Nessuna richiesta né messaggio per un tratto; falso se non succede entro il tetto. */
export async function quiete(app) {
  const fine = Date.now() + QUIETE.tettoMs;
  let ultimo = -1;
  let fermoDa = Date.now();
  while (Date.now() < fine) {
    const b = await app.evaluate(() => globalThis.__filoMisure.battito());
    if (b !== ultimo) { ultimo = b; fermoDa = Date.now(); } else if (Date.now() - fermoDa >= QUIETE.ms) return true;
    await pausa(100);
  }
  return false;
}

// La riapertura carica le schede due alla volta dietro la home: finché non ha finito, il gesto le contende il main e i
// messaggi delle pagine che nascono cadono nella sua misura.
export function schedeCaricate(app) {
  return app.evaluate(({ BrowserWindow }) => Promise.race([
    Promise.all(BrowserWindow.getAllWindows().filter((w) => w._filoTabs).map((w) => w._filoTabs.codaRiapertura.finita())),
    new Promise((r) => setTimeout(r, 90_000)),
  ]).then(() => {}));
}

// Sessanta conversazioni nel filo, metà sulle pagine: la ricerca della home ha di che trovare.
function seminaIlFilo(app) {
  return app.evaluate(async (_e, n) => {
    const E = globalThis.SN_FILO_EVENTI;
    const qui = await globalThis.SN_IL_FILO.dispositivo();
    const base = Date.parse('2026-11-01T09:00:00Z');
    const iso = (min) => new Date(base + min * 60_000).toISOString();
    const ev = [];
    for (let i = 0; i < n; i += 1) {
      const chat = `banco-${i}`;
      ev.push(E.crea(E.TIPI.CHAT_APERTA, { chat }, { ts: iso(i * 10), dispositivo: qui }));
      const domanda = i % 2 ? `cosa dice la pagina ${i} sul tema?` : `una domanda qualunque numero ${i}`;
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'user', text: domanda } }, { ts: iso(i * 10 + 1), dispositivo: qui, autore: 'utente' }));
      ev.push(E.crea(E.TIPI.MESSAGGIO, { chat, msg: { role: 'assistant', text: `Una risposta di qualche riga alla domanda ${i}.` } }, { ts: iso(i * 10 + 2), dispositivo: qui, autore: 'filo' }));
      ev.push(E.crea(E.TIPI.CHAT_CHIUSA, { chat }, { ts: iso(i * 10 + 3), dispositivo: qui }));
    }
    await globalThis.SN_IL_FILO.importa(ev.map(E.riga).join(''));
    await globalThis.SN_IL_FILO.quandoFermo?.();
  }, 60);
}

/** Il giro che fa migrare il profilo a un Filo vero dell'albero `radice`. */
export const apriEChiudi = (radice) => async (cartella) => {
  // Il codice del processo principale in un file solo lo porta il pacchetto (src/main/codiceInsieme.js).
  const moduli = join(radice, 'src', 'main', 'codiceInsieme.js');
  if (existsSync(moduli)) richiedi(moduli).perIlPacchetto({ cartella: join(cartella, 'codice-insieme'), radice, timbri: true });
  // Senza codice compilato: Filo lo scrive 5 s dopo l'avvio e la chiusura arriva intorno a quel momento, quindi un modello
  // poteva averlo e l'altro no. Lo stesso commit contro sé stesso partiva 250 ms prima.
  const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: radice, env: { ...process.env, FILO_USER_DATA: cartella, NODE_ENV: 'test', NODE_DISABLE_COMPILE_CACHE: '1' } });
  try {
    const shell = await primaFinestra(app);
    await shell.waitForLoadState('domcontentloaded');
    const fine = Date.now() + 60_000;
    // La migrazione della cronologia toglie la chiave da storage.json quando ha finito.
    while (Date.now() < fine) {
      let migrata = false;
      try { migrata = !('aiHistory' in JSON.parse(readFileSync(join(cartella, 'storage.json'), 'utf8'))); } catch (_) {}
      if (migrata) break;
      await pausa(200);
    }
    await seminaIlFilo(app);
    await pausa(2000);
  } finally {
    await chiudiApp(app, { tetto: 15_000 });
  }
  // Chi mette nel pacchetto anche la copia compilata (scripts/compila-codice.js) la trova dal primo avvio.
  const compila = join(radice, 'scripts', 'compila-codice.js');
  return existsSync(compila) ? () => richiedi(compila).compila({ cartella: join(cartella, 'codice-insieme'), radice }) : null;
};

/** Un modello che `radice` ha già aperto altre volte: il codice compilato dal giro prima c'è, come ogni giorno. Dopo un
 * aggiornamento non c'è, ed è quello che misurano gli altri scenari. */
export async function usatoDa(radice, modello, giri = 2) {
  for (let g = 0; g < giri; g += 1) {
    const app = await electron.launch({ args: [...argomentiScala, '.'], cwd: radice, env: { ...process.env, FILO_USER_DATA: modello, NODE_ENV: 'test' } });
    try {
      await primaFinestra(app);
      await schedeCaricate(app);
      // La copia compilata si scrive 5 s dopo che l'avvio è pronto (src/main/cacheCodice.js).
      await pausa(7000);
    } finally { await chiudiApp(app, { tetto: 15_000 }); }
  }
  return modello;
}
