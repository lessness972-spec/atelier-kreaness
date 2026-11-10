"""Fabrique l'application installable dans site/ à partir de sources/ (index.html, engine.js)."""
import hashlib, json, pathlib, shutil

ICI = pathlib.Path(__file__).parent
SRC, SITE = ICI / 'sources', ICI / 'site'
SITE.mkdir(exist_ok=True)

page = (SRC / 'index.html').read_text(encoding='utf-8')
cdn = '<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>'
assert cdn in page
page = page.replace(cdn, '<script src="jspdf.umd.min.js"></script>')

tete = """<!doctype html><html lang="fr"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="theme-color" content="#49CFE9">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Kreaness">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icone-192.png">
<link rel="icon" href="icone-192.png">
</head><body>"""
fin = """<script>if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));</script></body></html>"""
(SITE / 'index.html').write_text(tete + page + fin, encoding='utf-8')
shutil.copy(SRC / 'engine.js', SITE / 'engine.js')
shutil.copy(SRC / 'jspdf.umd.min.js', SITE / 'jspdf.umd.min.js')
for n in ('icone-192.png', 'icone-512.png'):
    shutil.copy(SRC / n, SITE / n)

(SITE / 'manifest.webmanifest').write_text(json.dumps({
    'name': 'Atelier KréaNess', 'short_name': 'Kreaness', 'lang': 'fr', 'start_url': './', 'scope': './',
    'display': 'standalone', 'background_color': '#F2FAFD', 'theme_color': '#49CFE9',
    'icons': [
        {'src': 'icone-192.png', 'sizes': '192x192', 'type': 'image/png', 'purpose': 'any maskable'},
        {'src': 'icone-512.png', 'sizes': '512x512', 'type': 'image/png', 'purpose': 'any maskable'},
    ],
}, ensure_ascii=False, indent=1), encoding='utf-8')

fichiers = ['./', 'index.html', 'engine.js', 'jspdf.umd.min.js', 'manifest.webmanifest', 'icone-192.png', 'icone-512.png']
empreinte = hashlib.sha256(b''.join((SITE / f).read_bytes() for f in fichiers[1:])).hexdigest()[:10]
(SITE / 'sw.js').write_text("""// Le réseau d'abord pour recevoir les mises à jour, la copie enregistrée quand il n'y a pas de réseau.
const CACHE = 'couture-%s', FICHIERS = %s;
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('couture-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== 'GET') return;
  if (u.origin === location.origin) {
    e.respondWith(fetch(r).then(rep => {
      if (rep.ok) { const copie = rep.clone(); caches.open(CACHE).then(c => c.put(r, copie)); }
      return rep;
    }).catch(() => caches.match(r).then(m => m || (r.mode === 'navigate' ? caches.match('index.html') : Response.error()))));
  } else if (/fonts\\.(googleapis|gstatic)\\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(r).then(m => m || fetch(r).then(rep => { const copie = rep.clone(); caches.open(CACHE).then(c => c.put(r, copie)); return rep; })));
  }
});
""" % (empreinte, json.dumps(fichiers)), encoding='utf-8')
print('Site prêt :', SITE, 'version', empreinte)
