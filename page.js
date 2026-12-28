{
const $ = i => document.getElementById(i), nb = n => Math.round(n).toLocaleString('fr-FR');
const TAILLES = [[4320, '8K', '7680 × 4320'], [2160, '4K', '3840 × 2160'], [1440, '1440p', '2560 × 1440'], [1080, '1080p', '1920 × 1080']];
const puce = (nom, id, v, t, on) => `<label><input type="radio" name="${nom}" id="${id}${v}" value="${v}"${on ? ' checked' : ''}>${t}</label>`;
$('tailles').innerHTML = TAILLES.map(([c, n]) => puce('cote', 't', c, n, c === 1080)).join('');
$('cadences').innerHTML = [[0, 'Origine'], [60, '60'], [120, '120']].map(([v, n]) => puce('fps', 'c', v, n, v === 60)).join('');
$('flous').innerHTML = [[0, 'Non'], [1, 'Léger'], [2, 'Normal'], [3, 'Max']].map(([v, n]) => puce('flou', 'n', v, n, !v)).join('');
$('dets').innerHTML = [[0, 'Non'], [1, 'Rapide'], [2, 'Max']].map(([v, n]) => puce('det', 'd', v, n, v === 2)).join('');
let comp = null, loupe = null, info = null, genre = '', fichier = null, moteur = null, signal = null, res = null, urls = [], original = false, sauve = null, verrou = null;
window.claude?.use?.('downloads').then(d => { sauve = d; }).catch(() => {});

const val = () => { const f = n => +document.querySelector(`[name=${n}]:checked`).value; return { cote: f('cote'), flou: genre === 'photo' ? f('flou') : 0, visages: $('visages').checked, details: genre === 'photo' && !f('flou') ? f('det') : 0, fps: f('fps'), fluide: $('fluide').checked, nettete: $('nettete').value / 100, style: $('style').checked ? $('force').value / 100 : 0, grain: genre === 'photo' && $('reel').checked ? $('grain').value / 100 : 0, qualite: +$('qualite').value, type: $('type').value }; };
const poids = o => o > 1e9 ? (o / 1e9).toFixed(1).replace('.', ',') + ' Go' : o > 1e6 ? nb(o / 1e6) + ' Mo' : nb(o / 1e3) + ' Ko';
const temps = s => s < 60 ? Math.max(1, Math.round(s)) + ' s' : s < 3600 ? Math.floor(s / 60) + ' min ' + Math.round(s % 60) + ' s' : Math.floor(s / 3600) + ' h ' + Math.round(s % 3600 / 60) + ' min';
const pref = { photo: 4320, video: 1080 };
const CLES = ['visages', 'fluide', 'qualite', 'type'];
// retouche : réglée à part pour les photos (naturel, l'IA fait déjà le travail) et pour les vidéos (style TikTok)
const RETOUCHE = { photo: { style: false, force: 60, nettete: 45, reel: true, grain: 20 }, video: { style: true, force: 80, nettete: 80 } };
const pose = (k, v) => $(k).type === 'checkbox' ? $(k).checked = v : $(k).value = v, lit = k => $(k).type === 'checkbox' ? $(k).checked : $(k).value;
const poseRetouche = () => { for (const k in RETOUCHE[genre]) pose(k, RETOUCHE[genre][k]); };
try { const s = JSON.parse(localStorage.getItem('grand-format') || '{}'); if (!('fps' in s)) s.fps = 60;
  for (const g in RETOUCHE) for (const k in RETOUCHE[g]) if (s.retouche?.[g] && k in s.retouche[g]) RETOUCHE[g][k] = s.retouche[g][k];
  if ([1080, 1440, 2160, 4320].includes(s.photo)) pref.photo = s.photo;
  if ([1080, 1440, 2160].includes(s.video)) pref.video = s.video;
  if ($('c' + s.fps)) $('c' + s.fps).checked = true; for (const k of CLES) if (k in s) pose(k, s[k]); } catch {}
function garde() { const v = val(), s = { fps: v.fps }; if (genre) { pref[genre] = v.cote; for (const k in RETOUCHE[genre]) RETOUCHE[genre][k] = lit(k); } s.retouche = RETOUCHE; Object.assign(s, pref); for (const k of CLES) s[k] = lit(k); try { localStorage.setItem('grand-format', JSON.stringify(s)); } catch {} }

function bilan() {
  const vid = genre !== 'photo';
  if (genre) { $('t4320').parentNode.hidden = vid; $('t' + pref[genre]).checked = true; }
  $('bflou').hidden = vid || !info; $('aflou').textContent = ['Active-le si ta photo est floue ou pixelisée.', 'Pour une photo un peu molle.', 'Le meilleur équilibre pour la plupart des photos floues.', 'La meilleure qualité : la grande IA passe deux fois. Ça peut prendre plusieurs minutes, garde la page ouverte.'][val().flou];
  const v0 = val(); $('bvis').hidden = !v0.flou;
  $('bdet').hidden = vid || !info || !!val().flou;
  $('adet').textContent = info && Math.max(info.w, info.h) > 3000 && !val().details ? 'Ta photo a déjà beaucoup de vrais détails. Active-le seulement si elle paraît molle quand tu zoomes.' : ['La photo est agrandie sans rien inventer.', 'L’IA redessine les textures, assez vite.', 'Le plus de détails possible : poils, cheveux, tissu, feuilles. Ça peut prendre plusieurs minutes.'][val().details];
  $('breel').hidden = vid || !info; $('bgrain').hidden = !v0.grain;
  $('btaille').hidden = !info; $('ltaille').textContent = vid ? 'Taille de la vidéo' : 'Taille de la photo';
  const v = val();
  $('bvideo').hidden = $('bqual').hidden = !vid || !info;
  $('dim').textContent = TAILLES.find(t => t[0] === v.cote)[2] + ' pixels en 16:9' + (vid ? { 1080: '. Le bon choix pour TikTok.', 1440: '. Le plus beau sur l’écran d’un iPhone.', 2160: '. Pour une télé, avec une vidéo courte.' }[v.cote] : ''); for (const i of ['nettete', 'force', 'grain']) { const e = $(i); e.style.setProperty('--v', (e.value - e.min) / (e.max - e.min) * 100 + '%'); }
  $('bforce').hidden = !v.style; $('btype').hidden = vid || !info; $('fluide').closest('label').hidden = !v.fps;
  $('alerte').hidden = true; $('go').disabled = !info; $('go').textContent = !info ? 'Choisis d’abord un fichier' : vid ? 'Transformer la vidéo' : 'Transformer la photo';
  if (!info) { $('bilan').textContent = ''; return; }
  const [W, H] = taille(info.w, info.h, v.cote), b = document.createElement('strong'); b.textContent = `${W} × ${H}`;
  $('bilan').replaceChildren(`${info.w} × ${info.h} devient `, b);
  const al = [];
  if (vid) {
    const f = v.fps || info.fps, n = info.duree * f;
    $('bilan').append(` à ${String(f).replace('.', ',')} images/s\u00a0: ${nb(n)} images, environ ${poids(info.duree * (debit(W, H, f, v.qualite) + 192e3) / 8)}.`);
    if (v.cote === 2160 && v.fps === 120) al.push('C’est le réglage le plus lourd. Sur iPhone, reste sur une vidéo de quelques secondes.');
    else if (W * H * n > 1.5e10) al.push('C’est une grosse conversion, elle peut durer très longtemps. Garde cette page ouverte et l’appareil branché.');
  } else $('bilan').append('.');
  if (W < info.w) al.push('L’original est déjà plus grand : il sera réduit.');
  if (al.length) { $('alerte').textContent = al.join(' '); $('alerte').hidden = false; }
}
const mode = m => { $('go').hidden = $('bilan').hidden = m !== 'pret'; $('cours').hidden = m !== 'cours'; $('suite').hidden = m !== 'fini'; for (const e of $('f').querySelectorAll('input,select')) e.disabled = m !== 'pret'; $('changer').hidden = !info || m === 'cours'; $('voir').hidden = m !== 'fini' || genre === 'photo'; if (m === 'pret') bilan(); else $('alerte').hidden = true; };
const erreur = t => { $('erreur').textContent = t || ''; $('erreur').hidden = !t; };
function compare(avant, apres) { vide(); $('depot').hidden = true; comp = new Compare($('vue'), avant, apres, false); $('zoom').hidden = false; }
function ferme() { loupe?.fin(); loupe = null; if ($('loupe').open) $('loupe').close(); }
$('zoom').onclick = () => { if (!comp) return; $('loupe').showModal(); loupe = new Compare($('lvue'), comp.avant, comp.apres, true, comp.p); loupe.suivi = z => { $('lz').textContent = '×' + (z < 10 ? z.toFixed(1).replace('.0', '').replace('.', ',') : Math.round(z)); }; };
$('lferme').onclick = ferme; $('loupe').onclose = ferme; $('lplus').onclick = () => loupe?.zoome(1.6); $('lmoins').onclick = () => loupe?.zoome(1 / 1.6);
// rend vraiment le lecteur vidéo au téléphone : enlever l'élément de la page ne suffit pas
function vide() {
  ferme(); comp?.fin(); comp = null; $('zoom').hidden = true;
  $('vue').querySelectorAll('img,video,canvas').forEach(e => { e.onerror = null; if (e.pause) e.pause(); if (e.src) { e.removeAttribute('src'); e.load?.(); } e.remove(); });
}
// pendant la conversion, une image fixe remplace l'aperçu vidéo
function fige() {
  const e = $('vue').querySelector('video'); if (!e) return;
  const c = document.createElement('canvas'), k = Math.min(1, 1280 / Math.max(info.w, info.h)); c.width = info.w * k; c.height = info.h * k;
  try { c.getContext('2d').drawImage(e, 0, 0, c.width, c.height); } catch {}
  vide(); $('vue').append(c);
}
function montre(blob) {
  const u = URL.createObjectURL(blob); urls.push(u); const v = $('vue');
  vide(); $('depot').hidden = true;
  const e = document.createElement(genre === 'photo' ? 'img' : 'video'); if (genre === 'photo') e.alt = 'Aperçu'; else Object.assign(e, { controls: true, playsInline: true, loop: true, muted: true });
  // lueur d'ambiance prise dans l'image elle-même
  e.addEventListener(genre === 'photo' ? 'load' : 'loadeddata', () => { try { $('halo').getContext('2d').drawImage(e, 0, 0, 32, 18); } catch {} });
  if (genre === 'photo' && blob === res?.blob) { const i = info; e.onload = () => { if (i === info && res?.blob === blob) { e.remove(); compare(i.im, e); } }; }
  e.src = u; v.append(e); while (urls.length > 2) URL.revokeObjectURL(urls.shift());
  e.onerror = () => { if (genre === 'video' && blob === res?.blob) erreur('Cet appareil n’arrive pas à lire l’aperçu, mais le fichier est complet : tu peux l’enregistrer.'); };
}
const legende = (...l) => { const s = document.createElement('small'); s.textContent = l[1]; $('nom').replaceChildren(l[0], s); };
// aperçu de la retouche sur une image fixe ; « Voir l'original » remet le fichier d'origine
let vig = null, mini = null, attend = 0, ia = null;
// un seul nettoyage par photo et par niveau, partagé entre l'aperçu et la conversion
const cle = v => v.flou ? `flou ${v.flou} ${v.visages}` : v.details ? `details ${v.details} ${v.cote}` : '';
function propre(i, v) {
  const c = cle(v); if (!c) return null;
  if (ia?.info === i && ia.cle === c) return ia.p;
  if (ia) ia.s.stop = true;
  let etape = '', t0 = 0;
  const moi = ia = { info: i, cle: c, s: { stop: false } }, dit = (quoi, a) => {
    if (moi !== ia) return; if (quoi !== etape) { etape = quoi; t0 = performance.now(); }
    const t = Math.floor(a * 100) + '\u00a0%', d = (performance.now() - t0) / 1000, reste = d > 4 && a > .02 && a < 1 ? ` Encore ${temps(d * (1 - a) / a)} environ.` : '';
    $('travail').hidden = !quoi; $('travail').textContent = quoi + ' ' + t; $('barre').firstChild.style.width = a * 100 + '%'; $('pour').textContent = t; $('etat').textContent = quoi + reste;
  };
  $('travail').hidden = false; $('travail').textContent = 'Préparation de l’IA…';
  moi.p = (v.flou ? enleveFlou(i, v.flou, v.visages, dit, moi.s) : creeDetails(i, v.details === 2, Math.max(...taille(i.w, i.h, v.cote)), dit, moi.s)).catch(e => { if (moi === ia) { ia = null; $('travail').hidden = true; } throw e; });
  return moi.p;
}
function lacheIA() { if (ia) ia.s.stop = true; ia = null; $('travail').hidden = true; }
function lacheApercu() { clearTimeout(attend); vig = null; try { mini?.libere(); } catch {} mini = null; }
async function apercu() {
  if (!info || signal || res) return;
  const v = val(), i = info;
  if ((!v.style && !v.flou && !v.grain) || original) { if (!$('vue').querySelector('img,video')) montre(fichier); $('voir').hidden = genre === 'photo' || (!v.style && !v.flou && !v.grain); return; }
  try {
    const im = vig || await (async () => { const net = v.flou ? await propre(i, v) : null; return i === info ? borne(vignette(i, genre === 'photo', net), 10000, 'lent') : null; })();
    if (!im || i !== info || signal || res || original || val().flou !== v.flou || val().visages !== v.visages || !(val().style || v.flou || val().grain)) return;
    vig = im; mini ||= new Moteur(); mini.charge(vig, vig.width, vig.height); { const w = val(); mini.rend(vig.width, vig.height, 1, w.nettete, w.style, w.grain * .6); }
    const c = document.createElement('canvas'); c.width = vig.width; c.height = vig.height; c.getContext('2d').drawImage(mini.toile, 0, 0);
    const pos = comp?.p; compare(genre === 'photo' ? i.im : vig, c); if (pos != null) comp.p = pos; $('voir').hidden = genre === 'photo'; $('voir').textContent = 'Voir l’original';
  } catch (e) { if (i === info && e.message !== 'STOP') { console.warn('apercu', e); if (v.flou && !signal) { $('n0').checked = true; bilan(); erreur('L’IA n’a pas pu démarrer sur cet appareil. Recharge la page et réessaie.'); } } }
}
const planifie = () => { clearTimeout(attend); attend = setTimeout(apercu, 60); };
let tour = 0;
async function prend(f) {
  if (!f || signal) return; const moi = ++tour; erreur('');
  lacheApercu(); lacheIA(); original = false;
  // on libère le fichier d'avant avant d'ouvrir le suivant
  vide(); $('depot').hidden = false; urls.splice(0).forEach(u => URL.revokeObjectURL(u));
  info?.entree?.dispose(); info = fichier = res = null; mode('pret'); $('go').textContent = 'Lecture du fichier…';
  $('nom').textContent = 'Lecture du fichier…';
  try {
    const photo = f.type ? f.type.startsWith('image/') : /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif)$/i.test(f.name);
    if (!photo && typeof VideoEncoder === 'undefined') throw new Error('Ce navigateur ne sait pas créer de vidéos. Utilise une version récente de Chrome, Edge ou Safari. Les photos marchent quand même.');
    await borne(f.slice(0, 64).arrayBuffer(), 15000, 'LECTURE');
    const i = photo ? await ouvrePhoto(f) : await ouvreVideo(f);
    if (moi !== tour) { i.entree?.dispose(); return; }
    if (!photo && !i.lisible) throw new Error('Ce navigateur ne sait pas lire le format de cette vidéo. Essaie avec Chrome, Edge ou Safari à jour.');
    info = i; genre = photo ? 'photo' : 'video'; poseRetouche(); if (photo) $(Math.max(i.w, i.h) > 3000 ? 'd0' : 'd2').checked = true;
    if (photo) { i.utile = tailleUtile(i); $(i.utile < Math.min(700, Math.max(i.w, i.h) * .8) ? 'n2' : 'n0').checked = true; } // flou détecté : on propose de l'enlever
    fichier = f; montre(f);
    legende(f.name, photo ? `${i.w} × ${i.h}, ${poids(f.size)}` : `${i.w} × ${i.h}, ${String(i.fps).replace('.', ',')} images/s, ${temps(i.duree)}, ${poids(f.size)}`);
  } catch (e) {
    if (moi !== tour) return; console.error(e); $('nom').textContent = 'Aucun fichier ouvert.';
    erreur(/^Ce/.test(e.message) ? e.message : e.message === 'LECTURE' ? 'Le téléphone n’a pas réussi à donner ce fichier. Choisis-le à nouveau. S’il est dans le cloud, télécharge-le d’abord sur l’appareil.' : 'Ce fichier est illisible ou abîmé.');
  }
  mode('pret'); apercu();
}
let avance = 0, depart = null;
async function veille() { try { verrou = await navigator.wakeLock?.request('screen'); } catch {} }
document.addEventListener('visibilitychange', () => {
  if (!signal) return;
  if (document.hidden) { depart = { t: Date.now(), n: avance }; return; }
  veille(); // le verrou d'écran est perdu à chaque sortie
  if (!depart || Date.now() - depart.t < 4000) return;
  const n = avance - depart.n;
  $('retour').textContent = n > 2 ? `${nb(n)} images ont été faites pendant ton absence.` : 'Ton appareil a mis la conversion en pause pendant ton absence. Elle reprend là où elle était. Garde cette page affichée pour qu’elle avance.';
  $('retour').hidden = false;
});
async function lance() {
  avance = 0; depart = null; $('retour').hidden = true;
  const v = val(), [W, H] = taille(info.w, info.h, v.cote), s = signal = { stop: false }, t0 = performance.now(); let vu = 0;
  erreur(''); mode('cours'); $('barre').firstChild.style.width = '0'; $('etat').textContent = 'Préparation…'; $('pour').textContent = $('noirp').textContent = '0\u00a0%'; $('sombre').hidden = genre === 'photo';
  veille();
  let net = null, rate = '';
  try {
    await new Promise(r => setTimeout(r, 30));
    lacheApercu(); fige(); if (v.flou) net = await propre(info, v);
    else if (v.details && W > info.w) try { net = await propre(info, v); } catch (e) { if (e.message === 'STOP') throw e; console.warn('details', e); rate = ' L’IA n’a pas pu créer les détails, la photo a été agrandie normalement.'; }
    if (s.stop) throw new Error('STOP');
    moteur = new Moteur();
    const fl = v.fluide && moteur.fluide;
    let der = 0, actif = 0;
    res = genre === 'photo' ? await convertitPhoto({ info, ...v, moteur, propre: net }) : await convertitVideo({ info, ...v, fluide: fl, moteur, signal: s, suivi: (n, tot) => {
      avance = n; const t = performance.now(); if (der) actif += Math.min(t - der, 5000); der = t; if (t - vu < 250) return; vu = t; const p = Math.min(1, n / tot);
      $('barre').firstChild.style.width = p * 100 + '%'; $('pour').textContent = $('noirp').textContent = Math.floor(p * 100) + '\u00a0%';
      $('etat').textContent = `Image ${nb(n)} sur ${nb(tot)}` + (actif > 3000 ? `. Encore ${temps(actif / 1000 * (1 - p) / p)} environ.` : '');
    } });
    original = false; $('voir').textContent = 'Voir l’original'; montre(res.blob);
    const c = { avc: 'H.264', hevc: 'H.265', av1: 'AV1', vp9: 'VP9' }[res.codec];
    $('resultat').textContent = genre === 'photo' ? `C’est prêt\u00a0: ${W} × ${H}, ${poids(res.blob.size)}.` + rate + (net?.note ? ' ' + net.note : '') : `C’est prêt en ${temps((performance.now() - t0) / 1000)}\u00a0: ${W} × ${H} à ${String(res.fps).replace('.', ',')} images/s, ${poids(res.blob.size)}, ${c}.` + (res.son === 'perdu' ? ' Le son n’a pas pu être gardé sur cet appareil.' : '') + (v.fps && v.fluide && !fl ? ' Cet appareil ne sait pas calculer le mouvement, les images ont été répétées.' : '');
    const fi = sauve ? null : new File([res.blob], nomSortie(), { type: res.blob.type });
    let part = false; try { part = !!fi && !!navigator.canShare?.({ files: [fi] }); } catch {}
    $('partager').hidden = !part; mode('fini'); if (genre === 'photo') $('scene').scrollIntoView({ block: 'start' });
  } catch (e) {
    console.error(e); res = null; original = false; montre(fichier); mode('pret'); const m = e.message;
    const plus = v.cote > 1080 ? 'Choisis une taille plus petite.' : 'Ferme les autres onglets et réessaie.';
    erreur(m === 'IA' ? 'L’IA n’a pas pu démarrer sur cet appareil. Mets « Enlever le flou » sur Non, ou recharge la page.' : m === 'STOP' ? 'Conversion annulée.' : m === 'BLOQUE' ? 'L’appareil n’arrive plus à créer de vidéo pour le moment. Ferme complètement la page, rouvre-la et réessaie.' : m === 'CODEC' ? `Cet appareil ne sait pas créer une vidéo en ${W} × ${H}. ${v.cote > 1080 ? 'Choisis une taille plus petite ou essaie sur un ordinateur récent.' : 'Essaie sur un ordinateur récent.'}` : m === 'TAILLE' ? `Cet appareil ne peut pas dessiner une image de ${W} × ${H}. ${plus}` : m === 'MEMOIRE' ? `Cet appareil manque de mémoire pour cette taille. ${plus}` : 'La conversion s’est arrêtée : ' + m);
  } finally { signal = null; $('noir').hidden = true; try { moteur?.libere(); } catch {} moteur = null; if (!res) apercu(); try { verrou?.release(); } catch {} verrou = null; }
}
function nomSortie() { const v = val(), n = TAILLES.find(t => t[0] === v.cote)[1]; return fichier.name.replace(/\.[^.]+$/, '') + '-' + n + (genre === 'photo' ? (res.blob.type === 'image/png' ? '.png' : '.jpg') : (v.fps ? '-' + v.fps + 'ips' : '') + '.mp4'); }
$('garder').onclick = async () => {
  erreur('');
  if (sauve) { try { await sauve.save({ filename: nomSortie(), data: res.blob }); } catch (e) { if (e.code !== 'declined') erreur(e.code === 'too_large' ? 'Le fichier est trop lourd pour être enregistré ici. Choisis un poids plus léger, ou ouvre la page dans un navigateur.' : e.code === 'host_unavailable' ? 'Cette application ne peut pas enregistrer de fichiers. Ouvre la page dans un navigateur.' : 'L’enregistrement n’a pas marché. Réessaie dans un instant.'); } return; }
  const a = document.createElement('a'), u = URL.createObjectURL(res.blob); a.href = u; a.download = nomSortie(); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 6e4);
};
$('partager').onclick = () => navigator.share({ files: [new File([res.blob], nomSortie(), { type: res.blob.type })] }).catch(() => {});
$('voir').onclick = () => { original = !original; if (res) montre(original ? fichier : res.blob); else if (original) montre(fichier); else apercu(); $('voir').textContent = original ? (res ? 'Voir le résultat' : 'Voir la retouche') : 'Voir l’original'; };
$('refaire').onclick = () => { res = null; original = false; montre(fichier); erreur(''); mode('pret'); apercu(); };
$('depot').onclick = $('changer').onclick = () => $('fichier').click();
$('fichier').onclick = e => { e.target.value = ''; }; // remis à zéro avant, pas après : vider le champ peut rendre le fichier illisible
$('fichier').onchange = e => prend(e.target.files[0]);
$('stop').onclick = () => { if (signal) { signal.stop = true; if (genre === 'photo' && ia && !$('travail').hidden) lacheIA(); $('etat').textContent = 'Annulation…'; } };
$('sombre').onclick = () => { $('noir').hidden = false; $('noir').focus(); };
$('noir').onclick = () => { $('noir').hidden = true; };
$('f').onsubmit = e => { e.preventDefault(); if (info && !signal) lance(); };
$('f').oninput = e => { garde(); bilan(); if (['reel', 'grain', 'style', 'force', 'nettete', 'n0', 'n1', 'n2', 'n3', 'visages'].includes(e.target.id)) { if (e.target.name === 'flou' || e.target.id === 'visages') { vig = null; erreur(''); if (e.target.id === 'n0') lacheIA(); } original = false; planifie(); } };
addEventListener('dragover', e => { e.preventDefault(); document.body.classList.add('glisse'); });
addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('glisse'); });
addEventListener('drop', e => { e.preventDefault(); document.body.classList.remove('glisse'); prend(e.dataTransfer.files[0]); });
addEventListener('beforeunload', e => { if (signal) e.preventDefault(); });
bilan();
}
