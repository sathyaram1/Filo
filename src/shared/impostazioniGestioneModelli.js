// Le voci di «Modelli predefiniti», dei modelli dei giudici e della domanda di fine sessione per la chat dell'owner (#2249).
// Logica pura: niente rete. Limiti, nomi e controlli vengono dai moduli delle pagine, mai copiati qui.
// Le raccoglie src/shared/impostazioniGestione.js; prove in tests/unit/gestioneDaChat.test.mjs.
(function (global) {
  'use strict';

  const t = (k, ...a) => global.SN_I18N.t(k, ...a);
  const C = () => global.SN_CONST;
  const cifra = (n) => global.SN_NUMERI.cifra(n, { min: 0, max: 2 });
  const ha = (o, k) => Object.prototype.hasOwnProperty.call(o || {}, k);
  const config = (r) => (r && r.config) || {};
  const no = (testo) => ({ ok: false, testo });
  const si = (valore) => ({ ok: true, valore });
  const senza = (o, k) => { const { [k]: _, ...resto } = o || {}; return resto; };
  // Una mappa intera sostituisce quella salvata (defaultsStore.update): si riparte da quella appena riletta (`daFresco`).
  const aggiorna = (campo, x) => ({ type: 'DEFAULTS_UPDATE', config: { [campo]: x } });
  const conChiave = (mappa, k, x) => (x === null || x === '' ? senza(mappa, k) : { ...(mappa || {}), [k]: x });
  const comune = { gruppo: 'predefiniti', sezione: 'predefiniti', daFresco: true };

  // ── Una catena di modelli scritta a parole ──────────────────────────────────
  const catenaPulita = (x) => global.SN_POLITICA_MODELLI.catenaDi(x).join(', ');
  function soprannome(x, registro) {
    if (ha(registro, x)) return x;
    const p = x.toLowerCase();
    const suo = Object.entries(registro).find(([nick, e]) => nick.toLowerCase() === p || String((e && e.label) || '').toLowerCase() === p);
    return suo ? suo[0] : x;
  }
  /** I controlli della griglia: nomi che esistono e modelli adatti alla funzione. PURA. */
  function catena(raw, { nome, registro, dove, action, vuoto }) {
    if (vuoto) return si('');
    const pezzi = (Array.isArray(raw) ? raw.map(String) : String(raw).split(/[,;\n→]|\s+poi\s+/i)).map((x) => x.trim()).filter(Boolean);
    const refs = [...new Set(C().parseModelRefs(pezzi.map((x) => soprannome(x, registro)).join(',')))];
    if (!refs.length) return no(`${nome}: manca il modello`);
    const ignoti = C().rifiutoNomiIgnoti(refs.join(','), registro, dove);
    if (ignoti) return no(ignoti);
    for (const r of action ? refs : []) {
      const v = global.SN_MODEL_CAPS.verdettoRiferimento(r, action, registro, C().entryModalities);
      if (v && v.ok === false) return no(`«${r}» non va bene per questa funzione: ${v.reason || 'non sa fare quello che serve'}`);
    }
    return si(refs.join(', '));
  }
  const NOMI_IN_ORDINE = 'soprannomi di modelli separati da virgola (il primo si usa, gli altri sono i ripieghi), un id di OpenRouter, o «togli»';

  // «chat», «correttore»: i nomi con cui le persone dicono una funzione, gli stessi delle Preferenze.
  function nomiDellePersone() {
    const P = global.SN_PREF;
    const out = {};
    for (const n of (P && P.nomiDetti ? P.nomiDetti() : [])) {
      const { f } = P.funzioneDetta(n);
      if (f) (out[f.action] = out[f.action] || []).push(n);
    }
    return out;
  }

  const registroDi = (r) => config(r).modelRegistry || {};
  function perFunzione() {
    const E = global.SN_MODEL_CHAIN;
    const L = global.SN_PROFILO_LEGGERO;
    const detti = nomiDellePersone();
    const soprannomi = (r) => ({ dove: 'Soprannomi nei Modelli predefiniti', nomi: Object.keys(registroDi(r)) });
    return E.actionLabels().flatMap(([action]) => {
      const nome = E.etichetta(action);
      const anche = (testi) => (detti[action] || []).flatMap((n) => testi.map((x) => `${x} ${n}`));
      return [{
        ...comune, campo: `models.${action}`, chiave: `modello.${action}`, nome: `Modello predefinito: ${nome}`, tipo: 'modelli',
        alias: [`modello ${nome}`, ...anche(['modello', 'modello predefinito'])],
        vuoto: E.VUOTI[action] ? t(E.VUOTI[action]) : 'nessuno', aiuto: 'Il modello di questa funzione per tutti, tranne chi ne ha scelto uno suo.',
        dentro: (r) => (config(r).models ? catenaPulita(config(r).models[action]) : undefined),
        scrivi: (x, r) => aggiorna('models', { ...(config(r).models || {}), [action]: x }),
        daTesto: (raw, { risposta, vuoto }) => catena(raw, { nome, registro: registroDi(risposta), dove: 'fra i modelli predefiniti', action, vuoto }),
        ammessi: () => NOMI_IN_ORDINE, soprannomi, stimaDi: { action, registro: registroDi },
      }, {
        ...comune, campo: `profiloLeggero.${action}`, chiave: `leggera.${action}`, nome: `Modalità leggera: ${nome}`, tipo: 'modelli',
        alias: [`leggera ${nome}`, ...anche(['leggera', 'modello leggero', 'modalità leggera'])],
        aiuto: 'Con cosa gira questa funzione quando ci si avvicina al limite della settimana.',
        dentro: (r) => (config(r).profiloLeggero ? config(r).profiloLeggero[action] || '' : undefined),
        scrivi: (x, r) => aggiorna('profiloLeggero', conChiave(config(r).profiloLeggero, action, x)),
        daTesto: (raw, { risposta, vuoto }) => leggera(raw, { nome, registro: registroDi(risposta), vuoto }),
        detto: (x) => leggeraDetta(L, x), soprannomi,
        ammessi: () => 'come il normale, meno ragionamento, spenta, o un modello solo (soprannome o id di OpenRouter)',
      }];
    });
  }
  function leggeraDetta(L, x) {
    if (!x || typeof x === 'string') return L.nomeDi(x || '');
    const r = x.reasoning ? `ragionamento ${t(`reasoning_${x.reasoning}`).toLowerCase()}` : '';
    if (!x.model) return x.reasoning === 'off' ? L.nomeDi('meno') : `Stesso modello, ${r}`;
    return [L.nomeDi(x.model), r].filter(Boolean).join(', ');
  }
  function leggera(raw, { nome, registro, vuoto }) {
    const L = global.SN_PROFILO_LEGGERO;
    const p = String(raw).trim().toLowerCase();
    if (vuoto || p === 'normale' || p === L.nomeDi('').toLowerCase()) return si('');
    if (/^(spent[ao]|spegni(la)?|off|false)$/.test(p)) return si(L.SPENTA);
    if (p === 'meno' || /^(stesso modello,? )?(con )?meno ragionamento$/.test(p)) return si(L.daScelta('meno'));
    if (p === 'haiku' || p === L.nomeDi(L.HAIKU).toLowerCase()) return si(L.HAIKU);
    // Il server ne legge la lista: qui vanno id di OpenRouter veri, mai soprannomi.
    const suo = registro[soprannome(String(raw).trim(), registro)];
    const id = suo ? (suo.provider === 'openrouter' || !suo.provider ? L.slug(suo.model) : '') : L.slug(String(raw));
    return id ? si(id) : no(`${nome}: «${String(raw).trim()}» non è un modello di OpenRouter che conosco`);
  }

  // ── Numeri ed elenchi della pagina ──────────────────────────────────────────
  function numeri() {
    const FC = global.SN_FILO_CONTESTO;
    const LR = global.SN_LUNGHEZZA_RISPOSTE;
    const CV = global.SN_CORSIA_VELOCE;
    const tetto = (campo, k, resto) => ({
      ...comune, campo: `${campo}.${k}`, dentro: (r) => (config(r)[campo] ? config(r)[campo][k] ?? null : undefined),
      scrivi: (x, r) => aggiorna(campo, conChiave(config(r)[campo], k, x)), ...resto,
    });
    const ora = (r, k) => (config(r).contestoFilo || {})[k] ?? FC.TETTI_DI_SERIE[k];
    // La frase che la pagina scrive sotto il campo: costo al mese e attesa.
    const STIME = {
      soglia: (x) => ({ soglia: x }),
      budget: (x, r) => ({ budget: x, esito: ora(r, 'esito') }), esito: (x, r) => ({ budget: ora(r, 'budget'), esito: x }),
      memoria: (x, r) => ({ memoria: x, indice: ora(r, 'indice') }), indice: (x, r) => ({ memoria: ora(r, 'memoria'), indice: x }),
    };
    return [
      ...FC.NUMERI_DEI_TETTI.map((k) => tetto('contestoFilo', k, {
        chiave: `contesto.${k}`, nome: `${t('admin_defaults_contesto')}: ${t(`admin_defaults_contesto_${k}`)}`, tipo: 'num', intero: k !== 'giorni', unita: k === 'giorni' ? 'giorni' : 'token',
        alias: [t(`admin_defaults_contesto_${k}`)], min: FC.LIMITI[k][0], max: FC.LIMITI[k][1], vuoto: `come il codice (${cifra(FC.TETTI_DI_SERIE[k])})`,
        aiuto: 'Vale per chi non l\'ha cambiato in Preferenze.',
        ...(STIME[k] ? { stima: (x, r) => ({ type: 'FILO_STIMA_SOGLIA', ...STIME[k](x ?? FC.TETTI_DI_SERIE[k], r) }) } : {}),
      })),
      tetto('contestoFilo', 'cache', {
        chiave: 'contesto.cache', nome: `${t('admin_defaults_contesto')}: ${t('admin_defaults_contesto_cache')}`, alias: [t('admin_defaults_contesto_cache')], tipo: 'scelta',
        opzioni: [['', t('admin_defaults_contesto_cache_codice')], ...FC.DURATE_CACHE.map((d) => [d, t(`admin_defaults_contesto_cache_${d}`)])],
        aiuto: 'Quanto resta pronta la parte fissa della chat.', dentro: (r) => (config(r).contestoFilo ? config(r).contestoFilo.cache || '' : undefined),
      }),
      ...LR.FAMIGLIE.map((f) => tetto('lunghezzaRisposte', f, {
        chiave: `lunghezza.${f}`, nome: `${t('admin_defaults_lunghezza')}: ${t(`admin_defaults_lunghezza_${f}`)}`, tipo: 'num', intero: true, unita: 'token',
        alias: [`lunghezza delle risposte ${t(`admin_defaults_lunghezza_${f}`)}`], min: LR.LIMITI[0], max: LR.LIMITI[1], vuoto: `come il codice (${cifra(LR.DI_SERIE[f])})`,
        aiuto: 'Il tetto di una risposta: ferma il modello che si incarta. Vale per chi non l\'ha cambiato in Preferenze.',
      })),
      {
        ...tetto('corsiaVeloce', 'soglia', {}), chiave: 'corsia.soglia', nome: `${t('admin_defaults_corsia')}: ${t('admin_defaults_corsia_soglia')}`, tipo: 'num', intero: false, unita: '%',
        alias: ['corsia veloce', 'soglia della corsia veloce', t('admin_defaults_corsia_soglia')], min: 50, max: 100, vuoto: 'quella provata per il modello scelto',
        aiuto: 'Sopra questa sicurezza un comando semplice parte senza aspettare il modello della chat.',
        dentro: (r) => (config(r).corsiaVeloce ? (config(r).corsiaVeloce.soglia == null ? null : Math.round(config(r).corsiaVeloce.soglia * 1000) / 10) : undefined),
        scrivi: (x) => aggiorna('corsiaVeloce', x === null ? {} : { soglia: x / 100 }),
        // «0,95» e «95» sono la stessa soglia, come nel campo della pagina.
        daTesto: (raw, { vuoto }) => { const s = vuoto ? null : CV.sogliaIn(raw); return s === null ? undefined : si(Math.round(s * 1000) / 10); },
      },
      {
        ...comune, campo: 'providerSort', chiave: 'providerSort', nome: t('admin_defaults_sort_general'), tipo: 'scelta', alias: ['ordine dei fornitori', 'ordine degli host'],
        opzioni: C().PROVIDER_SORTS.map((x) => (x === 'auto' ? ['', t('provider_sort_general_auto')] : [x, t(`provider_sort_${x}`)])),
        aiuto: 'Con che criterio OpenRouter sceglie chi serve un modello, dove il modello non dice altro.',
        dentro: (r) => (r.config ? C().normalizeProviderSort(r.config.providerSort) || '' : undefined), scrivi: (x) => aggiorna('providerSort', x),
      },
    ];
  }

  function elenchi() {
    const PD = global.SN_PAGINE_DELICATE;
    const uguali = (a, b) => JSON.stringify(a || []) === JSON.stringify(b || []);
    const siti = (lista) => PD.pulisci(lista.map((x) => String(x).trim().replace(/^https?:\/\//i, '').replace(/\/.*$/, '')));
    return [
      {
        ...comune, campo: 'excludedProviders', chiave: 'fornitoriEsclusi', nome: t('admin_defaults_excluded'), tipo: 'elenco', alias: ['fornitori esclusi'], allenta: 'toglie',
        aiuto: 'Chi non serve mai le richieste ai modelli. Il motivo di ognuno si scrive in pagina.', dentro: (r) => config(r).excludedProviders,
        pulisci: (l) => l.filter((x, i) => l.findIndex((y) => y.toLowerCase() === x.toLowerCase()) === i),
        scrivi: (x, r) => ({
          type: 'DEFAULTS_UPDATE',
          config: { excludedProviders: x, excludedProviderReasons: x.map((name) => (config(r).excludedProviderReasons || []).find((m) => m.name === name) || { name, kind: '', note: '' }) },
        }),
      },
      ...Object.keys(PD.PREDEFINITI).map((k) => ({
        ...comune, campo: `sitiDelicati.${k}`, chiave: `delicate.${k}`, nome: `${t('admin_defaults_delicate')}: ${t(`admin_defaults_delicate_${k}`)}`, tipo: 'elenco', allenta: 'toglie',
        aiuto: 'I siti che Filo tratta come delicati per tutti.', dentro: (r) => (config(r).sitiDelicati || {})[k], pulisci: siti, diSerie: () => PD.elenco(null)[k],
        // Si salvano solo le categorie diverse dal codice: un sito aggiunto con un rilascio arriva anche dove nessuno ha toccato niente.
        scrivi: (x, r) => aggiorna('sitiDelicati', Object.fromEntries(Object.entries({ ...(config(r).sitiDelicati || {}), [k]: x })
          .filter(([c, v]) => !uguali(v, (config(r).sitiDelicatiDiSerie || {})[c])))),
      })),
    ];
  }

  // ── I modelli dei giudici e della gestione ──────────────────────────────────
  // Cambiarli cambia chi controlla i feedback che arrivano: serve la parola.
  const DI_GUARDIA = new Set(['sanitizer', 'judge1', 'judge2', 'judge3', 'judgeDynamic', 'judgeDesign', 'judgeRedTeam']);
  function giudici() {
    const U = global.SN_MODEL_USAGE;
    const azioni = Object.fromEntries(U.ownerActions().map((x) => [x.slot, x.action]));
    return Object.entries(U.NOMI_SLOT).map(([slot, nomeSlot]) => {
      const nome = `Modello di «${nomeSlot}»`;
      const registro = (r) => {
        const m = (r && r.models) || {};
        if (azioni[slot]) return { ...(m.appRegistry || {}), ...(m.judgeRegistry || {}) };
        return { ...(C().DEFAULT_MODEL_REGISTRY || {}), ...Object.fromEntries((m.sharedNicknames || []).map((n) => [n.nick, { label: n.label }])), ...(m.judgeRegistry || {}) };
      };
      return {
        gruppo: 'supporto', sezione: 'automation', campo: slot, chiave: `giudice.${slot}`, nome, tipo: 'modelli', alias: [`modello ${nomeSlot}`], vuoto: 'nessuno',
        aiuto: 'Il modello che fa questo lavoro in Gestione, coi ripieghi dopo la virgola.', ...(DI_GUARDIA.has(slot) ? { allenta: 'sempre' } : {}),
        dentro: (r) => (r.models ? catenaPulita(r.models[slot]) : undefined), scrivi: (x) => ({ type: 'SUPPORT_MODELS_UPDATE', models: { [slot]: x } }),
        daTesto: (raw, { risposta, vuoto }) => catena(raw, { nome, registro: registro(risposta), dove: 'fra i nomi che i giudici conoscono', action: azioni[slot], vuoto }),
        ammessi: () => NOMI_IN_ORDINE, soprannomi: (r) => ({ dove: azioni[slot] ? 'Soprannomi per la ricerca in Gestione' : 'Soprannomi per i giudici', nomi: Object.keys(registro(r)) }),
      };
    });
  }

  function domandaFinale() {
    return global.SN_ROUTINE_CHIUSURA.SLOT.map((slot) => ({
      gruppo: 'chiusura', sezione: 'automation', campo: slot, chiave: `domandaFine.${slot}`, nome: `Domanda di fine sessione: ${slot}`, tipo: 'testo',
      // Un testo che ogni sessione legge ed esegue: come le istruzioni per chi corregge.
      allenta: 'sempre', vuoto: 'nessuna sua', aiuto: 'La domanda a cui chi lavora risponde prima di chiudere. Vale la più precisa: la sua, poi «worker» o «orchestrator», poi «tutti», poi quella di partenza.',
      dentro: (r) => (Array.isArray(r.slots) ? (r.slots.find((s) => s.slot === slot) || {}).testo || '' : undefined), scrivi: (x) => ({ type: 'ROUTINE_CHIUSURA_SET', slot, testo: x }),
    }));
  }

  global.SN_IMPOSTAZIONI_GESTIONE_MODELLI = Object.freeze({ voci: () => [...giudici(), ...domandaFinale(), ...numeri(), ...elenchi(), ...perFunzione()] });
})(typeof globalThis !== 'undefined' ? globalThis : this);
