/* ============================================================================
   sw.js — SERVICE WORKER për AVEO REMOTE
   ----------------------------------------------------------------------------
   Pse duhet: pa service worker, Chrome në Android e trajton app-in si "shortcut"
   të thjeshtë dhe IKONA në ekranin kryesor nuk rifreskohet kurrë. Me këtë skedar
   Android-i e instalon si WebAPK dhe ikona/emri mund të përditësohen vetë.

   STRATEGJIA: NETWORK-FIRST për gjithçka (shumë e rëndësishme!)
   - Gjithmonë provohet rrjeti i pari → app-i merr GJITHMONË versionin e re
     (index.html, manifest, logo, edhe modeli 3D .glb).
   - Cache-i përdoret VETËM si rezervë kur s'ka internet.
   - Kështu asnjë përditësim nuk "ngec" në cache, siç ndodh me cache-first.
   - Kërkesat për MQTT/Firebase (domain-e të tjera) NUK preken fare.
   ========================================================================= */

const CACHE = "aveo-remote-v1";

/* Skedarët që ruhen që në instalim (bazë e vogël, jo modeli 15 MB) */
const BAZA = ["./", "./index.html", "./manifest.json", "./logo.png"];

self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    /* një nga një: nëse njëri dështon, instalimi nuk bllokohet */
    for (const u of BAZA) { try { await c.add(new Request(u, { cache: "reload" })); } catch (err) {} }
    self.skipWaiting();
  })());
});

self.addEventListener("activate", e => {
  e.waitUntil((async () => {
    const emrat = await caches.keys();
    await Promise.all(emrat.filter(n => n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", e => {
  const r = e.request;

  /* 1) Vetëm GET, vetëm po ajo faqe (GitHub Pages). Të tjerat kalojnë direkt. */
  if (r.method !== "GET") return;
  let url;
  try { url = new URL(r.url); } catch (err) { return; }
  if (url.origin !== self.location.origin) return;   /* MQTT, Firebase, CDN → pa prekje */

  /* 2) NETWORK-FIRST me rezervë cache */
  e.respondWith((async () => {
    try {
      const pergjigjja = await fetch(r, { cache: "no-store" });
      /* 3) Ruaje në cache vetëm përgjigje të mira (jo 404, jo opaque) */
      if (pergjigjja && pergjigjja.ok && pergjigjja.type === "basic") {
        const klon = pergjigjja.clone();
        caches.open(CACHE).then(c => c.put(r, klon)).catch(() => {});
      }
      return pergjigjja;
    } catch (err) {
      /* 4) S'ka internet → shërbe nga cache (edhe për hapjen e faqes) */
      const ruajtur = await caches.match(r, { ignoreSearch: true });
      if (ruajtur) return ruajtur;
      if (r.mode === "navigate") {
        const idx = await caches.match("./index.html", { ignoreSearch: true });
        if (idx) return idx;
      }
      return new Response("Pa lidhje interneti.", {
        status: 503,
        headers: { "Content-Type": "text/plain; charset=utf-8" }
      });
    }
  })());
});
