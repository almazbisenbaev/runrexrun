// Where the game is running. On its own it does nothing; the Telegram build fills these in.
export const host = { haptic() {}, begin() {}, died() {}, showFps: new URLSearchParams(location.search).has('fps') };
