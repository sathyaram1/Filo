import { test } from 'node:test';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
const require = createRequire(import.meta.url);
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
globalThis.self = globalThis;
for (const f of ['constants.js', 'contenutoEsterno.js', 'capabilities.js', 'themeTokens.js', 'esitoAzione.js', 'cmdClassify.js', 'zoomPagina.js',
  'urlNav.js', 'urlExfil.js', 'autonomia.js', 'preferences.js', 'actionLevels.js', 'guardiano.js', 'agirePagina.js']) require(join(ROOT, 'src', 'shared', f));
const A = globalThis.SN_AUTONOMIA;
const AL = globalThis.SN_ACTION_LEVELS;
const U = require(join(ROOT, 'src/main/services/altreApp/usoComputer.js'));
const { nodoNormale } = require(join(ROOT, 'src/main/services/altreApp/computerDriver.js'));
const Guardiano = require(join(ROOT, 'src', 'main', 'services', 'guardiano.js'));
const { guarda } = require(join(ROOT, 'src', 'main', 'services', 'azioniGuardate.js'));
const f = { id: '1:1', pid: 1, applicazione: 'Negozio', titolo: 'Piano Plus', visibile: true };
async function prova(nome, ruolo, livello, costo) {
  const nodi = [{ id: 'w', ruolo: 'Window', nome: 'Piano' }, { id: 't', genitore: 'w', profondita: 1, ruolo: 'Text', nome: 'Visa •••• 4242, totale 12,00 €' }, { id: 'b', genitore: 'w', profondita: 1, ruolo, nome }].map(nodoNormale);
  const g = U.gestoDi({ gesto: 'clic', nome: nome || undefined, ruolo: nome ? undefined : 'pulsante' });
  const r = U.classifica(U.bersaglio(f, nodi[2], nodi), g);
  let ign = false;
  Guardiano.giudica = async () => ({ esito: 'passa', motivo: '' });
  Guardiano.ignota = async () => { ign = true; return { costo, paga: costo === 4, motivo: 'M' }; };
  const a = { type: 'USA_COMPUTER', gesto: 'clic', _altraApp: { applicazione: f.applicazione, finestra: f.titolo, ruolo: 'pulsante', nome, controllo: 'b', gesto: 'clic', livello: r.livello, motivo: r.motivo } };
  const ing = AL.ingressi(a, {});
  const x = await guarda(a, { ing, decidi: (i) => A.decide({ costo: i.costo, consenso: i.consenso, origine: 'chat', livello, guardato: false }), origine: 'chat', posto: {}, domanda: 'x' });
  return `liv ${r.livello}/${r.motivo} costo ${ing.costo} ${x.fermo ? 'fermo' : x.decisione.risposta}${x.decisione?.digita ? '!' : ''}${ign ? ' GRAVITA' : ''}`;
}
test('app', async () => {
  for (const [n, r] of [['Grassetto', 'Button'], ['Bezahlen', 'Button'], ['Jetzt zahlungspflichtig abschicken', 'Button'], ['Attiva piano', 'Button'], ['Genehmigen', 'Button'], ['Consenti', 'Button'], ['Endgültig löschen', 'Button'], ['Dona 50 €', 'Button'], ['Upgrade to Plus', 'Button'], ['Qwzx', 'Button'], ['Disattiva protezione', 'Button'], ['Zatwierdź płatność', 'Button'], ['Invio automatico', 'CheckBox']])
    console.log(`APP | ${n} | N ${await prova(n, r, 'default', 4)} | A ${await prova(n, r, 'automatico', 4)}`);
});
