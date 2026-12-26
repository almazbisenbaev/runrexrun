// Shared by the game and the score server, so the server can tell what distance is possible in a given time.
export const V_BEGIN = 7, V_START = 16, V_MAX = 34, A_BEGIN = 6.5, A_RUN = .19;
/** Farthest possible distance after t seconds of running, before the small push of each jump. */
export function reach(t) {
  const t1 = (V_START - V_BEGIN) / A_BEGIN, t2 = (V_MAX - V_START) / A_RUN; if (t <= 0) return 0;
  if (t < t1) return V_BEGIN * t + A_BEGIN * t * t / 2; let d = V_BEGIN * t1 + A_BEGIN * t1 * t1 / 2; t -= t1;
  if (t < t2) return d + V_START * t + A_RUN * t * t / 2; return d + V_START * t2 + A_RUN * t2 * t2 / 2 + V_MAX * (t - t2);
}
