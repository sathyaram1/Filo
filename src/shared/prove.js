// L'elenco delle prove (#3073): impostazioni costruite in due o più forme, di cui l'owner deve ancora scegliere quella
// di partenza. È un dato: la sezione «In prova» delle Preferenze e il recap del manutentore lo leggono, non lo copiano.
// Regole: tests/unit/prove.test.mjs (ogni prova punta a un'impostazione che esiste e a forme che ammette).

(function (global) {
  'use strict';
  if (global.SN_PROVE) return;

  // Ogni prova: `domanda` in una riga; `impostazione` il percorso che cambia; `controllo` l'id del suo comando in
  // Preferenze → Avanzate, che la sezione ripete; `forme` coi loro nomi brevi; `partenza` la forma di serie; `nata`
  // (AAAA-MM-GG) e `feedback` chi l'ha costruita. Una prova decisa prende `chiusa` (AAAA-MM-GG) ed esce dalle aperte.
  // `nata`, `feedback` e `chiusa` restano letterali scritti così: il recap del manutentore li legge come testo.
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
    Object.freeze({
      id: 'chiusura-del-menu',
      domanda: 'Quando clicchi un\'icona del tasto destro, il menu si chiude subito o resta un attimo per farti vedere la conferma?',
      impostazione: 'menuIcone.chiusura',
      controllo: 'menuIconeChiusura',
      forme: Object.freeze([
        Object.freeze({ valore: 'subito', nome: 'si chiude subito' }),
        Object.freeze({ valore: 'conferma', nome: 'resta circa 200 ms per mostrare la conferma' }),
      ]),
      partenza: 'subito',
      nata: '2026-12-23',
      feedback: 3136,
    }),
  ]);

  function aperte(elenco = ELENCO) {
    return (Array.isArray(elenco) ? elenco : []).filter((p) => p && !p.chiusa);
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

  // La forma di serie di adesso: quella che l'owner ha messo come partenza (#3072), o quella scritta qui.
  function partenzaDi(p) {
    const v = global.SN_PARTENZE && global.SN_PARTENZE.valore(p.impostazione);
    return nomeDellaForma(p, v) ? v : p.partenza;
  }

  // La frase che spiega una prova, al passaggio sulla riga e nel tasto destro.
  function spiegazione(p) {
    if (!p) return '';
    const forme = (p.forme || []).map((f) => `«${f.nome}»`);
    const elenco = forme.length > 1 ? `${forme.slice(0, -1).join(', ')} e ${forme[forme.length - 1]}` : forme.join('');
    return `Filo sta provando ${forme.length === 2 ? 'due' : forme.length} forme: ${elenco}. Di serie: «${nomeDellaForma(p, partenzaDi(p))}». `
      + `In prova dal ${dataLeggibile(p.nata)}, nata dalla segnalazione #${p.feedback}.`;
  }

  global.SN_PROVE = { ELENCO, aperte, nomeDellaForma, spiegazione };
})(typeof globalThis !== 'undefined' ? globalThis : self);
