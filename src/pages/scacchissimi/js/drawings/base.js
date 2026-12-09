/* Pezzi disegnati durante le prove: Sguscio, Zompino, Necromantide, Beam. */
import { S, L, D, P, circ, org, glow } from './kit.js';

export default {
    // Il guscio vuoto di una muta: niente zampe né occhi, solo le placche.
    SGUSCIO: () => `
      <g class="shell" ${org(48, 63)}>
        ${S('M73 43 C79 40 84 44 83 50 C82 54 78 55 75 54 Z')}
        ${S('M20 64 C17 52 26 38 46 35 C58 33 66 36 72 41 C75 48 76 56 75 62 C62 61 50 62 38 61 C30 61 24 63 20 64 Z')}
        ${D('M66 38 C71 44 72 51 70 58')}
        ${D('M52 35 C57 43 58 52 56 61')}
        ${D('M36 39 C40 46 41 54 38 61')}
        <g class="cracks">${D('M46 36 L43 44 L48 49 L44 56 L47 61')}${D('M61 37 L64 44 L60 50')}</g>
      </g>`,

    ZOMPINO: () => `
      <g class="leg leg-a" ${org(38, 60)}>${L('M34 58 L30 81')}${L('M42 61 L41 83')}</g>
      <g class="leg leg-b" ${org(62, 60)}>${L('M58 61 L59 83')}${L('M66 58 L70 81')}</g>
      ${L('M20 72 C12 44 28 19 50 19 C72 19 88 44 80 72')}
      <g class="eyes" ${org(50, 42)}>
        <g class="eye" ${org(37, 42)}>${D('M31 38 L43 46')}</g>
        <g class="eye" ${org(63, 42)}>${D('M69 38 L57 46')}</g>
      </g>
      <g class="xeyes">${D('M32 37 L42 47 M42 37 L32 47')}${D('M58 37 L68 47 M68 37 L58 47')}</g>`,

    NECROMANTIDE: () => `
      <g class="torso">
        ${S('M41 28 L58 28 L58 40 C56 44 55 46 55 47 C58 52 60 66 63 86 L36 85 C38 66 41 54 44 47 C43 45 41 42 41 40 Z')}
        ${D('M40 56 L45 53')}${D('M39 66 L44 66')}${D('M38 73 L42 76')}
        ${D('M59 56 L55 53')}${D('M60 66 L55 66')}${D('M61 73 L57 76')}
      </g>
      <g class="arm arm-l" ${org(40, 31)}>${S('M40 31 L26 31 C25 43 28 54 32 64 L33 38 L40 38 Z')}</g>
      <g class="arm arm-r" ${org(58, 31)}>${S('M58 31 L72 31 C73 43 70 54 66 63 L65 40 L58 40 Z')}</g>
      <g class="head" ${org(50, 27)}>
        ${S('M37 13 L63 13 L57.5 27 L42.5 27 Z')}
        <g class="eyes">
          <g class="eye" ${org(45, 18)}>${D('M40.5 15 L45 23 L49 15 Z')}${P(circ(45, 17.5, 1.7))}</g>
          <g class="eye" ${org(55, 18)}>${D('M51 15 L55 23 L59.5 15 Z')}${P(circ(55, 17.5, 1.7))}</g>
        </g>
        <g class="xeyes">${D('M41 14 L49 22 M49 14 L41 22')}${D('M51 14 L59 22 M59 14 L51 22')}</g>
      </g>`,

    BEAM: () => `
      <g class="waves">
        <g class="wave w1" ${org(50, 32)}>${L('M27 22 Q21 32 27 42')}${L('M73 22 Q79 32 73 42')}</g>
        <g class="wave w2" ${org(50, 32)}>${L('M19 15 Q9 32 19 49')}${L('M81 15 Q91 32 81 49')}</g>
      </g>
      ${S('M31 79 L69 79 L69 90 L31 90 Z')}
      ${S('M36 26 L64 26 L66 50 L58 55 L58 79 L42 79 L42 55 L34 50 Z')}
      ${D('M50 56 L50 76')}
      ${S('M33 13 L67 13 L62 26 L38 26 Z')}
      ${glow(50, 40, 11)}
      <g class="eyes">
        <g class="eye" ${org(50, 40)}>${D('M39 40 Q50 31 61 40 Q50 49 39 40 Z')}<g class="pupil" ${org(50, 40)}>${P(circ(50, 40, 3.6))}</g></g>
      </g>
      <g class="xeyes">${D('M44 35 L56 45 M56 35 L44 45')}</g>`,
};
