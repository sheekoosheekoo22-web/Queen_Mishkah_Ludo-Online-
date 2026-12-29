// Queen Mishkah Ludo: مع نت تفتح الأحدث مباشرة، وبدون نت (أو لو النت بطيء) تفتح المحفوظة
const CACHE = "qml-cache-v5";
const CORE = ["manifest.webmanifest", "icon-180.png", "icon-192.png", "icon-512.png", "icon-maskable-512.png"];
const LIBS = ["https://unpkg.com/mqtt@5.10.1/dist/mqtt.min.js", "https://cdn.jsdelivr.net/npm/mqtt@5.10.1/dist/mqtt.min.js"];
const LIB_HOSTS = ["unpkg.com", "cdn.jsdelivr.net", "cdnjs.cloudflare.com"];

// تنزّل الصفحة، ولا تحفظها إلا بعد ما ينحفظ ملف الصور المطابق لها
async function update() {
  const c = await caches.open(CACHE);
  const res = await fetch("index.html", { cache: "no-cache" }); // ما ينزل من جديد إلا لو تغيّر
  if (!res.ok) throw new Error("index");
  const m = (await res.clone().text()).match(/src="(images\.js[^"]*)"/);
  if (m && !(await c.match(m[1]))) {
    const img = await fetch(m[1], { cache: "no-cache" });
    if (!img.ok) throw new Error("images");
    await c.put(m[1], img);
  }
  await c.put("index.html", res.clone());
  if (m) {
    const keep = new URL(m[1], self.registration.scope).href;
    for (const k of await c.keys()) if (k.url.includes("/images.js") && k.url !== keep) await c.delete(k);
  }
  return res;
}

self.addEventListener("install", e => {
  self.skipWaiting();
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    await Promise.all(CORE.map(u => c.add(u).catch(() => {})));
    await Promise.all(LIBS.map(u => fetch(u, { mode: "no-cors" }).then(r => c.put(u, r)).catch(() => {})));
    await update().catch(() => {});
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil(caches.keys()
    .then(keys => Promise.all(keys.filter(k => k.startsWith("qml-") && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

self.addEventListener("message", e => { if (e.data === "SKIP_WAITING") self.skipWaiting(); });

self.addEventListener("fetch", e => {
  const req = e.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const lib = LIB_HOSTS.includes(url.hostname) && /mqtt/i.test(url.pathname);
  if (!lib && url.origin !== location.origin) return;

  const home = new URL("./", self.registration.scope).pathname;
  if (req.mode === "navigate" && (url.pathname === home || url.pathname === home + "index.html")) {
    e.respondWith((async () => {
      const c = await caches.open(CACHE);
      const old = await c.match("index.html");
      const fresh = update();
      e.waitUntil(fresh.catch(() => {}));
      if (!old) return fresh.catch(() => fetch(req));
      // 6 ثواني وبعدها تفتح المحفوظة، والتحميل يكمل بالخلفية
      const wait = new Promise(ok => setTimeout(() => ok(old), 6000));
      return Promise.race([fresh.catch(() => old), wait]);
    })());
    return;
  }

  // باقي الملفات: من المحفوظ أولًا
  e.respondWith((async () => {
    const c = await caches.open(CACHE);
    const hit = await c.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok || res.type === "opaque") c.put(req, res.clone()).catch(() => {});
    return res;
  })());
});
