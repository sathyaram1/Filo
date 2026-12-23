// I tasti che disfano ciò che Filo ha fatto ai file dalla chat: «Annulla» dopo una rinomina, «Rimetti» dopo il cestino.
// Non tocca il DOM al caricamento e non decide quando comparire: lo dice SN_RIGHE_ATTIVITA (bottoneSotto).
(function (global) {
  'use strict';

  const { MSG } = global.SN_MSG;
  const pulito = (s) => String(s == null ? '' : s).trim();

  function crea({ send, chatDelTasto, firmaDelBottone, ricordaIlBottone }) {
    function tasto(testo, titolo, spento) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'dash-action-btn';
      btn.textContent = testo;
      btn.title = titolo;
      btn.disabled = !!spento;
      return btn;
    }
    const primoNo = (esiti) => esiti.find((e) => e && !e.ok);

    // Rimette i nomi di prima di TUTTI i file del lotto.
    function rimettiNomi(a, chat = '') {
      const o = a && a._output;
      let fatti = o && Array.isArray(o.rinominati) ? o.rinominati : [];
      if (!fatti.length) return null;
      const btn = tasto(o.rimessi ? '↺ Nomi di prima rimessi' : '↺ Annulla',
        fatti.length === 1 ? `Rimetti «${fatti[0].prima}»` : `Rimetti i nomi di prima ai ${fatti.length} file`, o.rimessi);
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        const prima = firmaDelBottone(a);
        let r = null;
        try { r = await send({ type: MSG.FILE_RIMETTI_NOMI, coppie: fatti.map((x) => ({ attuale: x.a, prima: x.prima })), chat: chatDelTasto(chat) }); } catch (_) { r = null; }
        const esiti = r && Array.isArray(r.esiti) ? r.esiti : [];
        const ok = esiti.filter((e) => e && e.ok).length;
        if (ok && ok === fatti.length) {
          o.rimessi = true;
          btn.textContent = '↺ Nomi di prima rimessi';
          ricordaIlBottone(a, chat, prima);
          return;
        }
        btn.disabled = false;
        const primo = primoNo(esiti);
        btn.textContent = ok ? `↺ Rimessi ${ok} su ${fatti.length}: riprova` : '↺ Annulla non riuscito: riprova';
        if (primo && primo.frase) btn.title = primo.frase;
        // Quelli già rimessi non si rimettono due volte: alla prossima pressione restano solo gli altri.
        const rimasti = fatti.filter((x, i) => !(esiti[i] && esiti[i].ok));
        o.rinominati = rimasti;
        fatti = rimasti;
        if (ok) ricordaIlBottone(a, chat, prima);
      });
      return btn;
    }

    const nomeDi = (f) => String(f.percorso).split(/[\\/]/).filter(Boolean).pop() || String(f.percorso);
    const cartellaDi = (f) => String(f.percorso).replace(/[\\/][^\\/]*[\\/]?$/, '') || '/';

    // Riporta dal cestino tutto ciò che questa risposta ci ha messo (#1909.2).
    function rimettiFile(a, chat = '') {
      const o = a && a._output;
      let restano = o && Array.isArray(o.cestinati) ? o.cestinati : [];
      if (!restano.length) return null;
      const quanti = restano.length;
      const cambiati = [];
      const btn = tasto('', '', false);
      const fatto = () => {
        btn.disabled = true;
        const come = String(o.rimessoCome || '');
        btn.textContent = come ? '↺ Rimesso con un altro nome' : `↺ ${quanti === 1 ? 'Rimesso al suo posto' : 'Rimessi al loro posto'}`;
        // Il posto se l'era preso un altro file: quello non si tocca, e il nome nuovo si legge qui.
        btn.title = come ? `Ora si chiama «${come}»: il nome di prima era già preso`
          : cambiati.length ? `Il nome di prima era già preso: ora si chiamano ${cambiati.map((n) => `«${n}»`).join(', ')}` : '';
      };
      if (o.rimessi) { fatto(); return btn; }
      btn.textContent = '↺ Rimetti';
      btn.title = quanti === 1 ? `Rimetti «${nomeDi(restano[0])}» in ${cartellaDi(restano[0])}` : `Rimetti i ${quanti} elementi dov'erano`;
      btn.addEventListener('click', async () => {
        if (btn.disabled) return;
        btn.disabled = true;
        const prima = firmaDelBottone(a);
        let r = null;
        try { r = await send({ type: MSG.FILE_RIMETTI_DAL_CESTINO, file: restano.map(({ percorso, ino, quando }) => ({ percorso, ino, quando })), chat: chatDelTasto(chat) }); } catch (_) { r = null; }
        const esiti = r && Array.isArray(r.esiti) ? r.esiti : [];
        const ok = esiti.filter((e) => e && e.ok).length;
        for (const e of esiti) if (e && e.ok && e.cambiato) cambiati.push(e.nome);
        if (ok && ok === restano.length) {
          o.rimessi = true;
          if (quanti === 1 && cambiati.length) o.rimessoCome = cambiati[0];
          fatto();
          ricordaIlBottone(a, chat, prima);
          return;
        }
        btn.disabled = false;
        const perche = pulito((primoNo(esiti) || {}).perche) || 'Filo non è riuscito a prenderlo dal cestino';
        const corto = perche.split(':')[0];
        const no = restano.length === 1 ? 'Non rimesso' : 'Non rimessi';
        btn.textContent = ok ? `↺ Rimessi ${ok} su ${restano.length}: riprova` : `↺ ${no}, ${corto}: riprova`;
        btn.title = perche;
        restano = restano.filter((x, i) => !(esiti[i] && esiti[i].ok));
        o.cestinati = restano;
        if (ok) ricordaIlBottone(a, chat, prima);
      });
      return btn;
    }

    return { rimettiNomi, rimettiFile };
  }

  const motivo = (o, frase) => {
    const f = o && Array.isArray(o.falliti) && o.falliti[0];
    return f && f.perche ? `${frase}: ${pulito(f.perche)}` : frase;
  };
  const motivoNessunaEliminazione = (o) => motivo(o, 'Non cancellato');
  const motivoNessunaRinomina = (o) => motivo(o, 'Non rinominati');

  global.SN_DASH_TASTI_FILE = { crea, motivoNessunaEliminazione, motivoNessunaRinomina };
})(typeof globalThis !== 'undefined' ? globalThis : window);
