// Il tasto del mouse premuto in un evento `input-event`: fino a Electron 33 stava fra i modificatori
// (`leftbuttondown`…), dalla 44 sta in `button`, che vale 'none' quando non c'è. Qui anche il gesto
// che apre il menu di Filo. Prova: tests/unit/tastoDelMouse.test.mjs.

'use strict';

function tastoPremuto(input) {
  if (!input) return null;
  const b = input.button;
  if (b === 'left' || b === 'middle' || b === 'right') return b;
  const m = (Array.isArray(input.modifiers) ? input.modifiers : []).map((x) => String(x).toLowerCase())
    .find((x) => /^(left|middle|right)buttondown$/.test(x));
  return m ? m.replace('buttondown', '') : null;
}

// Il gesto che apre il menu di Filo: tasto destro, Ctrl+clic su Mac, tasto Menu, Maiusc+F10. Il tasto del mouse come
// in `MouseEvent.button` (2 il destro); `tasto` come `KeyboardEvent` (key, shiftKey). Una regola sola per main e preload.
function apreIlMenu({ pulsante = null, ctrl = false, tasto = null } = {}, piattaforma = process.platform) {
  if (pulsante === 2) return true;
  if (pulsante === 0 && ctrl) return piattaforma === 'darwin';
  if (!tasto || typeof tasto !== 'object') return false;
  return tasto.key === 'ContextMenu' || (tasto.key === 'F10' && tasto.shiftKey === true);
}

// `input` di `input-event`: il clic o il tasto con cui l'utente chiede il menu di Filo sulla scheda.
function inputDelMenu(input) {
  const type = input && input.type;
  const mod = (Array.isArray(input && input.modifiers) ? input.modifiers : []).map((x) => String(x).toLowerCase());
  if (type === 'mouseDown') {
    const pulsante = { left: 0, middle: 1, right: 2 }[tastoPremuto(input)];
    return apreIlMenu({ pulsante: pulsante ?? null, ctrl: mod.includes('control') });
  }
  if (type !== 'rawKeyDown' && type !== 'keyDown') return false;
  return apreIlMenu({ tasto: { key: input.key, shiftKey: mod.includes('shift') || input.shift === true } });
}

module.exports = { tastoPremuto, apreIlMenu, inputDelMenu };
