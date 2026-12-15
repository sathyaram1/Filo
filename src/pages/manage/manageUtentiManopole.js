// Gestione → Utenti: le manopole del limite settimanale (#3148 § 8), con la formula accanto al limite. Nomi, limiti e
// spiegazioni stanno in src/shared/manopoleLimite.js; il comportamento di un campo in src/shared/campoNumero.js.
// Non legge la vista da sé: la riceve da manageUtenti.js (riempi), che le passa menu e frasi d'errore.
(function () {
  'use strict';

  const { MSG } = window.SN_MSG;
  const ML = window.SN_MANOPOLE_LIMITE;

  function soldi(n) {
    if (n == null || !Number.isFinite(Number(n))) return '—';
    return `${new Intl.NumberFormat('it-IT', { useGrouping: true, maximumFractionDigits: 2 }).format(Number(n))} $`;
  }

  function el(tag, classe, testo) {
    const e = document.createElement(tag);
    if (classe) e.className = classe;
    if (testo != null) e.textContent = testo;
    return e;
  }

  // `apriMenu(voci, x, y, di, { spiegazione, elemento })`, `fraseGuasto(raw)`, `caselle`, `dopoSalva()`.
  function crea({ apriMenu, copia, fraseGuasto, caselle, dopoSalva }) {
    const CN = window.SN_CAMPO_NUMERO;
    const scatola = document.getElementById('ownerKnobs');
    const campi = new Map();
    let cfg = {};
    let chiaviScritte = -1;
    let formula = null;

    // L'esito dopo «Salvato.»: se il limite è già arrivato alle chiavi, o quando ci arriverà.
    function direApplicate(campo, msgEl, a) {
      if (a && a.ok) {
        const n = (a.errori || []).length;
        campo.dillo(n ? `Salvato. Arrivato alle chiavi, con ${n === 1 ? 'un errore' : `${n} errori`} nel giro: li trovi in fondo alla pagina.`
          : 'Salvato e arrivato alle chiavi.', n ? 'is-error' : 'is-ok');
        return;
      }
      campo.dillo('Salvato. Alle chiavi arriva col giro dell’ora: adesso il server non ha risposto. ', 'is-error');
      const b = el('button', 'sn-btn sn-btn-secondary', 'Applica ora');
      b.type = 'button';
      b.title = 'Porta le manopole alle chiavi adesso';
      b.addEventListener('click', async () => {
        b.disabled = true;
        const r = await chrome.runtime.sendMessage({ type: MSG.WALLET_OWNER_APPLICA_MANOPOLE }).catch(() => null);
        direApplicate(campo, msgEl, r && r.ok ? r.applicate : null);
        dopoSalva();
      });
      msgEl.appendChild(b);
    }

    async function scrivi(patch, leggi) {
      const r = await chrome.runtime.sendMessage({ type: MSG.WALLET_OWNER_KNOBS_SET, patch }).catch(() => null);
      if (!(r && r.ok)) {
        if (r && r.error) console.warn('[gestione/utenti] manopola non salvata:', r.error);
        // Un valore fuori regola torna dal main con la regola scritta: quella si mostra com'è.
        const e = String((r && r.error) || '');
        return { ok: false, errore: /: (fra|un numero|ci vuole|almeno|al massimo|acceso)/.test(e) ? e.replace(/[.\s]+$/, '') : fraseGuasto(e) };
      }
      if (r.knobs) cfg = { ...cfg, ...Object.fromEntries(Object.entries(r.knobs).filter(([, v]) => v != null)) };
      return { ok: true, valore: leggi(r.knobs || {}), applicate: r.applicate };
    }

    // Un campo numerico con Salva, Rimetti com'era e la sua riga d'esito; `scriviValore(v)` → esito di `scrivi`.
    function campoNumerico({ id, regole, contenitore, scriviValore, prima = [] }) {
      const input = el('input');
      input.type = 'number';
      input.id = id;
      input.autocomplete = 'off';
      const salva = el('button', 'sn-btn', 'Salva');
      salva.type = 'button';
      salva.id = `${id}-salva`;
      const rimetti = el('button', 'sn-btn sn-btn-secondary', 'Rimetti com’era');
      rimetti.type = 'button';
      rimetti.id = `${id}-rimetti`;
      const msg = el('p', 'sn-wallet-msg sn-manopola-msg');
      msg.id = `${id}-msg`;
      msg.setAttribute('role', 'status');
      msg.hidden = true;
      contenitore.append(...prima, input, salva, rimetti);
      let ultime = null;
      const campo = CN.collega({
        input, salvaBtn: salva, rimetti, msg, regole,
        salva: async (v) => { const r = await scriviValore(v); ultime = r.applicate; return r; },
        onSalva: () => { direApplicate(campo, msg, ultime); dopoSalva(); },
      });
      // Un numero a metà vale altro e ha effetto per tutti: parte alla pausa lunga o all'uscita, mai storto.
      caselle.registra(id, (avvisi) => {
        if (campo.stato().pulito) return;
        if (!avvisi && !CN.controllaCampo(input, regole).ok) return;
        campo.salvaOra({ riprendiIlFuoco: false }).catch(() => {});
      });
      input.addEventListener('input', (e) => {
        if (campo.stato().pulito) caselle.spedita(id);
        else caselle.cambiato(id, e, { pausa: window.SN_CASELLE.PAUSA_LUNGA_MS });
      });
      campi.set(id, { campo, input });
      return { campo, input, msg };
    }

    // Il tasto destro su una manopola la spiega, e dà le azioni che ha senso farle.
    function conSpiegazione(riga, aiuto, voci) {
      riga.addEventListener('contextmenu', (ev) => {
        ev.preventDefault();
        apriMenu(voci(), ev.clientX, ev.clientY, null, { spiegazione: aiuto, elemento: riga });
      });
    }

    function rigaManopola(chiave, etichetta, aiuto) {
      const riga = el('div', 'sn-manopola');
      riga.dataset.chiave = chiave;
      const label = el('label', '', etichetta);
      label.setAttribute('for', `knob-${chiave}`);
      label.title = aiuto;
      const controlli = el('div', 'sn-manopola-riga');
      riga.append(label, controlli);
      scatola.appendChild(riga);
      return { riga, controlli };
    }

    function costruisciNumeriche() {
      for (const k of ML.NUMERICHE) {
        const { riga, controlli } = rigaManopola(k.chiave, k.etichetta, k.aiuto);
        const regole = { min: k.min, max: k.max, intero: k.intero, etichetta: k.etichetta };
        const { campo, input, msg } = campoNumerico({
          id: `knob-${k.chiave}`, regole, contenitore: controlli,
          scriviValore: (v) => scrivi({ [k.chiave]: v }, (kn) => kn[k.chiave]),
        });
        if (k.unita) input.after(el('span', 'sn-manopola-unita', k.unita));
        riga.appendChild(msg);
        const voci = () => [
          ['Copia il valore', () => copia(String(input.value))],
          ...(campo.stato().disfabile ? [['Rimetti com’era', () => { campo.rimettiOra().catch(() => {}); }]] : []),
          ...(k.chiave === 'limiteSettimanaleUsd' && formula && !formula.disabled ? [['Usa il valore della formula', () => formula.click()]] : []),
        ];
        conSpiegazione(riga, k.aiuto, voci);
        if (k.chiave === 'limiteSettimanaleUsd') {
          formula = el('button', 'sn-manopola-formula', 'la formula dà —');
          formula.type = 'button';
          formula.id = 'knob-limite-formula';
          formula.addEventListener('click', () => {
            const v = formula.dataset.valore;
            if (!v) return;
            input.value = v;
            input.dispatchEvent(new Event('input', { bubbles: true }));
            input.focus();
          });
          controlli.appendChild(formula);
        }
      }
    }

    // Le chiavi Anthropic: la lista si scrive intera, il server rifiuta una lista a metà.
    let bloccoChiavi = null;
    function scriviChiavi(lista) { return scrivi({ chiaviAnthropic: lista }, (kn) => kn.chiaviAnthropic); }
    function chiaviOra() { return (Array.isArray(cfg.chiaviAnthropic) ? cfg.chiaviAnthropic : []).map((k) => ({ ...k })); }
    function costruisciChiavi() {
      const lista = chiaviOra();
      chiaviScritte = lista.length;
      if (!bloccoChiavi) {
        bloccoChiavi = rigaManopola('chiaviAnthropic', 'Chiavi Anthropic', ML.AIUTO_CHIAVE).riga;
        bloccoChiavi.querySelector('label').removeAttribute('for');
      }
      for (const id of [...campi.keys()]) if (id.startsWith('knob-chiave-')) { caselle.spedita(id); campi.delete(id); }
      for (const n of bloccoChiavi.querySelectorAll('.sn-manopola-chiave, .sn-manopola-msg')) n.remove();
      bloccoChiavi.querySelector('.sn-manopola-riga').hidden = true;
      lista.forEach((k, i) => {
        const riga = el('div', 'sn-manopola-chiave');
        riga.dataset.indice = String(i);
        const prima = [el('span', 'sn-manopola-unita', `${i + 1}.`)];
        const parte = (campoNome, regole, unita, testa) => {
          const box = el('span', 'sn-manopola-riga');
          const { campo, input, msg } = campoNumerico({
            id: `knob-chiave-${i}-${campoNome}`, regole: { ...regole, etichetta: `Chiave ${i + 1}, ${regole.etichetta.toLowerCase()}` },
            contenitore: box, prima: [el('span', 'sn-manopola-unita', testa)],
            scriviValore: (v) => {
              const nuova = chiaviOra();
              nuova[i] = { ...nuova[i], [campoNome]: v };
              return scriviChiavi(nuova).then((r) => (r.ok ? { ...r, valore: Array.isArray(r.valore) && r.valore[i] ? r.valore[i][campoNome] : v } : r));
            },
          });
          if (unita) box.appendChild(el('span', 'sn-manopola-unita', unita));
          campo.mostra(k[campoNome], { daCapo: true });
          riga.appendChild(box);
          return { campo, input, msg };
        };
        riga.append(...prima);
        const g = parte('rinnovoGiorno', ML.RINNOVO, '', 'rinnovo il giorno');
        const u = parte('importoUsd', ML.IMPORTO, '$', 'importo');
        bloccoChiavi.append(riga, g.msg, u.msg);
        conSpiegazione(riga, ML.AIUTO_CHIAVE, () => [
          ['Copia l’importo', () => copia(String(u.input.value))],
          ...(chiaviOra().length < ML.CHIAVI_MAX ? [['Aggiungi una chiave', () => cambiaChiavi([...chiaviOra(), { rinnovoGiorno: 1, importoUsd: 0 }], g.campo)]] : []),
          ...(chiaviOra().length > 1 ? [['Togli questa chiave', () => cambiaChiavi(chiaviOra().filter((_, j) => j !== i), g.campo)]] : []),
        ]);
      });
    }
    async function cambiaChiavi(lista, campo) {
      campo.dillo('Salvo…', null);
      const r = await scriviChiavi(lista);
      if (!r.ok) { campo.dillo(`Non salvato: ${r.errore}.`, 'is-error'); return; }
      costruisciChiavi();
      dopoSalva();
    }

    let ripiego = null;
    function costruisciRipiego() {
      const { riga, controlli } = rigaManopola('ripiegoPagamento', 'Ripiego a pagamento', ML.AIUTO_RIPIEGO);
      riga.querySelector('label').setAttribute('for', 'knob-ripiegoPagamento');
      ripiego = el('input');
      ripiego.type = 'checkbox';
      ripiego.id = 'knob-ripiegoPagamento';
      const stato = el('span', 'sn-manopola-unita', '');
      const msg = el('p', 'sn-wallet-msg sn-manopola-msg');
      msg.id = 'knob-ripiegoPagamento-msg';
      msg.hidden = true;
      controlli.append(ripiego, stato);
      riga.appendChild(msg);
      const dici = () => { stato.textContent = ripiego.checked ? 'acceso' : 'spento'; };
      ripiego.addEventListener('change', async () => {
        const voluto = ripiego.checked;
        dici();
        ripiego.disabled = true;
        msg.hidden = false; msg.className = 'sn-wallet-msg sn-manopola-msg'; msg.textContent = 'Salvo…';
        const r = await scrivi({ ripiegoPagamento: voluto }, (kn) => kn.ripiegoPagamento);
        ripiego.disabled = false;
        if (!r.ok) {
          ripiego.checked = !voluto;
          dici();
          msg.classList.add('is-error');
          msg.textContent = `Non salvato: ${r.errore}.`;
          return;
        }
        const finto = { dillo: (t, c) => { msg.textContent = t; msg.className = `sn-wallet-msg sn-manopola-msg ${c || ''}`; } };
        direApplicate(finto, msg, r.applicate);
        dopoSalva();
      });
      ripiego.__dici = dici;
      conSpiegazione(riga, ML.AIUTO_RIPIEGO, () => [[ripiego.checked ? 'Spegni il ripiego' : 'Accendi il ripiego', () => ripiego.click()]]);
    }

    function costruisci() {
      if (campi.size) return;
      costruisciNumeriche();
      costruisciChiavi();
      costruisciRipiego();
    }

    // La prima lettura riempie tutto; quelle dopo non riscrivono un campo che l'owner sta usando.
    function riempi(o, { primaLettura }) {
      cfg = o.config || {};
      costruisci();
      for (const k of ML.NUMERICHE) {
        const c = campi.get(`knob-${k.chiave}`);
        if (!c || (!primaLettura && !c.campo.stato().pulito)) continue;
        c.campo.mostra(cfg[k.chiave] == null ? '' : cfg[k.chiave], { daCapo: primaLettura });
      }
      const chiaviPulite = [...campi.entries()].filter(([id]) => id.startsWith('knob-chiave-')).every(([, c]) => c.campo.stato().pulito);
      if (chiaviPulite && (primaLettura || chiaviOra().length !== chiaviScritte
        || [...campi.entries()].some(([id, c]) => {
          const m = /^knob-chiave-(\d+)-(\w+)$/.exec(id);
          return m && String((chiaviOra()[Number(m[1])] || {})[m[2]]) !== String(c.input.value);
        }))) costruisciChiavi();
      if (ripiego && !ripiego.disabled) { ripiego.checked = cfg.ripiegoPagamento !== false; ripiego.__dici(); }
      if (formula) {
        const p = o.limiteProposto;
        const ok = typeof p === 'number' && Number.isFinite(p);
        formula.disabled = !ok;
        formula.dataset.valore = ok ? String(p) : '';
        formula.textContent = `la formula dà ${ok ? soldi(p) : '—'}`;
        formula.title = ok
          ? `Budget della settimana (${soldi(o.budgetSettimanaUsd)}) × moltiplicatore (${cfg.moltiplicatore}) ÷ posti massimi (${cfg.postiMassimi}). Clic per metterlo nel campo.`
          : 'Con zero posti massimi la formula non dà un numero.';
      }
    }

    function mostra(visibili) {
      document.getElementById('ownerKnobsTitle').hidden = !visibili;
      scatola.hidden = !visibili;
    }

    return { riempi, mostra, haCampi: () => campi.size > 0 };
  }

  window.SN_UTENTI_MANOPOLE = { crea };
})();
