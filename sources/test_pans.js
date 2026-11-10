// Contrôles des pans et des bas asymétriques.
const C = require('./engine.js');
const fails = [];
let n = 0;
const check = (ok, msg) => { n++; if (!ok) fails.push(msg); };
const near = (a, b, tol, msg) => check(Math.abs(a - b) <= tol, `${msg} : ${a.toFixed(2)} vs ${b.toFixed(2)} (tol ${tol})`);
const LG = (m, k) => ({ mini: m.tailleGenou - 14, genou: m.tailleGenou, midi: m.tailleGenou + (m.tailleSol - m.tailleGenou) * .55, maxi: m.tailleSol - 3 })[k];
const paires = [['genou', 'genou'], ['mini', 'maxi'], ['genou', 'midi'], ['maxi', 'mini']];

for (const t of [34, 40, 46, 54]) {
  const m = C.mesuresTaille(t);
  for (const fam of ['jupe', 'robe']) {
    const F = C.FAMILLES[fam];
    for (const style of Object.keys(F.styles)) for (const pans of C.PANS) for (const [lf, lb] of paires) {
      const base = { famille: fam, style, encolure: 'ronde', manche: 'sans', longueur: lf, longueurDos: lb, pans, laize: 150 };
      for (const me of C.methodes(fam, base)) {
        const tag = `T${t} ${fam}/${style}/${pans}p/${lf}-${lb}/${me}`;
        const b = C.construire({ ...base, methode: me }, m, { type: 'tisse', poids: 'moyen' });
        const P = b.pieces.filter(p => p.tissu === 'principal');
        const dev = P.filter(p => p.id.startsWith('jupeDevant')), dos = P.filter(p => p.id.startsWith('jupeDos'));
        const R = C.repartitionPans(pans);
        // le nombre de pans demandé est bien le nombre coupé
        const compte = (l, nf) => l.reduce((s, p, i) => s + (i === 0 && nf % 2 === 1 ? 1 : 2), 0);
        check(compte(dev, R.devant) + compte(dos, R.dos) === pans, `${tag} nombre de pans`);
        // contours fermés et coupables
        for (const p of b.pieces) {
          p.edges.forEach((e, i) => {
            const nx = p.edges[(i + 1) % p.edges.length];
            near(C.dist(e.pts[e.pts.length - 1], nx.pts[0]), 0, 1e-6, `${tag} ${p.id} bord ${i} ouvert`);
            if (e.seam) check(b.coutures[e.seam] && C.SEAM_NOMS[e.seam], `${tag} ${p.id} couture sans fiche ${e.seam}`);
          });
          const cut = C.cutline(p);
          check(cut.every(q => isFinite(q[0]) && isFinite(q[1])), `${tag} ${p.id} NaN`);
          check(Math.abs(C.signedArea(cut)) >= Math.abs(C.signedArea(C.outline(p))) - .01, `${tag} ${p.id} coupe plus petite`);
        }
        // chaque couture : les deux bords ont la même longueur
        const raccords = l => { for (let i = 0; i + 1 < l.length; i++) near(C.len(l[i].edges[1].pts), C.len(l[i + 1].edges[3].pts), .05, `${tag} raccord ${l[i].id}/${l[i + 1].id}`); };
        raccords(dev); raccords(dos);
        near(C.len(dev[dev.length - 1].edges[1].pts), C.len(dos[dos.length - 1].edges[1].pts), .4, `${tag} coutures de côté`);
        // les longueurs choisies sont respectées au milieu devant et au milieu dos
        near(C.len(dev[0].edges[3].pts), LG(m, lf), .05, `${tag} longueur milieu devant`);
        near(C.len(dos[0].edges[3].pts), LG(m, lb), 1.1, `${tag} longueur milieu dos`);
        // taille
        const somme = l => l.reduce((s, p) => s + p.tailleCousue, 0);
        const taille = (somme(dev) + somme(dos)) * 2;
        const cib = fam === 'robe' ? m.taille + 4 : m.taille + 1;
        const coul = me === 'coulisse' || me === 'bande';
        if (style === 'droite' || style === 'trapeze') near(taille, cib, 1.5, `${tag} taille`);
        else if (style !== 'froncee' && !coul) near(taille, cib, .3, `${tag} taille`);
        if (coul) check(taille >= m.hanches + 6, `${tag} l'élastique doit passer les hanches ${taille}`);
        if (style === 'froncee') check(taille >= m.hanches + 12 - .01, `${tag} fronces ${taille}`);
        // hanches : le vêtement doit passer
        if (style === 'droite' || style === 'trapeze') {
          const demi = p => { const e = p.edges[1].pts.find(q => Math.abs(q[1] - m.hautHanche) < 1e-6); return e ? e[0] : (p.edges[1].pts.reduce((a, q) => Math.abs(q[1] - m.hautHanche) < Math.abs(a[1] - m.hautHanche) ? q : a))[0]; };
          const larg = l => l.reduce((s, p, i) => s + demi(p) * (i === 0 && p.edges[3].pts[0][0] === 0 ? 1 : 2), 0);
          check((larg(dev) + larg(dos)) * 2 >= m.hanches + 4.5, `${tag} hanches ${(larg(dev) + larg(dos)) * 2}`);
        }
        // sorties
        check(b.metres > .2 && b.metres < 14, `${tag} métrage ${b.metres}`);
        check(b.duree >= 60 && b.duree < 1200, `${tag} durée ${b.duree}`);
        const { svg } = C.svgPatron(b);
        check(!/NaN|undefined/.test(svg), `${tag} SVG`);
        for (const v of ['devant', 'dos']) check(!/NaN|undefined|Infinity/.test(C.svgVue(b, v)), `${tag} vue ${v}`);
        check(!/NaN|undefined/.test(C.svgPlan(b.plan, 150)), `${tag} plan`);
        // un bas asymétrique doit se voir sur le dessin de face
        if (lf !== lb) check(C.svgVue(b, 'devant') !== C.svgVue(b, 'dos'), `${tag} vues identiques`);
      }
    }
  }
}
const uniq = [...new Set(fails.map(f => f.replace(/^T\d+ /, '').replace(/ : .*/, '')))];
console.log(`${n} contrôles, ${fails.length} échecs, ${uniq.length} distincts`);
console.log(fails.slice(0, 30).join('\n'));
process.exit(fails.length ? 1 : 0);
