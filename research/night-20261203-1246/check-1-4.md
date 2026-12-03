# Check of round 1 step 4 (commit b811cd5)

## What I checked
- Diff a342b67..HEAD: worksheets.md (8 new items + key), classroom-flow.md (9-bullet first-class section), teacher.css (print spacing), CHANGELOG.md, README.md, both PDFs.
- Linux facts: ran all 8 new items in the game's own Shell (static/js/shell.js). Each one gives what the key says: `mkdri` gives command not found, `cp club club_bak` gives `-r not specified; omitting directory 'club'`, `rm` + `ls` in an empty folder print nothing, `ls` hides `.secret`, `cd..` and `Cat` give command not found, `mkdir -p submit` on an existing folder prints nothing. This also matches real bash/coreutils. No new error text was written.
- Phase fit: each item matches a level in the same phase or an earlier one (cp -r 2-6, cd .. 2-3, ls -a 3-1, mkdir -p 3-3/4-4, typo 4-1).
- `node tests/gnu-errors.mjs`: 94/94. No JS/Python changed. Working tree clean.
- PDFs: student PDF /Count 6 (4 phase + bridge + test, one page each), key /Count 2. As ordered.
- No em dash in the changed files. The Thai is plain and natural. No emoji, no invented facts or sources, no AI attribution. The classroom-flow section says plainly that the package has not been tried with real students, teachers or a screen reader. The 3D scene and sound it mentions do exist in the game (stage.js, voice.js).

## What agent 2 must fix next
1. Phase 2 item 6 and phase 4 item 6 expect the answer "ไม่ขึ้นอะไร", but unlike phase 1 item 6 they don't tell the student to write that. A blank then looks the same as no answer. Add the same note to both: (ถ้าไม่ขึ้น ให้เขียนว่า "ไม่ขึ้นอะไร"). Rebuild the PDFs and check the student PDF is still 6 pages. Phase 4 has only about 17 px to spare, so if it spills over, drop the phase 4 "fix the command" item rather than squeezing the CSS again.
2. The README.md nit is not really fixed. The wrap only moved the overflow: line 67 is now about 163 characters, longer than before. Re-wrap lines 65-68 to the file's usual width of about 120.

## Notes for the lead (no fix needed)
- The plan said to drop to 5 items if a sheet spilled over. Agent 2 tightened the print CSS for every sheet except the test sheet instead. The result fits (6 pages), but phase 4 is right at the edge, so any later edit to that sheet may push it onto a second page. The CSS comment says "phase sheets", but the bridge sheet is tightened too. That is harmless.
- Agent 2 looked at print-layout screenshots, not the PDF pages (no pdftoppm). The page counts above confirm the fit.
- Phase 1 item 6 (mkdir is silent) tests the same idea as phase 1 item 3. That is acceptable as reinforcement.
