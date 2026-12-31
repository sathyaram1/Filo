// L'Aiuto nel lettore audio (#3492): cosa legge (il testo coi minuti, i segni, dove si è) e cosa fa, con gli stessi gesti
// della pagina, tutti annullabili. Le azioni le descrive al modello src/shared/promptsAiutoEditor.js (audioAiuto).

(function () {
  'use strict';

  const L = window.SN_LETTORE_AUDIO;
  const P = window.SN_LETTORE_PAGINA;
  const SELEZIONE_MAX = 20000;
  const CODA_MAX = 500;

  function scheda() {
    const S = P.stato();
    const v = P.voce();
    const e = v.etichette || {};
    return [
      `File: ${v.nome}`,
      e.titolo || e.artista ? `Brano: ${[e.titolo, e.artista, e.album].filter(Boolean).join(', ')}` : '',
      `Durata: ${L.tempo(P.durata())}`,
      `È: ${P.tipo()}`,
      `Adesso: ${P.suona() ? 'suona' : 'fermo'} a ${L.tempo(P.adesso())}, velocità ${S.velocita || 1}`,
      S.ripeti ? `Ripete: ${L.tempo(S.ripeti.da)}–${L.tempo(S.ripeti.a)}` : '',
      (S.segni || []).length ? `Segni: ${S.segni.map((s) => `${L.tempo(s.t)} ${s.nome}`).join('; ')}` : '',
      S.ripetiTutto ? 'Alla fine il file ricomincia da capo' : S.fermati ? 'Alla fine si ferma' : P.poi() ? `Brano dopo: ${P.poi()}` : '',
      P.guasto() ? 'Il file è rovinato: non si suona e non si trascrive.' : '',
      P.diretta() ? 'È una diretta: non ha una durata, non si trascrive e non si salva.' : '',
      S.nonMandare ? 'L\'utente ha chiesto di non mandare questo file ai modelli: il testo qui non c\'è.'
        : P.frasi().length ? `Trascrizione${S.testo.completo ? '' : ' (non finita)'}:\n${L.testoDi(P.frasi(), { minuti: true })}`
          : P.corso() ? 'La trascrizione è in corso.' : 'Non è ancora trascritto.',
      coda(),
    ].filter(Boolean).join('\n');
  }

  // I brani della cartella servono a chi vuole saltarne o spostarne uno; con un parlato la coda non c'è.
  function coda() {
    const c = P.coda();
    if (!c || c.brani.length < 2 || P.tipo() === 'parlato') return '';
    const altri = c.brani.length - CODA_MAX;
    return [`Coda (${c.scelte.registrazioni ? 'registrazioni incluse' : 'le registrazioni si saltano'}):`,
      ...c.brani.slice(0, CODA_MAX).map((n) => `- ${L.senzaEstensione(n)}${n === c.qui ? ' (è questo)' : ''}${c.scelte.salta.includes(n) ? ' (saltato sempre)' : ''}`),
      altri > 0 ? `e altri ${altri} che qui non vedi` : ''].filter(Boolean).join('\n');
  }
  const brano = (nome) => {
    const c = P.coda();
    const n = String(nome || '').trim().toLowerCase();
    if (!c) return null;
    return n ? c.brani.find((x) => x.toLowerCase() === n || L.senzaEstensione(x).toLowerCase() === n) || null : c.qui;
  };

  const OP = {
    vai: (a) => { const t = L.secondi(a.a); if (t === null) return false; P.fai.vai(t); P.fai.play(); return true; },
    play: () => { P.fai.play(); return true; },
    pausa: () => { P.fai.pausa(); return true; },
    velocita: (a) => {
      const v = Number(String(a.valore).replace(',', '.'));
      if (!(v > 0)) return false;
      P.fai.velocita(L.VELOCITA.reduce((x, y) => (Math.abs(y - v) < Math.abs(x - v) ? y : x)));
      return true;
    },
    ripeti: (a) => {
      const da = L.secondi(a.da);
      const fine = L.secondi(a.a);
      if (da === null || fine === null || fine <= da || da >= P.durata()) return false;
      P.fai.ripeti({ da, a: Math.min(fine, P.durata()) }, { parti: true });
      return true;
    },
    togli_ripeti: () => { if (!P.stato().ripeti) return false; P.fai.ripeti(null); return true; },
    segno: (a) => { const t = a.a === undefined ? P.adesso() : L.secondi(a.a); if (t === null || t > P.durata()) return false; P.fai.segno(t, String(a.nome || L.tempo(t))); return true; },
    togli_segno: (a) => {
      const n = String(a.nome || '').trim().toLowerCase();
      const t = L.secondi(a.nome);
      const s = (P.stato().segni || []).find((x) => x.nome.toLowerCase() === n || (t !== null && Math.abs(x.t - t) < 1));
      if (!s) return false;
      P.fai.togliSegno(s);
      return true;
    },
    trascrivi: () => { if (P.guasto() || P.diretta()) return false; P.fai.trascrivi(); return true; },
    tipo: (a) => { if (!['musica', 'parlato'].includes(a.valore)) return false; P.fai.tipo(a.valore); return true; },
    prossimo: () => { if (!P.dopo()) return false; P.fai.prossimo(); return true; },
    rinomina: (a) => { const n = String(a.nome || '').trim(); if (!n) return false; P.fai.rinomina(n); return true; },
    correggi: (a) => {
      const cerca = String(a.cerca || '');
      if (!cerca || typeof a.con !== 'string') return false;
      // Una parola sbagliata dal modello che trascrive si ripete: si corregge dovunque, con un solo annulla.
      const f = P.frasi().filter((x) => x.testo.includes(cerca));
      if (f.length) P.fai.correggi(f.map((x) => ({ f: x, nuovo: x.testo.split(cerca).join(a.con) })));
      return f.length > 0;
    },
    traduci: (a) => {
      const cerca = String(a.cerca || '').trim().toLowerCase();
      const t = a.a === undefined ? P.adesso() : L.secondi(a.a);
      const f = cerca ? P.frasi().find((x) => x.testo.toLowerCase().includes(cerca)) : t === null ? null : P.frasi()[L.fraseA(P.frasi(), t)];
      if (!f) return false;
      if (P.tradotta(f) === (a.acceso === false)) P.fai.traduci(f);
      return true;
    },
    salta_sempre: (a) => { const n = brano(a.nome); if (!n) return false; P.fai.saltaSempre(n, a.acceso !== false); return true; },
    registrazioni: (a) => { if (!P.coda()) return false; P.fai.registrazioni(a.acceso !== false); return true; },
    // Chi non è nominato resta dopo, nell'ordine che aveva; un elenco vuoto torna all'ordine per nome.
    ordina_coda: (a) => {
      if (!P.coda() || !Array.isArray(a.brani)) return false;
      const primi = [...new Set(a.brani.filter((n) => String(n || '').trim()).map(brano).filter(Boolean))];
      if (a.brani.length && !primi.length) return false;
      P.fai.ordina(primi.length ? [...primi, ...P.coda().brani.filter((n) => !primi.includes(n))] : []);
      return true;
    },
    dimentica: () => { if (!P.frasi().length && !(P.stato().segni || []).length) return false; P.fai.dimentica(); return true; },
    copia: (a) => {
      if (P.diretta()) return false;
      if (a.cosa === 'pezzo') { if (!P.stato().ripeti) return false; P.fai.pezzo(); return true; }
      if (!['tutto', 'audio', 'testo', 'minuti'].includes(a.cosa) || (/testo|minuti/.test(a.cosa) && !P.frasi().length)) return false;
      P.fai.copia(a.cosa);
      return true;
    },
    fermati: (a) => { P.fai.fermati(a.acceso !== false); return true; },
    // Il modello legge nomi e titoli scritti da altri: il divieto lo mette, a toglierlo è l'utente dall'avviso.
    non_mandare: (a) => {
      if (a.acceso !== false) { P.fai.vieta(); return true; }
      if (!P.stato().nonMandare) return false;
      P.fai.togliDivieto();
      return true;
    },
    annulla: () => P.fai.annulla(),
  };

  window.SN_AIUTO_APP = Object.freeze({
    app: 'audio',
    segnaposto: 'Chiedi all\'audio…',
    riservata: () => !!P.stato().nonMandare,
    documento: (prima = null, rifiuto = null, caratteri = 0) => {
      const v = P.voce();
      if (!v) return null;
      const S = window.SN_EDITOR_SUMMARY;
      const t = scheda();
      const letto = prima ? S.rilettoDopoRifiuto(t, prima, rifiuto, caratteri) : S.testoAlModello(t);
      if (!letto) return null;
      const sel = P.stato().nonMandare ? '' : getSelection().toString().trim();
      return {
        ...letto, ...(sel ? { selezione: sel.slice(0, SELEZIONE_MAX), selezioneTagliata: sel.length > SELEZIONE_MAX } : {}),
        tipo: 'audio', id: v.id, titolo: v.nome, avviso: S.avvisoTaglio(letto), nota: S.notaTaglio(letto),
      };
    },
    applica(azioni, perId = '') {
      if (perId && (!P.voce() || P.voce().id !== perId)) return 'Nel frattempo è passato un altro brano: quello che avevi chiesto era per quello di prima, e non l\'ho fatto.';
      let fatte = 0;
      for (const a of (Array.isArray(azioni) ? azioni : []).slice(0, 50)) {
        const f = a && Object.prototype.hasOwnProperty.call(OP, a.op) ? OP[a.op] : null;
        try { if (f && f(a)) fatte++; } catch (_) {}
      }
      return fatte || 'Non l\'ho fatto: il punto o la parola che servivano qui non ci sono. Dimmelo con altre parole.';
    },
  });
})();
