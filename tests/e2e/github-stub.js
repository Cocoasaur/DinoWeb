// The contributions section (src/sections/Contributions.tsx) fetches JL's
// GitHub calendar from outside services in the browser. Tests never reach
// them: the first source answers with a fixed calendar, made up here, and the
// two proxies (only tried if it fails) are cut off. So a run never depends on
// a third party being up, and never logs a failed request.

export const STUB_HOSTS = /^https:\/\/(github-contributions-api\.jogruber\.de|api\.allorigins\.win|cors\.eu\.org)\//

const pad = n => String(n).padStart(2, '0')

/** A made-up year: a count for every day, busiest on the 18th of October. */
export function stubYear(year) {
  const contributions = []
  for (let day = new Date(Date.UTC(year, 0, 1)); day.getUTCFullYear() === year; day.setUTCDate(day.getUTCDate() + 1)) {
    const date = `${year}-${pad(day.getUTCMonth() + 1)}-${pad(day.getUTCDate())}`
    const count = date.endsWith('-10-18') ? 40 : (day.getUTCDate() * 7 + day.getUTCMonth() * 3) % 9
    contributions.push({ date, count, level: count === 0 ? 0 : Math.min(4, Math.ceil(count / 2)) })
  }
  return { total: { [year]: contributions.reduce((sum, day) => sum + day.count, 0) }, contributions }
}

/** Answers the calendar's requests on `target` (a page or a context). */
export async function stubGitHub(target, { fail = false } = {}) {
  await target.route(STUB_HOSTS, route => {
    const url = new URL(route.request().url())
    if (fail || url.hostname !== 'github-contributions-api.jogruber.de') return route.abort()
    const year = Number(url.searchParams.get('y')) || new Date().getFullYear()
    return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(stubYear(year)) })
  })
}

/**
 * Every context a test opens, the default one and any it makes itself
 * (browser.newContext, for a phone), answered by the stub.
 */
export const stubFixtures = {
  context: async ({ context }, provide) => {
    await stubGitHub(context)
    await provide(context)
  },
  browser: [async ({ browser }, provide) => {
    const newContext = browser.newContext.bind(browser)
    browser.newContext = async (...args) => {
      const context = await newContext(...args)
      await stubGitHub(context)
      return context
    }
    await provide(browser)
  }, { scope: 'worker' }],
}
