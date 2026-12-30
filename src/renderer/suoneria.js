// La suoneria di timer e sveglie nella fila delle schede: suona qui perché la shell c'è sempre, e una scadenza coglie
// l'utente su una scheda qualunque. L'avviso ferma al clic; il tasto destro ha le altre scelte (#2097). Non decide i
// tempi della suoneria (src/shared/suoneriaTempi.js) né le scadenze (il main, src/shared/filoMemory.js).

(function (g) {
  'use strict';

  function testoSuoneria(list) {
    if (list.length > 1) return `${list.length} scadenze`;
    const t = list[0];
    if (t.kind === 'alarm') return t.label ? `Sveglia — ${t.label}` : 'Sveglia';
    return t.label ? `${t.label} — scaduto` : 'Timer scaduto';
  }
  const nomeDi = (t) => String(t.label || (t.kind === 'alarm' ? 'Sveglia' : 'Timer'));

  // Le voci del tasto destro sull'avviso, per le scadenze che suonano adesso. `azione(i)`: il codice della voce.
  // Il menu fa un'icona sola delle voci con lo stesso disegno, e nasconde le altre: qui ognuna ha il suo, o resta scritta.
  function vociDelMenu(list) {
    const voci = [{ type: 'griglia', oggetto: 'suoneria', di: testoSuoneria(list) }];
    const molte = list.length > 1;
    list.forEach((t, i) => voci.push({ label: molte ? `Ferma «${nomeDi(t)}»` : 'Ferma', verbo: 'stop', action: `suoneria:ferma:${i}`, ...(molte ? { dato: true } : {}) }));
    const voce = (c) => ({ label: c.label, verbo: c.verbo, ...(c.icona ? { icon: c.icona } : {}), action: `suoneria:${c.cosa}${c.minuti ? `:${c.minuti}` : ''}` });
    const sc = g.SN_SUONERIA_TEMPI.scelte({ timer: list.some((t) => t.kind !== 'alarm') });
    voci.push(...sc.filter((c) => c.cosa !== 'preferenze').map(voce));
    const sveglie = list.every((t) => t.kind === 'alarm');
    if (list.some((t) => t.chat)) voci.push({ label: 'Apri nel filo', verbo: 'openTab', action: 'suoneria:filo' });
    voci.push({ label: sveglie ? 'Apri le sveglie' : 'Apri i timer', verbo: 'openTab', icon: sveglie ? 'alarm' : 'timer', action: 'suoneria:home' });
    voci.push(...sc.filter((c) => c.cosa === 'preferenze').map(voce));
    return voci;
  }

  // api: window.filoShell. setIcon e volumeValido sono della shell. apriHome(): porta davanti la home, o ne apre una.
  function crea({ api, setIcon, volumeValido, apriHome }) {
    const MSG = (g.SN_MSG && g.SN_MSG.MSG) || {};
    const ringBtn = document.getElementById('ring-indicator');
    const ringLabel = document.getElementById('ring-ind-label');
    setIcon(document.getElementById('ring-ind-icon'), 'alarm', 15);
    // Il tono arriva dalle impostazioni (già fuse coi valori di serie): prima, ring() usa il suo di riserva.
    let ringTone = null;
    let ringVolume = 100;
    let ringDurate = g.SN_SUONERIA_TEMPI.durate(null);
    let suonano = [];
    let ringWake = null;
    // La suoneria si calma da sola (#1267): suona, poi un bip al minuto, poi tace finché qualcuno non preme Ferma.
    const ringRegia = g.SN_SUONERIA_TEMPI.regia({
      ring: (tono, vol) => g.SN_SOUNDS && g.SN_SOUNDS.ring(tono, vol),
      bip: (tono, vol) => g.SN_SOUNDS && g.SN_SOUNDS.bip(tono, vol),
      silenzio: () => g.SN_SOUNDS && g.SN_SOUNDS.silence(),
    });

    function applyRingTone(settings) {
      const s = settings || {};
      const tones = g.SN_SOUNDS && g.SN_SOUNDS.TONES;
      if (typeof s.timerRingtone === 'string' && tones && tones[s.timerRingtone]) ringTone = s.timerRingtone;
      ringVolume = volumeValido(s.timerRingtoneVolume);
      ringDurate = g.SN_SUONERIA_TEMPI.durate(s);
    }

    // Il watcher del main ricontrolla ogni pochi secondi: sentire la suoneria cinque secondi dopo lo zero è attrito,
    // quindi ci svegliamo sulla scadenza.
    function programmaRisveglio(timers) {
      if (ringWake) { clearTimeout(ringWake); ringWake = null; }
      let primo = Infinity;
      for (const t of timers) {
        if (!t || t.ringing || t.paused) continue;
        const ms = new Date(t.endsAt).getTime() - Date.now();
        if (Number.isFinite(ms) && ms < primo) primo = ms;
      }
      if (primo === Infinity) return;
      ringWake = setTimeout(refreshRinging, Math.min(60000, Math.max(250, primo + 150)));
    }

    // `mio` lo decide il main: fra le finestre che vedono la stessa scadenza ne suona una sola. Il pulsante invece sta
    // in tutte, perché l'utente può essere davanti a una qualunque e il gesto per far smettere non si cerca.
    function applyRinging(timers, mio) {
      const tutti = Array.isArray(timers) ? timers : [];
      programmaRisveglio(tutti);
      const list = tutti.filter((t) => t && t.ringing);
      suonano = list;
      const acceso = list.length > 0;
      if (ringBtn) ringBtn.hidden = !acceso;
      if (acceso && ringLabel) ringLabel.textContent = testoSuoneria(list);
      const f = acceso && mio !== false ? g.SN_SUONERIA_TEMPI.faseDi(list, Date.now(), ringDurate) : null;
      if (f) ringRegia.applica(f.scaduto, ringDurate, ringTone, ringVolume);
      else ringRegia.applica(null);
      // Zittire resta immediato anche se la regia non suonava (una suoneria partita prima di lei).
      if (!f && g.SN_SOUNDS && g.SN_SOUNDS.isRinging()) g.SN_SOUNDS.silence();
    }

    // Ogni finestra chiede le SUE scadenze: quella incognito vede solo le proprie (i timer non sono fra le chiavi che
    // eredita dal disco), quindi nessuna scadenza può squillare in due finestre insieme.
    function refreshRinging() {
      const type = MSG.FILO_GET_TIMERS;
      if (!type) return;
      api.message({ type })
        .then((r) => applyRinging(r && r.ok ? r.timers : [], !r || r.suona !== false))
        .catch(() => {});
    }

    if (typeof api.onBroadcast === 'function') {
      api.onBroadcast((m) => { if (m?.type === MSG.FILO_LIVE_UPDATED) refreshRinging(); });
    }

    // Zittisci subito, poi chiedi: l'attesa della risposta è attrito su un gesto che esiste per far smettere un rumore.
    function aTutte(ids, msg) {
      const resto = suonano.filter((t) => !ids.includes(t.id));
      applyRinging(resto, resto.length ? undefined : false);
      Promise.all(ids.map((id) => api.message({ ...msg, id }).catch(() => {}))).then(refreshRinging);
    }

    if (ringBtn) {
      ringBtn.addEventListener('click', () => {
        if (MSG.FILO_STOP_TIMER_ALARM) aTutte(suonano.map((t) => t.id), { type: MSG.FILO_STOP_TIMER_ALARM });
      });
    }

    // `giro` scarta la scelta di un menu di prima; le voci valgono per le scadenze che suonavano all'apertura.
    const menu = { giro: 0, list: [] };
    function apriMenu(x, y) {
      if (!suonano.length) return false;
      menu.giro += 1;
      menu.list = suonano.slice();
      api.popupMenu(vociDelMenu(menu.list), Math.round(x), Math.round(y));
      return true;
    }
    if (ringBtn) {
      ringBtn.addEventListener('contextmenu', (e) => {
        e.preventDefault();
        if (e.isTrusted) apriMenu(e.clientX, e.clientY);
      });
    }
    if (api.onMenuAction) {
      api.onMenuAction((action) => {
        const a = String(action || '');
        if (!a.startsWith('suoneria:')) return;
        const list = menu.list;
        menu.list = [];
        if (!list.length) return;
        const [, cosa, arg] = a.split(':');
        if (cosa === 'ferma') { const t = list[Number(arg)]; if (t) aTutte([t.id], { type: MSG.FILO_STOP_TIMER_ALARM }); return; }
        if (cosa === 'posponi') { aTutte(list.map((t) => t.id), { type: MSG.FILO_SNOOZE_TIMER, minuti: Number(arg) }); return; }
        if (cosa === 'ripeti') { aTutte(list.filter((t) => t.kind !== 'alarm').map((t) => t.id), { type: MSG.FILO_REPEAT_TIMER }); return; }
        if (cosa === 'filo') {
          const chat = (list.find((t) => t.chat) || {}).chat;
          if (!chat) return;
          // Se una scheda la sta già mostrando si va lì; se no si riapre in una home (#525).
          Promise.resolve(api.message({ type: MSG.FILO_CHAT_FOCUS, id: chat })).catch(() => null).then((r) => {
            if (!(r && r.portato)) api.tabs.open(`filo://newtab/?chat=${encodeURIComponent(chat)}`);
          });
          return;
        }
        if (cosa === 'home') { apriHome(); return; }
        if (cosa === 'preferenze') api.tabs.open(g.SN_SUONERIA_TEMPI.PREFERENZA_SUONERIA);
      });
    }

    return { applyRingTone, refreshRinging, apriMenu };
  }

  g.SN_SUONERIA_SHELL = { crea, vociDelMenu, testoSuoneria };
})(typeof globalThis !== 'undefined' ? globalThis : self);
