import { expect, test as base } from '@playwright/test'
import { stubFixtures } from './github-stub.js'

const test = base.extend(stubFixtures)

// A returning visitor still controlled by the pre-redesign service worker must
// land on the new shell without clicking anything, and lose only this site's
// retired caches.
const cubeShell = '<!doctype html><html lang="en"><body><div id="root">Old cube portfolio</div><div id="portfolio-boot-shell"></div><script type="module" src="/DinoWeb/assets/index-legacy-test.js"></script></body></html>'

function fixtureWorker(html) {
  return `
    const precache = 'workbox-precache-v2-' + self.registration.scope;
    const shell = new URL('index.html?__WB_REVISION__=old', self.registration.scope);
    self.addEventListener('install', event => event.waitUntil((async () => {
      const cache = await caches.open(precache);
      await cache.put(shell, new Response(${JSON.stringify(html)}, { headers: { 'Content-Type': 'text/html' } }));
      await self.skipWaiting();
    })()));
    self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
    self.addEventListener('fetch', event => {
      if (event.request.mode === 'navigate') event.respondWith(caches.open(precache).then(cache => cache.match(shell)));
    });
  `
}

async function seedOldSite(page, context, baseURL) {
  const scope = new URL(baseURL)
  const oldWorkerURL = new URL('old-fixture-sw.js', scope).href
  const seedURL = new URL('seed.html', scope).href
  await context.route(seedURL, route => route.fulfill({ contentType: 'text/html', body: '<!doctype html><html><body>Seed</body></html>' }))
  await context.route(oldWorkerURL, route => route.fulfill({ contentType: 'application/javascript', body: fixtureWorker(cubeShell) }))
  await context.route('**/assets/index-legacy-test.js', route => route.fulfill({ status: 404, body: 'Removed legacy module' }))
  await page.goto(seedURL)
  await page.evaluate(async ({ oldWorkerURL, scope }) => {
    for (const name of ['dinoweb-lazy-code', 'dinoweb-static-assets', 'dinoweb-images']) {
      await (await caches.open(name)).put(`/DinoWeb/old-${name}`, new Response('old'))
    }
    await (await caches.open('unrelated-test-cache')).put('/other-app/keep', new Response('keep'))
    await navigator.serviceWorker.register(oldWorkerURL, { scope })
    await navigator.serviceWorker.ready
  }, { oldWorkerURL, scope: scope.href })
  await page.reload()
  await expect(page.locator('#root')).toHaveText('Old cube portfolio')
  return scope
}

const registerNewWorker = (page, scope) => page.evaluate(({ workerURL, scope }) => navigator.serviceWorker.register(workerURL, { scope, updateViaCache: 'none' }), { workerURL: new URL('sw.js', scope).href, scope: scope.href })

test('a visitor on the old cube shell is moved to the redesign automatically', async ({ page, context, baseURL }) => {
  test.setTimeout(60000 * (process.env.CI ? 3 : 1))
  const scope = await seedOldSite(page, context, baseURL)
  let navigations = 0
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++ })

  await registerNewWorker(page, scope)

  await expect(page.locator('html')).toHaveAttribute('data-dinoweb-shell', '2', { timeout: 30000 })
  await expect(page.getByRole('heading', { level: 1 })).toContainText('John Jessienel Arquesola')
  expect(navigations).toBe(1)
  const caches = await page.evaluate(async () => {
    const names = await window.caches.keys()
    return {
      retired: names.filter(name => ['dinoweb-lazy-code', 'dinoweb-static-assets', 'dinoweb-images'].includes(name)),
      unrelated: names.includes('unrelated-test-cache'),
      migration: names.filter(name => name.startsWith('dinoweb-legacy-upgrade-')),
    }
  })
  expect(caches.retired).toEqual([])
  expect(caches.unrelated).toBe(true)
  expect(caches.migration).toEqual([])
})

test('a failed install leaves the old site working, then a retry upgrades it', async ({ page, context, baseURL }) => {
  test.setTimeout(90000 * (process.env.CI ? 3 : 1))
  const scope = await seedOldSite(page, context, baseURL)
  let navigations = 0
  page.on('framenavigated', frame => { if (frame === page.mainFrame()) navigations++ })

  const blocked = '**/assets/vendor-*.js'
  await context.route(blocked, route => route.abort())
  await registerNewWorker(page, scope)
  await expect.poll(() => page.evaluate(async () => {
    const registration = await navigator.serviceWorker.getRegistration()
    return !registration.installing && !registration.waiting && registration.active?.scriptURL.endsWith('old-fixture-sw.js')
  }), { timeout: 30000 }).toBe(true)
  await expect(page.locator('#root')).toHaveText('Old cube portfolio')
  expect(navigations).toBe(0)

  await context.unroute(blocked)
  await registerNewWorker(page, scope)
  await expect(page.locator('html')).toHaveAttribute('data-dinoweb-shell', '2', { timeout: 30000 })
  expect(navigations).toBe(1)
})
