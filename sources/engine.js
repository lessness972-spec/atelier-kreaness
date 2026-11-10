/* Moteur de patronage : toute la géométrie est en centimètres, y vers le bas.
   Les patrons sont calculés à partir des mesures, jamais dessinés par l'IA. */
(function (root) {
'use strict';

/* ---------- géométrie ---------- */
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const len = pts => pts.slice(1).reduce((s, p, i) => s + dist(pts[i], p), 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rev = a => [...a].reverse();
const round = (v, n = 1) => Math.round(v * 10 ** n) / 10 ** n;
function bez(p0, p1, p2, p3, n = 20) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([
      u*u*u*p0[0] + 3*u*u*t*p1[0] + 3*u*t*t*p2[0] + t*t*t*p3[0],
      u*u*u*p0[1] + 3*u*u*t*p1[1] + 3*u*t*t*p2[1] + t*t*t*p3[1],
    ]);
  }
  return out;
}
function along(pts, d) {
  let rest = d;
  for (let i = 1; i < pts.length; i++) {
    const s = dist(pts[i - 1], pts[i]);
    if (rest <= s && s > 0) return lerp(pts[i - 1], pts[i], rest / s);
    rest -= s;
  }
  return pts[pts.length - 1];
}
function signedArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i], q = pts[(i + 1) % pts.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
}
function offsetPolyline(pts, d) {
  if (!d) return pts.map(p => [...p]);
  return pts.map((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)];
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1;
    return [p[0] + dy / l * d, p[1] - dx / l * d];
  });
}
function lineCross(a, b, c, d) {
  const r = [b[0] - a[0], b[1] - a[1]], s = [d[0] - c[0], d[1] - c[1]];
  const den = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(den) < 1e-6) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / den;
  return [a[0] + r[0] * t, a[1] + r[1] * t];
}
const outline = p => {
  const out = [];
  p.edges.forEach(e => e.pts.forEach(q => {
    const l = out[out.length - 1];
    if (!l || dist(l, q) > 1e-6) out.push(q);
  }));
  if (out.length > 1 && dist(out[0], out[out.length - 1]) < 1e-6) out.pop();
  return out;
};
/* Contour de coupe : chaque bord est décalé de sa propre valeur de couture,
   puis les bords voisins sont prolongés jusqu'à se rejoindre. */
function cutline(p) {
  const sign = signedArea(outline(p)) > 0 ? 1 : -1;
  const offs = p.edges.map(e => offsetPolyline(e.pts, sign * (e.sa || 0)));
  const n = offs.length, out = [];
  for (let i = 0; i < n; i++) {
    const a = offs[i], b = offs[(i + 1) % n];
    const ea = a[a.length - 1], sb = b[0];
    const corner = p.edges[i].pts[p.edges[i].pts.length - 1];
    const x = lineCross(a[a.length - 2], ea, sb, b[1]);
    const limit = 2.5 * Math.max(p.edges[i].sa || 0, p.edges[(i + 1) % n].sa || 0) + 1;
    out.push(...a.slice(1, -1));
    if (x && dist(x, corner) <= limit) out.push(x);
    else out.push(ea, sb);
  }
  return out;
}
const bbox = pts => {
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
};

const E = (pts, seam, sa, opt = {}) => ({ pts, seam, sa, ...opt });
const piece = (id, nom, coupe, edges, opt = {}) => ({ id, nom, coupe, edges, tissu: 'principal', pinces: [], crans: [], ...opt });
const rect = (id, nom, coupe, w, h, sa, seams, opt = {}) => piece(id, nom, coupe, [
  E([[0, 0], [w, 0]], seams[0], sa[0]),
  E([[w, 0], [w, h]], seams[1], sa[1]),
  E([[w, h], [0, h]], seams[2], sa[2]),
  E([[0, h], [0, 0]], seams[3], sa[3], { fold: !sa[3] }),
], { droitFil: [[w * .8, h * .2], [w * .8, h * .8]], ...opt });

/* ---------- mesures ---------- */
const MESURES = [
  { k: 'buste', nom: 'Tour de poitrine', aide: 'À l’horizontale, au plus fort de la poitrine.', min: 60, max: 170, g: 'Tours' },
  { k: 'taille', nom: 'Tour de taille', aide: 'Au creux de la taille, sans serrer.', min: 45, max: 170, g: 'Tours' },
  { k: 'hanches', nom: 'Tour de hanches', aide: 'Au plus fort des fesses.', min: 65, max: 180, g: 'Tours' },
  { k: 'encolure', nom: 'Tour d’encolure', aide: 'À la base du cou.', min: 28, max: 55, g: 'Tours' },
  { k: 'bras', nom: 'Tour de bras', aide: 'Au plus fort du haut du bras.', min: 20, max: 60, g: 'Tours' },
  { k: 'poignet', nom: 'Tour de poignet', aide: 'Sur l’os du poignet.', min: 12, max: 26, g: 'Tours' },
  { k: 'tete', nom: 'Tour de tête', aide: 'Sert à vérifier que la tête passe dans l’encolure.', min: 45, max: 66, g: 'Tours' },
  { k: 'epaule', nom: 'Largeur d’épaule', aide: 'De la base du cou à la pointe de l’épaule.', min: 9, max: 18, g: 'Haut du corps' },
  { k: 'carrure', nom: 'Carrure dos', aide: 'D’un pli de bras à l’autre, dans le dos.', min: 28, max: 55, g: 'Haut du corps' },
  { k: 'longDos', nom: 'Longueur taille dos', aide: 'De la vertèbre saillante du cou à la taille.', min: 32, max: 52, g: 'Haut du corps' },
  { k: 'longDevant', nom: 'Longueur taille devant', aide: 'De la base du cou, sur l’épaule, à la taille en passant par la pointe de poitrine.', min: 34, max: 60, g: 'Haut du corps' },
  { k: 'hautPoitrine', nom: 'Hauteur de poitrine', aide: 'De la base du cou, sur l’épaule, à la pointe de poitrine.', min: 20, max: 42, g: 'Haut du corps' },
  { k: 'ecart', nom: 'Écart de poitrine', aide: 'Entre les deux pointes de poitrine.', min: 12, max: 28, g: 'Haut du corps' },
  { k: 'longBras', nom: 'Longueur de bras', aide: 'De la pointe d’épaule au poignet, bras légèrement plié.', min: 45, max: 72, g: 'Haut du corps' },
  { k: 'hautHanche', nom: 'Hauteur taille-hanches', aide: 'De la taille au plus fort des hanches.', min: 14, max: 28, g: 'Bas du corps' },
  { k: 'montant', nom: 'Hauteur d’assise', aide: 'Assise sur une chaise dure : de la taille à l’assise.', min: 20, max: 40, g: 'Bas du corps' },
  { k: 'entrejambe', nom: 'Entrejambe', aide: 'Du haut de l’intérieur de la cuisse au sol.', min: 60, max: 95, g: 'Bas du corps' },
  { k: 'tailleGenou', nom: 'Taille au genou', aide: 'De la taille au milieu du genou.', min: 45, max: 72, g: 'Bas du corps' },
  { k: 'tailleSol', nom: 'Taille au sol', aide: 'De la taille au sol, pieds nus.', min: 85, max: 125, g: 'Bas du corps' },
];
const TAILLES = [34, 36, 38, 40, 42, 44, 46, 48, 50, 52, 54];
/* Tableau indicatif de départ, à remplacer par les vraies mesures. */
function mesuresTaille(t) {
  const i = TAILLES.indexOf(t), g = clamp(i, 0, TAILLES.length - 1);
  const up = Math.max(0, g - 6);
  const s = 2 * g + up;
  return {
    buste: 80 + 2 * s, taille: 60 + 2 * s, hanches: 86 + 2 * s,
    encolure: round(34 + .5 * s), bras: round(25 + .8 * s), poignet: round(14.5 + .15 * s), tete: 56,
    epaule: round(11.8 + .08 * s), carrure: round(33 + .5 * s),
    longDos: round(39.5 + .2 * s), longDevant: round(41.5 + .4 * s), hautPoitrine: round(24.5 + .3 * s), ecart: round(16.5 + .25 * s),
    longBras: 60, hautHanche: 20, montant: round(25.5 + .25 * s), entrejambe: 77, tailleGenou: 58, tailleSol: 103,
  };
}
function verifierMesures(m) {
  const pb = [];
  MESURES.forEach(d => {
    const v = +m[d.k];
    if (!isFinite(v) || v <= 0) pb.push(`${d.nom} manquant.`);
    else if (v < d.min || v > d.max) pb.push(`${d.nom} : ${v} cm semble inhabituel (attendu entre ${d.min} et ${d.max} cm).`);
  });
  if (+m.hautPoitrine >= +m.longDevant) pb.push('La hauteur de poitrine doit être plus courte que la longueur taille devant.');
  if (+m.tailleGenou >= +m.tailleSol) pb.push('La taille au genou doit être plus courte que la taille au sol.');
  return pb;
}

/* ---------- corsage ---------- */
function corsage(m, o) {
  const b = (m.buste + o.aisBuste) / 4, w = (m.taille + o.aisTaille) / 4, h = (m.hanches + o.aisHanches) / 4;
  const off = o.maille ? 0 : .5;
  const nw = m.encolure / 6 + .3;
  const sl = m.epaule, slopeB = 4.5, slopeF = 5.2;
  const hpsB = [nw, 0], tipB = [nw + Math.sqrt(sl * sl - slopeB * slopeB), slopeB];
  const hpsF = [nw, 0], tipF = [nw + Math.sqrt(sl * sl - slopeF * slopeF), slopeF];
  const dec = { ronde: 0, v: .8, bateau: 3.5 }[o.encolure] || 0;
  const nb = lerp(hpsB, tipB, dec / sl), nf = lerp(hpsF, tipF, dec / sl);
  const s = o.sa;

  /* dos */
  const cbY = o.encolure === 'bateau' ? nb[1] + 1.5 : 2;
  const yU = m.buste / 6 + (o.maille ? 6.5 : 7);
  const yW = 2 + m.longDos;
  const bB = b - off, bW = w - off, bH = h - off;
  const reduit = (top, target) => {
    const diff = top - target;
    const cote = o.pinces ? clamp(diff * .5, -4, 2.5) : clamp(diff, -4, o.maille ? 2 : .8);
    return { cote, pince: o.pinces ? Math.max(0, diff - cote) : 0 };
  };
  const rB = reduit(bB, bW);
  const sideB = [bB, yU], waistB = [bB - rB.cote, yW];
  const yBas = yW + o.sousTaille;
  const hemB = [Math.max(bH, bB - rB.cote), yBas];
  const cx = m.carrure / 2;
  const neckB = bez([0, cbY], [nb[0] * .5, cbY], [nb[0], nb[1] + (cbY - nb[1]) * .5], nb);
  const armB = bez(tipB, [cx, slopeB + (yU - slopeB) * .6], [cx + (bB - cx) * .25, yU], sideB);
  const dosPts = o.sousTaille > 0 ? [sideB, waistB, hemB] : [sideB, waistB];
  const dosEdges = [
    E(neckB, 'encolure', s.encolure),
    E([nb, tipB], 'epaule', s.couture),
    E(armB, o.sansManche ? 'emmanchure_nue' : 'emmanchure', o.sansManche ? s.nue : s.couture),
    E(dosPts, 'cote', s.cote),
    E([dosPts[dosPts.length - 1], [0, yBas]], o.sousTaille > 0 ? 'ourlet' : 'taille', o.sousTaille > 0 ? s.ourlet : s.couture),
    o.dosCouture
      ? E([[0, yBas], [0, cbY]], 'milieu_dos', s.milieu)
      : E([[0, yBas], [0, cbY]], null, 0, { fold: true }),
  ];
  const dos = piece('dos', 'Dos', o.dosCouture ? '2 fois' : '1 fois au pli', dosEdges, {
    droitFil: [[bB * .55, yU * .55], [bB * .55, yW - 4]],
  });
  if (rB.pince > .2) {
    const x = bB * .5;
    dos.pinces.push({ a: [x - rB.pince / 2, yW], b: [x + rB.pince / 2, yW], apex: [x, yU + 2], nom: 'pince' });
    if (o.sousTaille > 0) dos.pinces.push({ a: [x - rB.pince / 2, yW], b: [x + rB.pince / 2, yW], apex: [x, Math.min(yBas - 1, yW + 12)], nom: 'pince' });
  }

  /* devant */
  const bF = b + off, wF = w + off, hF = h + off;
  const yWF = o.maille ? yW : m.longDevant;
  const rF = reduit(bF, wF);
  /* la couture de côté doit égaler celle du dos une fois la pince de poitrine fermée */
  const lB = dist(sideB, waistB);
  const D = o.maille ? 0 : clamp((m.buste - m.taille) * .17, 2.5, 6);
  const dx = rF.cote;
  const yUF = yWF - Math.sqrt(Math.max(1, (lB + D) ** 2 - dx * dx));
  const sideF = [bF, yUF], waistF = [bF - rF.cote, yWF];
  const yBasF = yWF + o.sousTaille;
  const hemF = [Math.max(hF, bF - rF.cote), yBasF];
  const cxF = cx - 1;
  const profV = o.profV || 17;
  const nd = o.encolure === 'v' ? profV : o.encolure === 'bateau' ? nf[1] + 3 : nw + 1.5;
  const neckF = o.encolure === 'v'
    ? bez(nf, lerp(nf, [0, nd], .35), lerp(nf, [0, nd], .7), [0, nd], 12)
    : bez(nf, [nf[0] - (o.encolure === 'bateau' ? 2 : 0), nf[1] + (nd - nf[1]) * .62], [nf[0] * .55, nd], [0, nd]);
  const armF = bez(tipF, [cxF, slopeF + (yUF - slopeF) * .6], [cxF + (bF - cxF) * .3, yUF], sideF);
  const dvPts = o.sousTaille > 0 ? [sideF, waistF, hemF] : [sideF, waistF];
  const devant = piece('devant', 'Devant', '1 fois au pli', [
    E(rev(neckF), 'encolure', s.encolure),
    E([nf, tipF], 'epaule', s.couture),
    E(armF, o.sansManche ? 'emmanchure_nue' : 'emmanchure', o.sansManche ? s.nue : s.couture),
    E(dvPts, 'cote', s.cote),
    E([dvPts[dvPts.length - 1], [0, yBasF]], o.sousTaille > 0 ? 'ourlet' : 'taille', o.sousTaille > 0 ? s.ourlet : s.couture),
    E([[0, yBasF], [0, nd]], null, 0, { fold: true }),
  ], { droitFil: [[bF * .55, yUF * .75], [bF * .55, yWF - 4]] });

  /* neckF va du point d'épaule vers le centre : on rétablit le bord pour l'affichage */
  devant.edges[0] = E([[0, nd], ...rev(neckF).slice(1)], 'encolure', s.encolure);

  if (D > 0) {
    const pSide = [sideF, waistF];
    const up = along(pSide, 5.5), low = along(pSide, 5.5 + D);
    const bp = [m.ecart / 2, m.hautPoitrine];
    const apex = lerp(bp, lerp(up, low, .5), 2.5 / dist(bp, lerp(up, low, .5)));
    devant.pinces.push({ a: up, b: low, apex, nom: 'pince de poitrine' });
    devant.crans.push(up, low);
  }
  if (rF.pince > .2) {
    const x = m.ecart / 2;
    devant.pinces.push({ a: [x - rF.pince / 2, yWF], b: [x + rF.pince / 2, yWF], apex: [x, m.hautPoitrine + 3], nom: 'pince' });
    if (o.sousTaille > 0) devant.pinces.push({ a: [x - rF.pince / 2, yWF], b: [x + rF.pince / 2, yWF], apex: [x, Math.min(yBasF - 1, yWF + 11)], nom: 'pince' });
  }
  const armLen = { f: len(armF), b: len(armB) };
  devant.crans.push(along(armF, armLen.f * .55));
  dos.crans.push(along(armB, armLen.b * .55), along(armB, armLen.b * .55 + 1));
  const taillesCousues = (lB2 => (waistF[0] - rF.pince + waistB[0] - rB.pince) * 4)();
  return {
    dos, devant, armLen, taillesCousues,
    encolureLong: (len(neckF) + len(neckB)) * 2,
    neckF, neckB, nf, nb, tipF, tipB,
    largeurTailleF: waistF[0] - rF.pince, largeurTailleB: waistB[0] - rB.pince,
    yW, yWF,
  };
}

function manche(m, o, armLen) {
  const W = m.bras + o.aisBras, AH = armLen.f + armLen.b, target = AH + o.embu;
  const cap = h => {
    const back = bez([-W / 2, h], [-W * .34, h], [-W * .24, h * .14], [0, 0], 18);
    const front = bez([0, 0], [W * .22, h * .14], [W * .3, h], [W / 2, h], 18);
    return { back, front };
  };
  let lo = 2, hi = 26, h = 12;
  for (let i = 0; i < 40; i++) {
    h = (lo + hi) / 2;
    const c = cap(h);
    if (len(c.back) + len(c.front) < target) lo = h; else hi = h;
  }
  const c = cap(h);
  const L = Math.max(h + 4, o.longueurManche);
  const halfHem = o.manche === 'longue' ? Math.max(m.poignet + (o.maille ? 3 : 8), o.maille ? 15 : 23) / 2 : Math.max(W / 2 - 1.5, 10);
  const hem = Math.min(halfHem, W / 2);
  const p = piece('manche', 'Manche', '2 fois', [
    E([...c.back, ...c.front.slice(1)], 'tete_manche', o.sa.couture),
    E([[W / 2, h], [hem, L]], 'manche_couture', o.sa.couture),
    E([[hem, L], [-hem, L]], 'ourlet_manche', o.sa.ourletManche),
    E([[-hem, L], [-W / 2, h]], 'manche_couture', o.sa.couture),
  ], { droitFil: [[0, h * .9], [0, L - 3]] });
  p.crans.push(along(c.front, len(c.front) * .55), [0, 0],
    along(rev(c.back), len(c.back) * .55), along(rev(c.back), len(c.back) * .55 + 1));
  return { piece: p, teteLong: len(c.back) + len(c.front), hauteur: h };
}

/* Parementure : décalage de l'encolure vers l'intérieur du vêtement. */
function parementure(id, nom, neck, tip, largeur, coupe, sa, milieuPli) {
  /* neck va du point d'épaule (x>0) au milieu (x=0) */
  const inner = offsetPolyline(neck, largeur).filter(p => p[0] > .2);
  const a = neck[neck.length - 2], z = neck[neck.length - 1], d = [z[0] - a[0], z[1] - a[1]];
  const last = inner[inner.length - 1];
  const t = Math.abs(d[0]) > 1e-6 ? -last[0] / d[0] : 0;
  const low = [0, last[1] + t * d[1]];
  const start = neck[0];
  const sh = along([start, tip], largeur);
  const innerRev = [low, ...rev(inner)];
  return piece(id, nom, coupe, [
    E(neck, 'parementure', sa.encolure),
    milieuPli ? E([z, low], null, 0, { fold: true }) : E([z, low], 'milieu_dos', sa.milieu),
    E(innerRev, 'bord_libre', 0),
    E([innerRev[innerRev.length - 1], sh], 'bord_libre', 0),
    E([sh, start], 'epaule', sa.couture),
  ], { droitFil: [[Math.max(1.5, last[0] * .4), low[1] - largeur * .7], [Math.max(1.5, last[0] * .4), low[1] - .5]], tissu: 'principal', thermo: true });
}

/* ---------- jupes ---------- */
/* Répartition des pans : toujours une couture de côté, pour tomber sous celle du corsage.
   Nombre impair sur une face : un pan central. Nombre pair : une couture au milieu. */
function repartitionPans(n) {
  if (n % 2 === 0) return { devant: n / 2, dos: n / 2 };
  const moitie = (n - 1) / 2;
  return moitie % 2 === 0 ? { devant: moitie + 1, dos: moitie } : { devant: moitie, dos: moitie + 1 };
}
const lisse = t => t * t * (3 - 2 * t);
/* Longueur à une position autour du corps : u = 0 milieu devant, .5 côté, 1 milieu dos. */
const longueurA = (o, u) => o.longueur + (o.longueurDos - o.longueur) * lisse(clamp(u, 0, 1));
const estCirculaire = st => st === 'patineuse' || st === 'cercle';
const inter = (a, b, t) => a + (b - a) * t;

function jupe(m, o) {
  const opt = { pans: 2, longueurDos: o.longueur, ...o };
  const j = opt.pans === 2 && (opt.style === 'droite' || opt.style === 'trapeze') ? jupeDeuxPans(m, opt) : jupePans(m, opt);
  const rep = repartitionPans(opt.pans);
  j.vue = { devant: opt.longueur, dos: opt.longueurDos, cote: longueurA(opt, .5), pansDevant: rep.devant, pansDos: rep.dos, demiHanches: (m.hanches + opt.aisHanches) / 4, hautHanche: m.hautHanche };
  return j;
}

/* droite ou trapèze en deux pans : la forme est prise aux côtés et dans les pinces */
function jupeDeuxPans(m, o) {
  const s = o.sa, out = [];
  const cote = o.zip ? s.coteZip : s.couture;
  const asym = o.longueur !== o.longueurDos;
  const hh = m.hautHanche;
  const hip = (m.hanches + o.aisHanches) / 4, wst = (m.taille + o.aisTaille) / 4;
  const Ls = longueurA(o, .5);
  const fl = o.style === 'trapeze' ? Ls * .14 : 0;
  const ourlet = asym ? s.ourletCourbe : s.ourlet;
  const mk = (id, nom, dx, cbDrop, nbMax, Lc, uC) => {
    const H = hip + dx, Wt = wst + dx, diff = H - Wt;
    const coteD = clamp(diff * .5, -2, 2.5), pince = Math.max(0, diff - coteD);
    const top = [H - coteD, -1], hipP = [H, hh];
    const bas = fl ? [H + fl, Ls - .8] : [H, Ls];
    const waist = bez([0, cbDrop], [H * .35, cbDrop], [H * .7, -.2], top, 10);
    const pente = fl / Math.max(1, Ls - hh);
    const side = [...bez(top, [H - coteD * .3, hh * .35], [H - pente * hh * .3, hh * .7], hipP, 12), bas];
    const hem = asym
      ? Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [bas[0] * (1 - t), inter(bas[1], Lc, lisse(t))]; })
      : fl ? bez(bas, [H * .7 + fl * .5, Lc - .1], [H * .3, Lc], [0, Lc], 10) : [bas, [0, Lc]];
    const milieu = id === 'jupeDos' && (o.fente || o.dosCouture);
    const edges = [
      E(waist, o.gros ? 'taille_gros' : 'taille_jupe', s.couture),
      E(side, 'cote_jupe', cote),
      E(hem, 'ourlet', ourlet),
      milieu ? E([[0, Lc], [0, cbDrop]], 'milieu_dos', s.milieu) : E([[0, Lc], [0, cbDrop]], null, 0, { fold: true }),
    ];
    const bout = Math.min(Lc, Ls);
    const p = piece(id, nom, milieu ? '2 fois' : '1 fois au pli', edges, { droitFil: [[H * .55, hh * .9], [H * .55, Math.max(hh + 4, bout - 6)]] });
    if (o.fente && milieu) p.crans.push([0, Lc - 18]);
    if (pince > .2) {
      const n = pince > 3.5 && nbMax > 1 ? 2 : 1, each = pince / n;
      for (let i = 0; i < n; i++) {
        const x = H * (n === 1 ? .48 : (.32 + .3 * i));
        p.pinces.push({ a: [x - each / 2, -.2 + cbDrop * .4], b: [x + each / 2, -.2 + cbDrop * .4], apex: [x, id === 'jupeDos' ? Math.min(14, hh - 3) : Math.min(10, hh - 6)], nom: 'pince' });
      }
    }
    p.tailleCousue = len(waist) - pince;
    return p;
  };
  out.push(mk('jupeDevant', o.nomDevant || 'Devant de jupe', .5, 0, 1, o.longueur, 0), mk('jupeDos', o.nomDos || 'Dos de jupe', -.5, 1, 2, o.longueurDos, 1));
  return { pieces: out, tour: m.hanches + o.aisHanches + 8 * fl, tailleCoupe: m.taille + o.aisTaille };
}

/* Tous les autres cas : chaque pan est symétrique autour de son droit-fil. Les deux bords d'une même
   couture ont la même longueur, c'est ce qui permet de varier le nombre de pans et l'ourlet. */
function jupePans(m, o) {
  const s = o.sa, rep = repartitionPans(o.pans), out = [];
  const coteSa = o.zip ? s.coteZip : s.couture;
  const courbe = estCirculaire(o.style) || o.longueur !== o.longueurDos;
  const ourlet = courbe ? s.ourletCourbe : s.ourlet;
  const seamHaut = o.style === 'froncee' ? (o.coulisse ? 'coulisse' : 'fronces')
    : estCirculaire(o.style) ? (o.coulisse ? 'bande_elastique' : 'fronces_non')
    : (o.gros ? 'taille_gros' : 'taille_jupe');
  const saHaut = o.style === 'froncee' && o.coulisse ? s.coulisse : s.couture;
  const LA = u => longueurA(o, u);

  /* taille légèrement remontée au côté et descendue au milieu dos, pour les pans ajustés */
  const yHaut = u => u <= .5 ? -lisse(u * 2) : -1 + 2 * lisse(u * 2 - 1);

  const refCercle = o.coulisse ? m.hanches + 8 : m.taille + o.aisTaille;
  const angleTotal = o.style === 'cercle' ? Math.PI * 2 : Math.PI;
  const rCercle = refCercle / angleTotal;
  const tourFronce = Math.max(m.hanches * 1.55, (m.taille + o.aisTaille) * 1.8, m.hanches + 12);
  const flare = o.style === 'trapeze' ? longueurA(o, .5) * .14 : 0;

  const face = (cle, nFace, uCentre, sens, dx) => {
    const uDe = f => uCentre + sens * f * .5;
    const centralImpair = nFace % 2 === 1;
    const nomFace = cle === 'devant' ? 'devant' : 'dos';
    const panneaux = [];
    if (centralImpair) panneaux.push({ f0: 0, f1: 1 / nFace, central: true });
    for (let f = centralImpair ? 1 / nFace : 0, g = 0; g < Math.floor(nFace / 2); g++, f += 2 / nFace) panneaux.push({ f0: f, f1: f + 2 / nFace, central: false });
    panneaux.forEach((pn, k) => {
      const uIn = uDe(pn.f0), uOut = uDe(pn.f1), dernier = k === panneaux.length - 1;
      const uX = t => inter(uIn, uOut, t);
      let haut, droite, gauche, bas, droitFil, pinces = [], cousue;
      const n1 = 14;

      if (estCirculaire(o.style)) {
        const a = angleTotal / 4 / nFace, r = rCercle;
        const P = (ang, rad) => [Math.sin(ang) * rad, Math.cos(ang) * rad];
        const a0 = pn.central ? 0 : -a;
        const angU = ang => pn.central ? uX(ang / a) : uX((ang + a) / (2 * a));
        haut = Array.from({ length: 25 }, (_, i) => P(inter(a0, a, i / 24), r));
        droite = [P(a, r), P(a, r + LA(uOut))];
        bas = Array.from({ length: 25 }, (_, i) => { const ang = inter(a, a0, i / 24); return P(ang, r + LA(angU(ang))); });
        gauche = [P(a0, r + LA(uIn)), P(a0, r)];
        const fx = pn.central ? Math.min(3, Math.sin(a) * r * .6) : 0;
        const mini = Math.min(LA(uIn), LA(uOut));
        droitFil = [[fx, r + 6], [fx, r + Math.max(10, mini * .7)]];
        cousue = len(haut);
      } else if (o.style === 'froncee') {
        const w = tourFronce / 4 / nFace, x0 = pn.central ? 0 : -w;
        haut = [[x0, 0], [w, 0]];
        droite = [[w, 0], [w, LA(uOut)]];
        bas = Array.from({ length: 15 }, (_, i) => { const t = i / 14; return [inter(w, x0, t), LA(uX(1 - t))]; });
        gauche = [[x0, LA(uIn)], [x0, 0]];
        const fx = pn.central ? w * .55 : 0, mini = Math.min(LA(uIn), LA(uOut));
        droitFil = [[fx, mini * .15], [fx, mini * .7]];
        cousue = len(haut);
      } else {
        /* droite ou trapèze : la forme se prend dans les coutures, le surplus part dans une pince */
        const hh = m.hautHanche;
        const h = ((m.hanches + o.aisHanches) / 4 + dx) / nFace, t = ((m.taille + o.aisTaille) / 4 + dx) / nFace;
        const b = h + flare / nFace;
        const d = h - t, retrait = d <= 0 ? d : Math.min(d, 2.5), exces = Math.max(0, d - retrait);
        const tc = h - retrait;
        const pente = (b - h) / Math.max(1, LA(.5) - hh);
        const couture = (cote, u) => {
          const ySommet = yHaut(u);
          const haute = bez([tc * cote, ySommet], [(h - retrait * .3) * cote, hh * .35], [(h - pente * hh * .3) * cote, hh * .7], [h * cote, hh], 12);
          const reste = LA(u) - ySommet - len(haute), ecart = b - h;
          const dy = Math.sqrt(Math.max(1, reste * reste - ecart * ecart));
          return [...haute, [b * cote, hh + dy]];
        };
        const cd = couture(1, uOut), cg = pn.central ? null : couture(-1, uIn);
        const coinD = cd[cd.length - 1], coinG = cg ? cg[cg.length - 1] : [0, LA(uIn)];
        const ecartD = coinD[1] - LA(uOut), ecartG = coinG[1] - LA(uIn);
        const x0 = pn.central ? 0 : -tc;
        haut = Array.from({ length: 11 }, (_, i) => { const q = i / 10, x = inter(x0, tc, q); return [x, yHaut(uX(q))]; });
        droite = cd;
        bas = Array.from({ length: 15 }, (_, i) => {
          const q = i / 14;
          return [inter(coinD[0], coinG[0], q), LA(uX(1 - q)) + inter(ecartD, ecartG, q)];
        });
        gauche = cg ? rev(cg) : [[0, coinG[1]], [0, yHaut(uIn)]];
        const mini = Math.min(coinD[1], coinG[1]);
        const fx = pn.central ? h * .55 : 0;
        droitFil = [[fx, hh * .9], [fx, Math.max(hh + 4, mini - 6)]];
        cousue = len(haut);
        const larg = pn.central ? exces : exces * 2;
        if (larg > .2) {
          const xp = pn.central ? h * .48 : 0, yy = yHaut(uX(pn.central ? .48 : .5)) + .2;
          pinces = [{ a: [xp - larg / 2, yy], b: [xp + larg / 2, yy], apex: [xp, cle === 'dos' ? Math.min(14, hh - 3) : Math.min(10, hh - 6)], nom: 'pince' }];
          cousue -= larg;
        }
      }

      const auMilieu = pn.f0 === 0;
      const milieuDos = cle === 'dos' && auMilieu && (o.dosCouture || o.fente);
      const seamGauche = milieuDos ? 'milieu_dos' : 'pan';
      const saGauche = milieuDos ? s.milieu : s.couture;
      const edges = [
        E(haut, seamHaut, saHaut),
        E(droite, dernier ? 'cote_jupe' : 'pan', dernier ? coteSa : s.couture),
        E(bas, 'ourlet', ourlet),
        pn.central && !milieuDos ? E(gauche, null, 0, { fold: true }) : E(gauche, seamGauche, saGauche),
      ];
      const seul = o.pans === 2;
      const nom = seul ? (cle === 'devant' ? (o.nomDevant || 'Devant de jupe') : (o.nomDos || 'Dos de jupe'))
        : `Pan ${nomFace} ${auMilieu && pn.central ? 'milieu' : k + 1}`;
      const id = seul ? (cle === 'devant' ? 'jupeDevant' : 'jupeDos') : `${cle === 'devant' ? 'jupeDevant' : 'jupeDos'}${k + 1}`;
      const p = piece(id, nom, pn.central && !milieuDos ? '1 fois au pli' : '2 fois', edges, { droitFil, pinces });
      if (o.fente && milieuDos) p.crans.push([gauche[0][0], gauche[0][1] - 18]);
      p.tailleCousue = cousue;
      out.push(p);
    });
  };
  face('devant', rep.devant, 0, 1, .5);
  face('dos', rep.dos, 1, -1, -.5);
  return { pieces: out, tour: refCercle, tailleCoupe: refCercle };
}

/* ---------- boubou et cape : coupés d'un seul tenant, manches comprises ---------- */
/* Nombre impair : autant de colonnes de tissu, sans couture d'épaule, le tissu passe par-dessus l'épaule.
   Nombre pair : moitié de colonnes, coupées en un devant et un dos, avec couture d'épaule. */
function colonnesBoubou(n) {
  return n % 2 ? { colonnes: n, epaule: false } : { colonnes: n / 2, epaule: true };
}
function encolureBoubou(m, forme) {
  let nw = forme === 'bateau' ? m.encolure / 4 + 3 : m.encolure / 6 + 1;
  let nf = forme === 'v' ? 15 : forme === 'bateau' ? 3 : m.encolure / 6 + 2;
  const nb = 2;
  const trace = (w, f, b) => [
    ...(forme === 'v' ? [[0, -f], [w, 0]] : bez([0, -f], [w * .6, -f], [w, -f * .6], [w, 0], 12)),
    ...bez([w, 0], [w, b * .6], [w * .6, b], [0, b], 8).slice(1),
  ];
  /* sans fermeture, la tête doit passer : on élargit l'encolure jusqu'au tour de tête */
  for (let i = 0; i < 60 && 2 * len(trace(nw, nf, nb)) < m.tete + 2; i++) { nw += .3; if (forme !== 'bateau') nf += .3; }
  return { nw, nf, nb, trace };
}
function boubou(m, o) {
  const s = o.sa, F = o.longueur, B = o.longueurDos;
  const nk = encolureBoubou(m, o.encolure);
  const W = Math.max(m.carrure / 2 + m.longBras * ({ coude: .5, avantbras: .75, poignet: 1 }[o.manche] || .75), m.hanches / 4 + 8);
  const sl = Math.max(12, m.bras * .55);
  const hemF = bez([0, -F], [W * .55, -F], [W, -F * .62], [W, -sl], 48);
  const hemB = bez([0, B], [W * .55, B], [W, B * .62], [W, sl], 48);
  /* portion d'ourlet entre deux abscisses : l'ourlet ne revient jamais en arrière en x */
  const yA = (hem, x) => {
    for (let i = 1; i < hem.length; i++) if (hem[i][0] >= x - 1e-9) {
      const a = hem[i - 1], b = hem[i], t = b[0] > a[0] ? (x - a[0]) / (b[0] - a[0]) : 1;
      return a[1] + (b[1] - a[1]) * t;
    }
    return hem[hem.length - 1][1];
  };
  const entre = (hem, x0, x1) => [[x0, yA(hem, x0)], ...hem.filter(q => q[0] > x0 + 1e-6 && q[0] < x1 - 1e-6), [x1, yA(hem, x1)]];

  const { colonnes, epaule } = colonnesBoubou(o.pans);
  const pair = colonnes % 2 === 0, bords = [];
  const larg = 2 * W / colonnes;
  /* position des coutures en partant du milieu, en gardant l'encolure dans le pan central */
  const nBords = Math.floor(colonnes / 2);
  const premier = Math.max(pair ? larg : larg / 2, nk.nw + 4);
  const xs = [0];
  if (colonnes === 1) xs.push(W);
  else for (let i = 0; i < nBords; i++) xs.push(nBords === 1 && pair ? W : premier + (W - premier) * i / Math.max(1, nBords - (pair ? 1 : 0)));
  if (colonnes > 1 && !pair) xs.push(W);

  const ua = Math.min(m.longDos * .55, F * .6);
  const xFente = Math.min(m.taille / 4 + 2, W - 6), yFente = m.hautPoitrine + 6;
  const xCote = Math.min(m.hanches / 4 + 6, W - 5);
  const cotes = o.fermeture === 'cotes';
  const reperes = (x0, x1, partie) => {
    const r = [];
    const dedans = x => x > x0 + .5 && x < x1 - .5;
    if (partie !== 'dos' && !o.sansFente && dedans(xFente)) r.push({ a: [xFente, -yFente - 7], apex: [xFente, -yFente], b: [xFente, -yFente + 7], nom: 'fente' });
    if (cotes && dedans(xCote)) {
      const piqure = Math.min(-yA(hemF, xCote), yA(hemB, xCote)) - ua;
      if (partie !== 'dos') r.push({ a: [xCote, -ua], apex: [xCote, -ua - piqure / 2], b: [xCote, -ua - piqure], nom: 'couture de côté' });
      if (partie !== 'devant') r.push({ a: [xCote, ua], apex: [xCote, ua + piqure / 2], b: [xCote, ua + piqure], nom: 'couture de côté' });
    }
    if (partie === 'long') r.push({ a: [Math.max(x0, nk.nw * (x0 === 0 ? 1 : 0)), 0], apex: [(Math.max(x0, x0 === 0 ? nk.nw : x0) + x1) / 2, 0], b: [x1, 0], nom: 'ligne d’épaule : devant au-dessus, dos en dessous' });
    return r;
  };

  const out = [];
  const nomPan = (k, partie) => {
    const lieu = partie === 'devant' ? 'devant' : partie === 'dos' ? 'dos' : null;
    if (o.pans === 1) return 'Grand pan';
    if (colonnes === 1) return lieu === 'devant' ? 'Devant' : 'Dos';
    const q = k === 0 ? 'central' : `côté ${k}`;
    return `Pan ${q}${lieu ? ' ' + lieu : ''}`;
  };
  const parties = epaule ? ['devant', 'dos'] : ['long'];
  parties.forEach(partie => xs.slice(0, -1).forEach((x0, k) => {
    const x1 = xs[k + 1], dernier = k === xs.length - 2, central = k === 0;
    const pli = central && !pair;
    const haut = partie === 'dos' ? null : entre(hemF, x0, x1);
    const bas = partie === 'devant' ? null : rev(entre(hemB, x0, x1));
    const droitFilX = central ? Math.max(nk.nw + (x1 - nk.nw) * .5, x0 + 1) : (x0 + x1) / 2;
    const edges = [];
    const cFil = partie === 'dos' ? [[droitFilX, 6], [droitFilX, Math.max(14, yA(hemB, droitFilX) - 6)]]
      : partie === 'devant' ? [[droitFilX, Math.min(-14, yA(hemF, droitFilX) + 6)], [droitFilX, -6]]
      : [[droitFilX, yA(hemF, droitFilX) + 6], [droitFilX, yA(hemB, droitFilX) - 6]];
    const seamMilieu = pair ? 'pan' : null, saMilieu = pair ? s.couture : 0;
    const mil = pts => E(pts, seamMilieu, saMilieu, pli ? { fold: true } : {});
    const seamDroite = (pts) => dernier ? E(pts, 'ourlet', s.ourletCourbe) : E(pts, 'pan', s.couture);
    const neck = nk.trace(nk.nw, nk.nf, nk.nb);
    const iEp = neck.findIndex(q => Math.abs(q[1]) < 1e-9 && q[0] > 0);
    const neckF = neck.slice(0, iEp + 1), neckB = neck.slice(iEp);
    if (central) {
      if (partie === 'long') {
        edges.push(E(neck, 'encolure', s.encolure), mil([[0, nk.nb], [0, B]]), E(rev(bas), 'ourlet', s.ourletCourbe), seamDroite([[x1, yA(hemB, x1)], [x1, yA(hemF, x1)]]), E(rev(haut), 'ourlet', s.ourletCourbe), mil([[0, -F], [0, -nk.nf]]));
      } else if (partie === 'devant') {
        edges.push(E(neckF, 'encolure', s.encolure), E([[nk.nw, 0], [x1, 0]], 'epaule', s.couture), seamDroite([[x1, 0], [x1, yA(hemF, x1)]]), E(rev(haut), 'ourlet', s.ourletCourbe), mil([[0, -F], [0, -nk.nf]]));
      } else {
        edges.push(E(neckB, 'encolure', s.encolure), mil([[0, nk.nb], [0, B]]), E(rev(bas), 'ourlet', s.ourletCourbe), seamDroite([[x1, yA(hemB, x1)], [x1, 0]]), E([[x1, 0], [nk.nw, 0]], 'epaule', s.couture));
      }
    } else {
      const yHautG = partie === 'dos' ? 0 : yA(hemF, x0), yBasG = partie === 'devant' ? 0 : yA(hemB, x0);
      const yHautD = partie === 'dos' ? 0 : yA(hemF, x1), yBasD = partie === 'devant' ? 0 : yA(hemB, x1);
      edges.push(partie === 'dos' ? E([[x0, 0], [x1, 0]], 'epaule', s.couture) : E(haut, 'ourlet', s.ourletCourbe));
      edges.push(seamDroite([[x1, yHautD], [x1, yBasD]]));
      edges.push(partie === 'devant' ? E([[x1, 0], [x0, 0]], 'epaule', s.couture) : E(bas, 'ourlet', s.ourletCourbe));
      edges.push(E([[x0, yBasG], [x0, yHautG]], 'pan', s.couture));
    }
    const prefixe = partie === 'devant' ? 'boubouDevant' : partie === 'dos' ? 'boubouDos' : 'boubouPan';
    out.push(piece(`${prefixe}${k + 1}`, nomPan(k, partie), pli ? '1 fois au pli' : '2 fois', edges.filter(Boolean), { droitFil: cFil, pinces: reperes(x0, x1, partie), x0, x1, partie }));
  }));
  return { pieces: out, vue: { F, B, W, sl, nk, xs, epaule, ua, xCote, yFente, xFente, cotes, pair, hemF, hemB } };
}

/* ---------- pantalon ---------- */
function pantalon(m, o) {
  const s = o.sa;
  const H = m.hanches + o.aisHanches, C = m.montant + 1.5;
  const hh = m.hautHanche;
  const F = H / 4 - 1, B = H / 4 + 1;
  const extF = H / 16, extB0 = H / 8 + .5;
  const inseam = o.entrejambe;
  const tours = { droit: Math.max(40, H * .4), large: Math.max(56, H * .56), fusele: Math.max(28, H * .28) };
  const hemTour = tours[o.style] || tours.droit;
  const courte = inseam < 28;
  const kneeTour = Math.max(hemTour, H * .4);
  const kneeY = C + inseam * .52, hemY = C + inseam;
  const gxF = (F + extF) / 2;
  const gxB = (B + extB0) / 2 - 1;
  const hF = hemTour / 4 - 1, hB = hemTour / 4 + 1, kF = kneeTour / 4 - 1, kB = kneeTour / 4 + 1;
  const elastique = o.elastique;
  const wst = (m.taille + 1) / 4;
  /* devant */
  const wF = elastique ? F : wst - 1;
  const dF = F - wF, sF = clamp(dF * .5, 0, 2), pF = Math.max(0, dF - sF - (elastique ? 0 : .8));
  const topInF = elastique ? [F, 0] : [F - .8, 0];
  const topOutF = [sF, 0];
  const legF = courte
    ? [[F + extF, C], [gxF + kF + (hemTour > kneeTour ? 0 : 0), hemY]]
    : [[F + extF, C], [gxF + kF, kneeY], [gxF + hF, hemY]];
  const crotchF = bez([F, hh], [F, C - 2.2], [F + extF * .35, C], [F + extF, C], 14);
  const outF = courte
    ? [topOutF, [0, hh * .6], [0, hh], [gxF - kF, hemY]]
    : [topOutF, [0, hh * .6], [0, hh], [gxF - kF, kneeY], [gxF - hF, hemY]];
  const devant = piece('pantDevant', 'Devant de pantalon', '2 fois', [
    E([topOutF, topInF], elastique ? 'coulisse' : 'taille_jupe', elastique ? s.coulisse : s.couture),
    E([topInF, [F, hh], ...crotchF.slice(1)], 'fourche', s.couture),
    E(legF, 'entrejambe', s.couture),
    E([legF[legF.length - 1], outF[outF.length - 1]], 'ourlet', s.ourlet),
    E(rev(outF), 'cote_pantalon', o.zip ? s.coteZip : s.couture),
  ], { droitFil: [[gxF, C + 3], [gxF, Math.min(hemY - 3, C + 30)]] });
  if (pF > .2) {
    const x = F * .55;
    devant.pinces.push({ a: [x - pF / 2, 0], b: [x + pF / 2, 0], apex: [x, 9], nom: 'pince' });
  }
  /* dos : la fourche descend juste ce qu'il faut pour égaler l'entrejambe du devant */
  const wB = elastique ? B - 1.5 : wst + 1;
  const dB = B - wB, sB = clamp(dB * .4, 0, 2);
  const raise = elastique ? 3 : 2.5;
  const topInB = [B - 2.5, -raise];
  const inner = elastique ? 0 : Math.max(0, (B - 2.5 - sB) - wB);
  const topOutB = [sB, 0];
  const legFLen = len(legF);
  const legBFor = extra => [[B + extB0, C + extra], [gxB + kB, kneeY], [gxB + hB, hemY]];
  let lo = -3, hi = 6, extra = 1;
  if (!courte) for (let i = 0; i < 30; i++) {
    extra = (lo + hi) / 2;
    if (len(legBFor(extra)) > legFLen) lo = extra; else hi = extra;
  }
  /* short : la fourche reste en place, c'est le bas de jambe qui s'ajuste */
  const legB = courte
    ? [[B + extB0, C + extra], [B + extB0 - Math.sqrt(Math.max(1, legFLen ** 2 - (hemY - C - extra) ** 2)), hemY]]
    : legBFor(extra);
  const crotchB = bez([B, hh], [B + .2, C - 1.5], [B + extB0 * .3, C + extra], [B + extB0, C + extra], 14);
  const outB = courte
    ? [topOutB, [0, hh * .6], [0, hh], [gxB - kB, hemY]]
    : [topOutB, [0, hh * .6], [0, hh], [gxB - kB, kneeY], [gxB - hB, hemY]];
  const dos = piece('pantDos', 'Dos de pantalon', '2 fois', [
    E([topOutB, topInB], elastique ? 'coulisse' : 'taille_jupe', elastique ? s.coulisse : s.couture),
    E([topInB, [B, hh], ...crotchB.slice(1)], 'fourche', s.couture),
    E(legB, 'entrejambe', s.couture),
    E([legB[legB.length - 1], outB[outB.length - 1]], 'ourlet', s.ourlet),
    E(rev(outB), 'cote_pantalon', o.zip ? s.coteZip : s.couture),
  ], { droitFil: [[gxB, C + 3], [gxB, Math.min(hemY - 3, C + 30)]] });
  if (inner > .2) {
    const n = inner > 3.5 ? 2 : 1, each = inner / n;
    for (let i = 0; i < n; i++) {
      const x = B * (n === 1 ? .55 : .42 + .25 * i);
      dos.pinces.push({ a: [x - each / 2, -raise * x / (B - 2.5)], b: [x + each / 2, -raise * x / (B - 2.5)], apex: [x, 13], nom: 'pince' });
    }
  }
  /* la pince arrière est tracée sur la ligne de taille inclinée */
  const tailleCousue = (dist(topOutF, topInF) - pF + dist(topOutB, topInB) - inner) * 2;
  return {
    pieces: [devant, dos],
    tailleCousue, tour: H,
    hemTour,
    fourche: { f: len(crotchF) + hh, b: len(crotchB) + hh + raise },
  };
}

/* ---------- catalogue ---------- */
const FAMILLES = {
  jupe: { nom: 'Jupe', pans: true, listePans: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16], styles: { droite: 'Droite', trapeze: 'Trapèze', froncee: 'Froncée', patineuse: 'Patineuse (demi-cercle)', cercle: 'Cercle complet' }, longueurs: { mini: 'Mini', genou: 'Au genou', midi: 'Midi', maxi: 'Longue' } },
  haut: { nom: 'Blouse en tissu', encolures: { ronde: 'Ronde', v: 'En V', bateau: 'Bateau' }, manches: { sans: 'Sans manches', courte: 'Courtes', longue: 'Longues' }, longueurs: { courte: 'Sur la taille', hanche: 'Aux hanches', tunique: 'Tunique' } },
  teeshirt: { nom: 'Tee-shirt en maille', encolures: { ronde: 'Ronde', v: 'En V' }, manches: { sans: 'Débardeur', courte: 'Courtes', longue: 'Longues' }, longueurs: { courte: 'Sur la taille', hanche: 'Aux hanches', tunique: 'Tunique' } },
  boubou: { nom: 'Boubou ou cape', pans: true, listePans: [1, 2, 3, 4, 5, 6, 7, 8, 10, 12], encolures: { ronde: 'Ronde', v: 'En V', bateau: 'Bateau' }, manches: { coude: 'Jusqu’au coude', avantbras: 'Jusqu’à l’avant-bras', poignet: 'Jusqu’au poignet' }, longueurs: { mini: 'Mini', genou: 'Au genou', midi: 'Midi', maxi: 'Longue' } },
  robe: { nom: 'Robe', pans: true, listePans: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12, 14, 16], styles: { droite: 'Droite', trapeze: 'Trapèze', froncee: 'Froncée', patineuse: 'Patineuse (demi-cercle)', cercle: 'Cercle complet' }, encolures: { ronde: 'Ronde', v: 'En V', bateau: 'Bateau' }, manches: { sans: 'Sans manches', courte: 'Courtes', longue: 'Longues' }, longueurs: { mini: 'Mini', genou: 'Au genou', midi: 'Midi', maxi: 'Longue' } },
  pantalon: { nom: 'Pantalon', styles: { droit: 'Droit', large: 'Large', fusele: 'Fuselé' }, longueurs: { pleine: 'Pleine longueur', cheville: 'À la cheville', short: 'Short' } },
};
const PANS = FAMILLES.jupe.listePans;
const defaultConfig = fam => {
  const f = FAMILLES[fam];
  return {
    famille: fam,
    style: f.styles ? Object.keys(f.styles)[fam === 'jupe' || fam === 'robe' ? 1 : 0] : null,
    encolure: f.encolures ? 'ronde' : null,
    manche: f.manches ? (f.manches.courte ? 'courte' : 'avantbras') : null,
    longueur: f.longueurs ? Object.keys(f.longueurs)[1] : null,
    longueurDos: f.pans ? Object.keys(f.longueurs)[1] : null,
    pans: f.pans ? f.listePans[0] : null,
    laize: 140,
  };
};
function longueurJupe(m, k) {
  return { mini: m.tailleGenou - 14, genou: m.tailleGenou, midi: m.tailleGenou + (m.tailleSol - m.tailleGenou) * .55, maxi: m.tailleSol - 3 }[k] || m.tailleGenou;
}
function sousTaille(m, k) {
  return { courte: 3, hanche: m.hautHanche + 2, tunique: m.hautHanche + 20 }[k] ?? m.hautHanche + 2;
}

/* ---------- points et réglages ---------- */
function reglage(t) {
  const lourd = t.poids === 'lourd', leger = t.poids === 'leger';
  return { l: leger ? '2 mm' : lourd ? '3 mm' : '2,5 mm', s: lourd ? '3,5 mm' : '3 mm' };
}
function POINTS(t) {
  const r = reglage(t);
  return {
    droit: { nom: 'Point droit', reglage: `longueur ${r.l}` },
    stretch: { nom: 'Zigzag étroit ou point stretch', reglage: 'largeur 1 mm, longueur 2,5 mm' },
    surjet4: { nom: 'Surjet 4 fils', reglage: 'différentiel 1 à 1,3 si le bord ondule' },
    zigzag: { nom: 'Zigzag de surfilage', reglage: 'largeur 4 mm, longueur 2 mm' },
    surpique: { nom: 'Surpiqûre', reglage: `longueur ${r.s}` },
    fronces: { nom: 'Point de fronces', reglage: 'longueur 5 mm, 2 rangs, sans points d’arrêt' },
    zip: { nom: 'Pied zip invisible', reglage: `longueur ${r.l}, au ras des dents` },
    nervure: { nom: 'Point de nervure', reglage: `longueur ${r.l}, à 2 mm de la couture, sur la parementure` },
    invisible: { nom: 'Point invisible à la main', reglage: 'aiguille fine, petits points espacés de 8 mm' },
    double: { nom: 'Aiguille double', reglage: 'écart 4 mm, longueur 3 mm' },
    biais: { nom: 'Pose de biais en 2 passages', reglage: `longueur ${r.l}, dans le pli du biais` },
    elastique: { nom: 'Zigzag sur élastique', reglage: 'largeur 3 mm, longueur 2,5 mm, en étirant' },
  };
}
const AIGUILLES = t => {
  if (t.type === 'maille') return t.poids === 'lourd' ? 'Aiguilles stretch ou jersey 90' : 'Aiguilles jersey 75';
  if (t.matiere === 'soie' || t.matiere === 'viscose') return 'Aiguilles microtex 70';
  if (t.matiere === 'jean') return 'Aiguilles jean 100';
  if (t.matiere === 'wax') return 'Aiguilles universelles 80';
  if (t.matiere === 'madras') return 'Aiguilles universelles 70';
  return { leger: 'Aiguilles universelles 70', moyen: 'Aiguilles universelles 80', lourd: 'Aiguilles universelles 90' }[t.poids] || 'Aiguilles universelles 80';
};
const SEAM_NOMS = {
  encolure: 'Encolure', parementure: 'Encolure et parementure', epaule: 'Épaules', emmanchure: 'Emmanchures', emmanchure_nue: 'Emmanchures sans manche',
  tete_manche: 'Tête de manche', manche_couture: 'Dessous de manche', ourlet_manche: 'Ourlet de manche', cote: 'Côtés', cote_jupe: 'Côtés de jupe',
  cote_pantalon: 'Côtés extérieurs', ourlet: 'Ourlet', taille: 'Ligne de taille', taille_jupe: 'Taille', taille_gros: 'Taille au gros-grain', coulisse: 'Coulisse d’élastique',
  fronces: 'Fronces de taille', fronces_non: 'Taille', bande_elastique: 'Taille à élastique', milieu_dos: 'Milieu dos', fourche: 'Fourche', entrejambe: 'Entrejambe',
  ceinture: 'Ceinture', bande: 'Bande d’encolure', bord_libre: 'Bord libre', pan: 'Coutures entre les pans',
};

/* ---------- méthodes ---------- */
const hauteurs = { ceinture: 3.5 };
function metrage(pieces, laize) { return plan(pieces, laize).longueur; }
function methodes(fam, cfg) {
  const st = cfg.style;
  if (fam === 'jupe') {
    if (st === 'froncee') return ['coulisse', 'ceinture'];
    if (estCirculaire(st)) return ['bande', 'ceinture'];
    return ['ceinture', 'gros', 'doublee'];
  }
  if (fam === 'haut') return ['biais', 'parementure', 'doublee'];
  if (fam === 'teeshirt') return ['surjeteuse', 'machine'];
  if (fam === 'robe') return ['parementure', 'biais', 'doublee'];
  if (fam === 'boubou') return ['biais', 'parementure', 'cotes'];
  if (fam === 'pantalon') return ['elastique', 'zip'];
  return [];
}
const INFO = {
  jupe: {
    coulisse: { nom: 'Taille élastiquée en coulisse', niveau: 1, principe: 'Aucune fermeture, on enfile la jupe. L’élastique passe dans le rentré de la taille.' },
    bande: { nom: 'Bande élastique apparente', niveau: 1, principe: 'Un élastique large cousu directement sur la taille froncée, sans fermeture.' },
    ceinture: { nom: 'Ceinture et zip invisible', niveau: 2, principe: 'Une ceinture droite rapportée, un zip invisible côté gauche et un crochet. Le fini classique.' },
    gros: { nom: 'Taille finie au gros-grain et zip', niveau: 2, principe: 'Sans ceinture visible : un ruban gros-grain retourné à l’intérieur donne une taille nette et plate.' },
    doublee: { nom: 'Doublée, ceinture et zip', niveau: 3, principe: 'La doublure cache les coutures et le vêtement glisse mieux. Plus long, très propre à l’intérieur.' },
  },
  haut: {
    biais: { nom: 'Encolure au biais', niveau: 1, principe: 'Bords finis au biais, plus une petite fente dos à bouton si la tête ne passe pas.' },
    parementure: { nom: 'Parementures et zip dos', niveau: 2, principe: 'Parementure entoilée à l’encolure, couture milieu dos et zip invisible.' },
    doublee: { nom: 'Entièrement doublée', niveau: 3, principe: 'Le corps est doublé, sans parementure, avec zip dos. Idéal pour un tissu transparent.' },
  },
  teeshirt: {
    surjeteuse: { nom: 'À la surjeteuse', niveau: 1, principe: 'Rapide et souple : tout s’assemble au surjet 4 fils.' },
    machine: { nom: 'À la machine à coudre seule', niveau: 2, principe: 'Sans surjeteuse : zigzag étroit pour assembler, aiguille double pour les ourlets.' },
  },
  robe: {
    parementure: { nom: 'Parementures et zip dos', niveau: 2, principe: 'Couture milieu dos avec zip invisible, parementures entoilées à l’encolure.' },
    biais: { nom: 'Finitions au biais, zip dos', niveau: 2, principe: 'Moins de pièces à couper : l’encolure et les emmanchures sont finies au biais.' },
    doublee: { nom: 'Corsage doublé, zip dos', niveau: 3, principe: 'Le haut est doublé pour un intérieur impeccable, le bas de la robe a un simple ourlet.' },
  },
  boubou: {
    biais: { nom: 'Cape à ceinture, encolure au biais', niveau: 1, principe: 'Côtés libres, deux fentes devant pour passer une large ceinture nouée. Encolure finie au biais, ourlet fin.' },
    parementure: { nom: 'Cape à ceinture, parementure', niveau: 2, principe: 'Même coupe, avec une parementure entoilée à l’encolure pour un fini plus net et une encolure qui tient.' },
    cotes: { nom: 'Boubou cousu aux côtés', niveau: 1, principe: 'Sans fente ni ceinture : une couture droite sous chaque bras referme le vêtement, l’ampleur reste dans les manches.' },
  },
  pantalon: {
    elastique: { nom: 'Taille élastiquée', niveau: 1, principe: 'Sans fermeture ni pince. L’élastique passe dans le rentré de la taille.' },
    zip: { nom: 'Ceinture, pinces et zip côté', niveau: 3, principe: 'Forme ajustée à la taille, zip invisible côté gauche et ceinture. Une toile d’essai est conseillée.' },
  },
};

function construire(cfg, m, tissu) {
  const fam = cfg.famille, methodeId = cfg.methode || methodes(fam, cfg)[0];
  const pans = fam === 'boubou' ? clamp(Math.round(+cfg.pans || 1), 1, 12) : clamp(Math.round(+cfg.pans || 2), 2, 16);
  const LDevant = longueurJupe(m, cfg.longueur), LDos = longueurJupe(m, cfg.longueurDos || cfg.longueur);
  const asymetrique = !!FAMILLES[fam].pans && LDevant !== LDos;
  const maille = fam === 'teeshirt';
  const info = INFO[fam][methodeId];
  const t = { type: maille ? 'maille' : 'tisse', poids: 'moyen', ...tissu };
  if (maille) t.type = 'maille';
  const baseSa = maille ? .7 : 1;
  const sa = {
    couture: baseSa, cote: baseSa, coteZip: maille ? .7 : 1.5, milieu: 1.5,
    encolure: maille ? .7 : (methodeId === 'biais' || (fam === 'boubou' && methodeId === 'cotes') ? 0 : .7), nue: methodeId === 'doublee' ? .7 : 0,
    ourlet: maille ? 2 : 3, ourletManche: 2, ourletCourbe: 1, coulisse: 4,
  };
  let pieces = [], ctx = { zipCm: 0, elastique: null, biais: 0, ceintureCm: 0, thermo: false, gros: 0, boutons: 0, doublure: false, bordCote: false };
  const alertes = [];
  let corps = null;

  const piecesCorsage = (sous, dosCouture, opt = {}) => {
    const o = {
      maille, pinces: opt.pinces ?? !maille, aisBuste: opt.aisBuste ?? (maille ? 0 : 8), aisTaille: opt.aisTaille ?? (maille ? 8 : 4),
      aisHanches: opt.aisHanches ?? (maille ? 4 : 6), encolure: cfg.encolure || 'ronde', sousTaille: sous,
      sansManche: cfg.manche === 'sans', dosCouture, sa,
    };
    const c = corsage(m, o);
    corps = c;
    return c;
  };
  const ajouteManche = c => {
    if (cfg.manche === 'sans') return null;
    const lg = cfg.manche === 'longue' ? m.longBras : Math.max(18, m.longBras * .32);
    const mo = manche(m, { maille, aisBras: maille ? 2 : 6, embu: maille ? 0 : 1.5, longueurManche: lg, manche: cfg.manche, sa }, c.armLen);
    return mo;
  };
  const parementures = (c, dosPli) => [
    parementure('parDevant', 'Parementure devant', c.neckF, c.tipF, 6, '1 fois au pli', sa, true),
    parementure('parDos', 'Parementure dos', rev(c.neckB), c.tipB, 6, dosPli ? '1 fois au pli' : '2 fois', sa, dosPli),
  ];

  if (asymetrique && fam !== 'boubou') alertes.push(`Bas asymétrique : ${String(round(LDevant)).replace('.', ',')} cm au milieu devant, ${String(round(LDos)).replace('.', ',')} cm au milieu dos. Laissez reposer le vêtement suspendu, puis égalisez l’ourlet porté, avant de le coudre.`);
  if (fam === 'jupe') {
    const gros = methodeId === 'gros', coulisse = methodeId === 'coulisse' || methodeId === 'bande';
    const fente = cfg.style === 'droite' && LDos > m.tailleGenou - 4;
    const j = jupe(m, { style: cfg.style, longueur: LDevant, longueurDos: LDos, pans, aisHanches: 5, aisTaille: 1, sa, zip: !coulisse, gros, coulisse, fente });
    pieces = j.pieces;
    ctx.jupe = j.vue;
    if (methodeId === 'bande') pieces.forEach(p => { p.edges[0].seam = 'bande_elastique'; });
    if (!coulisse) ctx.zipCm = 20;
    if (methodeId === 'ceinture' || methodeId === 'doublee') {
      const lg = m.taille + 1 + 3;
      pieces.push(rect('ceinture', 'Ceinture', '1 fois', 8, lg, [1, 1, 1, 1], ['ceinture', 'ceinture', 'ceinture', 'ceinture'], { thermo: true }));
      ctx.thermo = true; ctx.ceintureCm = lg; ctx.crochet = 1;
    }
    if (gros) { ctx.gros = Math.ceil(m.taille + 8); ctx.crochet = 1; }
    if (methodeId === 'coulisse') ctx.elastique = { cm: Math.round(m.taille * .92 + 3), l: '25 mm' };
    if (methodeId === 'bande') ctx.elastique = { cm: Math.round(m.taille * .95 + 3), l: '50 mm' };
    if (methodeId === 'doublee') {
      ctx.doublure = true;
      pieces.push(...j.pieces.filter(p => p.id.startsWith('jupe')).map(p => doublure(p)));
    }
    if (fente) alertes.push('Longueur au genou ou plus : une fente de 18 cm est prévue au milieu dos pour pouvoir marcher.');
  }
  if (fam === 'haut' || fam === 'teeshirt') {
    const sous = sousTaille(m, cfg.longueur);
    const dosCouture = methodeId === 'parementure' || methodeId === 'doublee';
    const c = piecesCorsage(sous, dosCouture, maille ? {} : { aisHanches: 8 });
    pieces = [c.devant, c.dos];
    const mo = ajouteManche(c);
    if (mo) pieces.push(mo.piece);
    corpsFinitions(c, mo);
    if (dosCouture) ctx.zipCm = 40;
    if (methodeId === 'parementure') { pieces.push(...parementures(c, false)); ctx.thermo = true; }
    if (methodeId === 'doublee') { ctx.doublure = true; pieces.push(doublure(c.devant), doublure(c.dos)); }
    if (methodeId === 'biais') {
      const passe = c.encolureLong >= m.tete + 3;
      if (!passe) { ctx.fente = true; ctx.boutons = 1; c.dos.crans.push([0, 16]); alertes.push(`L’encolure mesure ${String(round(c.encolureLong)).replace('.', ',')} cm pour un tour de tête de ${m.tete} cm : une fente de 12 cm au milieu dos avec un bouton est prévue.`); }
      ctx.biais += c.encolureLong + 6;
    }
    if (maille) {
      const bande = c.encolureLong * .85;
      pieces.push(rect('bande', 'Bande d’encolure', '1 fois au pli', bande / 2, 5, [0, .7, .7, 0], ['bande', 'bande', 'bande', null], { droitFil: [[bande / 4, .8], [bande / 4, 4.2]] }));
      ctx.bordCote = true;
    }
  }
  if (fam === 'robe') {
    const c = piecesCorsage(0, true, { aisTaille: 4, pinces: true });
    const mo = ajouteManche(c);
    corpsFinitions(c, mo);
    pieces = [c.devant, c.dos];
    if (mo) pieces.push(mo.piece);
    const fente = cfg.style === 'droite' && LDos > m.tailleGenou - 4;
    const j = jupe(m, { style: cfg.style, longueur: LDevant, longueurDos: LDos, pans, aisHanches: 5, aisTaille: 4, sa, zip: false, fente: false, dosCouture: true, nomDevant: 'Devant du bas de robe', nomDos: 'Dos du bas de robe' });
    j.pieces.forEach(p => { p.edges[0].seam = 'taille'; });
    ctx.jupe = j.vue;
    pieces.push(...j.pieces);
    if (cfg.style === 'froncee') j.pieces.forEach(p => { p.edges[0].seam = 'fronces'; });
    ctx.zipCm = 55;
    if (methodeId === 'parementure') { pieces.push(...parementures(c, false)); ctx.thermo = true; }
    if (methodeId === 'biais') ctx.biais += c.encolureLong + 6;
    if (methodeId === 'doublee') { ctx.doublure = true; pieces.push(doublure(c.devant), doublure(c.dos)); }
    if (fente) alertes.push('Bas droit au genou ou plus : laisser le milieu dos ouvert sur 18 cm au bas pour pouvoir marcher.');
    ctx.robeSkirtStyle = cfg.style;
  }
  if (fam === 'boubou') {
    const avecFentes = methodeId !== 'cotes';
    const LF = m.longDevant + LDevant, LB = m.longDos + LDos;
    const b = boubou(m, { sa, longueur: LF, longueurDos: LB, pans, encolure: cfg.encolure || 'ronde', manche: cfg.manche, fermeture: avecFentes ? 'ceinture' : 'cotes', sansFente: !avecFentes });
    pieces = b.pieces;
    ctx.boubou = b.vue;
    if (methodeId === 'biais' || methodeId === 'cotes') ctx.biais += 2 * len(b.vue.nk.trace(b.vue.nk.nw, b.vue.nk.nf, b.vue.nk.nb)) + 6;
    if (methodeId === 'parementure') {
      const nk = b.vue.nk, g = 6;
      const dedans = nk.trace(nk.nw, nk.nf, nk.nb), dehors = nk.trace(nk.nw + g, nk.nf + g, nk.nb + g);
      pieces.push(piece('parBoubou', 'Parementure d’encolure', '1 fois au pli', [
        E(dedans, 'parementure', sa.encolure),
        E([[0, nk.nb], [0, nk.nb + g]], null, 0, { fold: true }),
        E(rev(dehors), 'bord_libre', 0),
        E([[0, -nk.nf - g], [0, -nk.nf]], null, 0, { fold: true }),
      ], { thermo: true, droitFil: [[nk.nw + 3, -4], [nk.nw + 3, 4]] }));
      ctx.thermo = true;
    }
    if (avecFentes) {
      /* la ceinture est coupée au pli dans sa longueur, le pli fait un bord fini */
      const lg = Math.round(m.taille + 120);
      pieces.push(rect('ceintureNouee', 'Ceinture à nouer', '1 fois au pli', 13, lg, [1, 1, 1, 0], ['ceinture', 'ceinture', 'ceinture', null], { tissu: 'contraste', droitFil: [[9, 12], [9, lg - 12]] }));
    }
    const fmt = v => String(round(v)).replace('.', ',');
    alertes.push(`Longueurs depuis l’épaule : ${fmt(LF)} cm au milieu devant, ${fmt(LB)} cm au milieu dos, ${fmt(b.vue.W * 2)} cm d’un bord de manche à l’autre.`);
    if (pans % 2 && tissu && tissu.motif === 'motif') alertes.push('Sans couture d’épaule, le motif du tissu se retrouve la tête en bas dans le dos. Pour un motif qui a un sens, choisissez un nombre de pans pair : devant et dos sont alors coupés séparément.');
  }
  if (fam === 'pantalon') {
    const elastique = methodeId === 'elastique';
    const ent = cfg.longueur === 'short' ? 8 : cfg.longueur === 'cheville' ? m.entrejambe - 10 : m.entrejambe - 2;
    const p = pantalon(m, { style: cfg.style, entrejambe: ent, aisHanches: elastique ? 10 : 6, elastique, zip: !elastique, sa });
    pieces = p.pieces;
    ctx.pantalon = p;
    if (elastique) ctx.elastique = { cm: Math.round(m.taille * .92 + 3), l: '30 mm' };
    else {
      ctx.zipCm = 20; ctx.thermo = true; ctx.crochet = 1;
      const lg = m.taille + 1 + 3;
      ctx.ceintureCm = lg;
      pieces.push(rect('ceinture', 'Ceinture', '1 fois', 8, lg, [1, 1, 1, 1], ['ceinture', 'ceinture', 'ceinture', 'ceinture'], { thermo: true }));
    }
  }

  function corpsFinitions(c, mo) {
    if (cfg.manche === 'sans' && !maille && methodeId !== 'doublee') {
      ctx.biais += (c.armLen.f + c.armLen.b) * 2 + 6;
    }
    if (cfg.manche === 'sans' && maille) {
      c.dos.edges[2].sa = .7; c.devant.edges[2].sa = .7;
    }
  }
  function doublure(p) {
    const clone = { ...p, id: p.id + 'Dbl', nom: 'Doublure ' + p.nom.toLowerCase(), tissu: 'doublure', pinces: p.pinces, crans: [], edges: p.edges.map(e => ({ ...e })) };
    return clone;
  }

  /* compatibilité tissu-modèle */
  if (tissu) {
    if (maille && tissu.type && tissu.type !== 'maille') alertes.push('Ce patron est prévu pour une maille extensible. Dans un tissu chaîne et trame, il sera trop étroit pour être enfilé.');
    if (!maille && tissu.type === 'maille') alertes.push('Ce patron est prévu pour un tissu non extensible. En maille, il sera trop large : réduisez de 2 à 4 cm aux côtés, et préférez le tee-shirt en maille pour un haut.');
    if (tissu.poids === 'lourd' && (cfg.style === 'froncee' || estCirculaire(cfg.style))) alertes.push('Un tissu lourd fronce mal et donne beaucoup de volume à la taille. Un tissu léger ou moyen sera plus flatteur.');
    if (tissu.poids === 'leger' && cfg.style === 'droite') alertes.push('Un tissu très léger tient mal une jupe droite. Prévoyez une doublure.');
    if (tissu.transparent && methodeId !== 'doublee') alertes.push('Tissu transparent : la version doublée cachera les coutures et les sous-vêtements.');
  }
  if (tissu && tissu.matiere === 'wax') alertes.push('Wax : le laver avant la coupe, il perd son apprêt et peut rétrécir. Vérifiez sa laize, souvent proche de 115 cm : dans ce cas, choisissez 110 cm ci-dessus.');
  if (tissu && tissu.matiere === 'madras') alertes.push('Madras : le laver seul avant la coupe, ses couleurs peuvent déteindre. Faites coïncider les carreaux aux coutures.');
  (cfg.motif || (tissu && tissu.motif === 'motif')) && alertes.push('Tissu à motif : le métrage inclut 10 % de plus pour raccorder le motif aux coutures.');

  const contraste = pieces.filter(p => p.tissu === 'contraste');
  const metresCeinture = contraste.length ? Math.ceil((Math.max(...contraste.map(p => bbox(cutline(p)).y1 - bbox(cutline(p)).y0)) + 5) / 5) * 5 / 100 : 0;
  const principal = pieces.filter(p => p.tissu === 'principal');
  const pl = plan(principal, cfg.laize || 140);
  const motifMarge = (tissu && tissu.motif === 'motif') ? 1.1 : 1;
  const metres = Math.ceil(pl.longueur * motifMarge / 5) * 5 / 100;
  if (pl.tropLarge.length) alertes.push(`En laize ${cfg.laize || 140} cm, ${pl.tropLarge.join(', ')} ne tient pas sur le tissu plié. ${FAMILLES[fam].pans ? 'Augmentez le nombre de pans, choisissez' : 'Choisissez'} une laize plus grande ou coupez sur l’épaisseur simple.`);
  const dbl = pieces.filter(p => p.tissu === 'doublure');
  const metresDbl = dbl.length ? Math.ceil(plan(dbl, 140).longueur / 5) * 5 / 100 : 0;
  const metrageLaizes = [110, 140, 150].map(l => {
    const q = plan(principal, l);
    return { laize: l, m: Math.ceil(q.longueur * motifMarge / 5) * 5 / 100, ok: !q.tropLarge.length };
  });

  /* fournitures */
  const fournitures = [];
  const add = (id, cat, nom, qte, unite, detail) => fournitures.push({ id, cat, nom, qte, unite, detail });
  add('tissu', 'Tissu', `Tissu${tissu && tissu.matiere && tissu.matiere !== 'autre' ? ' ' + NOMS_MATIERE[tissu.matiere] : ''}`, metres, 'm', `en laize ${cfg.laize || 140} cm${tissu && tissu.couleurNom ? ', ' + tissu.couleurNom : ''}`);
  if (metresDbl) add('doublure', 'Tissu', 'Doublure', metresDbl, 'm', 'en laize 140 cm');
  if (metresCeinture) add('tissuCeinture', 'Tissu', 'Tissu uni pour la ceinture', metresCeinture, 'm', 'coupé dans la longueur, une laize de 110 cm suffit');
  if (ctx.bordCote) add('bord', 'Tissu', 'Bord-côte ou chute de la même maille', .2, 'm', 'pour la bande d’encolure, optionnel');
  add('fil', 'Mercerie', maille && methodeId === 'surjeteuse' ? 'Fil polyester assorti' : 'Fil polyester assorti', maille && methodeId === 'surjeteuse' ? 4 : 1, maille && methodeId === 'surjeteuse' ? 'cônes' : 'bobine', tissu && tissu.couleurNom ? `ton ${tissu.couleurNom}` : 'de la couleur du tissu');
  if (ctx.zipCm) add('zip', 'Mercerie', 'Fermeture invisible', ctx.zipCm, 'cm', 'couleur du tissu');
  if (ctx.elastique) add('elastique', 'Mercerie', `Élastique ${ctx.elastique.l}`, ctx.elastique.cm, 'cm', 'souple, plat');
  if (ctx.biais) add('biais', 'Mercerie', 'Biais replié 20 mm', Math.ceil(ctx.biais / 10) * 10, 'cm', 'tout fait ou coupé dans le tissu');
  if (ctx.gros) add('gros', 'Mercerie', 'Gros-grain 25 mm', ctx.gros, 'cm', 'ton sur ton');
  if (ctx.thermo) add('thermo', 'Mercerie', 'Entoilage thermocollant', .5, 'm', `${t.poids === 'lourd' ? 'moyen' : 'léger'}, ${fam === 'boubou' ? 'pour la parementure' : 'pour ceinture et parementures'}`);
  if (ctx.crochet) add('crochet', 'Mercerie', 'Crochet et porte', 1, 'paire', 'pour la ceinture');
  if (ctx.boutons) add('bouton', 'Mercerie', 'Bouton 12 mm', 1, 'pièce', 'plus une boucle de fil');
  add('aiguilles', 'Mercerie', AIGUILLES(t), 1, 'pochette', '');
  if (maille && methodeId === 'machine') add('aigD', 'Mercerie', 'Aiguille double stretch 4,0', 1, 'pièce', 'pour les ourlets');
  add('craie', 'À avoir sous la main', 'Craie ou feutre effaçable', 1, 'pièce', '');
  add('epingles', 'À avoir sous la main', maille ? 'Pinces à tissu' : 'Épingles fines', 1, 'boîte', '');
  add('papier', 'À avoir sous la main', 'Scotch pour assembler le patron', 1, 'rouleau', '');

  /* coutures et étapes */
  const coutures = couturesPour(fam, methodeId, t, ctx, cfg);
  const etapes = etapesPour(fam, methodeId, cfg, ctx, pieces);
  const min = etapes.reduce((s, e) => s + e.min, 0);
  const facteur = (t.matiere === 'soie' || t.matiere === 'viscose' ? 1.3 : 1) * (t.motif === 'motif' ? 1.1 : 1) * (cfg.rythme === 'calme' ? 1.3 : cfg.rythme === 'rapide' ? .8 : 1);
  const duree = Math.round(min * facteur / 15) * 15;

  return {
    config: { ...cfg, methode: methodeId }, info, methodeId, pieces, alertes, fournitures, coutures, etapes,
    duree, dureeMin: Math.round(duree * .8 / 15) * 15, dureeMax: Math.round(duree * 1.25 / 15) * 15,
    metres, metresDbl, metrageLaizes, plan: pl, tissu: t, points: POINTS(t), corps, ctx,
    famille: FAMILLES[fam].nom,
    demiTaille: (m.taille + 4) / 4, longueurJupe: longueurJupe(m, cfg.longueur),
  };
}
const NOMS_MATIERE = { coton: 'coton', lin: 'lin', laine: 'laine', viscose: 'viscose', soie: 'soie', polyester: 'polyester', jean: 'jean', jersey: 'jersey', wax: 'wax', madras: 'madras', autre: '' };

function couturesPour(fam, id, t, ctx, cfg) {
  const maille = fam === 'teeshirt';
  const c = {};
  const base = maille
    ? (id === 'surjeteuse' ? { point: 'surjet4', finition: null, note: 'Le surjet coupe et finit le bord en même temps.' } : { point: 'stretch', finition: 'zigzag', note: 'Rabattre ensemble les deux valeurs de couture.' })
    : { point: 'droit', finition: 'zigzag', note: 'Surfiler les bords avant d’assembler, ouvrir au fer.' };
  ['epaule', 'cote', 'cote_jupe', 'cote_pantalon', 'manche_couture', 'entrejambe', 'emmanchure', 'tete_manche', 'taille'].forEach(k => c[k] = { ...base });
  c.tete_manche = { ...base, note: maille ? 'Répartir sans fronces, en étirant légèrement l’emmanchure.' : 'Deux rangs de soutien de crans à crans pour répartir l’embu.' };
  c.emmanchure = { ...base, note: 'Piquer manche contre corps, crans contre crans. Cranter le dessous.' };
  c.taille = { ...base, note: 'Corsage et jupe endroit contre endroit, surfiler ensemble.' };
  c.fourche = { point: 'droit', finition: 'zigzag', note: 'Piquer deux fois dans le creux pour renforcer, cranter la courbe.' };
  c.milieu_dos = { point: 'zip', finition: 'zigzag', note: 'Poser d’abord le zip, puis fermer au point droit en dessous.' };
  if (ctx.zipCm && (fam === 'jupe' || fam === 'pantalon')) {
    const k = fam === 'jupe' ? 'cote_jupe' : 'cote_pantalon';
    c[k] = { point: 'droit', finition: 'zigzag', note: 'Côté gauche : poser le zip invisible en haut au pied zip, fermer dessous au point droit.' };
    c.milieu_dos = { point: 'droit', finition: 'zigzag', note: 'Fermer au point droit et laisser les 18 derniers centimètres ouverts pour la fente.' };
  }
  if (id === 'gros') c.taille_gros = { point: 'droit', finition: null, note: 'Piquer le gros-grain à cheval sur le bord, retourner et surpiquer dans la couture aux pinces.' };
  c.taille_jupe = fam === 'pantalon' || fam === 'jupe' ? { point: 'droit', finition: null, note: 'Assembler à la ceinture, endroit contre endroit, crans contre crans.' } : c.taille;
  c.ceinture = { point: 'droit', finition: null, note: 'Plier dans la longueur, fermer les petits bouts, retourner, rabattre l’intérieur à la main ou piquer dans le sillon.' };
  c.coulisse = { point: 'surpique', finition: 'zigzag', note: 'Replier 1 cm puis 3 cm, piquer en laissant 4 cm pour glisser l’élastique.' };
  c.fronces = { point: 'fronces', finition: null, note: 'Serrer les fils de fronces à la mesure, puis assembler au point droit.' };
  c.fronces_non = { point: 'droit', finition: null, note: 'Soutenir le bord à 1 cm pour éviter qu’il ne se déforme, il est dans le biais.' };
  c.bande_elastique = { point: 'elastique', finition: 'zigzag', note: 'Répartir la taille en quatre sur l’élastique fermé en anneau, coudre en étirant.' };
  c.encolure = id === 'biais' || (fam === 'boubou' && id === 'cotes') ? { point: 'biais', finition: null, note: 'Bord brut sans valeur de couture : glisser dans le biais, piquer le pli, retourner, surpiquer.' } : { point: 'droit', finition: null, note: 'Parementure ou doublure endroit contre endroit, cranter la courbe, retourner.' };
  c.parementure = { point: 'nervure', finition: null, note: 'Piquer, cranter, puis nervurer pour que la parementure reste à l’intérieur.' };
  c.emmanchure_nue = id === 'doublee' ? { point: 'droit', finition: null, note: 'Doublure et corps endroit contre endroit, retourner par l’épaule.' } : { point: 'biais', finition: null, note: 'Coudre le biais sur l’emmanchure brute, retourner à l’intérieur, surpiquer à 8 mm.' };
  c.bord_libre = { point: 'zigzag', finition: null, note: 'Surfiler uniquement, ce bord reste libre.' };
  c.ourlet = maille
    ? (id === 'surjeteuse' ? { point: 'double', finition: 'surjet4', note: 'Surjeter le bord, plier à 2 cm, piquer à l’aiguille double.' } : { point: 'double', finition: null, note: 'Plier à 2 cm, piquer à l’aiguille double par l’endroit.' })
    : { point: 'invisible', finition: 'zigzag', note: 'Surfiler, plier à 3 cm, épingler, coudre à la main ou à la machine au point invisible.' };
  c.pan = { ...base, note: 'Piquer pan contre pan, de la taille vers le bas, crans contre crans, sans étirer le biais.' };
  if (fam === 'boubou' || estCirculaire(cfg.style) || (cfg.longueurDos && cfg.longueurDos !== cfg.longueur)) c.ourlet = { point: 'surpique', finition: null, note: 'Bord courbe : laisser reposer la jupe suspendue 24 h, égaliser, faire un ourlet roulotté de 5 mm deux fois.' };
  c.ourlet_manche = maille ? { ...c.ourlet } : { point: 'surpique', finition: 'zigzag', note: 'Plier à 2 cm, surpiquer à 1,8 cm.' };
  c.bande = maille ? { point: id === 'surjeteuse' ? 'surjet4' : 'stretch', finition: null, note: 'Fermer en anneau, plier en deux, répartir en quatre sur l’encolure, étirer la bande pendant la couture.' } : { point: 'droit', finition: null, note: '' };
  return c;
}

function etapesPour(fam, id, cfg, ctx, pieces) {
  const e = [], add = (titre, min, point, detail = '') => e.push({ titre, min, point, detail });
  const n = pieces.length;
  const principale = ctx.zipCm;
  const pans = clamp(Math.round(+cfg.pans || 2), 2, 16);
  const asym = !!cfg.longueurDos && cfg.longueurDos !== cfg.longueur;
  const reposer = estCirculaire(cfg.style) || asym;
  add('Assembler le patron, vérifier le carré test et reporter sur le tissu', 20 + 4 * n, null, 'Tissu lavé et repassé. Bien aligner le droit-fil avec la lisière.');
  add('Couper les pièces et reporter crans et pinces', 10 + 6 * n, null, '');
  if (ctx.thermo) add('Entoiler ceinture et parementures', 10, null, 'Fer sans vapeur, 10 secondes par zone.');
  const pinces = pieces.some(p => p.pinces.some(d => d.nom.startsWith('pince')) && p.tissu === 'principal');
  if (pinces) add('Piquer et repasser les pinces', 15, 'droit', 'Terminer en mourant sur le pli, nouer les fils en pointe plutôt que d’arrêter à la machine.');
  if (fam === 'jupe') {
    if (pans > 2) add(`Assembler les ${pans} pans, sauf aux côtés`, 5 + 5 * (pans - 2), 'droit', 'Suivre les crans, repasser chaque couture avant la suivante.');
    if (id === 'ceinture' || id === 'gros' || id === 'doublee') {
      add('Surfiler côtés et bas', 10, 'zigzag');
      add('Poser le zip invisible côté gauche', 25, 'zip', 'Faire d’abord un essai sur une chute.');
      add('Fermer les côtés', 10, 'droit');
    } else add('Fermer les côtés et surfiler', 15, 'droit');
    if (id === 'doublee') add('Assembler la doublure et la fixer à la taille', 30, 'droit', 'Doublure coupée 3 cm plus courte au bas. Laisser l’ouverture du zip.');
    if (id === 'ceinture' || id === 'doublee') add('Poser la ceinture', 30, 'droit');
    if (id === 'gros') add('Poser le gros-grain à la taille', 25, 'droit');
    if (id === 'coulisse') add('Faire la coulisse et passer l’élastique', 25, 'surpique');
    if (id === 'bande') add('Fermer l’élastique en anneau et le coudre à la taille', 25, 'elastique');
    if (cfg.style === 'froncee' && id === 'ceinture') add('Froncer la taille à la bonne mesure', 15, 'fronces');
    if (reposer) add('Laisser reposer la jupe suspendue 24 h', 0, null, 'Le biais se détend. Non compté dans la durée.');
    if (ctx.crochet) add('Coudre crochet et porte', 5, 'invisible');
    add('Faire l’ourlet', reposer ? 30 : 20, reposer ? 'surpique' : 'invisible');
  }
  if (fam === 'haut' || fam === 'robe') {
    if (fam === 'robe') add('Surfiler les pièces', 15, 'zigzag');
    add('Assembler les épaules', 10, 'droit');
    if (id === 'biais' && ctx.fente) add('Faire la fente milieu dos', 15, 'biais');
    if (id === 'biais') add('Poser le biais à l’encolure', 25, 'biais');
    if (id === 'parementure') add('Assembler les parementures et les coudre à l’encolure', 30, 'nervure');
    if (id === 'doublee') add('Assembler la doublure et la coudre au corps par l’encolure', 45, 'droit', 'Si sans manches : emmanchures en même temps, retournement par les épaules.');
    if (cfg.manche !== 'sans') add('Monter les manches à plat', 30, 'droit', 'Répartir l’embu avec les deux rangs de soutien.');
    if (cfg.manche === 'sans' && id !== 'doublee') add('Finir les emmanchures au biais', 25, 'biais');
    add(cfg.manche !== 'sans' ? 'Fermer côtés et dessous de manches d’un seul trait' : 'Fermer les côtés', 15, 'droit');
    if (fam === 'robe') {
      add(pans > 2 ? `Assembler les ${pans} pans du bas de robe` : 'Assembler le bas de robe', 10 + 5 * pans, 'droit');
      if (cfg.style === 'froncee') add('Froncer le haut du bas de robe', 20, 'fronces');
      add('Assembler corsage et bas de robe à la taille', 20, 'droit', 'Bien faire coïncider les côtés et les pinces.');
    }
    if (principale) add('Poser le zip invisible au milieu dos', 30, 'zip', 'Faire d’abord un essai sur une chute.');
    if (ctx.boutons) add('Coudre le bouton et la boucle de fil', 10, 'invisible');
    if (cfg.manche !== 'sans') add('Faire les ourlets de manches', 15, 'surpique');
    if (fam === 'robe' && reposer) add('Laisser reposer la robe suspendue 24 h', 0, null, 'Le biais se détend. Non compté dans la durée.');
    add('Faire l’ourlet du bas', fam === 'robe' && reposer ? 30 : 20, fam === 'robe' && reposer ? 'surpique' : 'invisible');
  }
  if (fam === 'teeshirt') {
    const p = id === 'surjeteuse' ? 'surjet4' : 'stretch';
    add('Assembler une épaule', 5, p, 'Renforcer avec un ruban ou un élastique fin pour éviter qu’elle ne s’étire.');
    add('Préparer la bande d’encolure et la coudre', 25, p);
    add('Assembler la deuxième épaule', 5, p);
    if (cfg.manche !== 'sans') add('Monter les manches à plat', 15, p);
    else add('Finir les emmanchures avec une bande ou un biais de maille', 20, p);
    add(cfg.manche !== 'sans' ? 'Fermer côtés et dessous de manches' : 'Fermer les côtés', 10, p);
    if (cfg.manche !== 'sans') add('Faire les ourlets de manches', 10, 'double');
    add('Faire l’ourlet du bas', 10, 'double');
  }
  if (fam === 'boubou') {
    const nb = clamp(Math.round(+cfg.pans || 1), 1, 12), epaule = nb % 2 === 0, cols = epaule ? nb / 2 : nb;
    if (cols > 1) add(`Assembler les ${cols} colonnes de pans${epaule ? ' du devant, puis du dos' : ''}`, 10 + 6 * cols * (epaule ? 2 : 1), 'droit', 'Couture rabattue ou surfilée : l’envers se voit quand les manches bougent.');
    if (epaule) add('Assembler les épaules', 10, 'droit');
    if (id === 'parementure') add('Coudre la parementure à l’encolure', 30, 'nervure');
    else add('Poser le biais à l’encolure', 25, 'biais');
    if (id === 'cotes') add('Piquer les coutures de côté sous les bras', 15, 'droit', 'Suivre le trait du patron, du dessous de bras jusqu’au bas du devant. Le dos plus long reste libre au-delà.');
    else {
      add('Faire les 2 fentes du devant', 30, 'droit', 'Trait « fente » du patron. Renforcer l’envers avec un carré d’entoilage, finir comme une grande boutonnière ou avec un biais.');
      add('Coudre la ceinture à nouer', 25, 'droit', 'Plier sur le pli de coupe, piquer le long du bord et les bouts en laissant 10 cm, retourner, repasser.');
    }
    add('Laisser reposer le vêtement suspendu 24 h', 0, null, 'Les arrondis sont dans le biais et se détendent. Non compté dans la durée.');
    add('Faire l’ourlet de tout le tour', 45, 'surpique', 'Le pourtour est long : piquer d’abord un rang à 1 cm, il sert de guide pour replier.');
  }
  if (fam === 'pantalon') {
    if (id === 'zip') add('Surfiler toutes les pièces', 15, 'zigzag');
    add('Assembler les fourches devant et dos', 15, 'droit', 'Piquer deux fois dans le creux.');
    if (id === 'zip') {
      add('Poser le zip invisible côté gauche', 25, 'zip');
      add('Fermer les côtés', 10, 'droit');
      add('Fermer l’entrejambe', 10, 'droit');
      add('Poser la ceinture', 30, 'droit');
      add('Coudre crochet et porte', 5, 'invisible');
    } else {
      add('Fermer les côtés', 15, 'droit');
      add('Fermer l’entrejambe d’un seul trait', 10, 'droit');
      add('Faire la coulisse et passer l’élastique', 25, 'surpique');
    }
    add('Essayer et ajuster la longueur, puis faire les ourlets', 25, 'invisible');
  }
  add('Repassage final', 10, null, 'Coutures ouvertes sur la jeannette, patte-mouille sur les tissus fragiles.');
  return e;
}

/* ---------- plan de coupe : tissu plié en deux dans la longueur ---------- */
function plan(pieces, laize) {
  const W = laize / 2;
  const items = pieces.map(p => {
    const b = bbox(cutline(p));
    return { p, w: b.x1 - b.x0, h: b.y1 - b.y0, b, fold: p.edges.some(e => e.fold) };
  }).sort((a, b) => b.h - a.h);
  const rows = [], tropLarge = [];
  for (const it of items) {
    if (it.w > W) tropLarge.push(it.p.nom.toLowerCase());
    let done = false;
    for (const r of rows) {
      if (r.w + it.w + 1 <= W && !(it.fold && r.fold)) {
        if (it.fold) { r.items.unshift(it); r.fold = true; } else r.items.push(it);
        r.w += it.w + 1; r.h = Math.max(r.h, it.h); done = true; break;
      }
    }
    if (!done) rows.push({ items: [it], w: it.w, h: it.h, fold: it.fold });
  }
  let y = 0;
  const placements = [];
  rows.forEach(r => {
    let x = 0;
    r.items.forEach(it => {
      placements.push({ piece: it.p, x: x - it.b.x0, y: y - it.b.y0, w: it.w, h: it.h, fold: it.fold, bx: x, by: y });
      x += it.w + 1;
    });
    y += r.h + 1;
  });
  return { largeur: W, longueur: y + 10, placements, tropLarge, laize };
}

/* ---------- planche d'affichage et d'impression ---------- */
function planche(pieces, W) {
  const items = pieces.map(p => {
    const b = bbox(cutline(p));
    return { p, b, w: b.x1 - b.x0, h: b.y1 - b.y0 };
  }).sort((a, b) => b.h - a.h);
  const width = Math.max(W, ...items.map(i => i.w + 2));
  /* 4 cm réservés au-dessus de chaque rangée pour le nom des petites pièces */
  let x = 1, y = 4, rh = 0;
  const places = [];
  for (const it of items) {
    if (x + it.w + 1 > width) { x = 1; y += rh + 4; rh = 0; }
    places.push({ piece: it.p, dx: x - it.b.x0, dy: y - it.b.y0, w: it.w, h: it.h, bx: x, by: y });
    x += it.w + 2; rh = Math.max(rh, it.h);
  }
  return { largeur: width, hauteur: y + rh + 1, places };
}
const pathOf = (pts, close = true, dx = 0, dy = 0) => 'M' + pts.map(p => `${round(p[0] + dx, 2)} ${round(p[1] + dy, 2)}`).join('L') + (close ? 'Z' : '');
function seamNumbers(build) {
  const order = [], seen = new Set();
  build.pieces.forEach(p => p.edges.forEach(e => {
    if (e.seam && !seen.has(e.seam) && build.coutures[e.seam]) { seen.add(e.seam); order.push(e.seam); }
  }));
  const map = {}; order.forEach((s, i) => map[s] = i + 1);
  return { order, map };
}
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function svgPatron(build, opts = {}) {
  const pieces = opts.seulement ? build.pieces.filter(p => p.id === opts.seulement) : build.pieces;
  const board = planche(pieces, opts.largeur || 110);
  const nums = seamNumbers(build);
  const parts = [];
  const grid = [];
  for (let x = 0; x <= board.largeur; x += 5) grid.push(`<path d="M${x} 0V${board.hauteur}" class="${x % 10 ? 'g5' : 'g10'}"/>`);
  for (let y = 0; y <= board.hauteur; y += 5) grid.push(`<path d="M0 ${y}H${board.largeur}" class="${y % 10 ? 'g5' : 'g10'}"/>`);
  parts.push(`<g class="grille">${grid.join('')}</g>`);
  board.places.forEach(pl => {
    const p = pl.piece, dx = pl.dx, dy = pl.dy;
    const coul = outline(p), cut = cutline(p);
    const g = [`<path d="${pathOf(cut, true, dx, dy)}" class="coupe${p.tissu === 'doublure' ? ' dbl' : ''}"/>`];
    if (opts.couture !== false) g.push(`<path d="${pathOf(coul, true, dx, dy)}" class="couture"/>`);
    p.pinces.forEach(d => {
      g.push(`<path d="${pathOf([d.a, d.apex, d.b], false, dx, dy)}" class="pince"/>`);
      if (!d.nom.startsWith('pince')) g.push(`<text x="${round(d.apex[0] + dx + .6, 2)}" y="${round(d.apex[1] + dy - .4, 2)}" class="petit">${esc(d.nom)}</text>`);
    });
    p.crans.forEach(c => g.push(`<circle cx="${round(c[0] + dx, 2)}" cy="${round(c[1] + dy, 2)}" r=".35" class="cran"/>`));
    if (p.droitFil) {
      const [a, b] = p.droitFil, x1 = a[0] + dx, y1 = a[1] + dy, x2 = b[0] + dx, y2 = b[1] + dy;
      g.push(`<path d="M${round(x1, 2)} ${round(y1, 2)}L${round(x2, 2)} ${round(y2, 2)}M${round(x1 - .5, 2)} ${round(y1 + 1, 2)}L${round(x1, 2)} ${round(y1, 2)}L${round(x1 + .5, 2)} ${round(y1 + 1, 2)}M${round(x2 - .5, 2)} ${round(y2 - 1, 2)}L${round(x2, 2)} ${round(y2, 2)}L${round(x2 + .5, 2)} ${round(y2 - 1, 2)}" class="fil"/>`);
    }
    p.edges.filter(e => e.fold).forEach(e => {
      const a = e.pts[0], z = e.pts[e.pts.length - 1], top = Math.min(a[1], z[1]), bot = Math.max(a[1], z[1]);
      const m1 = top + (bot - top) * .25, m2 = top + (bot - top) * .75, X = a[0] + dx;
      g.push(`<path d="M${round(X, 2)} ${round(m1 + dy, 2)}H${round(X + 1.6, 2)}V${round(m2 + dy, 2)}H${round(X, 2)}" class="pli"/>`);
      g.push(`<text x="${round(X + 2, 2)}" y="${round((m1 + m2) / 2 + dy, 2)}" class="petit" transform="rotate(90 ${round(X + 2, 2)} ${round((m1 + m2) / 2 + dy, 2)})" text-anchor="middle">pli du tissu</text>`);
    });
    if (opts.numeros !== false) {
      const vus = new Set();
      p.edges.forEach(e => {
        if (!e.seam || !nums.map[e.seam] || vus.has(e.seam) || len(e.pts) < 3) return;
        vus.add(e.seam);
        const mid = along(e.pts, len(e.pts) / 2);
        const c = centroid(coul);
        const dirx = c[0] - mid[0], diry = c[1] - mid[1], l = Math.hypot(dirx, diry) || 1;
        const X = mid[0] + dirx / l * 2 + dx, Y = mid[1] + diry / l * 2 + dy;
        g.push(`<circle cx="${round(X, 2)}" cy="${round(Y, 2)}" r="1.05" class="num"/><text x="${round(X, 2)}" y="${round(Y + .42, 2)}" class="numt" text-anchor="middle">${nums.map[e.seam]}</text>`);
      });
    }
    const c = labelPoint(p, coul);
    const lx = Math.max(c[0] + dx, p.nom.length * .4 + .3);
    g.push(`<text x="${round(lx, 2)}" y="${round(c[1] + dy, 2)}" text-anchor="middle" class="nom">${esc(p.nom)}</text>`);
    g.push(`<text x="${round(lx, 2)}" y="${round(c[1] + dy + 1.8, 2)}" text-anchor="middle" class="petit">${esc(p.coupe)}${p.thermo ? ', entoiler' : ''}</text>`);
    parts.push(`<g>${g.join('')}</g>`);
  });
  return { svg: `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${round(board.largeur)} ${round(board.hauteur)}" class="patron" role="img" aria-label="Patron à l’échelle">${parts.join('')}</svg>`, board, nums };
}
function centroid(pts) {
  const n = pts.length;
  return [pts.reduce((s, p) => s + p[0], 0) / n, pts.reduce((s, p) => s + p[1], 0) / n];
}
function labelPoint(p, coul) {
  const bc = bbox(cutline(p));
  if (bc.x1 - bc.x0 < p.nom.length * .8 + 1 || bc.y1 - bc.y0 < 10) return [(bc.x0 + bc.x1) / 2, bc.y0 - 2.4];
  if (p.droitFil) {
    const b = bbox(coul), c = centroid(coul), demi = p.nom.length * .4 + .8, fx = p.droitFil[0][0];
    if (Math.abs(fx - c[0]) > demi) return [c[0], c[1] - 1];
    const droite = fx + demi, gauche = fx - demi;
    if (gauche - demi > b.x0 + 2) return [gauche, c[1] - 1];
    if (droite + demi * .6 < b.x1) return [droite, c[1] - 1];
    return [c[0], Math.min(p.droitFil[0][1], p.droitFil[1][1]) - 1.5];
  }
  return centroid(coul);
}
function svgPlan(pl, laize) {
  const W = pl.largeur, H = pl.longueur;
  const g = [`<rect x="0" y="0" width="${W}" height="${round(H)}" class="tissu"/>`, `<path d="M0 0V${round(H)}" class="plis"/>`];
  pl.placements.forEach(q => {
    g.push(`<path d="${pathOf(cutline(q.piece), true, q.x, q.y)}" class="coupe-plan"/>`);
    const b = { x: q.bx + q.w / 2, y: q.by + q.h / 2 };
    g.push(`<text x="${round(b.x)}" y="${round(b.y)}" text-anchor="middle" class="plan-nom">${esc(q.piece.nom)}</text>`);
  });
  const margin = 9;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-${margin} -7 ${W + margin + 5} ${round(H + 10)}" class="plan" role="img" aria-label="Plan de coupe">
    <text x="${W / 2}" y="-3" text-anchor="middle" class="plan-t">lisières, ${laize} cm de laize pliée en deux</text>
    <text x="-3" y="${round(H / 2)}" text-anchor="middle" transform="rotate(-90 -3 ${round(H / 2)})" class="plan-t">pli du tissu, ${round(H / 100, 2)} m de long</text>
    ${g.join('')}
  </svg>`;
}

/* Dessin à plat : les vraies pièces, en miroir et assemblées. */
function svgVue(build, vue, fillId, fillDef) {
  const ids = vue === 'dos' ? { corps: 'dos', jupe: 'jupeDos', pant: 'pantDos' } : { corps: 'devant', jupe: 'jupeDevant', pant: 'pantDevant' };
  const P = id => build.pieces.find(p => p.id === id);
  const shapes = [], lines = [];
  const mirror = (pts, dy = 0) => {
    const r = pts.map(p => [p[0], p[1] + dy]), l = rev(pts).map(p => [-p[0], p[1] + dy]);
    return [...r, ...l];
  };
  /* pièce au pli ou couture milieu : un seul contour, pas de trait au centre */
  const contourEntier = (p, dy = 0) => {
    const n = p.edges.length, i = p.edges.findIndex(x => x.fold || x.seam === 'milieu_dos');
    const chaine = [];
    for (let k = 1; k < n; k++) p.edges[(i + k) % n].pts.forEach(q => {
      const l = chaine[chaine.length - 1];
      if (!l || dist(l, q) > 1e-6) chaine.push([q[0], q[1] + dy]);
    });
    return [...chaine, ...rev(chaine).map(q => [-q[0], q[1]])];
  };
  let yBase = 0;
  const corps = P(ids.corps), jp = build.pieces.find(p => p.id.startsWith(ids.jupe) && p.tissu === 'principal'), pant = P(ids.pant), mg = P('manche'), ceinture = P('ceinture');
  const ligne = (a, cls = 'plat-l') => lines.push(`<path d="${pathOf(a, false)}" class="${cls}"/>`);
  if (corps) {
    const out = outline(corps);
    if (mg) {
      /* manche vue à plat : de la pointe d'épaule au bas, la tête reste cachée par le corps */
      const tip = corps.edges[1].pts[1], dessous = corps.edges[3].pts[0];
      const hem = mg.edges[2].pts, demi = dist(hem[0], hem[1]) / 2, L = mg.edges[1].pts[1][1];
      const a = (build.config.manche === 'longue' ? 8 : 20) * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a);
      const pt = (long, lat) => [tip[0] + long * sn + lat * cs, tip[1] + long * cs - lat * sn];
      [1, -1].forEach(k => {
        const m = q => [k * q[0], q[1]];
        shapes.push(`<path d="${pathOf([tip, pt(L, demi), pt(L, -demi), dessous, [dessous[0] - 9, dessous[1]], [tip[0] - 9, tip[1] + 2]].map(m))}"/>`);
        ligne([pt(L - 2, demi), pt(L - 2, -demi)].map(m), 'plat-p');
      });
    }
    shapes.push(`<path d="${pathOf(contourEntier(corps))}"/>`);
    corps.pinces.forEach(d => {
      ligne([lerp(d.a, d.b, .5), d.apex]);
      ligne([[-lerp(d.a, d.b, .5)[0], lerp(d.a, d.b, .5)[1]], [-d.apex[0], d.apex[1]]]);
    });
    if (vue === 'dos' && build.ctx.zipCm && corps.edges[corps.edges.length - 1].seam === 'milieu_dos') {
      const e = corps.edges[corps.edges.length - 1].pts, top = e[1][1];
      ligne([[0, top], [0, top + build.ctx.zipCm]], 'plat-zip');
    }
    if (build.ctx.fente && vue === 'dos') ligne([[0, 2], [0, 14]], 'plat-zip');
    const b = bbox(out);
    yBase = b.y1;
    if (!jp) {
      const last = corps.edges[4].pts;
      const yy = last[0][1] - 2;
      ligne([[-last[0][0], yy], [last[0][0], yy]], 'plat-p');
    }
  }
  if (jp) {
    const out = outline(jp), b0 = bbox(out);
    const y0 = corps ? yBase - b0.y0 : -b0.y0;
    const v = build.ctx.jupe, st = build.config.style;
    let tailleVue = jp.edges[0].pts[jp.edges[0].pts.length - 1][0];
    const dessinReel = v.pansDevant === 1 && v.pansDos === 1 && v.devant === v.dos && (st === 'droite' || st === 'trapeze');
    if (dessinReel) {
      shapes.push(`<path d="${pathOf(contourEntier(jp, y0))}"/>`);
      jp.pinces.forEach(d => {
        const mid = lerp(d.a, d.b, .5);
        ligne([[mid[0], mid[1] + y0], [d.apex[0], d.apex[1] + y0]]);
        ligne([[-mid[0], mid[1] + y0], [-d.apex[0], d.apex[1] + y0]]);
      });
      const hem = jp.edges[2].pts.map(p => [p[0], p[1] + y0 - 2.5]);
      ligne(hem, 'plat-p'); ligne(hem.map(p => [-p[0], p[1]]), 'plat-p');
      if (jp.edges[3].seam === 'milieu_dos') {
        const e = jp.edges[3].pts;
        ligne([[0, e[0][1] + y0], [0, e[1][1] + y0]]);
      }
    } else {
      /* bas à pans ou asymétrique : la face vue devant, l'autre face dépasse derrière si elle est plus longue */
      const y00 = corps ? yBase : 0;
      const top = corps ? corps.edges[4].pts[0][0] : build.demiTaille;
      tailleVue = top;
      const circ = st === 'patineuse' || st === 'cercle';
      const larg = st === 'droite' ? v.demiHanches
        : st === 'trapeze' ? v.demiHanches + v.cote * .14
        : st === 'froncee' ? Math.max(top * 1.5, v.demiHanches * 1.3)
        : top + v.cote * (st === 'cercle' ? 1 : .72);
      const creux = circ ? v.cote * (st === 'cercle' ? .2 : .14) : 0;
      const ourletVu = long => {
        const ys = y00 + v.cote - creux, yc = y00 + long;
        const ctrl = (yc - ys / 4) * 4 / 3;
        return bez([larg, ys], [larg * .55, ctrl], [-larg * .55, ctrl], [-larg, ys], 24);
      };
      const flanc = (bas, k) => st === 'droite' || st === 'trapeze'
        ? [[k * top, y00], [k * v.demiHanches, y00 + v.hautHanche], [k * larg, bas]]
        : [[k * top, y00], [k * larg, bas]];
      const trace = long => {
        const b = ourletVu(long);
        shapes.push(`<path d="${pathOf([...rev(flanc(b[0][1], 1)).reverse(), ...b, ...rev(flanc(b[0][1], -1))])}"/>`);
        return b;
      };
      const vu = vue === 'dos' ? v.dos : v.devant, autre = vue === 'dos' ? v.devant : v.dos;
      if (autre > vu + .5) { const bAutre = trace(autre); ligne(bAutre.map(q => [q[0], q[1] - 2.5]), 'plat-p'); }
      const bas = trace(vu);
      ligne(bas.map(q => [q[0], q[1] - 2.5]), 'plat-p');
      const nb = vue === 'dos' ? v.pansDos : v.pansDevant;
      const seams = [];
      for (let k = 1; k < nb; k++) seams.push(-1 + 2 * k / nb);
      if (vue === 'dos' && jp.edges[3].seam === 'milieu_dos' && nb % 2) seams.push(0);
      seams.forEach(f => ligne([[top * f, y00], bas[Math.round((1 - f) / 2 * (bas.length - 1))]]));
      if (st === 'froncee') for (let i = -5; i <= 5; i++) {
        const q = bas[Math.round((1 - i / 5.6) / 2 * (bas.length - 1))];
        ligne([[top * i / 5.6, y00 + .3], lerp([top * i / 5.6, y00], q, .28 + (Math.abs(i) % 2) * .1)], 'plat-l');
      }
      if (nb === 1) jp.pinces.forEach(d => {
        const mid = lerp(d.a, d.b, .5);
        [1, -1].forEach(k => ligne([[k * mid[0], mid[1] + y00], [k * d.apex[0], d.apex[1] + y00]]));
      });
    }
    if (ceinture && !corps) {
      const w = tailleVue, reel = build.ctx.jupe.pansDevant === 1 && build.ctx.jupe.pansDos === 1 && build.ctx.jupe.devant === build.ctx.jupe.dos && (build.config.style === 'droite' || build.config.style === 'trapeze'), yh = reel ? y0 : 0;
      shapes.push(`<path d="${pathOf([[-w, yh - 4], [w, yh - 4], [w, yh], [-w, yh]])}"/>`);
    }
    if (!corps && build.ctx.elastique) {
      const w = tailleVue;
      for (let i = -6; i <= 6; i++) ligne([[w * i / 6.4, 0], [w * i / 6.4, 3.5]], 'plat-l');
    }
  }
  if (pant) {
    const CF = pant.edges[1].pts[0][0];
    const out = outline(pant);
    const lim = Math.max(...out.filter(p => p[1] < pant.edges[1].pts[pant.edges[1].pts.length - 1][1]).map(p => p[0]).slice(0, 2), CF);
    const crotchX = pant.edges[1].pts[pant.edges[1].pts.length - 1][0];
    const map = (p, s) => [s * (Math.min(p[0] - crotchX, 0) + Math.min(lim, crotchX) * 0 + 0), p[1]];
    const span = crotchX - out.reduce((a, p) => Math.min(a, p[0]), 0);
    const compress = (p, s) => {
      const x = (crotchX - p[0]) / (span || 1) * (span - (crotchX - CF) * .85);
      return [s * Math.max(.4, x), p[1]];
    };
    const yMax = pant.edges[3].pts[0][1];
    [1, -1].forEach(s => {
      shapes.push(`<path d="${pathOf(out.map(p => compress(p, s)))}"/>`);
      const hem = pant.edges[3].pts.map(p => [p[0], p[1] - 2.5]);
      ligne(hem.map(p => compress(p, s)), 'plat-p');
      pant.pinces.forEach(d => ligne([compress(lerp(d.a, d.b, .5), s), compress(d.apex, s)]));
    });
    if (ceinture) {
      const w = (crotchX - pant.edges[0].pts[0][0]) / (span || 1) * (span - (crotchX - CF) * .85);
      shapes.push(`<path d="${pathOf([[-w, -4], [w, -4], [w, .3], [-w, .3]])}"/>`);
    }
  }
  if (build.ctx.boubou) {
    const v = build.ctx.boubou;
    const miroir = pts => [...pts, ...rev(pts).map(q => [-q[0], q[1]]).slice(1)];
    /* vu à plat, porté : l'épaule en haut, le bas vers le bas */
    const devantVu = v.hemF.map(q => [q[0], -q[1]]), dosVu = v.hemB;
    const coteHaut = [[v.W, 0]];
    const silhouette = (hem, encolure) => {
      const moitie = [[0, encolure], ...(encolure > 0 ? bez([0, encolure], [v.nk.nw * .6, encolure], [v.nk.nw, encolure * .6], [v.nk.nw, 0], 10).slice(1) : [[v.nk.nw, 0]]), ...coteHaut, ...rev(hem)];
      const droite = moitie.slice(0, -1);
      const bas = rev(droite).map(q => [-q[0], q[1]]);
      return [...droite, [0, hem[0][1]], ...bas];
    };
    const montre = vue === 'dos' ? dosVu : devantVu, derriere = vue === 'dos' ? devantVu : dosVu;
    if (derriere[0][1] > montre[0][1] + .5) {
      shapes.push(`<path d="${pathOf(silhouette(derriere, 0))}"/>`);
      ligne(miroir(rev(derriere)).map(q => [q[0], q[1] - 2]), 'plat-p');
    }
    shapes.push(`<path d="${pathOf(silhouette(montre, vue === 'dos' ? v.nk.nb : v.nk.nf))}"/>`);
    ligne(miroir(rev(montre)).map(q => [q[0], q[1] - 2]), 'plat-p');
    const yHem = x => { for (let i = 1; i < montre.length; i++) if (montre[i][0] >= x) return montre[i][1]; return montre[montre.length - 1][1]; };
    v.xs.slice(1, -1).forEach(x => [1, -1].forEach(k => ligne([[k * x, 0], [k * x, yHem(x)]])));
    if (v.pair) ligne([[0, vue === 'dos' ? v.nk.nb : v.nk.nf], [0, montre[0][1]]]);
    if (v.epaule) { ligne([[v.nk.nw, 0], [v.W, 0]]); ligne([[-v.nk.nw, 0], [-v.W, 0]]); }
    if (v.cotes) [1, -1].forEach(k => ligne([[k * v.xCote, v.ua], [k * v.xCote, Math.min(yHem(v.xCote), yHem(v.xCote))]], 'plat-p'));
    if (!v.cotes && vue === 'devant') {
      const y = v.yFente, x = v.xFente;
      lines.push(`<path d="${pathOf([[-x, y - 6], [x, y - 6], [x, y + 6], [-x, y + 6]])}" fill="#1E3A8E"/>`);
      lines.push(`<path d="${pathOf([[x * .35, y - 3], [x * .55, y + 22], [x * .3, y + 24], [x * .15, y + 6]])}" fill="#1E3A8E"/>`);
      lines.push(`<path d="${pathOf([[x * .1, y + 4], [x * .05, y + 26], [-x * .2, y + 25], [-x * .05, y + 5]])}" fill="#1E3A8E"/>`);
    }
  }
  const all = shapes.join('');
  const xs = [], ys = [];
  all.replace(/[ML](-?[\d.]+) (-?[\d.]+)/g, (_, x, y) => { xs.push(+x); ys.push(+y); return ''; });
  const x0 = Math.min(...xs) - 3, x1 = Math.max(...xs) + 3, y0 = Math.min(...ys) - 3, y1 = Math.max(...ys) + 3;
  const fill = fillId ? `url(#${fillId})` : 'var(--plat-fond, #D8F2FA)';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${round(x0)} ${round(y0)} ${round(x1 - x0)} ${round(y1 - y0)}" class="plat" role="img" aria-label="Dessin à plat, ${vue}">${fillDef || ''}<g fill="${fill}" stroke="#1E3A8E" stroke-width=".22" stroke-linejoin="round">${all}</g><g fill="none">${lines.join('')}</g></svg>`;
}

/* ---------- PDF à l'échelle : A4, feuilles à assembler ---------- */
const pdfTxt = s => String(s).replace(/[’‘]/g, "'").replace(/[«»]/g, '"').replace(/ | /g, ' ').replace(/œ/g, 'oe').replace(/Œ/g, 'OE').replace(/…/g, '...').replace(/[≈]/g, 'env.').replace(/[–—]/g, '-');
function clipSeg(a, b, r) {
  let [x0, y0] = a, [x1, y1] = b, t0 = 0, t1 = 1;
  const dx = x1 - x0, dy = y1 - y0;
  const check = (p, q) => {
    if (p === 0) return q >= 0;
    const t = q / p;
    if (p < 0) { if (t > t1) return false; if (t > t0) t0 = t; }
    else { if (t < t0) return false; if (t < t1) t1 = t; }
    return true;
  };
  if (check(-dx, x0 - r.x0) && check(dx, r.x1 - x0) && check(-dy, y0 - r.y0) && check(dy, r.y1 - y0)) {
    return [[x0 + t0 * dx, y0 + t0 * dy], [x0 + t1 * dx, y0 + t1 * dy]];
  }
  return null;
}
function feuilles(board) {
  const PW = 19, PH = 27.7, SX = 18, SY = 26.7;
  const cols = Math.max(1, Math.ceil((board.largeur - 1) / SX)), rows = Math.max(1, Math.ceil((board.hauteur - 1) / SY));
  return { PW, PH, SX, SY, cols, rows };
}
function genererPDF(jsPDF, build, meta = {}) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  const fmtH = fmtDuree;
  const blue = [30, 58, 142], ink = [30, 58, 142], soft = [64, 89, 143], line = [191, 229, 241];
  const principal = build.pieces;
  const board = planche(principal, 55);
  const F = feuilles(board), M = 10;
  const nums = seamNumbers(build);
  doc.setFont('times', 'bold'); doc.setFontSize(24); doc.setTextColor(...blue);
  doc.text(pdfTxt(meta.titre || build.famille), M, 20);
  doc.setFont('helvetica', 'normal'); doc.setFontSize(10); doc.setTextColor(...soft);
  doc.text(pdfTxt(`${build.info.nom}${meta.profil ? ' - pour ' + meta.profil : ''} - Assistant couture, Dee Kréations`), M, 26);
  doc.setDrawColor(...ink); doc.setLineWidth(.3);
  doc.rect(150, 10, 50, 50);
  doc.setFontSize(8); doc.setTextColor(...ink);
  doc.text('Carré test : 5 cm x 5 cm', 175, 33, { align: 'center' });
  doc.text('Imprimer à 100 %,', 175, 38, { align: 'center' });
  doc.text('sans "ajuster à la page".', 175, 42, { align: 'center' });
  doc.setFontSize(9);
  let y = 34;
  const row = (a, b) => { doc.setTextColor(...soft); doc.text(pdfTxt(a), M, y); doc.setTextColor(...ink); doc.text(pdfTxt(b), M + 42, y); y += 5; };
  row('Durée estimée', `${fmtH(build.dureeMin)} à ${fmtH(build.dureeMax)}`);
  row('Tissu', `${String(build.metres).replace('.', ',')} m en laize ${build.config.laize || 140} cm`);
  row('Niveau', ['', 'Débutant', 'Intermédiaire', 'Confirmé'][build.info.niveau]);
  row('Feuilles du patron', `${F.cols} colonnes x ${F.rows} lignes (recouvrement 1 cm)`);
  y = Math.max(y, 66);
  const titre = t => { if (y > 275) { doc.addPage(); y = 16; } doc.setFont('times', 'bold'); doc.setFontSize(13); doc.setTextColor(...blue); doc.text(pdfTxt(t), M, y); y += 6; doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...ink); };
  const para = (t, ind = 0) => {
    doc.splitTextToSize(pdfTxt(t), 190 - ind).forEach(l => { if (y > 285) { doc.addPage(); y = 16; } doc.text(l, M + ind, y); y += 4.3; });
  };
  titre('Pièces à couper');
  build.pieces.forEach(p => para(`- ${p.nom} : ${p.coupe}${p.thermo ? ', à entoiler' : ''}${p.tissu === 'doublure' ? ' (dans la doublure)' : ''}`));
  y += 2; para('Les valeurs de couture sont comprises dans le contour plein. Le trait pointillé est la ligne de piqûre.');
  y += 3; titre('Fournitures');
  build.fournitures.forEach(f => para(`- ${f.nom} : ${String(f.qte).replace('.', ',')} ${f.unite}${f.detail ? ' (' + f.detail + ')' : ''}`));
  y += 3; titre('Points et coutures');
  nums.order.forEach((k, i) => {
    const c = build.coutures[k], P = build.points[c.point];
    para(`${i + 1}. ${SEAM_NOMS[k] || k} : ${P.nom}, ${P.reglage}${c.finition ? ' + ' + build.points[c.finition].nom.toLowerCase() : ''}. ${c.note}`);
  });
  y += 3; titre('Étapes');
  build.etapes.forEach((e, i) => para(`${i + 1}. ${e.titre}${e.min ? ' (' + fmtH(e.min) + ')' : ''}${e.detail ? ' - ' + e.detail : ''}`));

  /* feuilles à l'échelle */
  const piecesAbs = board.places.map(pl => ({
    pl,
    cut: cutline(pl.piece).map(p => [p[0] + pl.dx, p[1] + pl.dy]),
    coul: outline(pl.piece).map(p => [p[0] + pl.dx, p[1] + pl.dy]),
  }));
  const lettre = i => String.fromCharCode(65 + i);
  for (let r = 0; r < F.rows; r++) for (let c = 0; c < F.cols; c++) {
    const rect = { x0: c * F.SX, y0: r * F.SY, x1: c * F.SX + F.PW, y1: r * F.SY + F.PH };
    const toP = p => [M + (p[0] - rect.x0) * 10, M + (p[1] - rect.y0) * 10];
    const segs = [];
    const draw = (pts, close, width, col, dash) => {
      const list = close ? [...pts, pts[0]] : pts;
      let any = false;
      for (let i = 1; i < list.length; i++) {
        const s = clipSeg(list[i - 1], list[i], rect);
        if (s) { any = true; segs.push({ a: toP(s[0]), b: toP(s[1]), width, col, dash }); }
      }
      return any;
    };
    let vide = true;
    piecesAbs.forEach(q => {
      const p = q.pl.piece;
      if (draw(q.cut, true, .35, ink)) vide = false;
      draw(q.coul, true, .15, soft, [1.5, 1]);
      p.pinces.forEach(d => draw([d.a, d.apex, d.b].map(v => [v[0] + q.pl.dx, v[1] + q.pl.dy]), false, .2, ink));
      if (p.droitFil) draw(p.droitFil.map(v => [v[0] + q.pl.dx, v[1] + q.pl.dy]), false, .25, blue);
    });
    if (vide) continue;
    doc.addPage();
    segs.forEach(s => {
      doc.setLineWidth(s.width); doc.setDrawColor(...s.col);
      doc.setLineDashPattern(s.dash || [], 0);
      doc.line(s.a[0], s.a[1], s.b[0], s.b[1]);
    });
    doc.setLineDashPattern([], 0);
    doc.setFont('helvetica', 'normal');
    piecesAbs.forEach(q => {
      const p = q.pl.piece, coul = outline(p);
      const lab = labelPoint(p, coul), X = lab[0] + q.pl.dx, Y = lab[1] + q.pl.dy;
      if (X > rect.x0 + 1 && X < rect.x1 - 5 && Y > rect.y0 + 1 && Y < rect.y1 - 1) {
        doc.setFontSize(11); doc.setTextColor(...ink);
        const [px, py] = toP([X, Y]);
        doc.text(pdfTxt(p.nom), px, py, { align: 'center' });
        doc.setFontSize(8); doc.setTextColor(...soft);
        doc.text(pdfTxt(p.coupe + (p.thermo ? ', entoiler' : '')), px, py + 4, { align: 'center' });
      }
      p.crans.forEach(k => {
        const X2 = k[0] + q.pl.dx, Y2 = k[1] + q.pl.dy;
        if (X2 > rect.x0 && X2 < rect.x1 && Y2 > rect.y0 && Y2 < rect.y1) {
          const [cx, cy] = toP([X2, Y2]);
          doc.setFillColor(...ink); doc.circle(cx, cy, 1, 'F');
        }
      });
      const vus = new Set(), ctr = centroid(coul);
      p.edges.forEach(e => {
        if (!e.seam || !nums.map[e.seam] || vus.has(e.seam) || len(e.pts) < 3) return;
        vus.add(e.seam);
        const mid = along(e.pts, len(e.pts) / 2), l = Math.hypot(ctr[0] - mid[0], ctr[1] - mid[1]) || 1;
        const X2 = mid[0] + (ctr[0] - mid[0]) / l * 2 + q.pl.dx, Y2 = mid[1] + (ctr[1] - mid[1]) / l * 2 + q.pl.dy;
        if (X2 > rect.x0 + 1 && X2 < rect.x1 - 1 && Y2 > rect.y0 + 1 && Y2 < rect.y1 - 1) {
          const [cx, cy] = toP([X2, Y2]);
          doc.setFillColor(...blue); doc.circle(cx, cy, 2.6, 'F');
          doc.setFontSize(8); doc.setTextColor(255, 255, 255);
          doc.text(String(nums.map[e.seam]), cx, cy + 1, { align: 'center' });
        }
      });
      p.edges.filter(e => e.fold).forEach(e => {
        const mx = (e.pts[0][0] + e.pts[e.pts.length - 1][0]) / 2 + q.pl.dx, my = (e.pts[0][1] + e.pts[e.pts.length - 1][1]) / 2 + q.pl.dy;
        if (mx >= rect.x0 && mx <= rect.x1 && my >= rect.y0 && my <= rect.y1 - 1) {
          const [px, py] = toP([mx + .5, my]);
          doc.setFontSize(8); doc.setTextColor(...blue);
          doc.text('PLI DU TISSU', px, py, { angle: -90 });
        }
      });
    });
    /* repères d'assemblage, sur la zone de recouvrement */
    doc.setDrawColor(...line); doc.setLineWidth(.15);
    doc.rect(M, M, F.PW * 10, F.PH * 10);
    doc.setFontSize(9); doc.setTextColor(...soft);
    doc.text(`${lettre(c)}${r + 1}`, M + 2, M + 5);
    doc.setFontSize(7);
    doc.text('Superposer de 1 cm avec la feuille voisine', 200 - 2, 287 - 2, { align: 'right' });
  }
  return doc;
}

function fmtDuree(min) {
  if (min < 60) return `${min} min`;
  const h = Math.floor(min / 60), r = min % 60;
  return r ? `${h} h ${String(r).padStart(2, '0')}` : `${h} h`;
}

const api = {
  MESURES, TAILLES, FAMILLES, PANS, repartitionPans, colonnesBoubou, INFO, SEAM_NOMS, NOMS_MATIERE,
  mesuresTaille, verifierMesures, defaultConfig, methodes, construire, plan, planche,
  svgPatron, svgPlan, svgVue, seamNumbers, genererPDF, fmtDuree, outline, cutline, len, bbox, along, feuilles, signedArea, dist, round, pdfTxt,
};
if (typeof module !== 'undefined' && module.exports) module.exports = api;
root.Couture = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
