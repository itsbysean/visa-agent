const { test, expect } = require('@playwright/test');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const root = path.resolve(__dirname, '../..');
const evidence = path.join(root, 'evidence');
const base = process.env.VISA_SITE_BASE_URL;
const home = base ? new URL('./', base.endsWith('/') ? base : base+'/').href : pathToFileURL(path.join(root, 'dist/index.html')).href;
const demo = base ? new URL('demos/nz-study/index.html', home).href : pathToFileURL(path.join(root, 'dist/demos/nz-study/index.html')).href;
fs.mkdirSync(evidence, {recursive: true});

for (const [name, viewport] of [['desktop', {width:1440, height:1000}], ['mobile', {width:390, height:844}]]) {
  test(`homepage ${name}: English prompts, install command, demo and screenshot`, async ({page}) => {
    await page.setViewportSize(viewport);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(home);
    await expect(page.locator('.hero h1')).toContainText('Your next chapter');
    await expect(page.locator('#prompt-text')).toContainText('Vietnamese');
    await page.getByRole('tab', {name:'Work',exact:true}).click();
    await expect(page.locator('#prompt-text')).toContainText('job offer');
    await page.getByRole('tab', {name:'Work',exact:true}).press('ArrowRight');
    await expect(page.locator('#tab-visit')).toBeFocused();
    await expect(page.locator('#prompt-text')).toContainText('transit');
    await page.locator('#repository').fill('example/visa-agent');
    await expect(page.locator('#install-command')).toHaveText('npx skills add example/visa-agent --skill visa-agent');
    await page.locator('#repository').fill('bad; echo unsafe');
    await expect(page.locator('#repository')).toHaveAttribute('aria-invalid','true');
    await expect(page.locator('#install-command')).toHaveText('npx skills add . --skill visa-agent');
    await page.locator('#repository').fill('');
    // Exercise clipboard success and failure independently of host permissions.
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText: async text => {window.__copied = text;}}}));
    await page.locator('#copy-prompt').click();
    await expect(page.locator('#prompt-feedback')).toHaveText('Copied.');
    expect(await page.evaluate(() => window.__copied)).toContain('transit');
    await page.evaluate(() => Object.defineProperty(navigator, 'clipboard', {configurable:true, value:{writeText: async () => {throw Error('denied');}}}));
    await page.locator('#copy-prompt').click();
    await expect(page.locator('#prompt-feedback')).toContainText('Ctrl+C');
    await expect(page.locator('html')).toHaveAttribute('lang','en');
    await expect(page.locator('#prompt-text')).toContainText('transit');
    for (const [language, heading] of [['ko','다음 여정'],['ja','次の一歩'],['zh-CN','开启下一段旅程'],['en','Your next chapter']]) {
      await page.locator('#language').selectOption(language);
      await expect(page.locator('html')).toHaveAttribute('lang',language);
      await expect(page.locator('.hero h1')).toContainText(heading);
      await expect(page.locator('#tab-visit')).toHaveAttribute('aria-selected','true');
      await expect(page.locator('.demo-preview')).toHaveAttribute('lang',language);
      await expect(page.locator('.demo-preview').locator('article.task')).toHaveCount(3);
      const sample = page.locator('.demo-preview');
      await expect(sample.locator('.overview time')).toHaveText('2027-02-15');
      await expect(sample.locator('.next-actions a')).toHaveAttribute('href', '#task-plan-arrival');
      const task = sample.locator('.needs_review details');
      await expect(task.locator('.task-body')).toBeHidden();
      await task.locator('summary').press('Enter');
      await expect(task.locator('.task-body a')).toBeVisible();
      await expect(task.locator('.task-evidence li')).toHaveCount(1);
      await task.locator('summary').press('Enter');
      await expect(task.locator('.task-body')).toBeHidden();
      const overflow = await page.evaluate(() => [...document.querySelectorAll('body *')].filter(el => el.getBoundingClientRect().right > innerWidth + 1).map(el => ({tag:el.tagName, id:el.id, class:el.className, right:el.getBoundingClientRect().right})));
      expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), JSON.stringify({language,overflow})).toBe(true);
      await page.locator('.demo-preview').scrollIntoViewIfNeeded();
      await expect(page.locator('.demo-preview').locator('article.task').first()).toBeVisible();
      await page.screenshot({path:path.join(evidence,`homepage-${language}-${name}.png`),fullPage:true,animations:'disabled'});
    }
    await page.getByRole('tab', {name:'Study',exact:true}).click();
    await expect(page.locator('.demo-preview').locator('article.task')).toHaveCount(3);
    await expect(page.locator('.demo-preview').locator('progress')).toHaveAttribute('value','33');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
    await page.locator('.hero h1').scrollIntoViewIfNeeded();
    await page.evaluate(() => {document.documentElement.style.scrollBehavior='auto'; window.scrollTo(0,0);});
    await page.screenshot({path:path.join(evidence,`homepage-${name}.png`),fullPage:true,animations:'disabled'});
  });
  test(`case dashboard ${name}: completion, unknown requirements and screenshot`, async ({page}) => {
    await page.setViewportSize(viewport);
    await page.goto(demo);
    await expect(page.locator('progress')).toHaveAttribute('value','33');
    await expect(page.locator('article.done')).toHaveCount(1);
    await expect(page.locator('article.needs_review')).toHaveCount(1);
    await expect(page.locator('body')).toContainText('This demo has not checked official requirements');
    await expect(page.locator('body')).toContainText('Not verified');
    await page.locator('.needs_review summary').click();
    await expect(page.locator('.needs_review .task-body')).toBeVisible();
    await expect(page.locator('.needs_review .task-body')).toContainText('Depends on: Confirm school and course');
    await expect(page.locator('.needs_review .task-evidence')).toContainText('Visa requirements have not been checked in this sample.');
    await page.locator('.next-actions a').click();
    await expect(page).toHaveURL(/#task-plan-arrival$/);
    await page.locator('#task-plan-arrival').press('Enter');
    await expect(page.locator('#task-plan-arrival + .task-body')).toContainText('Fictional planning target');
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({path:path.join(evidence,`dashboard-${name}.png`),fullPage:true});
  });
}
test.afterAll(() => {
  // Test result status remains in Playwright's report; this is only artifact metadata.
  fs.writeFileSync(path.join(evidence,'capture-metadata.json'), JSON.stringify({attempted_at:new Date().toISOString(),screenshots:fs.readdirSync(evidence).filter(name => name.endsWith('.png')),runner:'Playwright Chromium',viewports:['1440x1000','390x844'],source:'Synthetic demo; official visa requirements not verified.'},null,2));
});

test('paper artwork and mobile navigation work at narrow widths', async ({page}) => {
  await page.setViewportSize({width:320, height:720});
  await page.goto(home);
  await expect(page.locator('.actions .primary')).toHaveCSS('background-color', 'rgb(10, 10, 10)');
  await expect(page.locator('iframe')).toHaveCount(0);
  const menu = page.locator('.menu');
  const nav = page.locator('#navigation');
  await expect(nav).toBeHidden();
  await menu.press('Enter');
  await expect(menu).toHaveAttribute('aria-expanded', 'true');
  await expect(nav.locator('a').first()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toBeFocused();
  await expect(nav).toBeHidden();
  await menu.click();
  await nav.locator('a').last().click();
  await expect(nav).toBeHidden();
  await expect(page).toHaveURL(/#demo$/);
  const sample = page.locator('.demo-preview');
  await sample.locator('.next-actions a').click();
  await expect(sample.locator('#task-plan-arrival')).toBeFocused();
  await sample.locator('#task-plan-arrival').press('Enter');
  await expect(sample.locator('#task-plan-arrival + .task-body')).toBeVisible();
  await page.locator('.journey').evaluate(image => image.decode());
  await page.evaluate(() => document.fonts.ready);
  expect(await page.evaluate(() => document.fonts.check('500 36px Inter'))).toBe(true);
  for (const width of [320, 768, 1024]) {
    await page.setViewportSize({width, height:800});
    for (const language of ['en', 'ko', 'ja', 'zh-CN']) {
      await page.locator('#language').selectOption(language);
      const preview = page.locator('.demo-preview');
      await expect(preview).toHaveAttribute('lang',language);
      for (const root of [page.locator('html'), preview]) {
        expect(await root.evaluate(el => el.scrollWidth <= el.clientWidth + 1), language + ' ' + width).toBe(true);
      }
    }
  }
});

test('a cached legacy stylesheet cannot override the mobile theme', async ({browser}) => {
  const context = await browser.newContext({viewport:{width:393,height:852}, isMobile:true, hasTouch:true});
  try {
    const page = await context.newPage();
    const errors = [];
    page.on('console', message => {
      if (message.type() === 'error') errors.push(message.text());
    });
    // The previous theme had green buttons and no size rule for the 640px illustration.
    await page.route('**/styles.css', route => route.fulfill({
      contentType:'text/css', body:'.primary { background:#164b42 } .journey { width:640px }',
    }));
    await page.goto(home);
    await expect(page.locator('link[rel="stylesheet"]')).toHaveAttribute('href', /styles\.css\?v=[a-f0-9]{12}$/);
    await expect(page.locator('.actions .primary')).toHaveCSS('background-color','rgb(10, 10, 10)');
    await expect(page.locator('.menu')).toBeVisible();
    expect(await page.locator('.journey').evaluate(img => img.clientWidth <= innerWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(393);
    const task = page.locator('.demo-preview .needs_review');
    await task.locator('summary').tap();
    await expect(task.locator('.task-body')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});
