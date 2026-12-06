// #778.1 giro 1, r1: sotto X il sistema, chiesto di finestre e schermi insieme, perde anche lo schermo quando l'elenco
// delle finestre non arriva (misurato nel contenitore: 11 vuote su 25 insieme, 0 su 25 col solo schermo, e a raffiche
// che le riprove non superano). Qui il sistema finto fa lo stesso: lo schermo chiesto da solo c'è sempre.

import { test, expect } from '../../fixtures/electron.mjs';

test('r1 lo schermo si trova anche quando la richiesta insieme alle finestre torna vuota', async ({ app }) => {
  const esiti = await app.evaluate(async () => {
    globalThis.__r1_richieste = [];
    globalThis.SN_SCHERMO._perProve.usaSistema({
      piattaforma: () => 'linux',
      wayland: () => false,
      permessoMac: () => 'granted',
      fonti: async ({ tipi = ['window', 'screen'] } = {}) => {
        globalThis.__r1_richieste.push(tipi.join('+'));
        if (tipi.includes('window') && tipi.includes('screen')) return [];
        if (tipi.includes('screen')) return [{ id: 'screen:1:0', nome: 'Entire screen', tipo: 'schermo', displayId: '1', immagine: null }];
        return [];
      },
    });
    const out = [];
    for (let i = 0; i < 3; i++) {
      const action = { finestra: 'Schermo intero' };
      const p = await globalThis.SN_SCHERMO.prepara(action, { settings: { schermo: { guarda: true } }, chiave: `r1-${i}` });
      out.push(p.voce ? { trovato: p.voce.tipo, nome: p.voce.nome } : { esito: p.esito && p.esito.output });
    }
    return out;
  });
  for (const e of esiti) expect(e, JSON.stringify(e)).toEqual({ trovato: 'schermo', nome: 'Schermo intero' });
});
