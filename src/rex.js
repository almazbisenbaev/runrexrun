export let REX;
export async function loadRex(lite) { REX = (await (lite ? import('./generated/rex-lite.js') : import('./generated/rex.js'))).default; }
