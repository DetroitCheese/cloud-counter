// Run against an unused test counter. This exercises real writes, including reset and global undo.
const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { chromium } = require('playwright');

const { PREVIEW_URL, COUNTER_ACCESS_KEY, VERCEL_AUTOMATION_BYPASS_SECRET } = process.env;
if (!PREVIEW_URL || !COUNTER_ACCESS_KEY) throw new Error('Set PREVIEW_URL and COUNTER_ACCESS_KEY.');
const base = new URL(PREVIEW_URL);
if (base.protocol !== 'https:' && !['localhost', '127.0.0.1'].includes(base.hostname)) {
  throw new Error('A remote preview must use HTTPS.');
}
const api = new URL('/api/counter', base).href;

async function ready(page, count) {
  await page.waitForFunction(n => document.querySelector('#count').textContent.trim() === String(n)
    && !document.querySelector('#increment').disabled, count);
}
async function unlock(page) {
  const field = page.locator('input[type=password]');
  await field.fill(COUNTER_ACCESS_KEY);
  await field.press('Enter');
  await ready(page, 0);
}
async function fresh(page, count) {
  await page.reload();
  await ready(page, count);
}
async function click(page, selector, count) {
  await page.locator(selector).click();
  await ready(page, count);
}
async function digits(page, count) {
  assert.equal(await page.locator('#studio-panel').isVisible(), true);
  assert.deepEqual(await page.locator('#place-digits dd').allTextContents(),
    String(Math.abs(count)).padStart(3, '0').slice(-3).split(''));
  assert.match(await page.locator('#abacus-canvas').getAttribute('aria-label'),
    new RegExp('Decimal abacus for ' + count + '\\.'));
}
async function post(page, command) {
  return page.evaluate(async command => {
    const r = await fetch('/api/counter', { method: 'POST',
      headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) });
    return { status: r.status, data: await r.json() };
  }, command);
}

async function main() {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  try {
    const desktop = await browser.newContext();
    const mobile = await browser.newContext({ viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    for (const ctx of [desktop, mobile]) {
      if (VERCEL_AUTOMATION_BYPASS_SECRET) {
        await ctx.route(base.origin + '/**', route => route.continue({ headers: {
          ...route.request().headers(), 'x-vercel-protection-bypass': VERCEL_AUTOMATION_BYPASS_SECRET
        } }));
      }
    }
    const a = await desktop.newPage(), b = await mobile.newPage();
    await Promise.all([a.goto(base.href), b.goto(new URL('/?view=3d', base).href)]);
    const anonymousRead = await b.evaluate(async () => (await fetch('/api/counter')).status);
    assert.equal(anonymousRead, 401);
    const anonymousWrite = await post(b, { action: 'increment', step: 1, requestId: randomUUID() });
    assert.equal(anonymousWrite.status, 401);
    console.log('PASS unsigned reads and writes rejected');

    await unlock(a);
    assert.equal(await b.locator('input[type=password]').isVisible(), true, 'desktop session leaked to mobile');
    await unlock(b);
    const initial = await a.evaluate(async api => (await fetch(api)).json(), api);
    assert.deepEqual([initial.count, initial.totalOperations, initial.allowNegative], [0, 0, false],
      'Use a fresh, unused test counter.');
    await digits(b, 0);
    console.log('PASS independent desktop and mobile-sized Chromium sessions unlocked; both show zero');

    await a.locator('label.step-option').filter({ hasText: /^5$/ }).click();
    await click(a, '#increment', 5);
    await fresh(b, 5);
    await digits(b, 5);
    console.log('PASS dashboard +5 -> refreshed studio shows 005');
    await click(b, '#decrement', 4);
    await fresh(a, 4);
    console.log('PASS studio -1 -> refreshed dashboard shows 4');
    await click(a, '#reset', 0);
    await fresh(b, 0);
    await click(b, '#undo', 4);
    await fresh(a, 4);
    assert.equal(await a.locator('#total-operations').textContent(), '4');
    console.log('PASS reset from dashboard, undo from studio, shared operation totals');

    await a.locator('label.step-option').filter({ hasText: /^1$/ }).click();
    await Promise.all([a.locator('#increment').click(), b.locator('#increment').click()]);
    await Promise.all([a,b].map(page => page.waitForFunction(() => !document.querySelector('#increment').disabled)));
    await Promise.all([fresh(a,6), fresh(b,6)]);
    const command = { action: 'increment', step: 1, requestId: randomUUID() };
    const first = await post(a, command);
    const retry = await post(b, command);
    assert.equal(first.status, 200);
    assert.equal(retry.status, 200);
    await Promise.all([fresh(a,7), fresh(b,7)]);
    assert.equal(await a.locator('#total-operations').textContent(), '7');
    console.log('PASS simultaneous independent increments 4 -> 6; replayed request increments only once');

    await click(b, '#reset', 0);
    await fresh(a, 0);
    await a.locator('label.negative-control').click();
    await a.waitForFunction(() => document.querySelector('#allow-negative').checked && !document.querySelector('#decrement').disabled);
    await fresh(b, 0);
    assert.equal(await b.locator('#allow-negative').isChecked(), true);
    await click(b, '#decrement', -1);
    await digits(b, -1);
    await fresh(a, -1);
    await click(a, 'label.negative-control', 0);
    await fresh(b, 0);
    await digits(b, 0);
    assert.equal(await b.locator('#decrement').isDisabled(), true);
    assert.equal(await b.locator('#lowest-count').textContent(), '-1');
    assert.equal(await b.locator('#highest-count').textContent(), '7');
    console.log('PASS negatives, zero limit, extrema and abacus; final value 0');
    console.log('Studio renderer:', await b.locator('#webgl-status').isVisible() ? 'WebGL' : 'text fallback');
  } finally {
    await browser.close();
  }
}
main().catch(error => {
  let message = error.message;
  for (const secret of [COUNTER_ACCESS_KEY, VERCEL_AUTOMATION_BYPASS_SECRET]) {
    if (secret) message = message.split(secret).join('[redacted]');
  }
  console.error(message);
  process.exitCode = 1;
});
