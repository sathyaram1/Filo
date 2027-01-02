// La regia vera del cambio di rete su un computer inventato, col tempo finto e uno storico già pieno: giro 3 (#4309).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/reteMigliore.js');
const { creaRegia } = require('../../../src/main/services/reteMigliore.js');
const R = globalThis.SN_RETE_MIGLIORE;

export const risponde = (internet) => ({ router: 5, internet });
export const MORTA = { router: null, internet: null };
export const voce = (nome, segnale) => ({ nome, mostrato: nome, segnale, sicurezza: 'personale', icona: 'altro', gruppo: 'primi' });

// `solito`: nome → millesimi di secondo con cui la rete ha risposto a quest'ora negli ultimi sette giorni.
export function casa({ reti, vista = [voce('Casa', 60), voce('Ufficio', 80)], solito = {} }) {
  const c = { attuale: 'Casa', reti, vista, cambi: [], ora: Date.parse('2027-01-04T10:00:00'), letture: 0, profili: () => ({ consumo: [], protette: Object.keys(c.reti) }) };
  const sto = R.vuoto();
  for (const [n, ms] of Object.entries(solito)) {
    for (let g = 7; g > 0; g -= 1) for (let i = 0; i < 180; i += 1) R.registra(sto, n, { quante: 3, persi: 0, ms }, c.ora - g * 86_400_000 + i * 20_000);
  }
  const adesso = () => c.reti[c.attuale] || MORTA;
  const dopo = (ms) => ({ ok: ms !== null, ms });
  c.regia = creaRegia({
    ora: () => c.ora, presente: () => true, rete: () => ({ tipo: 'wifi', nome: c.attuale }), schede: () => ({ firma: c.attuale, vpn: false }),
    router: async () => dopo(adesso().router), trovaRouter: async () => ({ ip: '192.168.1.1', fisico: c.attuale }),
    internet: async (n) => Array.from({ length: n }, () => dopo(adesso().internet)), nomi: async () => true, traffico: async () => 0, microfono: async () => false,
    scaricoDaCapo: () => false, elenco: async () => c.vista.map((v) => ({ ...v, attiva: v.nome === c.attuale })), portale: async () => null,
    profili: async () => { c.letture += 1; return c.profili(); },
    collega: async (nome) => { c.cambi.push(nome); c.attuale = nome; return { ok: true }; },
    impostazioni: async () => ({ cfg: R.normalizza({}), escluse: {} }), carica: async () => ({ sto }), salva: async () => {}, cambiato: () => {},
  });
  c.passa = async (s) => { for (let i = 0; i < s; i += 1) { await c.regia.passo(); c.ora += 1000; } };
  return c;
}
