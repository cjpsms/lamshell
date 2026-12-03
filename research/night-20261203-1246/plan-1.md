## Questions for agent 1

none

## Steps for agent 2

### Step 1. Fix the three guide.js findings (review items 1, 2, 4)

File: `static/js/guide.js`.

- Item 2 (`\|` swap): in `inline()` (line 41) remove `.replace(/\\\|/g, '|')`. In `render()` table branch (lines 88-92), un-escape inside the cells instead: make `cells()` return `out.map(c => c.replace(/\\\|/g, '|'))`. Update the comments on lines 40 and 54 so they say the swap happens only in table cells, as on GitHub.
- Item 4 (split on "แล้ว"): in `commandCard()` (line 130), first remove bracketed text from each solution (`.replace(/\([^)]*\)/g, ' ')`), then split on `/\s*(?:→|&&|;)\s*|\s+แล้ว\s+/`, so "แล้ว" counts only as a separate word. Today `'mkdir backup  (แล้วสั่งซ้ำอีกที)'` gives `mkdir backup  (` and `สั่งซ้ำอีกที)`. After the fix it should give `mkdir backup`.
- Item 1 (quotes): add `const norm = s => s.replace(/["']/g, '"').replace(/\s+/g, ' ').trim();`, build the `answers` Set from `norm(...)`, and in `ok` compare `answers.has(norm(c))`. Then the quotes page no longer shows `cat 'my notes.txt'` (level 4-2 answer `cat "my notes.txt"`).
- Check: write a throwaway node script outside the repo (in the notes folder) that imports `static/js/levels.js` and runs the new split plus `norm`. It must print the answer set: it contains `mkdir backup` and `cat "my notes.txt"`, and no item contains `(` or `)`. Then run `python3 server.py` for a short time, open `/guide#command-card` (curl the JS is not enough; use playwright if it is there, see make-pdf.mjs), and check that the quotes row has no `my notes.txt` example. Open `/guide#worksheets.md` and check that the bridge sheet still shows `|` in its table cells. Kill the server.

### Step 2. make-pdf.mjs: safe port and missing python (review item 3)

File: `scripts/make-pdf.mjs`.

- Drop the random `PORT`. Have python bind port 0 and print the real port: `s = ThreadingHTTPServer(("127.0.0.1", 0), server.Handler); print(s.server_address[1], flush=True); s.serve_forever()`. Spawn with `stdio: ['ignore', 'pipe', 'inherit']`. Read the first stdout line into `PORT` with a promise that rejects on `'error'` (python3 missing, a clear message: "python3 not found"), rejects on `'exit'` before a line arrives, and times out after 10 s. Remove the goto retry loop and the "is port taken" message, because there is no race now.
- Add `srv.on('error', ...)` before anything else, so a missing python3 never crashes raw. Keep `srv.kill()` in `finally` (guard it: `srv.pid && srv.kill()`).
- Check: run `NODE_PATH=$(npm root -g) node scripts/make-pdf.mjs`. Both PDFs must be written. Then run it with `PATH=/nonexistent-dir:$(dirname $(which node))` so python3 is missing: you must get the one-line message and exit code 1, with no stack trace. Do not commit PDFs from this step unless their content changed (use `git diff --stat`).

### Step 3. Pre-test / post-test sheet with answer key, rebuild the PDFs

Files: `teacher/worksheets.md` (and `teacher/exit-tickets.md` intro, one line), then `static/pdf/*.pdf`.

- Add one new `## แบบทดสอบก่อนเรียน / หลังเรียน` section in `teacher/worksheets.md`, set off by `---`, placed after the bridge sheet and before the `# เฉลยสำหรับครู` key. It has 8 items, drawn from the exit-ticket sets (2 from phase 1-2, 2 from phase 3, 2 from phase 4, 2 from bridge/rescue). At least 4 items are short multiple choice (ก/ข/ค) so the sheet is quick to mark. Use the `**ข้อ N**` format and `____` blanks the sheet code already understands. Any error line must be one already used in the worksheets/exit tickets, or one in `tests/gnu-errors.mjs` (do not write a new error text). The intro tells the teacher, in plain Thai: give the same sheet before phase 1 and after the last level, count right answers per item, and compare the two counts. Do not say anything was measured or tested in a class.
- Add its answers as a new `## แบบทดสอบก่อนเรียน / หลังเรียน` part inside the `# เฉลยสำหรับครู` key, with what counts as right for each open item.
- Add one line to the exit-tickets intro that points to this sheet (`[worksheets.md](worksheets.md)`).
- Text rules: Thai, no emoji, no em dash. Check with `grep -n '—' teacher/worksheets.md` (must print nothing).
- Rebuild with `NODE_PATH=$(npm root -g) node scripts/make-pdf.mjs`. Check: open `/guide#worksheets.md` (short server run), and check that the new sheet has the band, the name row and answer lines. Check that the key PDF has the new answers and the student PDF does not (`pdftotext static/pdf/lamshell-worksheets.pdf - | grep -c 'ก่อนเรียน'` and the same for the key, if pdftotext is there; or render pages with playwright). Commit md and PDFs together.

### Step 4. More items per phase sheet and a pilot checklist, rebuild the PDFs

Files: `teacher/worksheets.md`, `teacher/classroom-flow.md`, `static/pdf/*.pdf`.

- Phase sheets 1-4 now have 3-4 items. Bring each to 5 or 6 by adding items of the kinds that are missing on that sheet: one "fix the command" item (the student writes the corrected command), and one "predict the output" item (what the screen shows, or "nothing"). Use the same rules for error text as in step 3. Add each answer to the key under the right phase. Keep each phase sheet to one A4 page in the PDF. If one spills over, drop to 5 items.
- In `teacher/classroom-flow.md` add a short `## ทดลองใช้ครั้งแรก: สิ่งที่ควรจดไว้` section (8-10 bullets, plain Thai) saying what a teacher can record in a first class: which level each student stopped at, what the class got stuck on most, how long phase 1 took, hint use, pre/post counts from step 3, device or network problems, anything students misread. State plainly that the package has not yet been tried with real students, teachers or a screen reader, so these notes are the first evidence. No made-up numbers.
- Check: `grep -n '—'` on both files prints nothing. Rebuild the PDFs. Count pages with `pdfinfo` if it is there (or with playwright): the student PDF should have one page per sheet (5 phase/bridge sheets plus the test sheet). Spot-check one phase page as an image. Commit md and PDFs together.

Not in this round (record in NOTES.md for round 2): the guide and game load fonts from Google Fonts. The fix is to put the IBM Plex Sans Thai and Cascadia Mono woff2 files (both OFL) in `static/fonts/` with their OFL text, and use `@font-face` in `teacher.css`/`style.css`. Check that `server.py` serves `.woff2` with the right type. The fix needs one download and a licence note, so it is its own step.
