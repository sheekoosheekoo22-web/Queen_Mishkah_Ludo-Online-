const CACHE = "qml-cache-v5";
const CORE = ["./", "index.html", "manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];
const LIBS = ["https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js", "https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js"];
const LIB_HOSTS = ["unpkg.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    for (const u of CORE) { for (let i = 0; i < 3; i++) { try { await c.add(new Request(u, { cache: "reload" })); break; } catch (e) { await new Promise(r => setTimeout(r, 1500)); } } }
    // مكتبة الأونلاين: نحفظها مرة وحدة عشان تشتغل حتى لو الـCDN بطيء
    await Promise.all(LIBS.map(u => fetch(u, { mode: "no-cors" }).then(r => c.put(u, r)).catch(() => {})));
  })());
  self.skipWaiting();
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys().then(keys => Promise.all(keys.filter(k => k !== CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

async function refreshIndex() {
  const res = await fetch("index.html", { cache: "reload" });
  if (res && res.ok) {
    const c = await caches.open(CACHE);
    await c.put("index.html", res.clone());
    await c.put("./", res.clone());
  }
}

self.addEventListener("message", e => {
  if (e.data === "SKIP_WAITING") self.skipWaiting();
  if (e.data === "REFRESH") {
    e.waitUntil(refreshIndex().catch(() => {}).then(() =>
      self.clients.matchAll().then(cs => cs.forEach(c => c.postMessage("REFRESHED")))));
  }
});

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);

  // مكتبة mqtt: من الكاش أولاً
  if (LIB_HOSTS.includes(url.hostname) && /mqtt/i.test(url.pathname)) {
    e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
      const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)).catch(() => {});
      return res;
    })));
    return;
  }
  if (url.origin !== location.origin) return;

  // الصفحة: فوراً من الكاش (يشتغل بدون نت)، ونحدّث الكاش في الخلفية
  if (req.mode === "navigate") {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const hit = (await c.match("index.html")) || (await c.match("./"));
      const upd = fetch(req.url, { cache: "no-cache" }).then(res => { if (res && res.ok) c.put("index.html", res.clone()); return res; }).catch(() => null);
      if (hit) { e.waitUntil(upd); return hit; }
      return (await upd) || new Response("offline", { status: 503 });
    })());
    return;
  }

  // باقي الملفات: الكاش أولاً
  e.respondWith(caches.match(req).then(hit => hit || fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  })));
});
