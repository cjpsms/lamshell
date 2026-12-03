// Builds the downloadable worksheet PDFs in static/pdf/ from the teacher guide page (guide.html), so the PDF
// and "print this page" come from the same layout. Run after editing teacher/worksheets.md:
//   node scripts/make-pdf.mjs
// Needs Playwright with Chromium (not a game dependency; the game and server never use it):
//   npm i -g playwright && npx playwright install chromium
//   NODE_PATH=$(npm root -g) node scripts/make-pdf.mjs
// Needs internet once, for the IBM Plex Sans Thai font that the PDF embeds.
import { spawn } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'static', 'pdf');
const PORT = 47000 + Math.floor(Math.random() * 900);

let chromium;
try { ({ chromium } = createRequire(join(process.cwd(), 'x'))('playwright')); }
catch { console.error('Playwright not found. Install it (npm i -g playwright) and run:  NODE_PATH=$(npm root -g) node scripts/make-pdf.mjs'); process.exit(1); }

// The game's own request handler, on a spare local port (no config.json needed for static pages).
const srv = spawn('python3', ['-c', `import sys; sys.path.insert(0, ${JSON.stringify(ROOT)}); import server
from http.server import ThreadingHTTPServer
ThreadingHTTPServer(("127.0.0.1", ${PORT}), server.Handler).serve_forever()`], { stdio: 'inherit' });
let srvExit = null;   // set if python dies (port taken, import error), so the wait below can say so
srv.on('exit', code => { srvExit = code; });

const FOOTER = `<div style="width:100%;padding:0 16mm;font:8px sans-serif;color:#555;display:flex;justify-content:space-between">
  <span>LamShell</span><span><span class="pageNumber"></span> / <span class="totalPages"></span></span></div>`;

const JOBS = [
  { file: 'lamshell-worksheets.pdf', only: 'only-sheets', doc: 'worksheets.md' },
  { file: 'lamshell-worksheets-key.pdf', only: 'only-key', doc: 'worksheets.md' },
];

let browser;
try {
  mkdirSync(OUT, { recursive: true });
  browser = await chromium.launch();
  const page = await browser.newPage();
  let up = false;
  for (let i = 0; i < 50 && srvExit === null; i++) {   // wait up to 10 s for the server to come up
    try { await page.goto(`http://127.0.0.1:${PORT}/guide`); up = true; break; } catch { await new Promise(r => setTimeout(r, 200)); }
  }
  if (!up) throw new Error(srvExit !== null
    ? `the local server exited (code ${srvExit}) before serving; is port ${PORT} taken? run again for another port`
    : `the local server did not answer on port ${PORT} within 10 s`);
  for (const job of JOBS) {
    await page.goto(`http://127.0.0.1:${PORT}/guide#${job.doc}`);
    await page.reload();
    await page.waitForSelector('.ws .sheet');
    await page.evaluate(async only => { document.body.classList.add(only); await document.fonts.ready; }, job.only);
    const thai = await page.evaluate(() => document.fonts.check('16px "IBM Plex Sans Thai"', 'ก'));
    if (!thai) console.warn('warning: IBM Plex Sans Thai did not load (offline?); the PDF uses a fallback font');
    await page.emulateMedia({ media: 'print', colorScheme: 'light' });
    await page.pdf({ path: join(OUT, job.file), preferCSSPageSize: true, printBackground: true,
      displayHeaderFooter: true, headerTemplate: '<span></span>', footerTemplate: FOOTER });
    await page.emulateMedia({ media: 'screen' });
    console.log('wrote static/pdf/' + job.file);
  }
} finally {
  await browser?.close();
  srv.kill();
}
