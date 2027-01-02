import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/reteMigliore.js');
const { creaRegia } = require('../../../src/main/services/reteMigliore.js');
const R = globalThis.SN_RETE_MIGLIORE;
const BUONA = { router: 5, internet: 20 }, LENTA = { router: 5, internet: 900 }, MORTA = { router: null, internet: null }, LINEA = { router: 5, internet: null };
const voce = (nome, segnale, o = {}) => ({ nome, mostrato: nome, segnale, sicurezza: 'personale', icona: 'altro', gruppo: 'primi', ...o });
function computer({ attuale = 'Casa', reti, vista, mic = false, storico = null, cfg = {} }) {
  const c = { attuale, reti, vista, mic, presente: true, scarico: false, cambi: [], ora: Date.parse('2027-01-04T10:00:00') };
  const adesso = () => (Object.hasOwn(c.reti, c.attuale || '') ? (typeof c.reti[c.attuale] === 'function' ? c.reti[c.attuale](c.ora) : c.reti[c.attuale]) : MORTA);
  const dopo = (ms) => ({ ok: ms !== null, ms });
  c.regia = creaRegia({
    ora: () => c.ora, presente: () => (typeof c.presente === 'function' ? c.presente() : c.presente), rete: () => (c.attuale ? { tipo: 'wifi', nome: c.attuale } : { online: false }), schede: () => ({ firma: c.attuale, vpn: false }),
    router: async () => dopo(adesso().router), trovaRouter: async () => ({ ip: '192.168.1.1', fisico: c.attuale, ...adesso().gateway }),
    internet: async (n) => Array.from({ length: n }, () => (adesso().persi ? dopo(Math.random() < adesso().persi ? null : adesso().internet) : dopo(adesso().internet))), nomi: async () => adesso().nomi !== false,
    traffico: async () => adesso().traffico ?? 0, microfono: async () => c.mic,
    scaricoDaCapo: () => c.scarico, elenco: async () => c.vista.map((v) => ({ ...v, attiva: v.nome === c.attuale })), consumo: async () => [], portale: async () => !!adesso().portale,
    collega: async (nome) => { c.cambi.push(`${Math.round((c.ora - c.t0) / 1000)}s ${nome}`); c.attuale = nome; return { ok: true }; },
    impostazioni: async () => ({ cfg: R.normalizza(cfg), escluse: {} }), carica: async () => storico && { sto: storico }, salva: async () => {}, cambiato: () => {},
  });
  c.t0 = c.ora;
  c.passa = async (s) => { for (let i = 0; i < s; i++) { await c.regia.passo(); c.ora += 1000; } };
  return c;
}
const casa = (o) => computer({ reti: { Casa: BUONA, Ufficio: BUONA }, vista: [voce('Casa', 60), voce('Ufficio', 80)], ...o });
const di = (t, c) => console.log(t, '→', JSON.stringify(c.cambi), '|', c.regia.perLaHome(c.attuale).frase);

{ // film in diretta: dopo 8 s di rete morta il video tace, l'utente risulta via
  const c = casa(); await c.passa(600);
  const da = c.ora; c.reti.Casa = MORTA; c.presente = () => c.ora - da < 8000 || c.attuale !== 'Casa';
  await c.passa(600); di('film fermo dopo 8s', c);
}
{ const c = casa(); await c.passa(60); // video che si ferma e riparte
  c.presente = () => c.ora % 30000 < 15000; c.reti.Casa = { ...LENTA };
  await c.passa(900); di('film a scatti 15/15 rete lenta', c);
}
{ const c = casa(); await c.passa(60); c.reti.Casa = { ...LENTA, traffico: 40000 }; await c.passa(120); di('caricamento che riempie (40KB/s di conferme)', c); }
{ const sto = R.vuoto(); for (let g = 7; g > 0; g--) { for (let i = 0; i < 20; i++) R.registra(sto, 'Casa', { quante: 3, persi: 0, ms: 22 }, Date.parse('2027-01-04T10:00:00') - g * 864e5 + i * 2e4); R.registraVelocita(sto, 'Casa', 1e7, Date.parse('2027-01-04T10:00:00') - g * 864e5); }
  const c = casa({ storico: sto }); await c.passa(60); c.reti.Casa = { ...LENTA, traffico: 40000 }; await c.passa(120); di('idem con storico', c); }
{ const c = casa(); c.reti = { Casa: (t) => (t % 30000 < 20000 ? MORTA : BUONA), Ufficio: (t) => (t % 40000 < 25000 ? MORTA : BUONA) }; await c.passa(7200); di('due reti che vanno e vengono, 2h', c); }
{ const c = casa(); c.reti = { Casa: LENTA, Ufficio: { ...LENTA, internet: 800 } }; await c.passa(7200); di('due lente quasi pari, 2h', c); }
{ const c = casa(); c.reti = { Casa: LENTA, Ufficio: { ...BUONA, portale: true } }; await c.passa(7200); di('portale, 2h', c); }
{ const c = casa(); c.reti = { Casa: { ...BUONA, persi: 0.3 }, Ufficio: BUONA }; await c.passa(1200); di('30% perse', c); }
{ const c = casa(); c.reti = { Casa: { ...BUONA, persi: 0.1 }, Ufficio: BUONA }; await c.passa(3600); di('10% perse 1h', c); }
{ const c = casa({ mic: true }); await c.passa(60); c.reti.Casa = LINEA; await c.passa(300); di('chiamata, router vivo internet morto', c); }
{ const c = casa({ mic: true }); await c.passa(60); c.reti.Casa = (t) => (t % 20000 < 15000 ? MORTA : BUONA); await c.passa(300); di('chiamata va e viene 15/5', c); }
{ const c = casa(); await c.passa(60); c.reti.Casa = { router: 5, internet: 20, traffico: 2000000 }; await c.passa(60); c.reti.Casa = { router: 5, internet: null, traffico: 0 }; await c.passa(60); di('router vivo internet morto', c); }
{ const c = casa({ vista: [voce('Casa', 60), voce('Casa_EXT', 80)], reti: { Casa: LINEA, Casa_EXT: BUONA } }); await c.passa(300); di('ripetitore stesso router linea morta', c); }
{ const c = casa({ vista: [voce('Casa', 60), voce('Casa-5G', 80)], reti: { Casa: LINEA, 'Casa-5G': LINEA } }); await c.passa(300); di('5G stesso router', c); }
{ const c = casa(); await c.passa(60); await c.regia.sceltaAMano('Casa', null); c.reti.Casa = (t) => (t % 30000 < 22000 ? MORTA : BUONA); await c.passa(900); di('scelta a mano che va e viene 22/8', c); }
{ const c = casa(); await c.passa(60); c.reti.Casa = LENTA; await c.passa(45); di('cambiata', c); c.attuale = 'Casa'; await c.passa(300); di('utente torna dal sistema', c); }
{ const c = casa(); await c.passa(60); c.reti.Casa = LENTA; await c.passa(100); c.reti.Ufficio = MORTA; c.reti.Casa = BUONA; await c.passa(900); di('la nuova muore dopo, la vecchia buona', c); }
{ const c = casa({ vista: [voce('Casa', 60), voce('Linea', 55)], reti: { Casa: BUONA, Linea: BUONA } }); await c.passa(60); c.reti.Casa = { router: 5, internet: 20, nomi: false }; await c.passa(100); di('nomi', c); }
{ const c = casa(); await c.passa(60); c.attuale = null; await c.passa(6); c.attuale = 'Ufficio'; c.reti.Ufficio = LENTA; await c.passa(120); di('caduta breve 6s e sistema riaggancia altra lenta', c); }
