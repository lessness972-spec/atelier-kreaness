// Contrôles de la coupe boubou et cape.
const C = require('./engine.js');
const fails = []; let n = 0;
const check = (ok, msg) => { n++; if (!ok) fails.push(msg); };
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg} : ${a.toFixed(2)} vs ${b.toFixed(2)} (tol ${tol})`);
const F = C.FAMILLES.boubou;
const LG = (m, k) => ({ mini: m.tailleGenou - 14, genou: m.tailleGenou, midi: m.tailleGenou + (m.tailleSol - m.tailleGenou) * .55, maxi: m.tailleSol - 3 })[k];
for (const t of C.TAILLES) {
  const m = C.mesuresTaille(t);
  for (const enc of Object.keys(F.encolures)) for (const man of Object.keys(F.manches))
  for (const [lf, lb] of [['genou', 'maxi'], ['mini', 'maxi'], ['midi', 'midi'], ['maxi', 'genou']])
  for (const me of C.methodes('boubou', {})) {
    const ref = C.construire({ famille: 'boubou', encolure: enc, manche: man, longueur: lf, longueurDos: lb, pans: 1, laize: 150, methode: me }, m, { type: 'tisse', poids: 'moyen' });
    const aireP = l => l.reduce((s, p) => s + Math.abs(C.signedArea(C.outline(p))), 0);
    const pp = b => b.pieces.filter(p => p.id.startsWith('boubou'));
    const aire1 = aireP(pp(ref));
    for (const pans of F.listePans) {
      const tag = `T${t} ${enc}/${man}/${lf}-${lb}/${me}/${pans}p`;
      const b = C.construire({ famille: 'boubou', encolure: enc, manche: man, longueur: lf, longueurDos: lb, pans, laize: 150, methode: me }, m, { type: 'tisse', poids: 'moyen', motif: 'motif' });
      const P = pp(b);
      const compte = P.reduce((s, p) => s + (p.coupe === '2 fois' ? 2 : 1), 0);
      check(compte === pans, `${tag} ${compte} pans coupés`);
      near(aireP(P), aire1, aire1 * .004, `${tag} la surface doit rester celle du grand pan`);
      for (const p of b.pieces) {
        p.edges.forEach((e, i) => {
          const nx = p.edges[(i + 1) % p.edges.length];
          near(C.dist(e.pts[e.pts.length - 1], nx.pts[0]), 0, 1e-6, `${tag} ${p.id} bord ${i} ouvert`);
          if (e.seam) check(b.coutures[e.seam] && C.SEAM_NOMS[e.seam], `${tag} couture sans fiche ${e.seam}`);
        });
        const cut = C.cutline(p);
        check(cut.every(q => isFinite(q[0]) && isFinite(q[1])), `${tag} ${p.id} NaN`);
        check(Math.abs(C.signedArea(cut)) >= Math.abs(C.signedArea(C.outline(p))) - .01, `${tag} ${p.id} coupe plus petite`);
      }
      const v = b.ctx.boubou;
      const lon = (p, f) => p.edges.filter(f).reduce((s, e) => s + C.len(e.pts), 0);
      // chaque couture verticale : même longueur des deux côtés
      for (const partie of [...new Set(P.map(p => p.partie))]) {
        const cols = P.filter(p => p.partie === partie).sort((a, c) => a.x0 - c.x0);
        for (let i = 0; i + 1 < cols.length; i++) {
          const x = cols[i].x1;
          near(lon(cols[i], e => e.seam === 'pan' && e.pts.every(q => Math.abs(q[0] - x) < 1e-6)), lon(cols[i + 1], e => e.seam === 'pan' && e.pts.every(q => Math.abs(q[0] - x) < 1e-6)), .01, `${tag} raccord ${partie} ${i}`);
        }
      }
      // couture d'épaule : devant et dos égaux
      if (pans % 2 === 0) near(P.filter(p => p.partie === 'devant').reduce((s, p) => s + lon(p, e => e.seam === 'epaule'), 0), P.filter(p => p.partie === 'dos').reduce((s, p) => s + lon(p, e => e.seam === 'epaule'), 0), .01, `${tag} épaules`);
      // le corps et la tête doivent passer, et les longueurs choisies sont respectées
      near(v.F, m.longDevant + LG(m, lf), .01, `${tag} longueur devant`);
      near(v.B, m.longDos + LG(m, lb), .01, `${tag} longueur dos`);
      check(v.W >= m.hanches / 4 + 8 - .01, `${tag} largeur`);
      check(2 * C.len(v.nk.trace(v.nk.nw, v.nk.nf, v.nk.nb)) >= m.tete + 2 - .01, `${tag} tête`);
      check(v.xs[1] >= v.nk.nw + 1, `${tag} encolure hors du pan central`);
      check(v.xs.every((x, i) => i === 0 || x > v.xs[i - 1] + 3), `${tag} colonnes ${v.xs}`);
      // la méthode est bien appliquée
      const reperes = P.flatMap(p => p.pinces.map(d => d.nom));
      const motPans = v.xs.slice(1, -1).some(x => Math.abs(x - v.xFente) < .6);
      if (me === 'cotes') check(!reperes.includes('fente') && !b.pieces.some(p => p.id === 'ceintureNouee'), `${tag} fente en trop`);
      else {
        check(motPans || reperes.filter(x => x === 'fente').length === 1, `${tag} fente ${reperes}`);
        check(b.pieces.some(p => p.id === 'ceintureNouee') && b.fournitures.some(f => f.id === 'tissuCeinture'), `${tag} ceinture`);
      }
      check(!b.etapes.some(e => /pince/i.test(e.titre) && !/reporter/i.test(e.titre)), `${tag} étape de pinces en trop`);
      // sorties
      check(b.metres > .5 && b.metres < 16, `${tag} métrage ${b.metres}`);
      check(b.duree >= 60 && b.duree < 1200, `${tag} durée ${b.duree}`);
      check(!/NaN|undefined/.test(C.svgPatron(b).svg), `${tag} SVG`);
      for (const w of ['devant', 'dos']) check(!/NaN|undefined|Infinity/.test(C.svgVue(b, w)), `${tag} vue ${w}`);
      check(!/NaN|undefined/.test(C.svgPlan(b.plan, 150)), `${tag} plan`);
    }
  }
}
const uniq = [...new Set(fails.map(f => f.replace(/^T\d+ /, '').replace(/ : .*/, '')))];
console.log(`${n} contrôles, ${fails.length} échecs, ${uniq.length} distincts`);
console.log(fails.slice(0, 25).join('\n'));
process.exit(fails.length ? 1 : 0);
