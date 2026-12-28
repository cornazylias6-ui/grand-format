// Lecture, rythme et écriture des fichiers (Mediabunny, licence MPL 2.0)
const MB = Mediabunny;
// laisse respirer la page. Pas de setTimeout : les navigateurs le ralentissent en arrière-plan
const canal = new MessageChannel(), attente = [];
canal.port1.onmessage = () => attente.shift()?.();
const dodo = () => new Promise(r => { attente.push(r); canal.port2.postMessage(0); });

// une étape qui ne répond pas s'arrête avec une erreur au lieu d'attendre sans fin
const borne = (p, ms, nom) => { let m; return Promise.race([p, new Promise((_, n) => { m = setTimeout(() => n(new Error(nom)), ms); })]).finally(() => clearTimeout(m)); };

// taille finale : même proportion, contenue dans le cadre du format, dimensions paires
function taille(w, h, cote) {
  const gr = Math.max(w, h), pt = Math.min(w, h), k = Math.min(cote * 16 / 9 / gr, cote / pt), pair = x => Math.max(2, Math.round(x * k / 2) * 2);
  return [pair(w), pair(h)];
}
function debit(W, H, fps, qualite) { return Math.min(4e8, Math.round(qualite * W * H * 30 * Math.sqrt(Math.max(fps, 24) / 30))); }

function reglages(W, H, fps, bitrate) {
  const px = W * H, s = px * fps, mb = Math.ceil(W / 16) * Math.ceil(H / 16), ms = mb * fps, L = (t) => (t.find(([a, b]) => px <= a && s <= b) || t.at(-1))[2];
  const avc = ([[8192, 245760, '28'], [8704, 522240, '2A'], [22080, 589824, '32'], [36864, 983040, '33'], [36864, 2073600, '34'], [139264, 4177920, '3C'], [139264, 8355840, '3D']].find(([a, b]) => mb <= a && ms <= b) || [0, 0, '3E'])[2];
  const h = L([[2228224, 66846720, 120], [2228224, 133693440, 123], [8912896, 267386880, 150], [8912896, 534773760, 153], [8912896, 1069547520, 156], [35651584, 1069547520, 180], [35651584, 2139095040, 183], [35651584, 4278190080, 186]]);
  const c = { avc: ['avc1.6400' + avc, 'avc1.4d00' + avc, 'avc1.4200' + avc], hevc: ['hvc1.1.6.L' + h + '.B0', 'hvc1.1.6.H' + h + '.B0'] };
  // seuls H.264 et H.265 se lisent partout sur iPhone ; H.265 d'abord au-delà de la 4K à 60
  const ordre = px * fps > 5.5e8 ? ['hevc', 'avc'] : ['avc', 'hevc'];
  return ordre.flatMap(codec => c[codec].map(chaine => ({ codec, chaine, W, H, fps, bitrate })));
}
// vrai essai : on encode deux images, car certains appareils disent oui puis échouent
async function essaie(r) {
  const cfg = { codec: r.chaine, width: r.W, height: r.H, bitrate: r.bitrate, framerate: r.fps };
  try { if (!(await borne(VideoEncoder.isConfigSupported(cfg), 5000, 'lent')).supported) return false; } catch { return false; }
  const c = document.createElement('canvas'); c.width = r.W; c.height = r.H; if (!c.getContext('2d')) return false;
  let ok = 0, enc, lent = false;
  try {
    await new Promise((bon, non) => {
      const fin = setTimeout(() => non(Error('lent')), 12000);
      enc = new VideoEncoder({ output: () => ok++, error: e => { clearTimeout(fin); non(e); } });
      enc.configure(cfg);
      for (let i = 0; i < 2; i++) { const f = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / r.fps) }); enc.encode(f, { keyFrame: !i }); f.close(); }
      enc.flush().then(() => { clearTimeout(fin); bon(); }, e => { clearTimeout(fin); non(e); });
    });
  } catch (e) { ok = 0; lent = e.message === 'lent'; }
  try { enc.close(); } catch {}
  c.width = c.height = 1;
  if (lent) throw new Error('lent');
  return ok > 0;
}
async function choisitCodec(W, H, fps, bitrate, signal) {
  let lents = 0;
  for (const f of new Set([fps, Math.min(fps, 120), Math.min(fps, 60)])) for (const r of reglages(W, H, f, bitrate)) {
    if (signal.stop) throw new Error('STOP');
    try { if (await essaie(r)) return r; } catch { if (++lents > 2) throw new Error('BLOQUE'); }
  }
  return null;
}

async function ouvreVideo(fichier) {
  const entree = new MB.Input({ source: new MB.BlobSource(fichier), formats: MB.ALL_FORMATS });
  try { return await borne(lisVideo(entree), 30000, 'LECTURE'); } catch (e) { entree.dispose(); throw e; }
}
async function lisVideo(entree) {
  const v = await entree.getPrimaryVideoTrack();
  if (!v) throw new Error('Ce fichier ne contient pas de vidéo.');
  const m = await v.computeFrameRateMetrics({ targetPacketCount: 256 }).catch(() => null);
  return { entree, v, a: await entree.getPrimaryAudioTrack(), w: await v.getDisplayWidth(), h: await v.getDisplayHeight(), duree: await entree.computeDuration(), fps: Math.round((m?.bestGuessFrameRate || 30) * 100) / 100, lisible: await v.canDecode() };
}

// fps 0 = cadence d'origine. suivi(fait, total) ; signal.stop pour annuler
async function convertitVideo({ info, cote, fps, fluide, nettete, style, qualite, moteur, suivi, signal }) {
  const { v, a } = info, [W, H] = taille(info.w, info.h, cote), cible = fps || info.fps;
  if (Math.max(W, H) > moteur.max) throw new Error('TAILLE');
  const reg = await choisitCodec(W, H, cible, debit(W, H, cible, qualite), signal);
  if (signal.stop) throw new Error('STOP');
  if (!reg) throw new Error('CODEC');

  // le fichier est tenu en morceaux (Blob) pour que le navigateur puisse le garder sur disque
  let sortie = new Blob([]);
  const ecrit = new WritableStream({ write({ data, position: p }) {
    const d = new Blob([data]);
    if (p > sortie.size) sortie = new Blob([sortie, new Uint8Array(p - sortie.size), d]);
    else sortie = p === sortie.size ? new Blob([sortie, d]) : new Blob([sortie.slice(0, p), d, sortie.slice(p + d.size)]);
  } });
  const out = new MB.Output({ format: new MB.Mp4OutputFormat({ fastStart: false }), target: new MB.StreamTarget(ecrit, { chunked: true }) });
  const video = new MB.CanvasSource(moteur.toile, { codec: reg.codec, fullCodecString: reg.chaine, bitrate: reg.bitrate, keyFrameInterval: 2, latencyMode: 'quality' });
  out.addVideoTrack(video);

  let son = null, avecSon = 'aucun';
  if (a) {
    const ac = await a.getCodec();
    if (['aac', 'mp3'].includes(ac)) { son = new MB.EncodedAudioPacketSource(ac); avecSon = 'copie'; }
    else if (await a.canDecode()) {
      const o = { numberOfChannels: Math.min(2, await a.getNumberOfChannels()), sampleRate: await a.getSampleRate(), bitrate: 192000 };
      for (const c of ['aac', 'opus']) if (await MB.canEncodeAudio(c, o).catch(() => false)) { son = new MB.AudioSampleSource({ codec: c, bitrate: 192000, transform: { numberOfChannels: o.numberOfChannels } }); avecSon = 'converti'; break; }
    }
    if (!son && ac === 'opus') { son = new MB.EncodedAudioPacketSource(ac); avecSon = 'copie'; }
    if (son) out.addAudioTrack(son); else avecSon = 'perdu';
  }
  const debut = await info.entree.getFirstTimestamp(), total = Math.max(1, Math.round(info.duree * cible));
  let faites = 0, calculees = 0, pause = 0;
  const envoie = async (t, ts, dur) => {
    if (signal.stop) throw new Error('STOP');
    moteur.rend(W, H, t, nettete, style);
    await video.add(Math.max(0, ts), dur);
    faites++; if (t > .001 && t < .999) calculees++;
    suivi(faites, total); if (performance.now() - pause > 60) { await dodo(); pause = performance.now(); }
  };
  const images = async () => {
    const sink = new MB.CanvasSink(v, { poolSize: 2 });
    let A = null, i = 0, t0 = 0; const pas = 1 / cible;
    for await (const f of sink.canvases()) {
      if (signal.stop) throw new Error('STOP');
      moteur.charge(f.canvas, f.canvas.width, f.canvas.height);
      const B = { ts: f.timestamp - debut, d: f.duration };
      if (!fps) await envoie(1, B.ts, B.d || pas);
      else if (!A) t0 = B.ts;
      else for (let T; (T = t0 + i * pas) < B.ts - 1e-5; i++) {
        let t = (T - A.ts) / (B.ts - A.ts); if (!fluide || t < .02) t = 0; else if (t > .98) t = 1;
        await envoie(t, T, pas);
      }
      A = B;
    }
    if (!A) throw new Error('Aucune image lisible dans cette vidéo.');
    if (fps) for (let T; (T = t0 + i * pas) < A.ts + (A.d || 1 / info.fps) - 1e-5; i++) await envoie(1, T, pas);
    video.close();
  };
  const audio = async () => {
    if (!son) return;
    if (avecSon === 'copie') {
      const meta = { decoderConfig: await a.getDecoderConfig() };
      for await (const p of new MB.EncodedPacketSink(a).packets()) { if (signal.stop) return; const ts = p.timestamp - debut; await son.add(p.clone({ timestamp: ts }), meta); }
    } else for await (const s of new MB.AudioSampleSink(a).samples()) { if (signal.stop) { s.close(); return; } s.setTimestamp(s.timestamp - debut); await son.add(s); s.close(); }
    son.close();
  };
  try { await out.start(); await Promise.all([images(), audio()]); await out.finalize(); }
  catch (e) { signal.stop = true; await borne(out.cancel(), 4000, 'lent').catch(() => {}); throw e; }
  return { blob: new Blob([sortie], { type: 'video/mp4' }), W, H, fps: cible, images: faites, calculees, codec: reg.codec, son: avecSon };
}

async function ouvrePhoto(fichier) {
  const url = URL.createObjectURL(fichier), im = new Image();
  try { await borne(new Promise((bon, non) => { im.onload = bon; im.onerror = () => non(new Error('Ce navigateur ne sait pas lire cette photo. Essaie en JPEG, PNG ou WebP.')); im.src = url; }), 30000, 'LECTURE'); }
  finally { URL.revokeObjectURL(url); }
  return { im, w: im.naturalWidth, h: im.naturalHeight };
}
async function convertitPhoto({ info, cote, nettete, style, grain, type, moteur, propre }) {
  const [W, H] = taille(info.w, info.h, cote); if (Math.max(W, H) > moteur.max) throw new Error('TAILLE');
  const im = propre || info.im, w = im.naturalWidth || im.width, h = im.naturalHeight || im.height, k = Math.min(1, moteur.max / Math.max(w, h), w * h > 16.7e6 ? Math.sqrt(16.7e6 / (w * h)) : 1);
  let c = propre;
  if (!c || k < 1) { // une image déjà préparée par l'IA est utilisée telle quelle, pour économiser la mémoire
    c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(im, 0, 0, c.width, c.height);
  }
  moteur.charge(c, c.width, c.height); moteur.rend(W, H, 1, nettete, style, grain);
  const blob = await new Promise(r => moteur.toile.toBlob(r, type, .97));
  if (!blob) throw new Error('MEMOIRE');
  return { blob, W, H };
}

// une image de la vidéo ou la photo, en petit, pour l'aperçu de la retouche
async function vignette(info, photo, propre) {
  const k = Math.min(1, 1100 / Math.max(info.w, info.h)), w = Math.round(info.w * k), h = Math.round(info.h * k);
  if (photo) { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(propre || info.im, 0, 0, w, h); return c; }
  const f = await new MB.CanvasSink(info.v, { width: w, height: h, fit: 'fill' }).getCanvas(await info.v.getFirstTimestamp() + info.duree * .3);
  return f?.canvas || null;
}
