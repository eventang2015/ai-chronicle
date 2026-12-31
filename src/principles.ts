// Independent functions are also displayed as runnable teaching examples.
export function attention(x: number) {
  const scores = [x, 1, 0];
  const exp = scores.map((s) => Math.exp(s - Math.max(...scores)));
  const weights = exp.map((e) => e / exp.reduce((a, b) => a + b, 0));
  return {
    weights,
    output: weights.reduce((s, w, i) => s + w * [1, 0.3, 0][i], 0),
  };
}

export function qkv(x: number) {
  const q = [1, 0];
  const keys = [
    [1, 0],
    [0, 1],
  ];
  const values = [x, 2];
  const s = keys.map((k) => (q[0] * k[0] + q[1] * k[1]) / Math.sqrt(2));
  const weights = s.map((v) => Math.exp(v) / (Math.exp(s[0]) + Math.exp(s[1])));
  return { weights, output: weights[0] * values[0] + weights[1] * values[1] };
}

export function embedding(x: number) {
  // Two unit vectors [1,0] and [cos θ, sin θ].
  const radians = (x * Math.PI) / 180;
  const v = [Math.cos(radians), Math.sin(radians)];
  const cosine = v[0] / Math.hypot(...v);
  return { v, cosine, distance: Math.hypot(1 - v[0], v[1]) };
}

export function cache(tokens: number) {
  const layers = 32,
    kvHeads = 8,
    width = 128,
    bytes = 2;
  const perToken = 2 * layers * kvHeads * width * bytes;
  return { perToken, MiB: (perToken * tokens) / 2 ** 20 };
}

export function learning(rate: number) {
  const input = 2,
    target = 4,
    w = 1;
  const prediction = input * w;
  const loss = (prediction - target) ** 2 / 2;
  const gradient = (prediction - target) * input;
  const next = w - rate * gradient;
  return { loss, gradient, next, after: (input * next - target) ** 2 / 2 };
}

export function hnsw(budget: number) {
  // One upper-level hop to B, then a small best-first search on the lower level.
  const position = [0, 3, 6, 5, 9, 10],
    target = 10;
  const edges = [[1], [0, 2, 3], [1, 4], [1, 5], [2], [3]];
  const dist = (n: number) => Math.abs(position[n] - target);
  const seen = new Set([1]),
    frontier = [1],
    expanded: number[] = [];
  while (frontier.length && expanded.length < budget) {
    frontier.sort((a, b) => dist(a) - dist(b));
    const current = frontier.shift()!;
    expanded.push(current);
    for (const n of edges[current])
      if (!seen.has(n)) {
        seen.add(n);
        frontier.push(n);
      }
  }
  const best = [...seen].sort((a, b) => dist(a) - dist(b))[0];
  return { expanded, best, distance: dist(best), seen: [...seen] };
}
