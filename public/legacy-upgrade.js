// Imported only by the service worker. Moves returning visitors off any shell
// that predates the redesign (the WebGL cube site and everything before it).
// Those pages cannot reload themselves into the new build: their own update
// code waits for a prompt that the new worker never triggers.
// A shell counts as current when its <html> carries data-dinoweb-shell="2".
const upgradeScope = new URL(self.registration.scope);
const upgradeCache = `dinoweb-legacy-upgrade-${upgradeScope.href}`;
const upgradeKey = new URL('__legacy_upgrade_state', upgradeScope).href;
const CURRENT_SHELL = /<html\b[^>]*\bdata-dinoweb-shell=["']2["']/;
// Runtime caches created by the pre-redesign worker.
const RETIRED_CACHES = ['dinoweb-lazy-code', 'dinoweb-static-assets', 'dinoweb-images'];

async function removeUpgradeState() {
    if (await caches.has(upgradeCache)) await caches.delete(upgradeCache);
}

async function hasLegacyShell() {
    const names = await caches.keys();
    for (const name of names) {
        if (!name.startsWith('workbox-precache-') || !name.endsWith(upgradeScope.href)) continue;
        const cache = await caches.open(name);
        for (const request of await cache.keys()) {
            const url = new URL(request.url);
            if (url.origin !== upgradeScope.origin ||
                ![upgradeScope.pathname, `${upgradeScope.pathname}index.html`].includes(url.pathname)) continue;
            const response = await cache.match(request);
            if (!response?.ok) continue;
            const html = await response.text();
            if (/<div\b[^>]*\bid=["']root["']/.test(html) && !CURRENT_SHELL.test(html)) return true;
        }
    }
    return false;
}

// Inspect the previous shell before this worker's precache install starts.
const previousShell = self.registration.active ? hasLegacyShell().catch(() => false) : Promise.resolve(false);

self.addEventListener('install', event => {
    event.waitUntil((async () => {
        await removeUpgradeState();
        if (!await previousShell) return;
        const cache = await caches.open(upgradeCache);
        await cache.put(upgradeKey, new Response('legacy'));
        // Activation still waits for every install promise, including Workbox's
        // complete precache. A failed/offline install leaves the old worker up.
        await self.skipWaiting();
    })());
});

self.addEventListener('activate', event => {
    event.waitUntil((async () => {
        // Only this site's retired caches; other applications' caches stay.
        await Promise.all(RETIRED_CACHES.map(name => caches.delete(name)));
        if (!await caches.has(upgradeCache)) return;
        const cache = await caches.open(upgradeCache);
        if (!await cache.match(upgradeKey)) return;
        // Consume the one-time flag before any navigation.
        await removeUpgradeState();
        await self.clients.claim();
        const windows = await self.clients.matchAll({ type: 'window' });
        for (const client of windows) {
            const url = new URL(client.url);
            if (url.origin !== upgradeScope.origin || !url.pathname.startsWith(upgradeScope.pathname)) continue;
            // Do not await a navigation inside activate: its fetch must be free
            // to start after activation finishes. Older pages need no listener.
            void client.navigate(client.url).catch(() => {});
        }
    })());
});
