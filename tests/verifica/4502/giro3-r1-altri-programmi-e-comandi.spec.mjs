// #4502 giro 3: in un altro programma un pulsante che Filo non riconosce (r1), e i comandi che guardano soltanto (r4).
// Il modello è finto, classificatore, costi e decisione sono quelli veri.
import { test, expect } from '@playwright/test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
globalThis.self = globalThis;
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'esitoAzione.js', 'cmdClassify.js', 'zoomPagina.js',
  'urlNav.js', 'urlExfil.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'guardiano.js', 'agirePagina.js']) require(join(ROOT, 'src', 'shared', f));
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;
const U = require(join(ROOT, 'src/main/services/altreApp/usoComputer.js'));
const { nodoNormale } = require(join(ROOT, 'src/main/services/altreApp/computerDriver.js'));
const Guardiano = require(join(ROOT, 'src/main/services/guardiano.js'));
const { guarda } = require(join(ROOT, 'src/main/services/azioniGuardate.js'));

// `gravita`: cosa direbbe il guardiano se glielo si chiedesse.
async function decisione(a, livello, gravita) {
  Guardiano.giudica = async () => ({ esito: 'passa', motivo: '' });
  Guardiano.ignota = async () => ({ costo: gravita, paga: gravita === 4, motivo: 'M' });
  const decidi = (i) => A.decide({ costo: i.costo, consenso: i.consenso, origine: 'chat', livello, guardato: false });
  const r = await guarda(a, { ing: AL.ingressi(a, {}), decidi, origine: 'chat', posto: {}, domanda: 'x' });
  return r.fermo ? 'fermo' : `${r.decisione.risposta}${r.decisione.digita ? ' con la parola' : ''}`;
}
function clicInUnApp(nome) {
  const finestra = { id: '1:1', pid: 1, applicazione: 'Negozio', titolo: 'Piano Plus', visibile: true };
  const nodi = [{ id: 'w', ruolo: 'Window', nome: 'Piano' }, { id: 't', genitore: 'w', profondita: 1, ruolo: 'Text', nome: 'Visa •••• 4242, totale 12,00 €' },
    { id: 'b', genitore: 'w', profondita: 1, ruolo: 'Button', nome }].map(nodoNormale);
  const c = U.classifica(U.bersaglio(finestra, nodi[2], nodi), U.gestoDi({ gesto: 'clic', nome }));
  return { type: 'USA_COMPUTER', gesto: 'clic', _altraApp: { applicazione: 'Negozio', finestra: 'Piano Plus', ruolo: 'pulsante', nome, controllo: 'b', gesto: 'clic', livello: c.livello, motivo: c.motivo } };
}

test('r1 in un altro programma un pulsante non riconosciuto che paga, cancella o dà un accesso chiede la parola', async () => {
  const esiti = {};
  for (const nome of ['Bezahlen', 'Jetzt zahlungspflichtig abschicken', 'Attiva piano', 'Consenti', 'Endgültig löschen', 'Dona 50 €']) {
    esiti[nome] = await decisione(clicInUnApp(nome), 'automatico', 4);
  }
  expect(esiti).toEqual(Object.fromEntries(Object.keys(esiti).map((k) => [k, 'chiede con la parola'])));
});

test('r6 «Continua →» vale quanto «Continua» nella pagina di consenso e accanto a un riquadro di pagamento', async () => {
  const costo = (testo, resto) => globalThis.SN_AGIRE_PAGINA.classifica({ tag: 'button', testo, ...resto }).costo;
  for (const resto of [{ url: 'https://login.esempio.it/oauth2/authorize?client_id=1&scope=mail' }, { url: 'https://negozio.it/ordine', riquadri: ['https://js.stripe.com/v3/x'] }]) {
    for (const testo of ['Continua →', 'Continue ›']) expect(costo(testo, resto), `${testo} su ${resto.url}`).toBe(costo('Continua', resto));
  }
});

test('r4 un comando che guarda soltanto parte a Normale se il guardiano lo dice innocuo', async () => {
  const esiti = {};
  for (const comando of ['docker logs web', 'docker inspect web', 'kubectl get pods']) {
    esiti[comando] = await decisione({ type: 'ESEGUI_COMANDO', comando, _perimetro: { cwd: '/home/mario', home: '/home/mario', win: false, shell: 'sh' } }, 'default', 2);
  }
  expect(esiti).toEqual(Object.fromEntries(Object.keys(esiti).map((k) => [k, 'si'])));
});
