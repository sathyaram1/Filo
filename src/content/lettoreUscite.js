// Ciò che esce dal lettore video (#3491): il salvataggio detto sul video dall'inizio alla fine, cosa delle modifiche resta
// fuori, il video condiviso o trascinato. La riga della home col video davanti non si vede: qui niente finisce in silenzio.

(function (global) {
  'use strict';

  const OGNI_MS = 400;
  const NON_RIUSCITO = 'Non sono riuscito a salvarlo.';

  // `op`: le domande al main; `nota`: il nodo della riga che passa; `s`: le modifiche del lettore; `peso()`: quanto pesa
  // il video, 0 se non si sa; `durata()`; `annulli`: la pila di Ctrl+Z.
  function crea({ op, nota, s, v, info, durata, peso, annulli }) {
    const L = global.SN_LETTORE_VIDEO;
    const { el } = global.SN_LETTORE_PANNELLI;
    const uscita = { formato: 'originale', qualita: 'normale', conModifiche: false };

    let timerNota = null;
    let ultima = 0;
    function avvisa(testo, tasto = '', fai = null, ms = 8000) {
      clearTimeout(timerNota);
      ultima += 1;
      nota.replaceChildren(el('span', 'lv-nota-testo', testo));
      if (tasto) {
        const b = el('button', 'lv-nota-tasto', tasto);
        b.addEventListener('click', (e) => { if (!e.isTrusted) return; nota.hidden = true; fai(); });
        nota.append(b);
      }
      nota.hidden = false;
      if (ms) timerNota = setTimeout(() => { nota.hidden = true; }, ms);
      return ultima;
    }

    const ricorda = (id) => {
      if (!id) return;
      annulli.push(() => op('annulla-uscita', { id }).then((r) => { if (r && r.ok) avvisa('Tolto dai Download.'); else avvisa((r && r.frase) || 'Il file non si è tolto dai Download.'); }));
    };

    // Un salvataggio, da quando si preme a come finisce. `coda`: cosa non ci entra, col suo rimedio; `rifai`: «Riprova».
    let giro = 0;
    async function salva(quale, dati = {}, { coda = '', rimedio = '', rimedia = null, rifai = null } = {}) {
      giro += 1;
      const mio = giro;
      let mia = 0;
      let finito = false;
      const scrivi = (t, ms = 0) => { if (mio === giro) mia = coda ? avvisa(`${t} · ${coda}`, rimedio, rimedia, ms) : avvisa(t, '', null, ms); };
      scrivi('Salvo…');
      (async () => {
        for (let prima = ''; !finito;) {
          await new Promise((ok) => setTimeout(ok, OGNI_MS));
          const a = finito ? null : await op('uscita');
          if (finito || !a || !a.ok || a.nota === prima) continue;
          prima = a.nota;
          scrivi(a.nota);
        }
      })();
      const r = await op(quale, dati);
      finito = true;
      if (r && r.ok) {
        ricorda(r.id);
        scrivi(`Salvato nei Download: ${r.file}`, 8000);
      } else if (r && r.annullato) {
        if (mio === giro && mia === ultima) nota.hidden = true;
      } else {
        const frase = (r && r.frase) || NON_RIUSCITO;
        if (mio === giro) avvisa(frase, 'Riprova', rifai || (() => salva(quale, { ...dati, daChat: false }, { coda, rimedio, rimedia })), 20000);
        return { ...r, ok: false, frase };
      }
      return r;
    }

    function daScrivere({ conModifiche = uscita.conModifiche, qualita = uscita.qualita } = {}) {
      const m = {};
      if (s.ruota) m.ruota = s.ruota;
      if (qualita !== 'normale') m.qualita = qualita;
      if (conModifiche && s.specchio) m.specchia = true;
      if (conModifiche && s.velocita !== 1) m.velocita = s.velocita;
      return m;
    }
    // «Rotazione e specchio non sono nel file», «La rotazione non è nel file», '' se c'è tutto.
    function fuori(dove, { giro: conGiro = false } = {}) {
      const nomi = [conGiro && s.ruota ? 'la rotazione' : '', s.velocita !== 1 ? 'la velocità' : '', s.specchio ? 'lo specchio' : ''].filter(Boolean);
      if (!nomi.length) return '';
      const nudi = nomi.map((n) => n.replace(/^l[ao] /, ''));
      const testo = nomi.length > 1 ? `${nudi.slice(0, -1).join(', ')} e ${nudi[nudi.length - 1]}` : nomi[0];
      return `${testo.charAt(0).toUpperCase()}${testo.slice(1)} non ${nomi.length > 1 ? 'sono' : 'è'} ${dove}`;
    }
    const fuoriDallaCopia = () => (uscita.conModifiche ? '' : fuori('nella copia'));
    const pesoDi = (secondi, qualita = uscita.qualita) => L.pesoStimato({ secondi, durata: durata(), peso: peso(), qualita, velocita: uscita.conModifiche ? s.velocita : 1 });

    // Il video uscito com'era in partenza: lo si dice, con la strada per averlo com'è sullo schermo.
    function avvisaOriginale(frase, coseFuori) {
      if (!coseFuori) { if (frase) avvisa(frase, '', null, 12000); return; }
      const testo = frase ? `${frase} ${coseFuori}.` : `${coseFuori}.`;
      if (!info.taglia) { avvisa(testo, '', null, 12000); return; }
      avvisa(testo, 'Salva una copia', () => { uscita.conModifiche = true; salva('copia', { modifiche: daScrivere() }); }, 15000);
    }

    // Il video di un link com'è: la finestra «Salva con nome» chiede dove, e può finire in un'altra cartella o in niente.
    async function salvaDalWeb(coda, rimedia, daChat = false) {
      if (coda && !daChat) avvisa(`${coda}.`, 'Metticeli', rimedia);
      const r = (await global.SN_ACTIONS.downloadMedia(v)) || { ok: false };
      if (r.annullato) return { ok: false, annullato: true, frase: 'Salvataggio annullato: la copia non c’è.' };
      if (!r.ok) {
        if (r.annunciato) avvisa(NON_RIUSCITO, 'Riprova', () => salvaDalWeb(coda, rimedia), 20000);
        return { ok: false, frase: 'La copia non è uscita.' };
      }
      if (r.annunciato && !coda) avvisa(`Salvato: ${r.percorso.split(/[\\/]/).pop()}`);
      return { ok: true, frase: r.percorso ? 'La copia è salvata nella cartella scelta nella finestra.' : 'La copia è salvata.' };
    }

    async function condividi(daChat = false) {
      if (!info.percorso && !daChat) {
        await global.SN_ACTIONS.shareMedia(v);
        avvisaOriginale('', fuori('nel collegamento', { giro: true }));
        return { ok: true };
      }
      const r = await op('condividi', { daChat });
      if (!r || !r.ok) { const frase = (r && r.frase) || 'Non sono riuscito a condividere il video.'; avvisa(frase); return { ok: false, frase }; }
      avvisaOriginale(r.frase, fuori(info.percorso ? 'nel file' : 'nel collegamento', { giro: true }));
      return r;
    }

    // Girato, il main ne prepara la copia prima che la si trascini; si aspetta che il giro si fermi, uno per tutti i clic.
    let timerGira = null;
    function girato() {
      clearTimeout(timerGira);
      if (info.percorso && s.ruota) timerGira = setTimeout(() => op('gira', { ruota: s.ruota }), 700);
    }
    async function trascina() {
      const r = await op('trascina', { ruota: s.ruota });
      if (!r || !r.ok) { if (r && r.frase) avvisa(r.frase); return; }
      avvisaOriginale('', fuori('nel file trascinato', { giro: !r.girato }));
    }

    return { uscita, avvisa, salva, salvaDalWeb, daScrivere, fuori, fuoriDallaCopia, pesoDi, avvisaOriginale, manda: condividi, girato, trascina };
  }

  global.SN_LETTORE_USCITE = { crea };
})(typeof globalThis !== 'undefined' ? globalThis : self);
