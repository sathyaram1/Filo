/* =========================================================================
 *  drawings/index.js  –  Tutti i disegni dei pezzi, per tipo
 * ======================================================================= */
import base from './base.js';
import sciame1 from './sciame-1.js';
import sciame2 from './sciame-2.js';
import robot1 from './robot-1.js';
import robot2 from './robot-2.js';
import classici from './classici.js';

export const DRAWINGS = { ...base, ...sciame1, ...sciame2, ...robot1, ...robot2, ...classici };
