# Check of round 1 step 3 (commit a342b67)

Nothing to fix.

What I checked:
- Done as ordered: 8 items in the right place (after the bridge sheet, before `# เฉลยสำหรับครู`), split 2/2/2/2 (Q1 phase 1, Q2 phase 2, Q3-4 phase 3, Q5-6 phase 4, Q7 bridge, Q8 rescue). 5 multiple choice, 3 open. The key part is inside the key, the exit-tickets intro line is there, and the md and PDFs are in one commit.
- Error lines: `cat: backup: Is a directory` and `mkdir: cannot create directory 'x/y': No such file or directory` already appear in worksheets.md and exit-tickets.md. No new error text.
- Linux facts: all correct (no output = success, `ls` before `rm`, the source in `cp`, quoting a name with a space, `|`, `./wake.sh`; `bash wake.sh` really does run it, and the key leaves that to the teacher).
- No invented facts. The intro and the CHANGELOG both say the test has not been tried with real students.
- No em dash in the diff or in worksheets.md. No emoji, AI name or trailer in the commit or files.
- `node --check` passes on guide.js and make-pdf.mjs. gnu-errors is 94/94. The student PDF has 6 pages (one per sheet) and the key PDF has 2. I could not grep the PDF text: pdftotext, fitz and pypdf are all missing.
- The guide.js change only affects `##` sheets whose title starts with `แบบทดสอบ`. The key's `##` heading with the same name sits under the H1 key section, so sheetify skips it. The CSS is scoped to `.ws .test`.

Optional nits (not blocking, could go into step 4's commit):
- Key item 4: also accept `cd backup` then `ls`. The general "judge by meaning" rule already covers it, but saying so would stop a strict marker from failing it.
- README.md: the edited bullet line is now much longer than the lines around it (wrap it).
