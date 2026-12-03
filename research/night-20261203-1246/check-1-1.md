# Check of round 1 step 1 (commit 54c9118)

Verdict: done as ordered. Nothing has to be fixed before step 2.

What I checked:
- Diff touches only `static/js/guide.js` and `CHANGELOG.md`. `node --check static/js/guide.js` passes. `node tests/gnu-errors.mjs` gives 94/94. shell.js was not touched.
- Item 2: `\|` is now un-escaped only in `cells()`. Every `\|` in teacher/*.md is inside a table row (curriculum-map, guide, lesson-plans), so nothing outside tables changes. A headless browser run shows `ls | wc -l` etc. in the lesson-plan cells and `|` in the bridge sheet code.
- Item 4: brackets are stripped before the split. The answer set has `mkdir backup` and `sudo cat exam.txt` and no item with `(` or `)`. Splitting on "และ" goes beyond the plan, but it is right: level 4-3's solution is `cp scores.csv backup/  และ  cp -r lab backup/`.
- Item 1: `norm` removes the quotes and `\ ` instead of making all quotes `"` as the plan said. It hides one more form (`cat my\ notes.txt`) and can only hide more examples, never show an answer, so it's fine. The quotes row on the card is now blank.
- Rules: no em dash in the added lines. Commit message is in English with no trailer or model name. The CHANGELOG Thai is plain and clear. Not rebuilding the PDFs was right, because the worksheets have no table `\|`.

Small things to fix along the way (do them in a later step's commit, they don't need their own):
1. `static/js/guide.js:131` comment typo: "and and quotes" should be "and quotes".
2. Optional: the card now leaves 4 rows blank (poweroff, pwd, quotes, exit code). This is most likely by design: the card skips level answers and error blocks. I checked that for the quotes row only, not for the other three. If the lead wants them filled, add a non-answer example to those Piki pages. That is not a bug.
