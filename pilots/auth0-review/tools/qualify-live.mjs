import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import { loadConfiguration } from '../config.mjs';

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.AFZ_PLAYWRIGHT_MODULE || '/home/coolyo/AFZ/Tools/REA-Music74/node_modules/playwright-core');
assert.equal(process.env.AFZ_QA_BROWSER_OWNED, 'afz-engineering-auth0-qa', 'Use only the dedicated isolated QA browser');
const privateRoot = join(homedir(), '.config', 'afz-engineering-auth0');
const statePath = join(privateRoot, 'qa-qualification-20261122.json');
const state = JSON.parse(readFileSync(statePath, 'utf8'));
assert.equal(state.runId, 'auth0-qualification-20261122');
assert.ok(!state.cleanup, 'Completed QA state: prepare a new authorized synthetic run before repeating');
assert.ok(state.users.every(u => !Object.hasOwn(state.membershipsBefore, u.subject)), 'QA subjects must not replace pre-existing memberships');
const configuration = loadConfiguration();
assert.equal(configuration.ready, true);
const origin = configuration.baseURL;
const users = Object.fromEntries(state.users.map(u => [u.label, u]));
assert.ok(users.a && users.b);
const evidence = new URL('../evidence/', import.meta.url);
mkdirSync(evidence, { recursive: true });
const report = {
  checkedAtUTC: new Date().toISOString(),
  method: 'Isolated Chromium contexts; actual private HTTPS pilot and actual Auth0 development tenant; synthetic database test accounts only',
  sourceCommit: execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim(),
  ownerSessionUsed: false, checks: [], screenshots: []
};
let browser, contextA, contextB, stage = 'browser';
async function check(name, action) {
  stage = name;
  const detail = await action();
  report.checks.push({ name, status: 'passed', ...(detail || {}) });
  console.log('PASS ' + name);
}
function grantA(enabled) {
  const python = [
    'import json,os,fcntl,uuid,sys',
    'from pathlib import Path',
    'state=json.loads(Path(sys.argv[1]).read_text())',
    "user=next(u for u in state['users'] if u['label']=='a')",
    "root=Path(sys.argv[1]).parent;p=root/'memberships.json'",
    "with os.fdopen(os.open(root/'memberships.lock',os.O_WRONLY|os.O_CREAT,0o600),'w') as lock:",
    ' fcntl.flock(lock,fcntl.LOCK_EX);before=p.read_bytes();data=json.loads(before)',
    " expected={'role':'client','projects':['sample-a']}",
    " assert data.get(user['subject']) is None or data[user['subject']]==expected",
    " if sys.argv[2]=='on':data[user['subject']]=expected",
    " else:data.pop(user['subject'],None)",
    " temp=root/('memberships.qa-'+uuid.uuid4().hex+'.pending')",
    " with os.fdopen(os.open(temp,os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600),'w') as f:json.dump(data,f,indent=2)",
    ' assert p.read_bytes()==before;os.replace(temp,p)'
  ].join('\n');
  execFileSync('python3', ['-c', python, statePath, enabled ? 'on' : 'off'], { stdio: ['ignore','pipe','pipe'] });
}
async function login(context, user) {
  const page = await context.newPage();
  await page.goto(origin + '/login', { waitUntil: 'domcontentloaded' });
  const email = page.locator('input[name="username"], input[type="email"]').first();
  await email.fill(user.email);
  const password = page.locator('input[name="password"], input[type="password"]').first();
  if (!await password.isVisible()) await page.getByRole('button', { name: 'Continue', exact: true }).click();
  await password.fill(user.password);
  await Promise.all([
    page.waitForURL(url => url.origin === origin && url.pathname === '/projects', { timeout: 30000 }),
    page.getByRole('button', { name: 'Continue', exact: true }).click()
  ]);
  await page.locator('h1').filter({ hasText: 'Assigned projects' }).waitFor();
  return page;
}
async function layout(page) {
  const size = await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth }));
  assert.ok(size.document <= size.viewport + 1, 'Horizontal overflow');
  const boxes = await page.locator('article').evaluateAll(nodes => nodes.map(n => { const r = n.getBoundingClientRect(); return { left: r.left, right: r.right }; }));
  assert.ok(boxes.every(r => r.left >= -1 && r.right <= size.viewport + 1), 'Review card is clipped');
  return size;
}
try {
  browser = await chromium.connectOverCDP('http://127.0.0.1:19271');
  report.browser = browser.version();
  contextA = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  contextB = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  contextA.setDefaultTimeout(12000); contextB.setDefaultTimeout(12000);
  let pageA, pageB;
  await check('real-account-a-login-and-callback', async () => { pageA = await login(contextA, users.a); });
  await check('real-account-b-login-and-callback', async () => { pageB = await login(contextB, users.b); });
  await check('two-real-account-project-isolation', async () => {
    for (const [context, own, other] of [[contextA,'sample-a','sample-b'],[contextB,'sample-b','sample-a']]) {
      const list = await context.request.get(origin + '/api/projects'); assert.equal(list.status(),200);
      assert.deepEqual((await list.json()).projects.map(p => p.id),[own]);
      assert.equal((await context.request.get(origin + '/api/projects/' + other)).status(),404);
      assert.equal((await context.request.get(origin + '/projects/' + other)).status(),404);
    }
  });
  await check('mobile-sample-a-review-details', async () => {
    const response = await pageA.goto(origin + '/projects/sample-a'); assert.equal(response.status(),200);
    assert.equal(await pageA.locator('h1').textContent(),'Maple House');
    assert.deepEqual(await pageA.locator('article h2').allTextContents(),['Ground-floor supply and return','Basement duct routing']);
    assert.match(await pageA.locator('main').textContent(),/HOLD FINAL ISSUE/);
    const sizes = await layout(pageA);
    const name = 'auth0-sample-a-mobile-20261122.png';
    await pageA.screenshot({ path: new URL(name,evidence).pathname, fullPage: true }); report.screenshots.push(name);
    return sizes;
  });
  await check('landscape-and-desktop-review-layout', async () => {
    await pageA.setViewportSize({width:844,height:390}); const landscape = await layout(pageA);
    await pageA.setViewportSize({width:1280,height:900}); const desktop = await layout(pageA);
    const name = 'auth0-sample-a-desktop-20261122.png';
    await pageA.screenshot({path:new URL(name,evidence).pathname,fullPage:true}); report.screenshots.push(name);
    return {landscape,desktop};
  });
  await check('sample-b-review-details', async () => {
    const response = await pageB.goto(origin + '/projects/sample-b'); assert.equal(response.status(),200);
    assert.equal(await pageB.locator('h1').textContent(),'Cedar House');
    assert.deepEqual(await pageB.locator('article h2').allTextContents(),['Equipment review']);
  });
  await check('live-session-cookie-security', async () => {
    for (const context of [contextA,contextB]) {
      const cookies=(await context.cookies(origin)).filter(c=>c.name.startsWith('afz_engineering_session'));
      assert.ok(cookies.length); assert.ok(cookies.every(c=>c.secure && c.httpOnly && c.sameSite==='Lax'));
    }
  });
  await check('live-revocation-preserves-other-account', async () => {
    try {
      grantA(false);
      assert.equal((await contextA.request.get(origin+'/api/projects/sample-a')).status(),403);
      assert.equal((await contextB.request.get(origin+'/api/projects/sample-b')).status(),200);
    } finally { grantA(true); }
    assert.equal((await contextA.request.get(origin+'/api/projects/sample-a')).status(),200);
  });
  await check('real-account-a-logout', async () => {
    await pageA.goto(origin+'/projects');
    await Promise.all([
      pageA.waitForURL(url=>url.origin===origin && url.pathname==='/',{timeout:30000}),
      pageA.getByRole('link',{name:'Sign out',exact:true}).click()
    ]);
    assert.equal((await contextA.request.get(origin+'/api/projects')).status(),401);
  });
  await check('real-account-b-logout', async () => {
    await pageB.goto(origin+'/projects');
    await Promise.all([
      pageB.waitForURL(url=>url.origin===origin && url.pathname==='/',{timeout:30000}),
      pageB.getByRole('link',{name:'Sign out',exact:true}).click()
    ]);
    assert.equal((await contextB.request.get(origin+'/api/projects')).status(),401);
  });
  await check('anonymous-api-stays-locked', async () => {
    const context = await browser.newContext();
    try {
      for (const path of ['/api/projects','/api/projects/sample-a','/api/projects/sample-b']) {
        const r=await context.request.get(origin+path,{headers:{'X-User-Sub':users.a.subject}});
        assert.equal(r.status(),401);
      }
    } finally { await context.close(); }
  });
  report.success = true;
} catch (error) {
  report.success = false;
  report.failedStage = stage;
  report.errorType = error.name;
  console.log('FAIL ' + stage + ' (' + error.name + ')');
  process.exitCode = 1;
} finally {
  if (contextA) await contextA.close();
  if (contextB) await contextB.close();
  if (browser) await browser.close(); // Dedicated task-owned browser only.
  report.completedAtUTC = new Date().toISOString();
  writeFileSync(new URL('live-browser-qualification-20261122.json',evidence),JSON.stringify(report,null,2)+'\n');
  console.log(JSON.stringify({success:report.success,passed:report.checks.length,failedStage:report.failedStage||null}));
}
