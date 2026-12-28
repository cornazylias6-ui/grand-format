// Avant / après à glisser, avec zoom au doigt en plein écran. Ne redessine que la zone visible.
const larg = e => e.naturalWidth || e.width, haut = e => e.naturalHeight || e.height;
class Compare {
  constructor(hote, avant, apres, plein, p = .5) {
    Object.assign(this, { avant, apres, plein, p, z: 1, x: .5, y: .5, W: larg(apres), H: haut(apres), doigts: new Map(), tap: 0 });
    const c = this.c = document.createElement('canvas'); c.className = 'compare'; c.tabIndex = 0;
    c.setAttribute('role', 'slider'); c.setAttribute('aria-label', 'Comparer avant et après'); c.setAttribute('aria-valuemin', 0); c.setAttribute('aria-valuemax', 100);
    if (!plein) { c.style.aspectRatio = `${this.W} / ${this.H}`; c.style.width = `min(100%, calc(min(64vh, 680px) * ${this.W / this.H}))`; c.style.maxHeight = 'none'; }
    hote.append(c); this.ro = new ResizeObserver(() => this.dessine()); this.ro.observe(c);
    c.onpointerdown = e => {
      c.setPointerCapture(e.pointerId); this.doigts.set(e.pointerId, [e.offsetX, e.offsetY]);
      if (this.doigts.size > 1) { this.glisse = false; this.tap = 0; return; }
      const pres = Math.abs(e.offsetX - this.p * c.clientWidth) < 34; this.glisse = !plein || pres || this.z === 1; this.depart = [e.offsetX, e.offsetY]; this.bouge = false;
      if (!plein && e.pointerType === 'mouse') this.place(e.offsetX);
    };
    c.onpointermove = e => {
      const a = this.doigts.get(e.pointerId); if (!a) return; const b = [e.offsetX, e.offsetY];
      if (Math.hypot(b[0] - this.depart[0], b[1] - this.depart[1]) > 6) this.bouge = true;
      if (this.doigts.size > 1 && plein) {
        const o = [...this.doigts].find(d => d[0] !== e.pointerId)[1], d0 = Math.hypot(a[0] - o[0], a[1] - o[1]), d1 = Math.hypot(b[0] - o[0], b[1] - o[1]);
        this.deplace((b[0] - a[0]) / 2, (b[1] - a[1]) / 2); if (d0 > 8) this.zoome(d1 / d0, (b[0] + o[0]) / 2, (b[1] + o[1]) / 2); this.bouge = true;
      } else if (this.bouge) this.glisse ? this.place(b[0]) : this.deplace(b[0] - a[0], b[1] - a[1]);
      this.doigts.set(e.pointerId, b);
    };
    c.onpointerup = c.onpointercancel = e => {
      this.doigts.delete(e.pointerId); if (e.type !== 'pointerup' || this.bouge || this.doigts.size) return;
      const t = Date.now(); if (plein && t - this.tap < 350) { this.zoome(this.z > 1.5 ? 1 / this.z : 4, e.offsetX, e.offsetY); this.tap = 0; } else { this.tap = t; if (!plein) this.place(e.offsetX); }
    };
    if (plein) c.onwheel = e => { e.preventDefault(); this.zoome(Math.exp(-e.deltaY * .002), e.offsetX, e.offsetY); };
    c.onkeydown = e => { const d = { ArrowLeft: -.05, ArrowRight: .05 }[e.key]; if (d) { e.preventDefault(); this.p = Math.min(1, Math.max(0, this.p + d)); this.demande(); } };
  }
  get ajuste() { return Math.min(this.c.clientWidth / this.W, this.c.clientHeight / this.H); }
  // jusqu'à 3 points d'écran par pixel : assez pour voir le plus petit détail
  get zmax() { return Math.max(4, 3 / this.ajuste); }
  place(x) { this.p = Math.min(1, Math.max(0, x / this.c.clientWidth)); this.demande(); }
  deplace(dx, dy) { const s = this.ajuste * this.z; this.x -= dx / (this.W * s); this.y -= dy / (this.H * s); this.demande(); }
  zoome(k, px = this.c.clientWidth / 2, py = this.c.clientHeight / 2) {
    const z = Math.min(this.zmax, Math.max(1, this.z * k)), a = this.ajuste, dx = px - this.c.clientWidth / 2, dy = py - this.c.clientHeight / 2;
    this.x += dx / (this.W * a) * (1 / this.z - 1 / z); this.y += dy / (this.H * a) * (1 / this.z - 1 / z); this.z = z; this.demande();
  }
  demande() { this.attend ||= requestAnimationFrame(() => { this.attend = 0; this.dessine(); }); }
  dessine() {
    const c = this.c, l = c.clientWidth, h = c.clientHeight, r = Math.min(3, devicePixelRatio || 1); if (!l || !h) return;
    if (c.width !== Math.round(l * r) || c.height !== Math.round(h * r)) { c.width = Math.round(l * r); c.height = Math.round(h * r); }
    const s = this.ajuste * this.z, w = this.W * s, t = this.H * s, borne = (v, n, e) => n <= e ? .5 : Math.min(1 - e / n / 2, Math.max(e / n / 2, v));
    this.x = borne(this.x, w, l); this.y = borne(this.y, t, h);
    const x0 = l / 2 - this.x * w, y0 = h / 2 - this.y * t, g = c.getContext('2d'); g.setTransform(r, 0, 0, r, 0, 0); g.clearRect(0, 0, l, h); g.imageSmoothingQuality = 'high';
    const peint = (im, a, b) => { a = Math.max(a, x0, 0); b = Math.min(b, x0 + w, l); const u = Math.max(0, y0), v = Math.min(h, y0 + t); if (b - a < .5) return; const kx = larg(im) / w, ky = haut(im) / t; g.drawImage(im, (a - x0) * kx, (u - y0) * ky, (b - a) * kx, (v - u) * ky, a, u, b - a, v - u); };
    const X = this.p * l; peint(this.avant, 0, X); peint(this.apres, X, l);
    g.fillStyle = '#fff8f3'; g.fillRect(X - 1, 0, 2, h); g.shadowColor = '#0008'; g.shadowBlur = 10; g.beginPath(); g.arc(X, h / 2, 20, 0, 7); g.fill(); g.shadowBlur = 0;
    g.strokeStyle = '#2b1119'; g.lineWidth = 2.4; g.lineCap = g.lineJoin = 'round'; g.beginPath(); for (const d of [-1, 1]) { g.moveTo(X + d * 5, h / 2 - 5); g.lineTo(X + d * 10, h / 2); g.lineTo(X + d * 5, h / 2 + 5); } g.stroke();
    g.font = '600 14px Figtree, system-ui, sans-serif'; g.textBaseline = 'middle'; const Y = this.plein ? h - 104 : 14;
    const mot = (m, x, vu) => { if (!vu) return; const n = g.measureText(m).width + 22; g.fillStyle = '#1b0c13d0'; g.beginPath(); g.roundRect(x < 0 ? l + x - n : x, Y, n, 28, 14); g.fill(); g.fillStyle = '#fbf1ec'; g.fillText(m, (x < 0 ? l + x - n : x) + 11, Y + 14.5); };
    mot('Avant', 14, X > 96); mot('Après', -14, l - X > 96);
    c.setAttribute('aria-valuenow', Math.round(this.p * 100)); this.suivi?.(this.z);
  }
  fin() { this.ro.disconnect(); cancelAnimationFrame(this.attend); this.c.width = this.c.height = 1; this.c.remove(); this.avant = this.apres = null; }
}
