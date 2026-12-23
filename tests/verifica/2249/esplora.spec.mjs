import { test, expect } from '../../fixtures/electron.mjs';
import { home } from '../../helpers/chatFinta.mjs';
import { serverFinto, entraOwner } from './aiuti.mjs';

let s;
test.beforeAll(async () => { s = await serverFinto(); });
test.afterAll(async () => { await s.chiudi(); });

const pieno = {
  'config/credits': { limiteSettimanaleUsd: 11, sogliaLeggeraPct: 90, postiMassimi: 25, giorniPostoAttivo: 14, postiNuoviPerRete: 3, sogliaFrenoComunePct: 10, invitesMaxUses: 3, moltiplicatore: 3, margineFinitoUsd: 5, chiaviAnthropic: [{ rinnovoGiorno: 13, importoUsd: 200 }], ripiegoPagamento: true },
  'config/automation': { enabled: false }, 'config/routines': {}, 'config/supportModels': {},
};
for (const [nome, docs] of [['pieno', pieno], ['vuoto', {}]]) {
  test(`giro di tutte le voci: ${nome}`, async ({ app }) => {
    test.setTimeout(240_000);
    await home(app);
    s.azzera(docs);
    expect(await entraOwner(app, s.base)).toBe(true);
    const righe = await app.evaluate(async () => {
      const req = globalThis.__reqMain;
      const Az = req('./services/azioni/gestione.js');
      const G = globalThis.SN_IMPOSTAZIONI_GESTIONE;
      const R = req('./services/registroCambi.js');
      const out = [];
      const l = await Az.LEGGI_GESTIONE({});
      out.push(...l.output.righe);
      out.push('=====');
      for (const v of G.voci()) {
        const ge = req('./services/gestioneDaChat.js');
        const ora = await ge.leggiUna(v);
        let val;
        if (v.tipo === 'bool') val = ora.valore === true ? 'spento' : 'acceso';
        else if (v.tipo === 'num') { const r = v.regole ? v.regole(ora.risposta) : v; val = r ? (ora.valore === r.max ? r.min : r.max) : 5; }
        else if (v.tipo === 'scelta') val = v.opzioni.map((o) => o[0]).find((o) => o && o !== ora.valore);
        else if (v.tipo === 'data') val = '2026-12-22 19:00';
        else if (v.tipo === 'elenco') val = v.chiave === 'ordineManutentore' ? '900, 901' : 'a.js, b/';
        else if (v.tipo === 'chiavi') val = '5: 100; 20: 50,5';
        else val = 'testo nuovo';
        const a = { type: 'IMPOSTA_GESTIONE', chiave: v.chiave, valore: val };
        const per = {};
        const no = await Az.prepara.IMPOSTA_GESTIONE(a, { perEsecuzione: per });
        if (no) { out.push(`NO ${v.chiave} <- ${val}: ${JSON.stringify(no.output)}`); continue; }
        const r = await R.con({ via: 'chat' }, () => Az.IMPOSTA_GESTIONE(a, per));
        const dopo = await ge.leggiUna(v);
        const lista = await R.lista();
        const an = await R.annulla(lista.at(-1).id, { via: 'chat' });
        const rim = await ge.leggiUna(v);
        const bene = r.executed && !r.output.avviso && G.uguali(dopo.valore, per.gestione.dopo) && an.ok && G.uguali(rim.valore, ora.valore);
        out.push(`${bene ? 'ok' : 'XX'} ${v.chiave} ${JSON.stringify(ora.valore)} -> ${JSON.stringify(dopo.valore)} -> ${JSON.stringify(rim.valore)} ${r.output.avviso || ''} ${r.output.error || ''} ${an.ok ? '' : an.motivo}`);
      }
      return out;
    });
    console.log(righe.join('\n'));
  });
}
