# Check of round 1 step 1 (commit 3afe69b, teacher/ guide)

Overall: good, careful work. Rules are followed: only teacher/, READMEs, CHANGELOG and one nav link changed. Nothing is in docs/. The author is cjpsms, with no trailer and no model name. `node --check` passes on levels.js and shell.js, and the commit changed no JS.

## Must fix (small wording changes)

1. **teacher/guide.md §3, "ครูเป็นคำใบ้ที่ 4 ตามชื่อที่หน้าครูใช้"**: the teacher page never shows this name. It appears only in a code comment (classroom.py:28). Drop "ตามชื่อที่หน้าครูใช้" and say it plainly, for example: "ครูคือตัวช่วยหลังคำใบ้ 3 ขั้นในเกม ไม่ใช่ตัวช่วยแรก".
2. **teacher/lesson-plans.md:105 (level 3-7)**: "เกมแสดงตัวอย่างสิ่งที่จะลบก่อนยืนยัน" is true only when น้องล่าม translates the Thai part (game.js:719-722 and 813). If a student types the full real command, such as `rm junk1.iso junk2.mp4`, it runs at once with no preview (game.js:755). Reword it to say the preview comes only when the student lets น้องล่าม translate, and that a command typed in full is deleted straight away, like on a real machine.
3. **teacher/guide.md §1, "วนกลับมาที่คำสั่งหลัก 10 คำสั่งเดิมในทุกเฟส"**: this is not exact. Phase 2 has no `mkdir`, B and R have no `poweroff`, and `pwd`, `touch`, `grep`, `wc` and `xargs` also appear. Reword it to "คำสั่งหลักที่ใช้ซ้ำในเฟส 1-4 ได้แก่ ..." and drop "10" and "ทุกเฟส".
4. **teacher/curriculum-map.md:120**: a separator is missing. "ไฟล์และโฟลเดอร์ command line, Linux" should be "ไฟล์และโฟลเดอร์, command line, Linux".

## Nits (optional)

- teacher/README.md:6 "ข้อแรกที่ครูมักกังวล" claims what teachers usually feel, with no source. Use a neutral phrasing such as "เรื่องแรกที่ควรรู้".
- An older bug, not from this commit: README.th.md:3 says the online version "ไม่บันทึกความคืบหน้า", but README.th.md:63 and teacher/README.md say progress is kept in the browser. If you fix it, line 3 should match line 63.

## Checked and correct

- Level ids, titles and solutions in lesson-plans.md match `levels.js`. The game has 44 levels, the same as the README.
- The quiz has 5 questions with a pass mark of 4/5 (quiz.js:5). STUCK is 5 minutes (classroom.py:28) and SLOW is 3 minutes (teacher.js:172).
- PBKDF2, `data/lamshell.db`, port 4011, and the name field with maxlength 80 (index.html:100) are all correct.
- The consent text matches index.html:108. The buttons ลบบัญชี, ตั้งรหัสผ่านใหม่ and เล่นเลย all exist.
- Rescue and LAST levels rewind, and earlier levels give GAME OVER (game.js:859-871). The prompt path is blue (style.css:219).
- `sudo` = Run as administrator (levels.js:77). The WebGL skip is in CHANGELOG. `--setup` has the LAN option (settings.py:101).
- `cat: notes.txt: No such file or directory` matches GNU cat. I checked it with `LC_ALL=C cat` on a missing file.

## Not verified (reviewer had no web access)

WebFetch and curl were blocked in this session, so I could not re-open the IPST chapter pages or the three cited papers (Zhou et al. 2021 at PMC8669433, Marceau et al. 2011, Herrera and Ward 2005). The way they are cited looks consistent and honest: "อ่านเฉพาะบทคัดย่อ" is noted, and there are no indicator codes. Agent 2 says it opened them. If web access is available next round, someone should spot-check the Zhou details (68 students, seventh graders, 14 weeks) and the m4 video titles.
