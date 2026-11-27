// node login.cjs <project> <url> <signed-in-url-regex>
// Opens a window for the user to sign in. Session cookies end with the window, so they are saved for record.cjs.
const fs = require('fs');
const path = require('path');
const { playwright, profileDir, TELEMETRY } = require('./lib.cjs');
const [project, url, signedIn] = process.argv.slice(2);
(async () => {
  const profile = profileDir();
  const ctx = await playwright(project).chromium.launchPersistentContext(profile, { headless: false, viewport: { width: 1440, height: 900 } });
  const p = ctx.pages()[0] || (await ctx.newPage());
  await p.goto(url, { timeout: 180000, waitUntil: 'domcontentloaded' });
  // A loose pattern ("/", the host) matches the page the window opens on, or the sign-in page it redirects to.
  // Then signed in means a new or changed httpOnly cookie, which is how sessions are set; page scripts can't set
  // those. A pattern that doesn't match the opened address is trusted on its own (already signed in, redirected in).
  const pattern = new RegExp(signedIn);
  const loose = pattern.test(new URL(url).href);
  await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
  const jar = async () => (await ctx.cookies()).filter((c) => c.httpOnly).map((c) => `${c.name}=${c.value}`).sort().join(';');
  const before = await jar();
  for (const end = Date.now() + 600000; ; await p.waitForTimeout(1000)) {
    if (Date.now() > end) throw new Error('sign-in timed out');
    if (pattern.test(p.url()) && (!loose || (await jar()) !== before)) break;
  }
  fs.writeFileSync(path.join(profile, 'session.json'), JSON.stringify(await ctx.cookies()), { mode: 0o600 });
  console.log('SIGNED_IN');
  // Whether the signed-in page loads its data in the browser (so demo data can replace it) or has it in the HTML:
  // reload once and count the JSON it fetches.
  // Who-am-I checks run on server-rendered pages too, so they don't count.
  const whoami = /\/(me|session|user|auth|csrf)(\/|\?|$)/i;
  let reads = 0;
  p.on('response', (r) => {
    const type = r.request().resourceType();
    if ((type === 'fetch' || type === 'xhr') && r.request().method() === 'GET' && /json/.test(r.headers()['content-type'] || '') && !TELEMETRY.some((x) => x.test(r.url())) && !whoami.test(new URL(r.url()).pathname)) reads++;
  });
  try {
    await p.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
    await p.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => {});
    console.log(`READS ${reads}`);
  } catch {}
  await ctx.close();
})().catch((e) => { console.error(e.message); process.exit(1); });
