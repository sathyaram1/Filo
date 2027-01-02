// La carta «Windows vuole riavviarsi» e la riga che dopo lo racconta (#4308). Lo stato e le frasi arrivano pronti dal main
// (services/riavvioPc): qui si dà loro la forma delle altre carte della home.
(function (global) {
  'use strict';

  let p = null; // { send, aggiorna, errore }
  // La riga aperta con un clic mostra ciò che è tornato.
  let aperta = false;

  const MSG = () => global.SN_MSG.MSG;
  const fai = (cosa, id) => async (b) => {
    if (b && b.disabled !== undefined) b.disabled = true;
    const r = await p.send({ type: MSG().RIAVVIO_PC, cosa, id });
    if (b && b.disabled !== undefined) b.disabled = false;
    if (!r || r.ok === false) p.errore((r && r.error) || 'Non ci sono riuscito', 'comando_sistema_non_riuscito');
    p.aggiorna();
  };
  const SPEGNI = { etichetta: 'Non riavviare più da solo', verbo: 'switchOff', fai: fai('spegni') };
  const LASCIA = { etichetta: 'Lascia stare', verbo: 'cancel', fai: fai('lascia') };

  function icona(src) {
    if (!/^data:image\/png;base64,/.test(src || '')) return null;
    const box = document.createElement('span');
    box.className = 'dash-carta-voce-ico';
    const img = document.createElement('img');
    img.src = src;
    img.alt = '';
    box.appendChild(img);
    return box;
  }

  // La coda è ciò che non torna, e sulla riga si può tagliare: al passaggio si legge intera.
  const conCoda = (v) => ({ ...v, codaLunga: true, titolo: v.coda && !v.titolo.includes(v.coda) ? `${v.titolo}\n${v.coda}` : v.titolo });

  function riga(r) {
    const v = conCoda({ testo: r.testo, coda: r.coda, titolo: r.titolo || r.testo, rischio: r.rischio, iconaEl: icona(r.icona) });
    if (!r.programma) return v;
    return {
      ...v, fai: fai('vai', r.id),
      menu: [
        { etichetta: 'Vai al programma', fai: fai('vai', r.id) },
        { etichetta: r.resta ? 'Riaprilo dopo' : 'Non riaprirlo dopo', verbo: r.resta ? 'reopen' : 'cancel', fai: fai('resta', r.id) },
      ],
    };
  }

  function carta(n, base) {
    const s = n.riavvio || { fase: '', frase: n.text, righe: [] };
    // Senza un aggiornamento la carta racconta solo un riavvio chiesto e non partito: niente da rimandare.
    const aspetta = s.aggiornamento !== false;
    const stato = s.saltato && !aspetta ? s.saltato : [s.frase + (s.saltato || s.aperti ? '.' : ''), s.saltato, s.aperti].filter(Boolean).join(' ');
    const c = {
      ...base, icona: 'reload', titolo: 'Windows', stato, hover: s.perche || '',
      piedeSopra: true, filo: s.frase, togli: null, etichettaTogli: null,
      // A riavvio cominciato la frase può nominare un programma.
      ...(s.fase ? { esterno: 'riavvio' } : {}),
    };
    if (s.fase === 'elenco') {
      // Finché non si sa chi lavora il sì aspetta, fermo al suo posto.
      const si = { etichetta: s.chiude ? 'Chiudi e riavvia' : 'Riavvia', forte: true, fai: fai('conferma'), spento: s.guardo };
      return { ...c, inCorso: s.guardo, voci: s.righe.map(riga), nota: s.nota, principale: si, secondaria: LASCIA };
    }
    if (s.fase === 'ferma') return { ...c, principale: { etichetta: 'Continua', verbo: 'resume', forte: true, fai: fai('conferma') }, secondaria: LASCIA };
    if (s.fase === 'riavvio' || s.fase === 'avviso') return { ...c, inCorso: true, principale: null, secondaria: null };
    if (s.fase) return { ...c, inCorso: true, principale: null, secondaria: LASCIA };
    // Senza un aggiornamento la carta racconta solo un riavvio chiesto e non partito: niente da rimandare.
    const aspetta = s.aggiornamento !== false;
    return {
      ...c,
      principale: { etichetta: 'Riavvia adesso', verbo: 'reload', forte: true, fai: fai('chiedi') },
      secondaria: aspetta ? { etichetta: 'Più tardi', verbo: 'later', titolo: s.piuTardi, fai: fai('tardi') } : { etichetta: 'Chiudi', verbo: 'cancel', fai: fai('tardi') },
      altreVoci: [
        ...(aspetta ? [{ etichetta: 'Ricordamelo stasera', verbo: 'later', fai: fai('stasera') }] : []),
        { etichetta: 'Apri Windows Update', fai: fai('windows') },
        SPEGNI,
      ],
    };
  }

  function fatto(n, base) {
    const s = n.riavvio || { frase: n.text, tornati: [], mancano: [] };
    const elenco = (s.tornati || []).map((t) => t.testo + (t.coda ? ` (${t.coda})` : ''));
    const gira = () => { aperta = !aperta; p.disegna(); };
    const perche = s.fallito ? { etichetta: 'Perché?', verbo: 'show', forte: !s.mancano.length, fai: () => p.apri('filo://preferences/preferences.html#sec-salute') } : null;
    const riprova = s.mancano.length ? { etichetta: 'Riprova', forte: true, titolo: 'Riapro ciò che manca', fai: fai('riprova') } : null;
    return {
      ...base, icona: 'reload', titolo: 'Windows', stato: s.frase,
      hover: [s.mancano.length ? `Manca: ${s.mancano.join(', ')}` : '', elenco.length ? `È tornato: ${elenco.join(', ')}` : ''].filter(Boolean).join('\n'),
      principale: riprova || perche, secondaria: riprova && perche, etichettaTogli: 'Togli',
      voci: aperta ? (s.tornati || []).map((t) => conCoda({ testo: t.testo, coda: t.coda, titolo: t.titolo || t.testo })) : [],
      dettaglio: elenco.map((t) => `- ${t}`),
      ...(elenco.length ? { apri: gira } : {}),
      altreVoci: [SPEGNI],
      filo: s.frase, ...(s.mancano.length || s.meno ? { esterno: 'riavvio' } : {}),
    };
  }

  global.SN_DASH_RIAVVIO = {
    init(deps) { p = deps; },
    // La carta di una notifica, o null se non è delle sue.
    carta(n, base) {
      const tipo = n.action && n.action.tipo;
      return tipo === 'riavvio-pc' ? carta(n, base) : tipo === 'riavvio-fatto' ? fatto(n, base) : null;
    },
  };
})(typeof globalThis !== 'undefined' ? globalThis : self);
