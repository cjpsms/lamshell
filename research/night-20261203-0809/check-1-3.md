# Check of round 1 step 3 (commits 0acd024, f30f3c0)

Checked: full diff 6fa895b..HEAD, `node --check` on game.js, shell.js and levels.js (all clean), teacher.js
tooltip and button text, game.js idle timer (1422-1455), teacher.css, and the worksheet error lines.
Rules are followed: commits are authored by cjpsms with no trailer, nothing is in docs/, no emoji, no level ids or
localStorage keys changed, and no shell.js error texts changed. All check-1-2 fixes are done and match the code:
the tooltip "อยู่ด่านนี้เกิน 3 นาที" (teacher.js:173), the "ตั้งรหัสผ่านใหม่" button on the student page
(teacher.js:332), and the help offer only takes focus when the student clicks (game.js:1450).

## Must fix

1. **The print styles do not give black and white in dark mode** (`static/teacher.css`, `@media print`).
   The colours come from variables that `@media (prefers-color-scheme: dark)` sets (lines 10-18). `th`, `tr.dim td`,
   `.tag.*` and `.muted` keep `var(--muted)`/`var(--panel)` etc., so on a dark-mode computer the print can come out
   as light grey text. `body { color:#000 }` does not override them. Fix: inside `@media print`, reset the
   `:root` variables to the light values (or to plain black, white and grey). After that, the CHANGELOG line
   "พิมพ์ตารางเป็นขาวดำ" will be true.
2. **Wide tables get cut off on paper.** `th, td` have `white-space: nowrap` (line 80) and `.tbl` has
   `overflow-x: auto` (line 78), so columns past the page width are cut off when printed. In `@media print`, add
   `.tbl { overflow: visible }` and `th, td { white-space: normal }`. Also remove `position: sticky` from `th`
   (`position: static`), because a sticky header can repeat or overlap in some browsers. `.main` in the new rule
   matches nothing in teacher.html, so drop it (only `<main id="view">` exists).
3. **Wrong source for the error in worksheets.md line 6.** The sentence calls both cases "ข้อความรูปแบบ bash แบบโต้ตอบ",
   but the two `cat my notes.txt` lines come from GNU `cat`, not from bash. The reviewer ran
   `LC_ALL=C cat my notes.txt` and got exactly `cat: my: No such file or directory` / `cat: notes.txt: No such file or directory`,
   so this case is now checked. Reword the sentence: the `cat` case was checked against real GNU cat, and only `./run.sh`
   is in the interactive-bash form and has not been run. (For reference, `bash -c './run.sh'` prints
   `bash: line 1: ./run.sh: ...`, but an interactive prompt prints `bash: ./run.sh: No such file or directory` as the worksheet shows.
   This comes from what is known about bash, not from a run. The reviewer could not run it here.)

## Not blocking (carry forward)

- The decoder "explain it yourself first" experiment is postponed honestly in the CHANGELOG. Fine.
- The IPST, Zhou, Marceau and Herrera sources and the WCAG/MDN pages are still not checked. accessibility.md now
  says so plainly, which is good. Check them when web access is available.
- The print styles were never tried in a browser. After fixes 1-2, use print preview (Ctrl+P) in light and dark mode
  if possible, or say in the CHANGELOG that it was not tried. The CHANGELOG already says this.
