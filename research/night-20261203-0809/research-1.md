# research-1 (agent 1, round 1)

Date 2026-12-03. Repo not edited. NOTES.md was empty when I read it, and `teacher/` does not exist yet, so nothing below repeats earlier work.

## 0. What I could and could not verify (read this first)

I opened only pages I could actually read. The list below says which.

Read and usable:
- IPST online ม.4 / ม.5 / ม.6 computing course pages (chapter and video titles only): URLs in section 1.
- Zhou, Wang, Qian 2021, Frontiers in Psychology (full text read).
- Herrera and Ward, "Training Wheels for the Command Line", HCII 2005: only the abstract page read (summary, not the full paper).
- Marceau, Fisler, Krishnamurthi, "Mind Your Language: On Novices' Interactions with Error Messages", SPLASH Onward! 2011: only the abstract page read. The ACM page returned 403 and I did not read the PDF.
- W3C WCAG 2.2 quick reference (criterion names only) and MDN aria-live page.

Tried and failed (do NOT cite, do NOT quote from memory):
- The official ตัวชี้วัด wording and codes for ว 4.2 ม.4-6 (the strisuksa.ac.th plan, the Google Doc plan, the anyflip book). The PDFs came back as compressed binary and `pdftotext` is not installed here. So **I have no verified indicator codes**. Agent 2 must not write any code like "ม.4-6/1" or "ว 4.2" with sub-numbers.
- A search snippet said a school plan states standard "ว 4.2" is about computational thinking. A snippet is not a source I opened, so treat it as unconfirmed. Cite it only as "ตรวจที่หนังสือ สสวท. ฉบับปรับปรุง 2560 (ครูต้องตรวจเอง)".

## 1. Where this fits in what Thai schools teach (verified from IPST pages)

IPST (สสวท.) Project 14 hosts the online textbook videos for วิทยาการคำนวณ ม.4-6. I read the chapter lists:

- ม.4: https://proj14.ipst.ac.th/m4-6-cs/m4-cs/
  บทที่ 1 แนวคิดเชิงคำนวณ (รู้จักแนวคิดเชิงคำนวณ, ขั้นตอนวิธี, การคิดเชิงนามธรรม, แยกส่วนและสร้างใหม่ ...),
  บทที่ 2 การแก้ปัญหาและขั้นตอนวิธี (ระบุข้อมูลเข้าข้อมูลออกและเงื่อนไข, การออกแบบขั้นตอนวิธี, การทำซ้ำ, การเรียงข้อมูล, การค้นหาข้อมูล),
  บทที่ 3 การพัฒนาโครงงาน.
- ม.5: https://proj14.ipst.ac.th/m4-6-cs/m5-cs/ : ข้อมูลมีคุณค่า, การเก็บรวบรวมและสำรวจข้อมูล, การวิเคราะห์ข้อมูล, การทำข้อมูลให้เป็นภาพ.
- ม.6: https://proj14.ipst.ac.th/m4-6-cs/m6-cs/ : การแบ่งปันข้อมูล, ปัญญาประดิษฐ์, พลเมืองดิจิทัล, อาชีพในยุคดิจิทัล.
- Landing page: https://proj14.ipst.ac.th/m4-6-cs/

Finding: **no chapter or video title in ม.4-6 mentions operating systems, files and folders, command line, Linux or terminal.** (Titles only; I did not open the videos.) So LamShell is an enrichment/extra-hour tool, not a replacement for a unit. It should not claim to "cover the curriculum". Honest mapping at the level of ideas (which a teacher can check):

| LamShell | Closest IPST chapter (by title) | Link idea |
|---|---|---|
| Pipes `\|`, B1 to B5 | ม.4 บท 2 "ระบุข้อมูลเข้าข้อมูลออก", "การออกแบบขั้นตอนวิธี" | output of one step is input of the next |
| `find`, `grep`-like search, B1 count | ม.4 "การค้นหาข้อมูล 1-2" | searching, here by name rather than by algorithm |
| Reading errors (who / about what / why) | ม.4 บท 3 "การพัฒนาโครงงาน" (testing and fixing) | debugging as a step, not a failure |
| Look-before-delete, backups | ม.6 "พลเมืองดิจิทัล" | careful handling of data (weak link: title only, say so) |
| Phase 1-4 fading help | ม.4 "การแยกส่วนและสร้างใหม่" / abstraction | from natural language to formal syntax |

I found nothing about how many periods per week or per term a school gives this subject. Do not write "ชั่วโมงเรียน X คาบ" as a fact. Write lesson plans as "คาบละ 50 นาที (ปรับได้)" and label 50 minutes as an assumption.

## 2. Evidence for the game's design choices (use as "why", with honest strength)

1. Zhou, Wang, Qian (2021), "Learning From Errors: Exploring the Effectiveness of Enhanced Error Messages in Learning to Program", Frontiers in Psychology 12:768962, https://pmc.ncbi.nlm.nih.gov/articles/PMC8669433/ (doi 10.3389/fpsyg.2021.768962).
   68 seventh graders in one Chinese middle school, Python, 14 weeks. Enhanced error messages did **not** reduce errors, improve debugging or exam scores vs raw messages (enhanced group even had a higher rate of one error type, 27.1% vs 23.2%). Authors suggest students may not read them, and raise productive failure.
   Meaning for LamShell: the decoder/notebook that explains errors is a bet, not a proven win. The game's own metrics (decoder use, repeated-error rate) are the right way to check; the teacher guide should say "this is unproven, watch the numbers". Also supports a design change: make the student **say in their own words** what the error means before showing the Thai explanation (see brief 2-3).
   Limits: one school, Python not shell, 7th graders.
2. Marceau, Fisler, Krishnamurthi (2011), "Mind Your Language: On Novices' Interactions with Error Messages", SPLASH Onward!, page read: https://cs.brown.edu/~sk/Publications/Papers/Published/mfk-mind-lang-novice-inter-error-msg/
   Abstract: studies of beginners with DrRacket error messages conclude messages often fail to convey information accurately to students. Meaning: real bash errors are written for experts, which is exactly why LamShell splits them into who / about what / why. Supports keeping the split. I did not read the body.
3. Herrera and Ward (2005), "Training Wheels for the Command Line", HCII 2005, abstract page: https://www.cs.utep.edu/nigel/abstracts/herrera
   22 lower-division CS students, simple Unix tasks, tool vs Unix book vs bare command line. Most preferred the tool; abstract says they tended to learn more with it. Small study, university students. Supports the "fading help" idea in general. Do not quote numbers beyond the 22.

I did not find any study about Thai students and the terminal. Do not claim one exists.

## 3. Accessibility checks (names only verified)

WCAG 2.2 criteria worth checking, names from https://www.w3.org/WAI/WCAG22/quickref/ : 1.4.1 Use of Color, 1.4.3 Contrast (Minimum), 1.4.4 Resize Text, 2.1.1 Keyboard, 2.2.1 Timing Adjustable, 2.3.1 Three Flashes or Below Threshold. (I read names, not the full criteria text; the agent must open the page before stating thresholds such as 4.5:1.)
aria-live: https://developer.mozilla.org/en-US/docs/Web/Accessibility/ARIA/Guides/Live_regions : marks a region whose changes screen readers announce; `polite` waits, `assertive` interrupts and should be rare.

Repo state (grep):
- `static/index.html:49` already has `<section id="feed" aria-live="polite">`. Good.
- ARIA otherwise is thin: only a few `aria-label`s (sound button, Piki tab, Piki search). `#cmd` input (index.html:80) has no label/aria-label; the prompt text `#plabel` is not tied to it.
- `prefers-reduced-motion` handled in `style.css:41` and `:427` (check that the 3D cutscene and shake animations respect it too).
- Idle-timer hint ("เงียบไป 70 วินาที", CHANGELOG 2026-11-10) is a timing feature: check it does not interrupt typing, and that nothing is time-limited (WCAG 2.2.1).
- Colour: prompt colours and the error/ok colours should not be the only signal (1.4.1). Not yet checked in code.
- Teacher dashboard (`static/teacher.html`, `teacher.js`) has no link to a teacher guide, and no printable view.

## 4. Repo facts the brief relies on

- 44 levels, ids in `static/js/levels.js`: tutorials `0.5 1.5 2.5 3.5`; phase 1: `1-1`..`1-9`; phase 2: `2-1`..`2-9`; phase 3: `3-1`..`3-8`; phase 4: `4-1`..`4-8`; bridge `B1`..`B5`; rescue `R1`..`R4`; final `LAST`. (Do not rename ids: saves.)
- Each level has `mission`, `steps`, `hint1`, `solution`, `cards`, `outro` (Thai), so a teacher guide can be generated by reading levels.js, not typed by hand.
- Checkpoint quizzes after phases 1-4, 5 questions, 80% pass (README, CHANGELOG 2026-09-27).
- Teacher dashboard sections: ห้องเรียน, นักเรียน, คะแนน, ประวัติ, ด่าน, error, ประโยคที่แปลไม่ได้, แบบทดสอบ, ตัวชี้วัด, CSV (teacher.html nav).
- Online version (GitHub Pages) = dictionary mode, nothing saved, no accounts: good for a school with no server, but no dashboard. The guide must explain both set-ups.
- README claims "94 mistakes ... same error" tested with coreutils 9.11 / bash 5.3 (not re-verified; deno not installed). Guide must not repeat the number as new fact; link to README.
- Safe-by-design: all in browser, nothing breaks the real computer. This answers the teacher's first fear (and it is true by design).

## Brief for agent 2

Rules reminder: Thai plain text, no emoji, no invented stats/codes/school names, no AI-model names or trailers, files for teachers go in `teacher/` at repo root, never `docs/`. Keep level ids and localStorage keys. Do not touch error texts in shell.js.

### Step 1 (do first; pure documents, no game code)

1. `teacher/README.md` (Thai): index of the guide, who it is for (ครูวิทยาการคำนวณ / ครูคอมพิวเตอร์ ม.4-6), 3 ways to run it (online dictionary mode; local server `./lamshell`; classroom network access per `--setup`), what students need (a browser; sound optional; WebGL for cutscenes, else cutscenes are skipped per CHANGELOG 2026-11-10). Why: teachers need one entry point. Source: README.md, CHANGELOG.
2. `teacher/guide.md`: teacher guide. Sections: what the game teaches in one page (the 10 commands, 4 phases + bridge + rescue); what students will find hard (the ones the CHANGELOG already names: `|`, `2>/dev/null`, `./`, `xargs`); what teachers should say and not say ("ลองผิดได้ เครื่องจริงไม่พัง"); how to use the dashboard (ติด > 5 นาที is flagged, the ห้องเรียน view); PDPA/consent: describe only what the game already does (username + hashed password + consent step; no real names). Do not invent a legal statement. Why: asked in the round brief. Source: levels.js, teacher.js, README.
3. `teacher/curriculum-map.md`: the table in section 1 above, verbatim IPST chapter titles with the three URLs, plus the honest statement "no ม.4-6 title mentions OS/CLI/Linux; use as enrichment". Add a line: "รหัสตัวชี้วัดให้ครูตรวจจากหนังสือ สสวท. ฉบับปรับปรุง 2560 เอง; เอกสารนี้ไม่ได้ยืนยันรหัส". Why: the owner forbids invented curriculum codes. Source: IPST pages.
4. `teacher/lesson-plans.md` (or one file per phase: `lesson-phase1.md` .. `lesson-phase4.md`, `lesson-bridge-rescue.md`): for each phase give objective (from level `mission`/`outro`), levels used (by id), a flow in minutes labelled "สมมติคาบละ 50 นาที ปรับได้", teacher prompts, common mistakes, a 5-minute exit question. Draw content from levels.js so the lesson matches the game. Per phase: Phase 1 = 0.5, 1-1..1-9 (about 2 sessions); Phase 2 = 1.5, 2-1..2-9; Phase 3 = 2.5, 3-1..3-8; Phase 4 = 3.5, 4-1..4-8; Bridge B1-B5; Rescue R1-R4 + LAST. Do not promise how long a class takes unless measured; say "ครูจับเวลาเองรอบแรก".

### Step 2 (assessment and classroom materials)

5. `teacher/worksheets.md` + `teacher/exit-tickets.md`: printable, plain-text, no emoji. One worksheet per phase, paper-only (no computer), e.g. "อ่าน error นี้: ใครบ่น / เรื่องอะไร / เพราะอะไร" using the real error format the game teaches (`mkdir: cannot create directory 'backup': File exists` is the game's 1-4 case; copy only text that the game really prints, check with `LC_ALL=C bash -c` first). Exit tickets: 3 questions each, answers in a separate answer-key section. Why: error reading is the selling point, and Zhou et al. (section 2.1) suggest students may skip explanations, so ask them to explain in their own words before checking.
6. `teacher/rubric.md`: assessment rubric with 4 levels per criterion. Criteria must be things the game can observe or a teacher can see: (a) reads error (who/about what/why), (b) types exact syntax without help, (c) looks before deleting (the game already records "look-before-delete rate"), (d) uses help appropriately (hints/Piki/decoder). Tie each to dashboard fields that exist (stars per level, quiz %, stuck flag). Do not invent score cut-offs except those already in the game (80% quiz pass, stars). Say rubric weights are suggestions.
7. `teacher/classroom-flow.md`: before class (check network, make accounts, test sound, headphones), first 10 minutes script, during (when to intervene: use the stuck flag; "ครูเป็นคำใบ้ที่ 4" is the dashboard's own wording in teacher.js header comment), after (exit ticket, CSV export). Pair work option (driver/navigator) labelled as a suggestion, not a researched claim.
8. `teacher/accessibility.md`: honest checklist of what works and what does not (section 3), including keyboard-only play, sound optional (voice is extra, text always shown? verify in game.js before claiming), reduced motion, WebGL missing = cutscene skipped. Only state what the code does.

### Step 3 (game changes; small, safe, test each by running the simulator or a short `python3 server.py` you kill)

9. `static/index.html:80`: give `#cmd` an accessible name (`aria-label="พิมพ์คำสั่ง"`). One line, zero risk. Source: WCAG 2.1.1 / name-role-value idea; MDN aria-live page for the feed.
10. Error decoder prompt: in phase 3-4 (`game.js` decoder/notebook), before revealing the Thai "who / about what / why", let the student click which part is who/what/why (or type one line), then show the answer. Why: Zhou et al. found plain enhanced messages did not help, and the game's key claim is error reading. Log it as a new event only if sync.js already supports arbitrary event types; keep old events unchanged. Mark clearly as experiment in CHANGELOG (Thai).
11. `static/teacher.html` + `teacher.js`: add one nav link "คู่มือครู" pointing to the repo `teacher/` folder on GitHub (`https://github.com/cjpsms/lamshell/tree/main/teacher`; check the repo name from README before using) and a "พิมพ์" CSS for the stars/students tables (`@media print` in `teacher.css`). Why: teachers want the guide where they work, and paper reports.
12. Check the idle hint timer (70 s) against WCAG 2.2.1 (https://www.w3.org/WAI/WCAG22/quickref/): it only offers help and never blocks input. If it steals focus from `#cmd`, fix.
13. `CHANGELOG.md`: one Thai entry for the round (what was added to `teacher/`, why), no model names, no trailer.
14. README.md and README.th.md: one line each under Features linking to `teacher/README.md` ("Teacher guide"). Do not add statistics.

Lowest priority (only if time): a printable "บัตรคำสั่ง" (one page, the 10 commands with the Windows comparison already used in game: e.g. `sudo` = Run as administrator), generated from the Piki text so it cannot drift.

## Open questions for the lead reviewer (agent 3)
- Someone with the printed หนังสือ สสวท. 2560 should confirm indicator codes. If a PDF text tool becomes available (e.g. Python with a PDF library already installed), re-try the three sources listed in section 0. I did not install anything.
- Should `teacher/` guide files be Thai only? Owner rule says teacher-facing text is Thai; English can stay in README.md only.
