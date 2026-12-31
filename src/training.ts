// Synthetic examples only. Small supervised policy head, not a transformer.
// The 3x8 base matrix stays frozen. Learn B (3xr) and A (rx8) from the training set.
export type Action = 0 | 1 | 2;
export type Ticket = {
  id: string;
  day: number | null;
  proof: boolean;
  flags: number[];
};
export type Config = {
  rank: 1 | 2;
  steps: number;
  rate: number;
  noisy: boolean;
  days: 7 | 14;
  available: boolean;
};
export const defaults: Config = {
  rank: 2,
  steps: 40,
  rate: 0.5,
  noisy: false,
  days: 14,
  available: true,
};
export const modes = ["基线", "仅 RAG", "仅微调", "RAG + 微调"];
export const presets: [string, Partial<Config>][] = [
  ["政策更新", {}],
  ["政策未变", { days: 7 }],
  ["错误示范", { noisy: true }],
  ["证据缺失", { available: false }],
];
const make = (
  id: string,
  day: number | null,
  proof: boolean,
  bits: number,
): Ticket => ({
  id,
  day,
  proof,
  flags: Array.from({ length: 5 }, (_, i) => (bits >> i) & 1),
});
// Features: bias, missing date, missing receipt, and five nuisance flags.
function features(t: Ticket) {
  return [1, Number(t.day === null), Number(!t.proof), ...t.flags];
}
export const training = Array.from({ length: 24 }, (_, i) => {
  const label = (i % 3) as Action;
  return {
    ticket: make(
      "T" + i,
      label === 1 ? null : i + 1,
      label !== 2,
      Math.floor(i / 3) * 3,
    ),
    label,
  };
});
export const validation = [
  make("V1", 2, true, 2),
  make("V2", 9, true, 5),
  make("V3", 19, true, 7),
  make("V4", null, true, 10),
  make("V5", 3, false, 11),
  make("V6", null, true, 13),
];
export const holdout = [
  make("H1", 4, true, 1),
  make("H2", 8, true, 4),
  make("H3", 12, true, 8),
  make("H4", 14, true, 14),
  make("H5", 16, true, 16),
  make("H6", 7, true, 17),
  make("H7", null, true, 19),
  make("H8", null, true, 22),
  make("H9", 3, false, 24),
  make("H10", 11, false, 26),
  make("H11", null, true, 28),
  make("H12", 14, false, 31),
];
function target(t: Ticket): Action {
  return t.day === null ? 1 : !t.proof ? 2 : 0;
}
const dot = (x: number[], y: number[]) =>
  x.reduce((sum, v, i) => sum + v * y[i], 0);
const matrix = (n: number, m: number) =>
  Array.from({ length: n }, () => Array<number>(m).fill(0));
export type Adapter = { a: number[][]; b: number[][] };
export function init(rank: 1 | 2): Adapter {
  return {
    a: [
      [0.1, 0.4, -0.4, 0, 0, 0, 0, 0],
      [-0.2, 0.3, 0.3, 0, 0, 0, 0, 0],
    ].slice(0, rank),
    b: matrix(3, rank),
  };
}
export function predict(t: Ticket, w: Adapter) {
  const x = features(t),
    h = w.a.map((row) => dot(row, x));
  // Fixed base logits [1,0,0] from the bias column; alpha/r=1.
  const z = w.b.map((row, i) => dot(row, h) + Number(i === 0));
  const ex = z.map((v) => Math.exp(v - Math.max(...z))),
    sum = ex.reduce((a, b) => a + b);
  const p = ex.map((v) => v / sum);
  return { x, h, p, action: z.indexOf(Math.max(...z)) as Action };
}
export function lossAndGradient(w: Adapter, noisy: boolean) {
  const da = matrix(w.a.length, 8),
    db = matrix(3, w.a.length);
  let loss = 0;
  for (const { ticket, label } of training) {
    const y = noisy && label === 2 ? 0 : label;
    const { x, h, p } = predict(ticket, w);
    loss -= Math.log(p[y]) / training.length;
    const dz = p.map((v, i) => (v - Number(i === y)) / training.length);
    for (let j = 0; j < h.length; j++) {
      let dh = 0;
      for (let i = 0; i < 3; i++) {
        db[i][j] += dz[i] * h[j];
        dh += dz[i] * w.b[i][j];
      }
      for (let k = 0; k < x.length; k++) da[j][k] += dh * x[k];
    }
  }
  return { loss, da, db };
}
export function fit(c: Config) {
  if (
    !Number.isInteger(c.steps) ||
    c.steps < 0 ||
    c.steps > 100 ||
    !(c.rate > 0 && c.rate <= 1) ||
    ![1, 2].includes(c.rank)
  )
    throw Error("Invalid run");
  const w = init(c.rank);
  const curve = [];
  for (let step = 0; step <= c.steps; step++) {
    const { loss, da, db } = lossAndGradient(w, c.noisy);
    const valid = validation.reduce(
      (s, t) => s - Math.log(predict(t, w).p[target(t)]) / validation.length,
      0,
    );
    curve.push({ step, loss, valid });
    if (step === c.steps) break;
    for (const [weights, grads] of [
      [w.a, da],
      [w.b, db],
    ]) {
      weights.forEach((row, i) =>
        row.forEach((v, k) => {
          row[k] = v - c.rate * grads[i][k];
        }),
      );
    }
  }
  return { w, curve };
}
function respond(t: Ticket, action: Action, days: number | null) {
  if (action === 1) return "追问日期";
  if (action === 2) return "索取凭证";
  if (days === null) return "转人工";
  if (t.day === null || !t.proof) return "资料未核实";
  return t.day <= days ? "窗口内" : "已超期";
}
export function experiment(c: Config) {
  const { w, curve } = fit(c),
    base = init(1);
  const rows = holdout.map((t) => {
    const original = predict(t, base).action,
      learned = predict(t, w).action;
    // Simulate retrieval by selecting a versioned policy, never train on its number.
    const fact = c.available ? c.days : null;
    const expected = respond(t, target(t), c.days);
    const answers = [
      respond(t, original, 7),
      respond(t, original, fact),
      respond(t, learned, 7),
      respond(t, learned, fact),
    ];
    return { ticket: t, expected, answers };
  });
  const scores = modes.map(
    (_, i) => rows.filter((r) => r.answers[i] === r.expected).length,
  );
  const behavior = holdout.filter(
    (t) => predict(t, w).action === target(t),
  ).length;
  const referred = rows.filter((r) => r.answers[3] === "转人工").length;
  return { w, curve, rows, scores, behavior, referred };
}
export function estimate(
  rank: number,
  modules: number,
  input: number,
  output: number,
  layers: number,
) {
  const trainable = rank * (input + output) * modules * layers;
  return {
    trainable,
    full: input * output * modules * layers,
    weightsMiB: (trainable * 2) / 2 ** 20,
  };
}
