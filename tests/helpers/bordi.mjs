// Un bordo di 3px letto da getComputedStyle: Chromium lo taglia al punto intero dello schermo, e al 125% del PC
// dell'owner 3px si leggono 2.4px (#1326). A 2px o meno il bordo è un altro.
export const TRE_PX = /^(?:3|2\.\d+)px$/;
