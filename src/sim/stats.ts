// Margins of error (95%, normal approximation) for the numbers the experiments show.

/** ± half-width of the 95% interval for a proportion p measured over n runs */
export function ciProp(p: number, n: number) {
  if (n <= 0) return 1;
  return 1.96 * Math.sqrt(Math.max(p * (1 - p), 1e-9) / n);
}

/** ± half-width for the difference of two proportions (treated as independent: a little cautious, since the runs share seeds) */
export function ciDiff(p1: number, n1: number, p2: number, n2: number) {
  if (n1 <= 0 || n2 <= 0) return 1;
  return 1.96 * Math.sqrt(Math.max(p1 * (1 - p1), 1e-9) / n1 + Math.max(p2 * (1 - p2), 1e-9) / n2);
}
