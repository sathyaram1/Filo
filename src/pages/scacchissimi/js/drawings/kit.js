/* =========================================================================
 *  drawings/kit.js  –  Attrezzi per disegnare i pezzi
 *
 *  Ogni pezzo è una funzione che restituisce markup SVG in un riquadro
 *  0..100 (il gioco ne mostra la parte 7..93 x 5..91: il pezzo "poggia" in
 *  basso, verso y = 88). Si disegnano solo tracce: lo spessore, le
 *  imperfezioni della penna e il colore li aggiunge ink.js.
 *
 *  Tracce:
 *    S(d)  sagoma chiusa (contorno)          L(d)  tratto principale
 *    D(d)  dettaglio interno, più sottile    P(d)  pallino pieno (pupille)
 *
 *  Gruppi che le animazioni cercano per classe (tutti facoltativi):
 *    eyes > eye (> pupil)   occhi: sbattono (scaleY attorno al centro)
 *    xeyes                  occhi a X, compaiono quando il pezzo muore
 *    leg leg-a / leg leg-b  zampe in due gruppi alterni (origine all'anca)
 *    ant                    antenne (origine alla base)
 *    arm arm-l / arm arm-r  braccia, pinze, falci (origine alla spalla)
 *    head                   testa (origine al collo)
 *    wing                   ali (origine all'attaccatura)
 *    wave w1 / w2           onde dei robot (w1 interna, w2 esterna)
 *    glow                   <circle class="glow"> dietro l'occhio dei robot
 *    cracks                 crepe, compaiono quando il pezzo si rompe
 *  L'origine delle trasformazioni si dà con org(x, y) sul gruppo.
 * ======================================================================= */

export const circ = (cx, cy, r) => `M${cx - r} ${cy} a${r} ${r} 0 1 0 ${2 * r} 0 a${r} ${r} 0 1 0 ${-2 * r} 0 Z`;
export const org = (x, y) => `style="transform-origin:${x}px ${y}px"`;
export const S = d => `<path class="ln" d="${d}"/>`;
export const L = d => `<path class="ln" d="${d}"/>`;
export const D = d => `<path class="dt" d="${d}"/>`;
export const P = d => `<path class="dot" d="${d}"/>`;
export const glow = (cx, cy, r) => `<circle class="glow" cx="${cx}" cy="${cy}" r="${r}"/>`;
