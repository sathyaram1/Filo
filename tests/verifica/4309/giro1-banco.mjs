// La regia vera del cambio di rete su un computer inventato, col tempo finto: per le prove del giro 1 (#4309).
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
require('../../../src/shared/constants.js');
require('../../../src/shared/reteMigliore.js');
const { creaRegia } = require('../../../src/main/services/reteMigliore.js');
export const nomeDiTelefono = (n) => require('../../../src/main/services/retiWifi.js').iconaDaNome(n) === 'hotspot';

export const BUONA = { router: 5, internet: 20 };
export const LENTA = { router: 5, internet: 900 };
export const MORTA = { router: null, internet: null };
export const voce = (nome, segnale, o = {}) => ({ nome, mostrato: nome, segnale, sicurezza: 'personale', icona: 'altro', gruppo: 'primi', ...o });

export function computer({ attuale = 'Casa', reti, vista, mic = false }) {
  const c = { attuale, reti, vista, mic, cambi: [], ora: Date.parse('2027-01-04T10:00:00') };
  const adesso = () => (Object.hasOwn(c.reti, c.attuale) ? c.reti[c.attuale] : MORTA);
  const dopo = (ms) => ({ ok: ms !== null, ms });
  c.regia = creaRegia({
    ora: () => c.ora, presente: () => true, rete: () => ({ tipo: 'wifi', nome: c.attuale }), schede: () => ({ firma: c.attuale, vpn: false }),
    router: async () => dopo(adesso().router), trovaRouter: async () => ({ ip: '192.168.1.1', fisico: c.attuale }),
    internet: async (n) => Array.from({ length: n }, () => dopo(adesso().internet)), traffico: async () => 0, microfono: async () => c.mic,
    scaricoDaCapo: () => false, elenco: async () => c.vista.map((v) => ({ ...v, attiva: v.nome === c.attuale })), consumo: async () => [], portale: async () => null,
    collega: async (nome) => { c.cambi.push(nome); c.attuale = nome; return { ok: true }; },
    impostazioni: async () => ({ cfg: globalThis.SN_RETE_MIGLIORE.normalizza({}), escluse: {} }), carica: async () => null, salva: async () => {}, cambiato: () => {},
  });
  c.passa = async (s) => { for (let i = 0; i < s; i++) { await c.regia.passo(); c.ora += 1000; } };
  return c;
}
export const casa = (o) => computer({ reti: { Casa: BUONA, Ufficio: BUONA }, vista: [voce('Casa', 60), voce('Ufficio', 80)], ...o });
