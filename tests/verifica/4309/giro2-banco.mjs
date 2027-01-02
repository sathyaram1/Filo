// Il computer inventato del giro 1, con ciò che serve al giro 2 (#4309): chi c'è davanti e le risposte che si perdono.
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/reteMigliore.js');
const { creaRegia } = require('../../../src/main/services/reteMigliore.js');

export const BUONA = { router: 5, internet: 20 };
export const LENTA = { router: 5, internet: 900 };
export const MORTA = { router: null, internet: null };
export const voce = (nome, segnale, o = {}) => ({ nome, mostrato: nome, segnale, sicurezza: 'personale', icona: 'altro', gruppo: 'primi', ...o });

// Numeri a caso, ma sempre gli stessi.
function caso(seme) { let s = seme; return () => { s = (s * 1664525 + 1013904223) % 4294967296; return s / 4294967296; }; }

export function casa({ reti = { Casa: BUONA, Ufficio: BUONA }, vista = [voce('Casa', 60), voce('Ufficio', 80)], mic = false, seme = 7 } = {}) {
  const c = { attuale: 'Casa', reti: { ...reti }, vista, mic, presente: () => true, cambi: [], ora: Date.parse('2027-01-04T10:00:00') };
  const r = caso(seme);
  const adesso = () => (Object.hasOwn(c.reti, c.attuale) ? c.reti[c.attuale] : MORTA);
  const dopo = (ms) => ({ ok: ms !== null, ms });
  // `persi`: la parte di pacchetti che si perde. Una connessione persa si ritenta dopo un secondo, e a due Filo la dà per persa.
  const sonda = (a) => {
    const arriva = () => r() < (1 - (a.persi || 0)) ** 2;
    if (a.internet === null) return dopo(null);
    return arriva() ? dopo(a.internet) : arriva() ? dopo(1000 + a.internet) : dopo(null);
  };
  c.regia = creaRegia({
    ora: () => c.ora, presente: () => c.presente(), rete: () => ({ tipo: 'wifi', nome: c.attuale }), schede: () => ({ firma: c.attuale, vpn: false }),
    router: async () => dopo(adesso().router), trovaRouter: async () => ({ ip: '192.168.1.1', fisico: c.attuale }),
    internet: async (n) => Array.from({ length: n }, () => sonda(adesso())), nomi: async () => true,
    traffico: async () => adesso().traffico ?? 0, microfono: async () => c.mic, inviati: async () => adesso().inviati ?? 0,
    scaricoDaCapo: () => false, elenco: async () => c.vista.map((v) => ({ ...v, attiva: v.nome === c.attuale })), consumo: async () => [], portale: async () => null,
    collega: async (nome) => { c.cambi.push(nome); c.attuale = nome; return { ok: true }; },
    impostazioni: async () => ({ cfg: globalThis.SN_RETE_MIGLIORE.normalizza({}), escluse: {} }), carica: async () => null, salva: async () => {}, cambiato: () => {},
  });
  c.passa = async (s) => { for (let i = 0; i < s; i++) { await c.regia.passo(); c.ora += 1000; } };
  return c;
}
