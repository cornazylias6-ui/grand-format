// Visages : on les trouve (RetinaFace), on les redresse, on les reconstruit (GFPGAN) et on les remet en place.
// Les poids restent en 8 bits en mémoire ; chaque couche n'est chargée sur la puce graphique que le temps de servir.
const demi = s => { const b = atob(s), n = b.length / 2, f = new Float32Array(n); for (let i = 0; i < n; i++) { const h = b.charCodeAt(2 * i) | b.charCodeAt(2 * i + 1) << 8, e = h >> 10 & 31, m = h & 1023; f[i] = (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : m * 2 ** -24); } return f; };
const VISAGE = {
  octets: null, det: null,
  // image = {data (RGBA), width, height} -> visages {score, boite, points} en pixels de l'image
  async detecte(image) {
    const D = this.det ||= demi(DETECT_POIDS), { width: w, height: h, data } = image, W = Math.ceil(w / 32) * 32, H = Math.ceil(h / 32) * 32, f = new Float32Array(W * H * 3);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = (y * w + x) * 4, j = (y * W + x) * 3; f[j] = data[i + 2] - 104; f[j + 1] = data[i + 1] - 117; f[j + 2] = data[i] - 123; }
    const res = tf.tidy(() => {
      const c = (x, n, s = 1, a = .1) => {
        const [forme, o, q] = DETECT_PLAN[n], dw = forme[3] === 1 && forme[0] === 3, k = forme[0], b = dw ? forme[2] : forme[3], t = tf.tensor4d(D.subarray(o, q), forme), p = k === 3 ? [[0, 0], [1, 1], [1, 1], [0, 0]] : 'valid';
        const y = tf.add(dw ? tf.depthwiseConv2d(x, t, s, p) : tf.conv2d(x, t, s, p), tf.tensor1d(D.subarray(q, q + b))); return a === null ? y : tf.leakyRelu(y, a);
      };
      let x = c(tf.tensor4d(f, [1, H, W, 3]), 's1.0.0', 2); const S = [];
      for (const [s, n] of [[1, 6], [2, 6], [3, 2]]) { for (let i = s === 1 ? 1 : 0; i < n; i++) x = c(c(x, `s${s}.${i}.0`, s === 1 ? (i === 2 || i === 4 ? 2 : 1) : i ? 1 : 2), `s${s}.${i}.1`); S.push(x); }
      const up = (a, b) => tf.image.resizeNearestNeighbor(a, [b.shape[1], b.shape[2]]);
      let a = c(S[0], 'output1'), b = c(S[1], 'output2'); const d = c(S[2], 'output3'); b = c(tf.add(b, up(d, b)), 'merge2'); a = c(tf.add(a, up(b, a)), 'merge1');
      return [a, b, d].flatMap((m, i) => { const k = 'h' + (i + 1), u = c(m, k + '.b'), v = c(u, k + '.d'), z = tf.relu(tf.concat([c(m, k + '.a', 1, null), c(u, k + '.c', 1, null), c(v, k + '.e', 1, null)], 3)); return ['cls', 'box', 'pts'].map(n => c(z, n + (i + 1), 1, null)); });
    });
    const V = await Promise.all(res.map(t => t.data())), F = []; res.forEach(t => t.dispose());
    [[8, 16, 32], [16, 64, 128], [32, 256, 512]].forEach(([pas, ...tailles], n) => {
      const [C, B, L] = V.slice(n * 3), gw = W / pas;
      for (let i = 0; i < C.length / 2; i++) {
        const s = 1 / (1 + Math.exp(C[i * 2] - C[i * 2 + 1])); if (s < .6) continue;
        const t = tailles[i % 2], g = i >> 1, cx = (g % gw + .5) * pas, cy = (Math.floor(g / gw) + .5) * pas, bw = t * Math.exp(B[i * 4 + 2] * .2), bh = t * Math.exp(B[i * 4 + 3] * .2), bx = cx + B[i * 4] * .1 * t, by = cy + B[i * 4 + 1] * .1 * t;
        F.push({ score: s, boite: [bx - bw / 2, by - bh / 2, bw, bh], points: [0, 1, 2, 3, 4].map(k => [cx + L[i * 10 + k * 2] * .1 * t, cy + L[i * 10 + k * 2 + 1] * .1 * t]) });
      }
    });
    F.sort((a, b) => b.score - a.score); const G = [];
    for (const v of F) if (!G.some(g => { const [a, b, c, d] = v.boite, [e, f, p, q] = g.boite, i = Math.max(0, Math.min(a + c, e + p) - Math.max(a, e)) * Math.max(0, Math.min(b + d, f + q) - Math.max(b, f)); return i / (c * d + p * q - i) > .4; })) G.push(v);
    return G;
  },
  async charge(suivi) {
    if (this.octets) return; const u = new Uint8Array(VISAGE_PLAN.total); let o = 0;
    for (let i = 0; i < VISAGE_PLAN.parts; i++) { const p = await telecharge(`visage-${i}.bin`, n => suivi((o + n) / u.length)); u.set(p, o); o += p.length; }
    if (o !== u.length) throw new Error('VISAGE'); this.octets = u;
  },
  // poids d'une couche en flottants
  poids(n) {
    const [forme, o, e] = VISAGE_PLAN.t[n], N = forme.reduce((a, b) => a * b, 1), B = this.octets.buffer;
    if (e === undefined) return { forme, v: new Float32Array(B, o, N) };
    const q = new Int8Array(B, o, N), v = new Float32Array(N), C = forme.length === 2 ? forme[0] : forme[3], s = new Float32Array(B, e, C);
    if (forme.length === 2) for (let i = 0, k = 0; i < C; i++) for (let j = 0; j < forme[1]; j++, k++) v[k] = q[k] * s[i];
    else for (let i = 0; i < N; i += C) for (let c = 0; c < C; c++) v[i + c] = q[i + c] * s[c];
    return { forme, v };
  },
  lineaire(n, x) { const [forme, o, e] = VISAGE_PLAN.t[n + '.w'], [S, E] = forme, B = this.octets.buffer, q = new Int8Array(B, o, S * E), s = new Float32Array(B, e, S), b = this.poids(n + '.b').v, y = new Float32Array(S); for (let i = 0; i < S; i++) { let a = 0; for (let j = 0, k = i * E; j < E; j++) a += q[k + j] * x[j]; y[i] = a * s[i] + b[i]; } return y; },
  // x : Float32Array 512×512×3 entre -1 et 1 -> idem, reconstruit
  async reconstruit(px, signal, suivi) {
    let fait = 0; const pas = async t => { if (signal.stop) { throw new Error('STOP'); } suivi(Math.min(1, ++fait / 45)); const m = tf.tidy(() => tf.mean(t)); await m.data(); m.dispose(); await dodo(); };
    const vivants = new Set(), garde = t => { vivants.add(t); return tf.keep(t); }, jette = t => { vivants.delete(t); t.dispose(); };
    const suit = (vieux, f) => { const t = garde(tf.tidy(f)); if (vieux) jette(vieux); return t; };
    const conv = (x, n) => { const p = this.poids(n + '.w'), b = VISAGE_PLAN.t[n + '.b'], y = tf.conv2d(x, tf.tensor4d(p.v, p.forme), 1, 'same'); return b ? tf.add(y, tf.tensor1d(this.poids(n + '.b').v)) : y; };
    const lk = x => tf.leakyRelu(x, .2), taille = (x, k) => tf.image.resizeBilinear(x, [x.shape[1] * k, x.shape[2] * k], false, true);
    const bloc = (x, n, k) => tf.add(lk(conv(taille(lk(conv(x, n + '.conv1')), k), n + '.conv2')), conv(taille(x, k), n + '.skip'));
    try {
      let x = suit(null, () => lk(conv(tf.tensor4d(px, [1, 512, 512, 3]), 'first'))); const sauts = [];
      for (let i = 0; i < 7; i++) { const y = garde(tf.tidy(() => bloc(x, 'down.' + i, .5))); if (!i) jette(x); x = y; sauts.unshift(x); await pas(x); }
      x = garde(tf.tidy(() => lk(conv(x, 'final_conv'))));
      const plat = await tf.tidy(() => tf.transpose(x, [0, 3, 1, 2])).data(), code = this.lineaire('final_linear', plat), cond = [];
      for (let i = 0; i < 7; i++) {
        x = suit(x, () => bloc(tf.add(x, sauts[i]), 'up.' + i, 2)); jette(sauts[i]);
        for (const s of ['scale', 'shift']) cond.push(garde(tf.tidy(() => conv(lk(conv(x, `${s}.${i}.0`)), `${s}.${i}.2`)))); await pas(x);
      }
      jette(x);
      const module = (x, n, l, demod, agrandit) => { // convolution modulée par le style
        const s = this.lineaire(n + '.m.s', code.subarray(l * 512, l * 512 + 512)), p = this.poids(n + '.m.w'), [a, b, E, S] = p.forme, v = p.v, d = new Float32Array(S);
        for (let i = 0, k = 0; i < a * b; i++) for (let e = 0; e < E; e++) for (let c = 0; c < S; c++, k++) { v[k] *= s[e]; d[c] += v[k] * v[k]; }
        if (demod) { for (let c = 0; c < S; c++) d[c] = Math.SQRT2 / Math.sqrt(d[c] + 1e-8); for (let k = 0; k < v.length; k += S) for (let c = 0; c < S; c++) v[k + c] *= d[c]; }
        return tf.conv2d(agrandit ? taille(x, 2) : x, tf.tensor4d(v, p.forme), 1, 'same');
      };
      const style = (x, n, l, up) => { const y = module(x, n, l, true, up), f = this.poids(n + '.w').v[0]; return lk(tf.add(tf.add(y, tf.mul(tf.randomNormal([1, y.shape[1], y.shape[2], 1], 0, 1, 'float32', 7), f)), tf.tensor1d(this.poids(n + '.b').v))); };
      const rgb = (x, n, l, avant) => { const y = tf.add(module(x, n, l, false), tf.tensor1d(this.poids(n + '.b').v)); return avant ? tf.add(y, taille(avant, 2)) : y; };
      x = suit(null, () => { const c = this.poids('d.constant_input.w'); return style(tf.transpose(tf.tensor4d(c.v, c.forme), [0, 2, 3, 1]), 'd.style_conv1', 0); });
      let im = suit(null, () => rgb(x, 'd.to_rgb1', 1));
      for (let k = 0; k < 7; k++) {
        const l = 1 + k * 2;
        x = suit(x, () => { const y = style(x, `d.style_convs.${2 * k}`, l, true), [a, b] = tf.split(y, 2, 3); return tf.concat([a, tf.add(tf.mul(b, cond[2 * k]), cond[2 * k + 1])], 3); }); jette(cond[2 * k]); jette(cond[2 * k + 1]); await pas(x);
        x = suit(x, () => style(x, `d.style_convs.${2 * k + 1}`, l + 1)); im = suit(im, () => rgb(x, `d.to_rgbs.${k}`, l + 2, im)); await pas(x);
      }
      return await im.data();
    } finally { vivants.forEach(t => t.dispose()); }
  },
};
// similitude (rotation + zoom) qui amène les 5 points du visage sur le modèle 512×512 : [a, b, tx, ty]
const MODELE = [[192.98138, 239.94708], [318.90277, 240.1936], [256.63416, 314.01935], [201.26117, 371.41043], [313.08905, 371.15118]];
function similitude(P) {
  const m = L => L.reduce((s, p) => [s[0] + p[0] / 5, s[1] + p[1] / 5], [0, 0]), p = m(P), q = m(MODELE); let a = 0, b = 0, n = 0;
  P.forEach(([x, y], i) => { const u = x - p[0], v = y - p[1], s = MODELE[i][0] - q[0], t = MODELE[i][1] - q[1]; a += u * s + v * t; b += u * t - v * s; n += u * u + v * v; });
  a /= n; b /= n; return [a, b, q[0] - a * p[0] + b * p[1], q[1] - b * p[0] - a * p[1]];
}
const pris = (d, w, h, c, x, y, k) => { x = Math.min(w - 1.001, Math.max(0, x)); y = Math.min(h - 1.001, Math.max(0, y)); const i = x | 0, j = y | 0, u = x - i, v = y - j, o = (j * w + i) * c + k, r = i + 1 < w ? c : 0, b = j + 1 < h ? w * c : 0; return (d[o] * (1 - u) + d[o + r] * u) * (1 - v) + (d[o + b] * (1 - u) + d[o + b + r] * u) * v; };
function decoupe(im, [a, b, tx, ty]) { const n = a * a + b * b, f = new Float32Array(512 * 512 * 3); for (let y = 0, o = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const u = x - tx, v = y - ty, X = (a * u + b * v) / n, Y = (a * v - b * u) / n; for (let c = 0; c < 3; c++) f[o++] = pris(im.data, im.width, im.height, 4, X, Y, c) / 127.5 - 1; } return f; }
// zone de l'image finale touchée par un visage ; k = agrandissement entre l'image d'origine et la finale
function zone([a, b, tx, ty], k, W, H) { const n = a * a + b * b, X = [], Y = []; for (const [x, y] of [[0, 0], [512, 0], [0, 512], [512, 512]]) { const u = x - tx, v = y - ty; X.push((a * u + b * v) / n * k); Y.push((a * v - b * u) / n * k); } const x0 = Math.max(0, Math.floor(Math.min(...X))), y0 = Math.max(0, Math.floor(Math.min(...Y))); return [x0, y0, Math.min(W, Math.ceil(Math.max(...X))) - x0, Math.min(H, Math.ceil(Math.max(...Y))) - y0]; }
function recolle(im, x0, y0, k, [a, b, tx, ty], v, avant, force) {
  const e = [0, 1, 2].map(c => { let s = 0; for (let y = 160; y < 400; y += 4) for (let x = 160; x < 352; x += 4) s += avant[(y * 512 + x) * 3 + c] - v[(y * 512 + x) * 3 + c]; return s / 2880; }); // même teinte qu'avant
  const lisse = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
  for (let j = 0; j < im.height; j++) for (let i = 0; i < im.width; i++) {
    const X = (i + x0 + .5) / k - .5, Y = (j + y0 + .5) / k - .5, x = a * X - b * Y + tx, y = b * X + a * Y + ty, m = lisse(Math.min(x, y, 511 - x, 511 - y) / 70) * force; if (!(m > 0)) continue;
    for (let c = 0, o = (j * im.width + i) * 4; c < 3; c++) im.data[o + c] = im.data[o + c] * (1 - m) + (Math.min(1, Math.max(-1, pris(v, 512, 512, 3, x, y, c) + e[c])) + 1) * 127.5 * m;
  }
}
