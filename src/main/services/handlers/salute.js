// La salute del computer (#4268, #4269) vista dalle pagine di Filo: il messaggio nella home e la voce nelle Preferenze. Una
// pagina nomina piani e voci per id: i percorsi restano nel main.

const { soloFilo } = require('./origine');

module.exports = function register(on, ctx) {
  const { MSG } = ctx;
  const Salute = require('../salute');
  Salute.imposta({
    // Il messaggio sta nel filo di disco: una finestra in incognito ha il suo, e non lo vede.
    annuncia: (m) => ctx.broadcastToTabs({ type: MSG.FILO_PARLA, ...m }, { soloNormali: true }),
    cambiata: (id) => ctx.broadcastToFiloPages({ type: MSG.SALUTE_CAMBIATA, id }),
  });

  const testo = (v, max = 200) => String(v == null ? '' : v).slice(0, max);
  const FA = {
    vista: async (m) => ({ ok: true, vista: await Salute.vista({ id: m.id, tipo: testo(m.tipo), voce: testo(m.voce) }) }),
    aperta: async () => ({ ok: true, messaggio: await Salute.aperta() }),
    sistema: async (m) => { const r = await Salute.sistema(m.id); return { ok: r.ok, error: r.error, cambiato: r.cambiato }; },
    ferma: (m) => Salute.ferma(m.id),
    annulla: (m) => Salute.annulla(m.id, { voce: testo(m.voce) }),
    rifai: async (m) => { const r = await Salute.rifai(m.id); return { ok: r.ok, error: r.error }; },
    riprova: async (m) => { const r = await Salute.riprova(m.id); return { ok: r.ok, error: r.error }; },
    lascia: (m) => Salute.lascia({ id: m.id, voce: testo(m.voce) }),
    no: (m) => Salute.rifiuta(m.id, { sempre: m.sempre === true }),
    scegli: async (m) => { const r = await Salute.scegli(m.id, (Array.isArray(m.voci) ? m.voci : []).slice(0, 200).map((v) => testo(v))); return { ok: r.ok, error: r.error }; },
    riavvia: (m) => Salute.riavvia(m.id),
    indietro: (m) => Salute.indietro(m.id, testo(m.voce)),
    dubbio: (m) => Salute.dubbio({ id: m.id, voce: testo(m.voce), risposta: testo(m.risposta) }),
    mostra: async (m) => {
      const dove = await Salute.dove({ id: m.id, voce: testo(m.voce), ref: testo(m.ref) });
      if (!dove || !require('node:fs').existsSync(dove)) return { ok: false, error: 'non c\'è più' };
      require('electron').shell.showItemInFolder(dove);
      return { ok: true };
    },
    preferenze: async () => ({ ok: true, ...(await Salute.perPreferenze()) }),
    guarda: async () => { const r = await Salute.guardaAdesso(); return { ok: true, esito: r.esito, testo: r.testo || '', piano: !!r.piano, domande: r.domande }; },
    trovato: (m) => Salute.rispondi(m.id, testo(m.risposta), { voce: testo(m.voce) }),
    leggi: () => Salute.leggiTutto(),
    smetti: () => Salute.fermaLettura(),
    rimetti: (m) => Salute.rimetti({ refs: [testo(m.ref)] }),
    toccabile: (m) => Salute.toglieDaNonToccare(testo(m.nome)),
  };
  on(MSG.SALUTE_COMPUTER, soloFilo(async (msg) => {
    if (require('../../shim/storage').inIncognito()) return { ok: false, error: 'in incognito la salute del computer non c\'è' };
    const fai = Object.prototype.hasOwnProperty.call(FA, msg.cosa) ? FA[msg.cosa] : null;
    if (!fai) return { ok: false, error: 'richiesta sconosciuta' };
    return fai({ ...msg, id: testo(msg.id, 60) });
  }));
};
