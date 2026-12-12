// L'elenco delle prove (#3073): impostazioni costruite in due o più forme, di cui l'owner deve ancora scegliere quella
// di partenza. È un dato: la sezione «In prova» delle Preferenze e il recap del manutentore lo leggono, non lo copiano.
// Regole: tests/unit/prove.test.mjs (ogni prova punta a un'impostazione che esiste e a forme che ammette).

(function (global) {
  'use strict';
  if (global.SN_PROVE) return;

  // Ogni prova: `domanda` in una riga; `impostazione` il percorso che cambia; `controllo` l'id del suo comando in
  // Preferenze → Avanzate, che la sezione ripete; `forme` coi loro nomi brevi; `partenza` la forma di serie; `nata`
  // (AAAA-MM-GG) e `feedback` chi l'ha costruita. Una prova decisa prende `chiusa` (AAAA-MM-GG) ed esce dalle aperte.
  const ELENCO = Object.freeze([
    Object.freeze({
      id: 'riga-del-nome',
      domanda: 'Nel tasto destro, la riga del nome c\'è sempre o solo quando passi su un\'icona?',
      impostazione: 'menuIcone.nome',
      controllo: 'menuIconeNome',
      forme: Object.freeze([
        Object.freeze({ valore: 'sempre', nome: 'sempre' }),
        Object.freeze({ valore: 'passaggio', nome: 'solo al passaggio' }),
      ]),
      partenza: 'sempre',
      nata: '2026-12-10',
      feedback: 3069,
    }),
  ]);

  const GIORNO_MS = 24 * 60 * 60 * 1000;

  function aperte(elenco = ELENCO) {
    return (Array.isArray(elenco) ? elenco : []).filter((p) => p && !p.chiusa);
  }

  function giorniDa(p, oggi = new Date()) {
    const t = Date.parse(`${p && p.nata}T00:00:00Z`);
    return Number.isFinite(t) ? Math.floor((oggi.getTime() - t) / GIORNO_MS) : null;
  }

  // Le aperte nate da più di `giorni` giorni: il manutentore le nomina nel recap (tre settimane, #3073).
  function vecchie(giorni = 21, oggi = new Date(), elenco = ELENCO) {
    return aperte(elenco).filter((p) => { const g = giorniDa(p, oggi); return g !== null && g > giorni; });
  }

  function nomeDellaForma(p, valore) {
    const f = p && Array.isArray(p.forme) ? p.forme.find((x) => x.valore === valore) : null;
    return f ? f.nome : '';
  }

  function dataLeggibile(iso) {
    const t = Date.parse(`${iso}T00:00:00Z`);
    if (!Number.isFinite(t)) return '-';
    return new Date(t).toLocaleDateString('it-IT', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
  }

  // La frase che spiega una prova, al passaggio sulla riga e nel tasto destro.
  function spiegazione(p) {
    if (!p) return '';
    const forme = (p.forme || []).map((f) => `«${f.nome}»`);
    const elenco = forme.length > 1 ? `${forme.slice(0, -1).join(', ')} e ${forme[forme.length - 1]}` : forme.join('');
    return `Filo sta provando ${forme.length === 2 ? 'due' : forme.length} forme: ${elenco}. Di serie: «${nomeDellaForma(p, p.partenza)}». `
      + `In prova dal ${dataLeggibile(p.nata)}, nata dalla segnalazione #${p.feedback}.`;
  }

  // Il recap del manutentore: quante sono aperte e quali da più di tre settimane.
  function riassunto(oggi = new Date(), elenco = ELENCO) {
    const a = aperte(elenco);
    const v = vecchie(21, oggi, elenco);
    const conta = a.length === 1 ? '1 prova aperta' : `${a.length} prove aperte`;
    if (!v.length) return `${conta}; nessuna da più di tre settimane.`;
    return `${conta}; da più di tre settimane: ${v.map((p) => `${p.id} (dal ${p.nata}, #${p.feedback})`).join(', ')}.`;
  }

  global.SN_PROVE = { ELENCO, aperte, vecchie, giorniDa, nomeDellaForma, spiegazione, riassunto };
})(typeof globalThis !== 'undefined' ? globalThis : self);
