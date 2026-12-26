// What this device gets. Phones draw the same scene with a lighter animal, fewer blades of grass and a smaller shadow map.
const q = new URLSearchParams(location.search), touch = matchMedia('(pointer:coarse)').matches || /tgWebAppPlatform=(ios|android)/.test(location.hash);   // some Android phones claim they can hover
export const PHONE = q.has('phone') || (touch && Math.min(screen.width, screen.height) < 900 && !q.has('desktop'));
export const HOSTED = import.meta.env.MODE.startsWith('telegram');           // the Telegram build, as opposed to the offline file
export const TESTABLE = import.meta.env.MODE !== 'telegram';                 // the public build does not expose the game's insides
export const Q = PHONE ? { shadow: 1024, env: 64, grass: .55, near: 45, scales: [2, 1.75, 1.5, 1.25, 1], low: .75, simple: q.has('simple') } : { shadow: 2048, env: 128, grass: 1, near: 90, scales: [1.5, 1.25, 1.1, 1], low: .7, simple: false };          // simple: a phone that is still too slow gets fewer and plainer plants
