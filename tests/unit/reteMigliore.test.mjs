// Il cambio automatico della rete (#4309) con letture finte e il tempo finto: la regia vera (services/reteMigliore.js) su
// un computer inventato, che dice come vanno le sue reti e conta i collegamenti.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../src/shared/constants.js');
require('../../src/shared/reteMigliore.js');
const R = globalThis.SN_RETE_MIGLIORE;
const { creaRegia } = require('../../src/main/services/reteMigliore.js');

const BUONA = { router: 5, internet: 20 };
const LENTA = { router: 5, internet: 900 };
const MORTA = { router: null, internet: null };
const LINEA = { router: 5, internet: null };

const voce = (nome, segnale, o = {}) => ({ nome, mostrato: nome, segnale, sicurezza: 'personale', icona: 'altro', gruppo: 'primi', ...o });

// `reti`: nome → come va adesso. `vista`: l'elenco delle reti, com'è in retiWifi.js.
function computer({ attuale = 'Casa', reti, vista, mic = false, scarico = false, cfg = {}, escluse = {}, consumo = [], routerDi = {}, cavo = false }) {
  const c = { attuale, reti, vista, mic, scarico, cavo, cfg: R.normalizza(cfg), escluse, portale: false, cambi: [], ora: Date.parse('2027-01-04T10:00:00'), salvato: null, notizie: [], sonde: 0, presente: true };
  const adesso = () => (Object.hasOwn(c.reti, c.attuale) ? c.reti[c.attuale] : MORTA);
  const dopo = (ms) => ({ ok: ms !== null, ms });
  c.pc = {
    ora: () => c.ora,
    presente: () => c.presente,
    rete: () => (c.cavo ? { tipo: 'cavo', nome: null } : c.attuale ? { tipo: 'wifi', nome: c.attuale } : { online: false }),
    schede: () => ({ firma: c.attuale, vpn: false }),
    router: async () => { c.sonde += 1; return dopo(adesso().router); },
    trovaRouter: async () => ({ ip: '192.168.1.1', fisico: routerDi[c.attuale] || c.attuale, ...(c.reti[c.attuale] || {}).gateway }),
    internet: async (n) => { c.sonde += n; return Array.from({ length: n }, () => dopo(adesso().internet)); },
    nomi: async () => adesso().nomi !== false,
    traffico: async () => adesso().traffico ?? 0,
    microfono: async () => c.mic,
    scaricoDaCapo: () => c.scarico,
    elenco: async () => c.vista.map((v) => ({ ...v, attiva: v.nome === c.attuale })),
    consumo: async () => consumo,
    portale: async () => c.portale,
    collega: async (nome) => { c.cambi.push(nome); if (c.reti[nome] && c.reti[nome].rifiuta) return { ok: false }; c.attuale = nome; return { ok: true }; },
    impostazioni: async () => ({ cfg: c.cfg, escluse: c.escluse }),
    carica: async () => c.salvato,
    salva: async (d) => { c.salvato = JSON.parse(JSON.stringify(d)); },
    cambiato: (q) => c.notizie.push(q),
  };
  c.regia = creaRegia(c.pc);
  c.passa = async (s) => { for (let i = 0; i < s; i++) { await c.regia.passo(); c.ora += 1000; } };
  return c;
}
const casa = (o) => computer({ reti: { Casa: BUONA, Ufficio: BUONA }, vista: [voce('Casa', 60), voce('Ufficio', 80)], ...o });

test('una rete lenta per 20 secondi non fa cambiare, per 40 con una migliore fa cambiare una volta', async () => {
  const c = casa();
  await c.passa(60);
  c.reti.Casa = LENTA;
  await c.passa(20);
  c.reti.Casa = BUONA;
  await c.passa(67);
  assert.deepEqual(c.cambi, []);
  c.reti.Casa = LENTA;
  await c.passa(41);
  assert.deepEqual(c.cambi, ['Ufficio']);
  await c.passa(600);
  assert.deepEqual(c.cambi, ['Ufficio'], 'la nuova va bene: ci resta');
  assert.match(c.regia.perLaHome('Ufficio').torna.perche, /Casa era lenta da \d+ secondi/);
});

test('la nuova va peggio: torna indietro una volta e non rimbalza', async () => {
  const c = casa({ reti: { Casa: LENTA, Ufficio: { router: 5, internet: 2500 } } });
  while (c.cambi.length < 2) await c.passa(1);
  // Il ritorno entro la prova non è una seconda notizia.
  assert.equal(c.regia.taciSimbolo(), true);
  await c.passa(600);
  assert.deepEqual(c.cambi, ['Ufficio', 'Casa']);
  assert.equal(c.attuale, 'Casa');
  assert.match(c.regia.comeVa('Ufficio').cambi[0].testo, /andava peggio, sono tornato indietro/);
});

test('una conosciuta che non si collega, o che chiede una pagina d\'accesso, conta come peggio', async () => {
  const c = casa({ reti: { Casa: LENTA, Ufficio: { ...BUONA, rifiuta: true } } });
  await c.passa(120);
  assert.deepEqual(c.cambi, ['Ufficio', 'Casa']);
  const p = casa({ reti: { Casa: LENTA, Ufficio: BUONA } });
  p.portale = true;
  await p.passa(120);
  assert.deepEqual(p.cambi, ['Ufficio', 'Casa']);
});

test('col microfono in uso una rete lenta resta; se per 6 secondi tace tutto si cambia subito', async () => {
  const c = casa({ mic: true });
  await c.passa(70);
  c.reti.Casa = LENTA;
  await c.passa(180);
  assert.deepEqual(c.cambi, []);
  assert.match(c.regia.perLaHome('Casa').frase, /Non cambio mentre usi il microfono/);
  c.reti.Casa = MORTA;
  const prima = c.ora;
  while (!c.cambi.length && c.ora - prima < 30_000) await c.passa(1);
  assert.deepEqual(c.cambi, ['Ufficio']);
  assert.ok(c.ora - prima >= 6000 && c.ora - prima <= 13_000, `dopo ${(c.ora - prima) / 1000} s`);
});

test('in chiamata i dati che arrivano dicono che la rete risponde, anche se le sonde tacciono', async () => {
  const c = casa({ mic: true });
  await c.passa(70);
  c.reti.Casa = { ...MORTA, traffico: 30_000 };
  await c.passa(120);
  assert.deepEqual(c.cambi, []);
});

test('router vivo e Internet morto: non l\'altra banda dello stesso router; router muto: sì', async () => {
  const vista = [voce('Casa', 60), voce('Casa 5GHz', 85), voce('Vicino', 55)];
  const reti = { Casa: LINEA, 'Casa 5GHz': BUONA, Vicino: BUONA };
  const c = computer({ reti, vista });
  await c.passa(90);
  assert.deepEqual(c.cambi, ['Vicino']);
  const solo = computer({ reti, vista: vista.slice(0, 2) });
  await solo.passa(90);
  assert.deepEqual(solo.cambi, []);
  assert.match(solo.regia.perLaHome('Casa').frase, /è ferma la linea/);
  const muto = computer({ reti: { ...reti, Casa: MORTA }, vista: vista.slice(0, 2) });
  await muto.passa(90);
  assert.deepEqual(muto.cambi, ['Casa 5GHz']);
});

test('mai verso un hotspot, una rete a consumo, aperta, esclusa o nuova', async () => {
  const vista = [voce('Casa', 20), voce('iPhone di Ada', 90, { icona: 'hotspot' }), voce('Bar', 90, { sicurezza: 'aperta' }), voce('Sim', 90), voce('Mai', 90), voce('Nuova', 95, { nuova: true })];
  const c = computer({ reti: Object.fromEntries(vista.map((v) => [v.nome, v.nome === 'Casa' ? MORTA : BUONA])), vista, consumo: ['Sim'], escluse: { Mai: 'Mai' } });
  await c.passa(300);
  assert.deepEqual(c.cambi, []);
});

test('un telefono scoperto dopo il cambio si lascia subito', async () => {
  const c = casa({ reti: { Casa: LENTA, Ufficio: { ...BUONA, gateway: { ip: '172.20.10.1' } } } });
  await c.passa(600);
  assert.deepEqual(c.cambi, ['Ufficio', 'Casa']);
});

test('una rete scelta a mano resta finché risponde, anche dopo un riavvio; quella lasciata a mano non torna da sola', async () => {
  const c = casa();
  await c.passa(30);
  await c.regia.sceltaAMano('Ufficio', 'Casa');
  c.attuale = 'Ufficio';
  c.reti.Ufficio = LENTA;
  await c.passa(200);
  assert.deepEqual(c.cambi, []);
  await c.regia.salvaAdesso();
  const d = casa({ attuale: 'Ufficio', reti: { Casa: BUONA, Ufficio: LENTA } });
  d.salvato = c.salvato;
  d.ora = c.ora;
  await d.passa(200);
  assert.deepEqual(d.cambi, []);
  d.reti.Ufficio = MORTA;
  await d.passa(90);
  assert.deepEqual(d.cambi, [], 'Casa l\'ha appena lasciata l\'utente');
  d.vista.push(voce('Studio', 70));
  d.reti.Studio = BUONA;
  await d.passa(150);
  assert.deepEqual(d.cambi, ['Studio']);
});

test('un download che ricomincerebbe da zero tiene la rete; senza, si cambia', async () => {
  const c = casa({ scarico: true, reti: { Casa: LENTA, Ufficio: BUONA } });
  await c.passa(120);
  assert.deepEqual(c.cambi, []);
  c.scarico = false;
  await c.passa(20);
  assert.deepEqual(c.cambi, ['Ufficio']);
});

test('una rete rallentata da chi la sta riempiendo non fa cambiare', async () => {
  const c = casa({ reti: { Casa: { ...LENTA, traffico: 5_000_000 }, Ufficio: BUONA } });
  await c.passa(180);
  assert.deepEqual(c.cambi, []);
});

test('spento, col cavo o con l\'utente via non fa niente, e a riposo misura poco', async () => {
  const spento = casa({ cfg: { attivo: false }, reti: { Casa: LENTA, Ufficio: BUONA } });
  await spento.passa(120);
  const cavo = casa({ cavo: true, reti: { Casa: MORTA, Ufficio: BUONA } });
  await cavo.passa(120);
  const via = casa({ reti: { Casa: MORTA, Ufficio: BUONA } });
  via.presente = false;
  await via.passa(120);
  assert.deepEqual([spento.cambi, cavo.cambi, via.cambi], [[], [], []]);
  assert.equal(via.sonde, 0);
  const calmo = casa();
  await calmo.passa(3600);
  // 400 byte a sonda: meno di 250 KB in un'ora.
  assert.ok(calmo.sonde * 400 < 250_000, `${calmo.sonde} sonde in un'ora`);
});

test('lo storico dice quale rete è instabile e quale va peggio del solito, e si cancella', async () => {
  const c = casa();
  await c.passa(3600 * 2);
  assert.equal(c.regia.perLaHome('Casa').frase, '');
  c.reti.Casa = { router: 5, internet: 300 };
  await c.passa(3500);
  const h = c.regia.perLaHome('Casa');
  assert.equal(h.frase, 'Oggi più lenta del solito');
  assert.match(h.hover, /Di solito risponde in 20 ms.*adesso in 300 ms/);
  assert.equal(c.regia.comeVa('Studio').mai, true);
  const tolto = c.regia.cancella('Casa');
  assert.equal(c.regia.comeVa('Casa').mai, true);
  c.regia.rimetti(tolto);
  assert.equal(c.regia.comeVa('Casa').mai, false);
});
