// Contrôles de cohérence du moteur, sur toutes les tailles et tous les modèles.
const C = require('./engine.js');
const fails = [];
let n = 0;
const check = (ok, msg) => { n++; if (!ok) fails.push(msg); };
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg} : ${a.toFixed(2)} vs ${b.toFixed(2)} (tol ${tol})`);
const edge = (p, seam) => p.edges.filter(e => e.seam === seam);
const elen = (p, seam) => edge(p, seam).reduce((s, e) => s + C.len(e.pts), 0);

for (const t of C.TAILLES) {
  const m = C.mesuresTaille(t);
  check(C.verifierMesures(m).length === 0, `taille ${t} : mesures refusées ${C.verifierMesures(m)}`);
  for (const fam of Object.keys(C.FAMILLES)) {
    const F = C.FAMILLES[fam];
    for (const style of F.styles ? Object.keys(F.styles) : [null])
    for (const enc of F.encolures ? Object.keys(F.encolures) : [null])
    for (const man of F.manches ? Object.keys(F.manches) : [null])
    for (const lg of Object.keys(F.longueurs)) {
      const base = { famille: fam, style, encolure: enc, manche: man, longueur: lg, laize: 150 };
      for (const me of C.methodes(fam, base)) {
        const tag = `T${t} ${fam}/${style}/${enc}/${man}/${lg}/${me}`;
        const b = C.construire({ ...base, methode: me }, m, fam === 'teeshirt' ? { type: 'maille' } : { type: 'tisse' });
        // contours fermés, sans NaN
        for (const p of b.pieces) {
          p.edges.forEach((e, i) => {
            const nx = p.edges[(i + 1) % p.edges.length];
            near(C.dist(e.pts[e.pts.length - 1], nx.pts[0]), 0, 1e-6, `${tag} ${p.id} bord ${i} ouvert`);
          });
          const cut = C.cutline(p);
          check(cut.every(q => isFinite(q[0]) && isFinite(q[1])), `${tag} ${p.id} NaN`);
          const a0 = Math.abs(C.signedArea(C.outline(p))), a1 = Math.abs(C.signedArea(cut));
          check(a1 >= a0 - .01, `${tag} ${p.id} contour de coupe plus petit`);
          check(a0 > 5, `${tag} ${p.id} pièce trop petite`);
        }
        const P = id => b.pieces.find(p => p.id === id);
        const dos = P('dos'), dv = P('devant'), mg = P('manche');
        if (dos && dv) {
          near(elen(dos, 'epaule'), elen(dv, 'epaule'), .05, `${tag} épaules`);
          const pinceD = dv.pinces.find(d => d.nom === 'pince de poitrine');
          const D = pinceD ? C.dist(pinceD.a, pinceD.b) : 0;
          near(elen(dv, 'cote') - D, elen(dos, 'cote'), .1, `${tag} côtés devant/dos`);
          // aisance réelle à la poitrine
          const ang = dv.edges[3].pts[0][0] + dos.edges[3].pts[0][0];
          const aisance = ang * 4 - m.buste;
          check(aisance >= (fam === 'teeshirt' ? -1 : 6), `${tag} aisance buste ${aisance}`);
        }
        if (mg) {
          const ah = C.len(dv.edges[2].pts) + C.len(dos.edges[2].pts), tete = elen(mg, 'tete_manche');
          near(tete - ah, fam === 'teeshirt' ? 0 : 1.5, .4, `${tag} tête de manche/emmanchure`);
          check(C.len(mg.edges[2].pts) >= (fam === 'teeshirt' ? 15 : 22), `${tag} la main doit passer`);
        }
        if (fam === 'robe') {
          const jd = P('jupeDevant'), jb = P('jupeDos');
          if (style === 'droite' || style === 'trapeze') {
            const tDv = dv.edges[4].pts[0][0] - dv.pinces.filter(d => d.nom === 'pince').reduce((s, d) => s + C.dist(d.a, d.b), 0);
            const tDo = dos.edges[4].pts[0][0] - dos.pinces.filter(d => d.nom === 'pince').reduce((s, d) => s + C.dist(d.a, d.b), 0);
            near(jd.tailleCousue, tDv, .6, `${tag} taille devant corsage/jupe`);
            near(jb.tailleCousue, tDo, .6, `${tag} taille dos corsage/jupe`);
          }
          if (style === "patineuse" || style === "cercle") {
            near((C.len(jd.edges[0].pts) + C.len(jb.edges[0].pts)) * 2, m.taille + 4, .3, `${tag} taille patineuse`);
          }
        }
        if (fam === 'jupe') {
          const jd = P('jupeDevant'), jb = P('jupeDos');
          near(C.len(jd.edges[1].pts), C.len(jb.edges[1].pts), .4, `${tag} côtés jupe`);
          if (style === 'droite' || style === 'trapeze') near((jd.tailleCousue + jb.tailleCousue) * 2, m.taille + 1, .8, `${tag} taille jupe`);
          if (me === 'coulisse' || me === 'bande') {
            const tour = (C.len(jd.edges[0].pts) + C.len(jb.edges[0].pts)) * 2;
            check(tour >= m.hanches + 6, `${tag} l'élastique doit passer les hanches (${tour})`);
          }
        }
        if (fam === 'pantalon') {
          const f = P('pantDevant'), d = P('pantDos');
          near(elen(f, 'entrejambe'), elen(d, 'entrejambe'), .05, `${tag} entrejambes`);
          near(elen(f, 'cote_pantalon') + 0, elen(d, 'cote_pantalon'), 1.2, `${tag} côtés pantalon`);
          if (me === 'zip') near(b.ctx.pantalon.tailleCousue, m.taille + 1, 2, `${tag} taille pantalon`);
          else check((C.dist(f.edges[0].pts[0], f.edges[0].pts[1]) + C.dist(d.edges[0].pts[0], d.edges[0].pts[1])) * 2 >= m.hanches + 2, `${tag} élastique passe les hanches`);
          const fo = b.ctx.pantalon.fourche;
          check(fo.f + fo.b > m.montant * 2, `${tag} fourche trop courte ${fo.f + fo.b}`);
        }
        // sorties
        check(b.metres > .2 && b.metres < 14, `${tag} métrage ${b.metres}`);
        check(b.duree >= 60 && b.duree < 1200, `${tag} durée ${b.duree}`);
        const { svg } = C.svgPatron(b);
        check(!/NaN|undefined/.test(svg), `${tag} SVG invalide`);
        for (const v of ['devant', 'dos']) check(!/NaN|undefined|Infinity/.test(C.svgVue(b, v)), `${tag} vue ${v}`);
        check(!/NaN|undefined/.test(C.svgPlan(b.plan, 150)), `${tag} plan`);
        Object.values(b.coutures).forEach(c => { check(b.points[c.point], `${tag} point inconnu ${c.point}`); });
      }
    }
  }
}
const uniq = [...new Set(fails.map(f => f.replace(/^T\d+ /, '').replace(/ : .*/, '')))];
console.log(`${n} contrôles, ${fails.length} échecs, ${uniq.length} distincts`);
console.log(fails.slice(0, 40).join('\n'));
const m = C.mesuresTaille(40);
const show = c => { const b = C.construire(c, m, c.famille === 'teeshirt' ? { type: 'maille' } : { type: 'tisse' }); console.log(c.famille, c.style || '', b.methodeId, b.metres + ' m', C.fmtDuree(b.duree), b.pieces.map(p => p.id).join(','), b.alertes.length ? '| ' + b.alertes[0].slice(0, 70) : ''); };
Object.keys(C.FAMILLES).forEach(f => show(C.defaultConfig(f)));
process.exit(fails.length ? 1 : 0);
