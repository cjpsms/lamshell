# Check of round 1 step 2 (3e6df8b, 8764ab4)

Verdict: nothing to fix in the code. Step 2 was done as ordered.

What I checked
- `scripts/make-pdf.mjs`: python binds port 0 and prints the real port; stdio `['ignore','pipe','inherit']`; the port promise rejects on `error` (ENOENT gives "python3 not found"), on `exit` before a line, and after 10 s; the retry loop and the "is port taken" text are gone; `if (srv.pid) srv.kill()` in `finally`. `server.py` prints only inside `main()`, so the first stdout line really is the port.
- Ran `node scripts/make-pdf.mjs`: both PDFs written. Ran it with `PATH=/nonexistent-dir`: one line `make-pdf: python3 not found`, exit 1, no stack trace. (Note: the plan's `PATH=/nonexistent-dir:$(dirname $(which node))` does not hide python3 on this machine, because node and python3 are both in /usr/bin.)
- `node --check` OK on make-pdf.mjs and guide.js; `node tests/gnu-errors.mjs` 94/94; shell.js untouched.
- guide.js: only the "and and" comment typo fixed. CHANGELOG entry is plain Thai, no em dash, no emoji, no invented facts, no AI name or trailer.

Things for agent 2 to keep in mind in step 3 (not fixes for this step)
1. The time-out commit 8764ab4 committed both PDFs although only `/CreationDate` and `/ModDate` changed. That goes against the plan ("do not commit PDFs unless their content changed"). Do not try to undo it (no reset/rebase). Step 3 rebuilds and commits them with real content anyway.
2. The working tree again has both PDFs modified, date-only, because my own test run of make-pdf rewrote them and I was not allowed to restore them. Step 3's rebuild overwrites them, so just commit them together with the step 3 change.
