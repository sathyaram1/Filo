// Cosa scrive un tasto premuto con Shift o con AltGr (Opzione su Mac): il sistema dice solo il carattere senza
// modificatori. Si impara dalle pressioni e, per le tastiere più comuni, si sa già da qui (#1264). Parte di editor.html:
// serve a riconoscere «Ctrl+!» in Ctrl+Shift+1 e a dire quale carattere una scorciatoia toglie al foglio.

(function (global) {
  'use strict';

  const CHIAVE = 'filo.editor.simboli';
  const MORTO = 'Dead';
  // I tasti nell'ordine delle righe qui sotto; uno spazio vuol dire «non si sa».
  const CODICI = ['Backquote', ...[...'1234567890'].map((n) => `Digit${n}`), 'Minus', 'Equal', 'BracketLeft', 'BracketRight',
    'Backslash', 'Semicolon', 'Quote', 'IntlBackslash', 'Comma', 'Period', 'Slash'];
  const TASTIERE = [
    { base: '`1234567890-=[]\\;\' ,./', shift: '~!@#$%^&*()_+{}|:" <>?', opzione: true },
    { base: '`1234567890-=[]#;\'\\,./', shift: '¬!"£$%^&*()_+{}~:@|<>?', altgr: { Digit4: '€', KeyE: 'é' } },
    { base: '\\1234567890\'ìè+ùòà<,.-', shift: '|!"£$%&/()=?^é*§ç°>;:_',
      altgr: { KeyE: '€', Semicolon: '@', Quote: '#', BracketLeft: '[', BracketRight: ']' },
      altgrShift: { BracketLeft: '{', BracketRight: '}' } },
    { base: ' 1234567890ß ü+#öä<,.-', shift: '°!"§$%&/()=?  *\'  >;:_',
      altgr: { Digit2: '²', Digit3: '³', Digit7: '{', Digit8: '[', Digit9: ']', Digit0: '}', Minus: '\\', BracketRight: '~',
        IntlBackslash: '|', KeyQ: '@', KeyE: '€', KeyM: 'µ' } },
    { base: '²&é"\'(-è_çà)= $*mù<;:!', shift: ' 1234567890°+ £µ %>?./',
      altgr: { Digit2: MORTO, Digit3: '#', Digit4: '{', Digit5: '[', Digit6: '|', Digit7: MORTO, Digit8: '\\', Digit9: '^', Digit0: '@',
        Minus: ']', Equal: '}', BracketRight: '¤', KeyE: '€' } },
    { base: 'º1234567890\'¡ +çñ <,.-', shift: 'ª!"·$%&/()=?¿ *   >;:_',
      altgr: { Backquote: '\\', Digit1: '|', Digit2: '@', Digit3: '#', Digit4: '~', Digit5: '€', Digit6: '¬', BracketLeft: '[',
        BracketRight: ']', Quote: '{', Backslash: '}', KeyE: '€' } },
  ];
  // Opzione sul Mac, tastiera americana. Gli accenti stanno sulle stesse lettere anche dove il resto cambia.
  const OPZIONE = { KeyA: 'å', KeyB: '∫', KeyC: 'ç', KeyD: '∂', KeyE: MORTO, KeyF: 'ƒ', KeyG: '©', KeyH: '˙', KeyI: MORTO, KeyJ: '∆',
    KeyK: '˚', KeyL: '¬', KeyM: 'µ', KeyN: MORTO, KeyO: 'ø', KeyP: 'π', KeyQ: 'œ', KeyR: '®', KeyS: 'ß', KeyT: '†', KeyU: MORTO,
    KeyV: '√', KeyW: '∑', KeyX: '≈', KeyY: '¥', KeyZ: 'Ω', Digit1: '¡', Digit2: '™', Digit3: '£', Digit4: '¢', Digit5: '∞',
    Digit6: '§', Digit7: '¶', Digit8: '•', Digit9: 'ª', Digit0: 'º', Backquote: MORTO, Minus: '–', Equal: '≠', BracketLeft: '“',
    BracketRight: '‘', Backslash: '«', Semicolon: '…', Quote: 'æ', Comma: '≤', Period: '≥', Slash: '÷' };
  const ACCENTI = { KeyE: '´', KeyI: 'ˆ', KeyN: '˜', KeyU: '¨', Backquote: '`' };

  // `layout()`: codice → carattere come lo dà navigator.keyboard, o null. `piattaforma()`: quella di SN_TASTI.
  function crea({ tasti, layout, piattaforma }) {
    let imparati = {};
    let firma = null;
    let letto;
    let nota = null;

    // Cambiata tastiera, quello che si era imparato sull'altra non vale.
    function allinea() {
      const l = layout();
      if (firma !== null && l === letto) return;
      letto = l;
      firma = l ? CODICI.map((c) => l[c] || '').join('') + (l.KeyQ || '') + (l.KeyY || '') : '';
      nota = l ? TASTIERE.find((t) => {
        const noti = CODICI.map((c, i) => [l[c], t.base[i]]).filter(([v, b]) => v && b !== ' ');
        return noti.length >= 15 && noti.every(([v, b]) => v === b);
      }) || null : null;
      try {
        const s = JSON.parse(localStorage.getItem(CHIAVE) || 'null');
        imparati = s && s.firma === firma && s.simboli && typeof s.simboli === 'object' ? s.simboli : {};
      } catch (_) { imparati = {}; }
    }

    // Ogni pressione insegna: Shift da solo dice il simbolo, AltGr (o Opzione) il carattere, '' se non ne scrive.
    function impara(e) {
      const mac = piattaforma() === 'darwin';
      const code = String(e.code || '');
      const key = String(e.key || '');
      if (!tasti.tastoCheScrive(code) || !(e.shiftKey || e.altKey) || !(key === MORTO || [...key].length === 1)) return;
      let mod = 's';
      if (e.altKey) {
        const scrive = mac ? !e.ctrlKey && !e.metaKey : piattaforma() === 'win32' && e.ctrlKey && !e.metaKey;
        if (!scrive) return;
        mod = e.shiftKey ? 'as' : 'a';
      } else if (/^Key/.test(code)) return;
      allinea();
      const base = String((letto && letto[code]) || code.replace(/^(Key|Digit)/, '')).toLowerCase();
      const car = key.toLowerCase() === base ? '' : key;
      const k = `${mod}|${code}`;
      if (imparati[k] === car) return;
      imparati = { ...imparati, [k]: car };
      try { localStorage.setItem(CHIAVE, JSON.stringify({ firma, simboli: imparati })); } catch (_) {}
    }

    // Il simbolo che esce da quel tasto con Shift, '' se non si sa.
    function conShift(code) {
      allinea();
      if (`s|${code}` in imparati) return imparati[`s|${code}`];
      const s = nota ? nota.shift[CODICI.indexOf(code)] || '' : '';
      // La tastiera inglese del Mac ha gli stessi caratteri dell'americana, ma «£» su Shift+3.
      return s === ' ' || (s === '#' && code === 'Digit3' && piattaforma() === 'darwin') ? '' : s;
    }
    const codiceDi = (simbolo) => CODICI.find((c) => conShift(c) === simbolo) || '';

    // Il carattere che non si scrive più se quel tasto ('ca|KeyE') diventa una scorciatoia, o null. `ignoto`: su Mac con
    // Opzione ogni tasto ne scrive uno, anche quando non si sa quale.
    function siPerde(tasto) {
      const [mod, code] = String(tasto || '').split('|');
      const mac = piattaforma() === 'darwin';
      if (!tasti.tastoCheScrive(code) || !(mac ? /^as?$/ : /^cas?$/).test(mod) || (!mac && piattaforma() !== 'win32')) return null;
      allinea();
      const m = mod.endsWith('s') ? 'as' : 'a';
      let car = imparati[`${m}|${code}`];
      if (car === undefined && nota) {
        if (!mac) car = ((m === 'a' ? nota.altgr : nota.altgrShift) || {})[code];
        else if (nota.opzione && m === 'a') car = OPZIONE[code];
      }
      if (car === undefined) return mac ? { ignoto: true } : null;
      if (!car) return null;
      return car === MORTO ? { accento: (mac && ACCENTI[code]) || '' } : { car };
    }

    return { impara, conShift, codiceDi, siPerde };
  }

  global.SN_EDITOR_SIMBOLI = { crea };
})(globalThis);
