// La carta «In ascolto» della home (#3492): ferma, riprende e passa avanti l'audio del lettore senza andarci, e resta
// fino a fine giornata dopo aver chiuso la scheda. La colonna e il suo disegno sono di dashboard-carte.js.
// Chi suona lo dice services/lettoreAudioAscolto.js. Prova: tests/lettore-audio.spec.mjs.
(function (global) {
  'use strict';

  let p = null;
  let ascolto = null;
  let orologio = null;

  const L = () => global.SN_LETTORE_AUDIO;
  const adesso = (a) => (a.suona ? Math.min(a.durata || Infinity, a.t + ((Date.now() - a.alle) / 1000) * (a.velocita || 1)) : a.t);

  const comanda = (comando) => () => p.send({ type: global.SN_MSG.MSG.LETTORE_AUDIO_ASCOLTO, comando })
    .then((r) => { if (r && !r.ok && r.frase) p.avviso(r.frase); });

  function togli() {
    comanda('togli')();
    p.avviso('Carta tolta', { etichetta: 'Annulla', verbo: 'undo', fai: comanda('rimetti'), durata: 6000 });
  }

  function ricevi(a) {
    ascolto = a || null;
    clearInterval(orologio);
    orologio = ascolto && ascolto.suona ? setInterval(() => { if (!document.hidden) p.disegna(); }, 1000) : null;
    p.disegna();
  }

  function carta(a) {
    const nome = L().senzaEstensione(a.titolo);
    const dove = `${L().tempo(adesso(a))}${a.durata ? ` di ${L().tempo(a.durata)}` : ''}`;
    return {
      chiave: 'ascolto', tipo: 'ascolto', icona: 'volume', titolo: nome,
      stato: [a.suona ? dove : `Fermo a ${dove}`, a.cartella].filter(Boolean).join(' · '),
      principale: a.suona ? { etichetta: 'Pausa', fai: comanda('pausa') } : { etichetta: 'Riprendi', fai: comanda('play') },
      ...(a.aperta && a.tipo === 'musica' && a.prossimo ? { secondaria: { etichetta: 'Avanti', fai: comanda('avanti') } } : {}),
      altreVoci: [{ etichetta: 'Regola il volume', fai: () => p.volume() }],
      apri: comanda('vai'),
      togli, etichettaTogli: 'Togli la carta',
      esterno: 'audio',
      filo: a.suona ? `Stai ascoltando «${nome}».` : `Stavi ascoltando «${nome}»: è fermo a ${L().tempo(a.t)}.`,
    };
  }

  global.SN_DASH_ASCOLTO = {
    init(deps) { p = deps; },
    carica: () => p.send({ type: global.SN_MSG.MSG.LETTORE_AUDIO_ASCOLTO }).then((r) => ricevi(r && r.ok ? r.ascolto : null)),
    ricevi, carta, dati: () => ascolto,
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
