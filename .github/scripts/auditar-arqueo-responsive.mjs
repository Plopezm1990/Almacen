import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { pathToFileURL } from 'node:url';

const playwrightModule = process.env.PLAYWRIGHT_MODULE
  ? pathToFileURL(process.env.PLAYWRIGHT_MODULE).href
  : 'playwright';
const { chromium } = await import(playwrightModule);

const viewports = [
  { width: 320, height: 844 },
  { width: 375, height: 812 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

const publishedRoot = process.env.ARQUEO_AUDIT_ROOT
  ? normalize(process.env.ARQUEO_AUDIT_ROOT)
  : join(process.cwd(), '.netlify-dist');
const externalUrl = process.env.PREVIEW_URL || null;
const contentTypes = {
  '.css': 'text/css',
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
};

function assertCondition(condition, message) {
  if (!condition) throw new Error(message);
}

function servePublishedCopy(root) {
  const server = createServer(async (request, response) => {
    try {
      let requestPath = decodeURIComponent((request.url || '/').split('?')[0]);
      if (requestPath === '/') requestPath = '/index.html';
      const filePath = join(root, normalize(requestPath).replace(/^[/\\]+/, ''));
      const fileInfo = await stat(filePath);
      assertCondition(fileInfo.isFile(), `No es un archivo: ${requestPath}`);
      response.writeHead(200, {
        'content-type': contentTypes[extname(filePath).toLowerCase()] || 'application/octet-stream',
      });
      response.end(await readFile(filePath));
    } catch {
      response.writeHead(404);
      response.end('Not found');
    }
  });

  return {
    server,
    start: () => new Promise((resolve) => server.listen(0, '127.0.0.1', resolve)),
    stop: () => new Promise((resolve) => server.close(resolve)),
  };
}

function evaluateLayout() {
  const round = (value) => Number(value.toFixed(1));
  const selectors = {
    shell: '[data-arqueo-responsive]',
    context: '[data-arqueo-contexto]',
    media: '[data-arqueo-medios]',
    grid: '[data-arqueo-denominaciones-grid]',
    summary: '[data-arqueo-summary-final]',
  };

  const rect = (element) => {
    const value = element?.getBoundingClientRect();
    return value
      ? {
          left: round(value.left),
          right: round(value.right),
          top: round(value.top),
          bottom: round(value.bottom),
          width: round(value.width),
          height: round(value.height),
        }
      : null;
  };

  const regions = Object.fromEntries(
    Object.entries(selectors).map(([name, selector]) => [name, document.querySelector(selector)])
  );
  const gridCards = regions.grid ? [...regions.grid.children] : [];
  const controls = gridCards.flatMap((card) =>
    [...card.querySelectorAll('button, input')].filter(
      (element) => !element.matches('[data-denominacion-imagen]')
    )
  );
  const intersects = (first, second) =>
    first.left < second.right &&
    first.right > second.left &&
    first.top < second.bottom &&
    first.bottom > second.top;
  const controlRects = controls.map((element) => element.getBoundingClientRect());
  const anyControlOverlap = controlRects.some((first, index) =>
    controlRects.slice(index + 1).some((second) => intersects(first, second))
  );
  const allGridElementsInsideCards = gridCards.every((card) => {
    const cardRect = card.getBoundingClientRect();
    return [...card.querySelectorAll('button, input')].every((element) => {
      const elementRect = element.getBoundingClientRect();
      return (
        elementRect.left >= cardRect.left - 1 &&
        elementRect.right <= cardRect.right + 1 &&
        elementRect.top >= cardRect.top - 1 &&
        elementRect.bottom <= cardRect.bottom + 1
      );
    });
  });
  const saveButton = [...document.querySelectorAll('button')].find((element) =>
    /Guardar arqueo/i.test(element.textContent || '')
  );
  const visibleTotal = [...(regions.summary?.querySelectorAll('*') || [])].find((element) => {
    const value = element.getBoundingClientRect();
    const styles = getComputedStyle(element);
    return (
      /Total contado/i.test(element.textContent || '') &&
      value.width > 0 &&
      value.height > 0 &&
      styles.visibility !== 'hidden' &&
      !element.closest('[aria-hidden="true"]')
    );
  });
  const orderedRegions = ['context', 'media', 'grid', 'summary'];
  const orderedWithoutOverlap = orderedRegions.every((name, index) => {
    if (index === 0) return true;
    return regions[orderedRegions[index - 1]]?.getBoundingClientRect().bottom <= regions[name]?.getBoundingClientRect().top + 1;
  });
  const regionRects = Object.fromEntries(Object.entries(regions).map(([name, element]) => [name, rect(element)]));
  const everyRegionWithinViewport = Object.values(regions).every((element) => {
    const value = element?.getBoundingClientRect();
    return value && value.left >= -1 && value.right <= window.innerWidth + 1;
  });
  const minimumControlWidth = controls.length
    ? Math.min(...controls.map((element) => element.getBoundingClientRect().width))
    : 0;
  const minimumControlHeight = controls.length
    ? Math.min(...controls.map((element) => element.getBoundingClientRect().height))
    : 0;

  return {
    regions: Object.fromEntries(Object.entries(regions).map(([name, element]) => [name, Boolean(element)])),
    regionRects,
    cardCount: gridCards.length,
    controlCount: controls.length,
    everyRegionWithinViewport,
    allGridElementsInsideCards,
    orderedWithoutOverlap,
    anyControlOverlap,
    minimumControlWidth: round(minimumControlWidth),
    minimumControlHeight: round(minimumControlHeight),
    gridScrollWidth: regions.grid?.scrollWidth ?? null,
    gridClientWidth: regions.grid?.clientWidth ?? null,
    documentScrollWidth: document.documentElement.scrollWidth,
    documentClientWidth: document.documentElement.clientWidth,
    bodyScrollWidth: document.body.scrollWidth,
    saveButtonVisible: Boolean(saveButton && (saveButton.offsetWidth || saveButton.offsetHeight)),
    saveButtonRect: rect(saveButton),
    hasVisibleTotal: Boolean(visibleTotal),
    visibleSummaryText: visibleTotal?.parentElement?.innerText || '',
    hasSpanishMoneyFormat: /0,00\s*€/.test(visibleTotal?.parentElement?.innerText || ''),
  };
}

const localServer = externalUrl ? null : servePublishedCopy(publishedRoot);
if (localServer) await localServer.start();
const baseUrl = externalUrl || `http://127.0.0.1:${localServer.server.address().port}/`;
const browser = await chromium.launch({ headless: true });
const results = [];

try {
  for (const viewport of viewports) {
    const page = await browser.newPage({ viewport, locale: 'es-ES' });
    await page.route('**/owner-bootstrap-post-reset.js', (route) =>
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
    );
    await page.route('**/edge-auth-patch.js*', (route) =>
      route.fulfill({ status: 200, contentType: 'application/javascript', body: '' })
    );
    await page.addInitScript(() => {
      window.__modoPruebasLocal = true;
      window.__modoPruebasQA = false;
      window.__nubeActiva = false;
    });
    await page.goto(baseUrl, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.evaluate(() =>
      document.documentElement.classList.remove('la-installation-checking', 'la-installation-needs-setup')
    );
    await page.evaluate(() => document.fonts?.ready);

    if (viewport.width < 700) {
      await page.getByRole('button', { name: 'Caja', exact: true }).click();
    } else {
      await page.locator('button').filter({ hasText: 'Caja y fiscalidad' }).first().click();
      await page.getByRole('button', { name: 'Arqueo de caja', exact: true }).click();
    }
    await page.getByRole('button', { name: 'Contar por denominaciones', exact: true }).click();
    await page.waitForTimeout(100);
    for (const tab of [
      { name: 'Billetes', expectedCards: 7 },
      { name: 'Monedas', expectedCards: 8 },
    ]) {
      await page.getByRole('tab', { name: tab.name, exact: true }).click();
      await page.waitForTimeout(50);
      const saveButton = page.getByRole('button', { name: 'Guardar arqueo', exact: true });
      await saveButton.scrollIntoViewIfNeeded();
      const layout = await page.evaluate(evaluateLayout);
      const saveButtonReceivesHit = await page.evaluate(() => {
        const save = [...document.querySelectorAll('button')].find((element) =>
          /^Guardar arqueo$/i.test((element.textContent || '').trim())
        );
        if (!save) return false;
        const value = save.getBoundingClientRect();
        const hit = document.elementFromPoint(value.left + value.width / 2, value.top + value.height / 2);
        return hit === save || save.contains(hit);
      });
      layout.saveButtonReceivesHit = saveButtonReceivesHit;
      const horizontalOverflow =
        layout.documentScrollWidth > layout.documentClientWidth ||
        layout.bodyScrollWidth > layout.documentClientWidth ||
        layout.gridScrollWidth > layout.gridClientWidth;
      assertCondition(Object.values(layout.regions).every(Boolean), `${viewport.width}/${tab.name}: falta una región`);
      assertCondition(layout.cardCount === tab.expectedCards, `${viewport.width}/${tab.name}: tarjetas inesperadas`);
      assertCondition(layout.everyRegionWithinViewport, `${viewport.width}/${tab.name}: región fuera del viewport`);
      assertCondition(layout.allGridElementsInsideCards, `${viewport.width}/${tab.name}: control fuera de tarjeta`);
      assertCondition(layout.orderedWithoutOverlap, `${viewport.width}/${tab.name}: regiones superpuestas`);
      assertCondition(!layout.anyControlOverlap, `${viewport.width}/${tab.name}: controles superpuestos`);
      assertCondition(layout.minimumControlWidth >= 48 && layout.minimumControlHeight >= 48, `${viewport.width}/${tab.name}: control menor de 48px`);
      assertCondition(!horizontalOverflow, `${viewport.width}/${tab.name}: overflow horizontal`);
      assertCondition(layout.saveButtonVisible, `${viewport.width}/${tab.name}: Guardar arqueo no disponible`);
      assertCondition(layout.saveButtonReceivesHit, `${viewport.width}/${tab.name}: Guardar arqueo está tapado`);
      assertCondition(layout.hasVisibleTotal && layout.hasSpanishMoneyFormat, `${viewport.width}/${tab.name}: total visible/formato ausente`);
      results.push({ viewport: `${viewport.width}x${viewport.height}`, tab: tab.name, ...layout, horizontalOverflow });
    }
    await page.close();
  }
} finally {
  await browser.close();
  if (localServer) await localServer.stop();
}

console.log(JSON.stringify(results, null, 2));
