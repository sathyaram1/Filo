// Ciò che esce dal lettore audio (#3492): la copia, il testo, il pezzo che si ripete, salvati o trascinati fuori.
// L'originale non si tocca mai. Prove: tests/lettore-audio.spec.mjs.

(function (global) {
  'use strict';

  const L = global.SN_LETTORE_AUDIO;
  const A = global.SN_AUDIO_ATTREZZI;
  const PEZZO_MAX_S = 600;

  // `su`: { voce(), stato(), frasi(), titolo(), durata() }
  function crea(su) {
    async function salvaCopia(cosa = 'tutto') {
      const d = su.voce();
      const frasi = su.frasi();
      const usciti = [];
      try {
        if (cosa === 'tutto' || cosa === 'audio') {
          if (d.manca) { if (cosa === 'audio') throw new Error('manca'); } else {
            const r = await fetch(A.indirizzo(d.id));
            if (!r.ok) throw new Error(`audio ${r.status}`);
            A.scarica(await r.blob(), d.nome);
            usciti.push('l\'audio');
          }
        }
        if (cosa !== 'audio' && frasi.length) {
          const minuti = cosa === 'minuti';
          A.scarica(new Blob([`${L.testoDi(frasi, { minuti })}\n`], { type: 'text/plain;charset=utf-8' }), `${su.titolo()}.txt`);
          usciti.push(`il testo${minuti ? ' coi minuti' : ''}${frasi.some((f) => f.corretta) ? ', con le tue correzioni' : ''}`);
        }
        A.avviso(`Copia nei Download: ${usciti.join(' e ')}.${(su.stato().velocita || 1) !== 1 && usciti[0] === 'l\'audio' ? ' La velocità cambia solo l\'ascolto, il file resta a 1×.' : ''}`);
      } catch (_) { A.avviso('Non sono riuscito a salvare la copia.', { label: 'Riprova', fn: () => salvaCopia(cosa) }); }
    }

    // Un pezzo si trascina fuori solo se il suo file è già pronto: il trascinamento non aspetta.
    let pezzo = null;
    let attesa = null;
    const nomePezzo = (p) => `${su.titolo()} ${L.tempo(p.da)}-${L.tempo(p.a)}`.replace(/:/g, '.') + '.wav';
    function preparaPezzo() {
      clearTimeout(attesa);
      if (pezzo) { URL.revokeObjectURL(pezzo.url); pezzo = null; }
      const p = su.stato().ripeti;
      if (p && p.a - p.da <= PEZZO_MAX_S) attesa = setTimeout(() => filePezzo().catch(() => {}), 500);
    }
    async function filePezzo() {
      const p = su.stato().ripeti;
      const { id } = su.voce();
      if (pezzo && pezzo.id === id && pezzo.da === p.da && pezzo.a === p.a) return pezzo;
      const blob = await A.wavDi(id, su.durata(), p.da, p.a);
      if (su.stato().ripeti !== p) throw new Error('cambiato');
      pezzo = { ...p, id, blob, url: URL.createObjectURL(blob) };
      return pezzo;
    }
    async function salvaPezzo() {
      const p = su.stato().ripeti;
      try { A.scarica((await filePezzo()).blob, nomePezzo(p)); A.avviso(`Il pezzo ${L.tempo(p.da)}–${L.tempo(p.a)} è nei Download.`); } catch (_) { A.avviso('Non sono riuscito a salvare il pezzo.', { label: 'Riprova', fn: salvaPezzo }); }
    }
    const testoPezzo = (p) => {
      const f = su.frasi().filter((x) => x.da < p.a - 0.1 && x.a > p.da + 0.1);
      return f.length ? `«${L.testoDi(f)}» (${su.titolo()}, ${L.tempo(p.da)}–${L.tempo(p.a)})` : `${su.titolo()}, ${L.tempo(p.da)}–${L.tempo(p.a)}`;
    };
    function portaFuori(e) {
      const p = su.stato().ripeti;
      if (!p) { e.preventDefault(); return; }
      e.dataTransfer.setData('text/plain', testoPezzo(p));
      if (pezzo) e.dataTransfer.setData('DownloadURL', `audio/wav:${nomePezzo(p)}:${pezzo.url}`);
      e.dataTransfer.effectAllowed = 'copy';
    }
    return { salvaCopia, preparaPezzo, salvaPezzo, copiaPezzo: () => A.copia(testoPezzo(su.stato().ripeti)), portaFuori };
  }

  global.SN_AUDIO_ESCE = { crea };
})(window);
