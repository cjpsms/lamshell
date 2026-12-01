// Checkpoint quizzes (design doc: mastery gate). After phases 1-4, ป้าเซิร์ฟ -- the school server herself -- checks
// the player before opening the next zone: 5 questions drawn from the phase's bank, 4/5 (80%) to pass. Questions
// ask what a command does and what a real error means (the game's selling point). Every error line below is the
// exact text the game's shell prints, and every question is about something a level of that phase (or before) taught.
const PICK = 5, PASS = 4;

export const CHECKPOINTS = {
  1: {
    title: 'เช็กพอยต์ 1: ภาษาไทยมั่วได้',
    intro: [
      ['serv', 'สวัสดีจ้ะ ป้าคือป้าเซิร์ฟ เครื่องเซิร์ฟเวอร์ของโรงเรียนนี้เอง'],
      ['serv', 'ก่อนป้าจะเปิดประตูโซนถัดไป ขอเช็กหน่อยว่าหนูจำคำสั่งที่น้องล่ามแปลให้ได้แค่ไหน ห้าข้อ ถูกสี่ข้อก็ผ่านจ้ะ'],
    ],
    pass: [['serv', 'เก่งมากจ้ะ ป้าเปิดประตูให้แล้ว ไปต่อได้เลย']],
    bank: [
      { id: '1a', q: 'คำสั่งนี้ทำอะไร?', code: 'ls', a: 'ดูรายชื่อไฟล์และโฟลเดอร์ในห้องนี้',
        x: ['เข้าไปอยู่ในโฟลเดอร์ที่ระบุไว้', 'อ่านเนื้อหาข้างในไฟล์ออกมา', 'ลบไฟล์ทั้งหมดในที่นี้ทิ้งไป'], why: 'ls ย่อมาจาก list = ดูรายชื่อของในห้อง' },
      { id: '1b', q: 'อยากเข้าไปในโฟลเดอร์ teachers_room ต้องพิมพ์อะไร?', a: 'cd teachers_room',
        x: ['ls teachers_room', 'cat teachers_room', 'mv teachers_room'], why: 'cd = change directory = ย้ายไปอยู่ห้องอื่น', mono: true },
      { id: '1c', q: 'error นี้แปลว่าอะไร?', code: "mkdir: cannot create directory 'backup': File exists", a: 'มีชื่อ backup อยู่แล้ว สร้างซ้ำไม่ได้',
        x: ['ไม่มีสิทธิ์สร้างโฟลเดอร์ในที่นี้', 'พิมพ์ชื่อคำสั่ง mkdir ผิดไปหนึ่งตัว', 'โฟลเดอร์ backup ว่างเปล่าไม่มีอะไร'], why: 'File exists = มีอยู่แล้ว' },
      { id: '1d', q: 'error นี้ "ใครบ่น"?', code: 'cat: letter.txt: No such file or directory', a: 'cat',
        x: ['letter.txt', 'ป้าเซิร์ฟ', 'sudo'], why: 'คำแรกก่อนเครื่องหมาย : คือโปรแกรมที่บ่น ส่วนถัดมาคือเรื่องที่บ่น', mono: true },
      { id: '1e', q: 'หลังพิมพ์คำสั่งนี้ ไฟล์ homework.txt ที่เดิมเป็นยังไง?', code: 'cp homework.txt backup/', a: 'ยังอยู่ที่เดิม และมีสำเนาใน backup',
        x: ['หายไป เพราะถูกย้ายไปอยู่ใน backup แทน', 'ถูกเปลี่ยนชื่อไปเป็นชื่อ backup', 'ถูกลบทิ้งไปแล้ว ต้องก๊อปมาใหม่'], why: 'cp = copy ก๊อปไป ต้นฉบับยังอยู่' },
      { id: '1f', q: 'หลังพิมพ์คำสั่งนี้ ไฟล์ class_photo.jpg ที่เดิมเป็นยังไง?', code: 'mv class_photo.jpg photos/', a: 'หายไปจากที่เดิม เพราะย้ายไปอยู่ใน photos',
        x: ['ยังอยู่ที่เดิม และมีสำเนาอยู่ใน photos ด้วย', 'ถูกลบทิ้งถาวร ไม่เหลือที่ไหนเลย', 'กลายเป็นโฟลเดอร์ชื่อ photos ไปแล้ว'], why: 'mv = move ย้ายของ ที่เดิมจึงไม่มีแล้ว' },
      { id: '1g', q: 'เจอ error นี้ ควรทำยังไง?', code: 'cat: exam.txt: Permission denied', a: 'ถ้ามีสิทธิ์จริง ให้ใช้ sudo นำหน้า',
        x: ['พิมพ์ cat exam.txt ซ้ำไปเรื่อยๆ จนกว่าจะเปิดได้', 'สร้างไฟล์ใหม่ชื่อ exam.txt ขึ้นมาแทน', 'เปลี่ยนชื่อไฟล์ก่อนแล้วค่อยเปิดอ่าน'], why: 'Permission denied = ไม่มีสิทธิ์ ของนี้เป็นของ root ต้องใช้ sudo' },
      { id: '1h', q: 'error นี้หมายความว่าอะไร?', code: 'Failed to power off system via logind: Interactive authentication required.', a: 'ต้องใช้สิทธิ์ผู้ดูแล พิมพ์ sudo poweroff',
        x: ['คอมพิวเตอร์เครื่องนี้พังไปแล้ว ซ่อมไม่ได้', 'ต้องปิดโปรแกรมอื่นทั้งหมดก่อนปิดเครื่อง', 'พิมพ์ชื่อคำสั่ง poweroff สะกดผิดไป'], why: 'authentication required = ต้องยืนยันว่าเป็นผู้ดูแล' },
      { id: '1j', q: 'ในคำสั่งนี้ ดอกจัน * หมายถึงอะไร?', code: 'find . -name "*grade*"', a: 'อะไรก็ได้ (ชื่อมี grade อยู่ตรงไหนก็ได้)',
        x: ['เฉพาะไฟล์ที่สำคัญมากๆ ของโรงเรียน', 'ให้ค้นไปทั้งเครื่อง ไม่ใช่แค่ห้องนี้', 'เฉพาะไฟล์ที่ซ่อนอยู่ในห้องเท่านั้น'], why: '* แปลว่า "อะไรก็ได้" *grade* จึงเจอทุกชื่อที่มีคำว่า grade เช่น grades.txt' },
      { id: '1k', q: 'หลังพิมพ์ sudo เครื่องถามรหัสผ่าน พอพิมพ์รหัสแล้วไม่มีอะไรขึ้นจอเลย แปลว่าอะไร?', a: 'ปกติ เครื่องซ่อนรหัส พิมพ์ให้ครบแล้วกด Enter',
        x: ['คีย์บอร์ดเสียแล้ว พิมพ์อะไรไม่ติด', 'รหัสผิด ต้องกด Ctrl+C แล้วเริ่มใหม่', 'เครื่องค้างไปแล้ว ต้องรีสตาร์ตเครื่อง'], why: 'ตอนพิมพ์รหัสผ่าน Linux จะไม่โชว์อะไรเลย แม้แต่ *** เป็นเรื่องปกติ' },
      { id: '1l', q: 'ลบไฟล์ด้วย rm แล้ว ไฟล์ไปอยู่ที่ไหน?', a: 'หายไปเลย ไม่มีถังขยะให้กู้คืน',
        x: ['ไปอยู่ในถังขยะ เอากลับมาได้ทีหลัง', 'ไปอยู่ในโฟลเดอร์ backup ให้อัตโนมัติ', 'ถูกซ่อนไว้ ดูได้ด้วย ls -a'], why: 'rm = remove ลบจริง ไม่มีถังขยะ ก่อนลบจึงต้องดูให้ดี' },
    ],
  },
  2: {
    title: 'เช็กพอยต์ 2: ห้องเรียนน้องล่าม',
    intro: [
      ['serv', 'มาถึงประตูที่สองแล้ว คราวนี้หนูพิมพ์คำสั่งเองมาตลอด ป้าภูมิใจนะ'],
      ['serv', 'ป้าจะถามเรื่องทางเดินในเครื่อง ที่อยู่ของไฟล์ และตัวเลือกหน้าขีด ห้าข้อเหมือนเดิมจ้ะ'],
    ],
    pass: [['serv', 'ผ่านจ้ะ! หนูเดินในเครื่องป้าเป็นแล้ว ประตูเปิดแล้วนะ']],
    bank: [
      { id: '2a', q: 'คำสั่งนี้ทำอะไร?', code: 'pwd', a: 'บอกว่าตอนนี้เราอยู่ที่ไหน (ที่อยู่เต็ม)',
        x: ['เปลี่ยนรหัสผ่านของผู้ใช้เครื่องนี้', 'ดูรายชื่อไฟล์ทั้งหมดในห้องนี้', 'พากลับบ้านของเราทันที'], why: 'pwd = print working directory' },
      { id: '2b', q: 'ตอนนี้อยู่ที่ /home/student/school/lab แล้วพิมพ์ cd .. จะไปอยู่ที่ไหน?', a: '/home/student/school',
        x: ['/home/student', '/ (ราก)', '/home/student/school/lab'], why: '.. = ห้องที่ใหญ่กว่าหนึ่งชั้น', mono: true },
      { id: '2c', q: 'เครื่องหมาย ~ หมายถึงที่ไหน?', a: 'บ้านของเรา (/home/student)',
        x: ['ราก / ที่เป็นจุดเริ่มของทั้งเครื่อง', 'ห้องที่เรายืนอยู่ในตอนนี้เลย', 'ห้องที่เพิ่งออกมาเมื่อกี้นี้'], why: '~ = บ้าน ไม่ว่าอยู่ตรงไหน cd ~ ก็กลับบ้าน' },
      { id: '2d', q: 'ข้อไหนเป็น "ที่อยู่เต็ม" (ใช้ได้จากทุกที่)?', a: '/home/student/school/library',
        x: ['school/library (ไม่มี / นำหน้า)', '../library (ถอยหนึ่งชั้นก่อน)', 'library (ชื่อห้องอย่างเดียว)'], why: 'ที่อยู่เต็มขึ้นต้นด้วย / (เริ่มจากราก) อันอื่นนับจากที่ที่อยู่ตอนนี้', mono: true },
      { id: '2e', q: 'error นี้แปลว่าอะไร?', code: "cp: -r not specified; omitting directory 'club'", a: 'club เป็นโฟลเดอร์ ต้องใส่ -r ถึงก๊อปได้',
        x: ['ไม่มี club อยู่ในห้องที่เรายืนอยู่นี้', 'ไม่มีสิทธิ์ก๊อปของที่ชื่อ club', 'โฟลเดอร์ปลายทางที่จะก๊อปไปไม่มี'], why: 'omitting directory = ข้ามโฟลเดอร์ไป เพราะไม่ได้บอก -r' },
      { id: '2f', q: 'อยากเปลี่ยนชื่อไฟล์ rpeort.txt เป็น report.txt ใช้คำสั่งไหน?', a: 'mv rpeort.txt report.txt',
        x: ['cp rpeort.txt report.txt', 'rm rpeort.txt report.txt', 'cat rpeort.txt report.txt'], why: 'Linux ไม่มีคำสั่งเปลี่ยนชื่อ ใช้ mv ย้ายไปเป็นชื่อใหม่', mono: true },
      { id: '2g', q: 'ในคำสั่งนี้ จุด . หมายถึงอะไร?', code: 'find . -name "*grade*"', a: 'เริ่มค้นจากห้องนี้ และทุกห้องข้างใน',
        x: ['ค้นไปทั่วทั้งเครื่องเลย', 'หาเฉพาะไฟล์ที่มีจุดอยู่ในชื่อ', 'เป็นเครื่องหมายบอกว่าจบคำสั่งแล้ว'], why: 'คำแรกหลัง find คือ "ค้นที่ไหน" . = ที่นี่' },
      { id: '2h', q: 'อยากรู้ว่า ls มีตัวเลือกอะไรบ้าง ต้องพิมพ์อะไร?', a: 'ls --help',
        x: ['ls ?', 'ls help', 'ls -options'], why: '--help เป็นตัวเลือกที่คำสั่งเกือบทุกตัวมี (ls help จะไปหาไฟล์ชื่อ help)', mono: true },
      { id: '2i', q: 'คำสั่งนี้ทำอะไร?', code: 'cat lab/notes/day1.txt', a: 'อ่าน day1.txt ใน lab/notes ได้เลย ไม่ต้อง cd',
        x: ['ต้อง cd เข้า lab/notes ก่อนถึงจะใช้ได้', 'สร้างไฟล์ day1.txt ขึ้นมาใหม่ใน lab/notes', 'ย้ายไฟล์ day1.txt ออกมาไว้ในห้องนี้'], why: 'ใส่ path ไปกับชื่อไฟล์ได้เลย' },
      { id: '2j', q: 'ตอนพิมพ์ ls ชื่อที่เป็นสีฟ้าคืออะไร?', a: 'โฟลเดอร์ (ห้อง) เข้าไปข้างในได้',
        x: ['ไฟล์ธรรมดาที่เปิดอ่านได้เลย', 'ไฟล์ที่ถูกซ่อนไว้ไม่ให้ใครเห็น', 'ไฟล์ที่เป็นของ root เท่านั้น'], why: 'สีฟ้า = ห้อง (cd เข้าไปได้) สีขาว = ของ (ไฟล์ เปิดอ่านด้วย cat)' },
      { id: '2k', q: 'จุดเดียว . หมายถึงที่ไหน?', a: 'ห้องที่เรายืนอยู่ตอนนี้',
        x: ['ห้องที่ใหญ่กว่าหนึ่งชั้น', 'ราก / ของเครื่อง', 'บ้านของเรา'], why: '. = ที่นี่, .. = ถอยออกไปหนึ่งชั้น' },
      { id: '2l', q: 'ตัวเลือก -r ใน cp -r หมายถึงอะไร?', a: 'ทำทั้งโฟลเดอร์ ลงไปทุกชั้นข้างใน',
        x: ['ทำคำสั่งนี้ซ้ำอีกรอบหนึ่ง', 'ย้อนกลับ (reverse) ไปค่าเดิม', 'อ่านอย่างเดียว ห้ามเขียนทับ'], why: '-r = recursive ใช้ได้ทั้ง cp และ rm' },
    ],
  },
  3: {
    title: 'เช็กพอยต์ 3: ชื่อจริง ไส้ภาษาคน',
    intro: [
      ['serv', 'ประตูที่สามแล้วจ้ะ ต่อจากนี้น้องล่ามจะช่วยไม่ได้แล้ว หนูต้องพิมพ์เองทุกตัว'],
      ['serv', 'ป้าเลยต้องมั่นใจก่อนว่าหนูรู้จักตัวเลือกพวกนี้ และอ่าน error เองได้ ห้าข้อนะ'],
    ],
    pass: [['serv', 'ผ่านแล้ว! ต่อจากนี้ยากขึ้นนะ แต่ป้าเชื่อว่าหนูไหว']],
    bank: [
      { id: '3a', q: 'ls -a ต่างจาก ls ยังไง?', a: 'แสดงไฟล์ซ่อน (ชื่อขึ้นต้นด้วยจุด) ด้วย',
        x: ['แสดงเฉพาะที่เป็นโฟลเดอร์เท่านั้น', 'แสดงแบบละเอียด มีขนาดไฟล์ด้วย', 'แสดงโดยเรียงตามตัวอักษรให้'], why: '-a = all ทั้งหมด รวมไฟล์ที่ซ่อน' },
      { id: '3b', q: 'คำสั่งนี้ทำอะไร? (ตอนนี้ยังไม่มีโฟลเดอร์ projects)', code: 'mkdir -p projects/2569/science', a: 'สร้างโฟลเดอร์ซ้อนกันครบทุกชั้นในทีเดียว',
        x: ['error เพราะยังไม่มี projects อยู่ก่อน', 'สร้างแค่โฟลเดอร์ science ชั้นในสุด', 'สร้างเป็นไฟล์ชื่อ science แทน'], why: '-p = parents สร้างชั้นบนที่ยังไม่มีให้ด้วย' },
      { id: '3d', q: 'คำสั่งนี้หาอะไร?', code: 'find . -type f -size +50M', a: 'ไฟล์ (ไม่เอาโฟลเดอร์) ที่ใหญ่เกิน 50MB',
        x: ['ไฟล์ที่เล็กกว่า 50MB ลงไป', 'โฟลเดอร์ที่ชื่อว่า 50M', 'ไฟล์ใหญ่ แล้วลบทิ้งทันที'], why: '-type f = ไฟล์, -size +50M = ใหญ่กว่า 50 เมก' },
      { id: '3e', q: 'ก่อนลบไฟล์หลายไฟล์ ควรทำอะไรก่อน?', a: 'ดูรายชื่อที่จะโดนลบก่อน เช่น ls หรือ find',
        x: ['ลบเลย ถ้าลบผิดก็กู้คืนได้', 'ใส่ -f ท้ายคำสั่ง จะได้ลบเร็วขึ้น', 'ปิดเครื่องแล้วเปิดใหม่ก่อนค่อยลบ'], why: 'rm ในเครื่องจริงไม่มีถังขยะ ลบแล้วหายเลย' },
      { id: '3f', q: 'เจอ error นี้ ต้องแก้ยังไง?', code: "rm: cannot remove 'mua.bin': Permission denied", a: 'ไฟล์เป็นของ root ต้องใช้ sudo rm mua.bin',
        x: ['ใส่ -r ต่อท้ายคำสั่ง rm', 'ไฟล์ไม่มีอยู่จริง ต้องพิมพ์ชื่อใหม่', 'cd ออกไปจากห้องนี้ก่อนแล้วลบ'], why: 'Permission denied = ไม่มีสิทธิ์' },
      { id: '3h', q: 'หลงอยู่ลึกมากใน stage/costumes/hats/red อยากกลับบ้านทีเดียว พิมพ์อะไร?', a: 'cd ~',
        x: ['cd ..', 'cd /', 'ls ~'], why: '~ = บ้าน cd ~ กลับบ้านได้จากทุกที่ (cd .. ถอยแค่ชั้นเดียว)', mono: true },
      { id: '3i', q: 'ไฟล์แบบไหนคือ "ไฟล์ซ่อน" ที่ ls เฉยๆ มองไม่เห็น?', a: 'ไฟล์ที่ชื่อขึ้นต้นด้วยจุด (.)',
        x: ['ไฟล์ที่มีนามสกุล .exe', 'ไฟล์ที่เป็นของ root เท่านั้น', 'ไฟล์ที่ใหญ่เกินกว่า 50MB'], why: 'ชื่อขึ้นต้นด้วยจุด = ซ่อน ต้องใช้ ls -a ถึงจะเห็น' },
      { id: '3j', q: 'จะก๊อปโฟลเดอร์ club ทั้งโฟลเดอร์ไปไว้ใน backup ต้องพิมพ์ข้อไหน?', a: 'cp -r club backup/',
        x: ['cp club backup/', 'mv club backup/', 'mkdir -p club backup/'], why: 'ทั้งโฟลเดอร์ต้องใส่ -r ส่วน mv คือย้าย ของเดิมจะหายไป', mono: true },
      { id: '3k', q: 'ใน Linux นามสกุลไฟล์ (.exe .txt) คืออะไร?', a: 'แค่ส่วนหนึ่งของชื่อ ไม่ได้กำหนดชนิดไฟล์',
        x: ['เป็นตัวกำหนดว่าไฟล์เป็นโปรแกรมหรือเอกสาร', 'ไฟล์ .exe ทุกไฟล์รันเป็นไวรัสได้', 'ต้องใช้คำสั่งพิเศษถึงจะเปลี่ยนได้'], why: 'เปลี่ยน .exe เป็น .txt ก็แค่ mv เปลี่ยนชื่อ เนื้อในเหมือนเดิม' },
    ],
  },
  4: {
    title: 'เช็กพอยต์ 4: เป๊ะทุกตัว',
    intro: [
      ['serv', 'ประตูสุดท้ายก่อนลงโรงงานท่อใต้ดินแล้วจ้ะ'],
      ['serv', 'ข้างล่างนั่นทุกตัวอักษรมีความหมาย ป้าขอดูหน่อยว่าหนูอ่าน error เองได้จริงไหม'],
    ],
    pass: [['serv', 'สุดยอด! หนูอ่าน error เองได้แล้ว ลงไปหาพี่รูทได้เลยจ้ะ']],
    bank: [
      { id: '4a', q: 'พิมพ์ cat my notes.txt แล้วเจอ error สองบรรทัดนี้ เพราะอะไร?', code: 'cat: my: No such file or directory\ncat: notes.txt: No such file or directory', a: 'ชื่อมีช่องว่าง cat เลยนึกว่าเป็นสองไฟล์',
        x: ['ไฟล์ my notes.txt ไม่มีอยู่ในห้องนี้จริงๆ', 'ไม่มีสิทธิ์อ่านไฟล์นี้ ต้องใช้ sudo', 'cat เปิดอ่านไฟล์ .txt ไม่ได้'], why: 'ช่องว่างแบ่งคำ ต้องครอบชื่อด้วย "..."' },
      { id: '4b', q: 'จะอ่านไฟล์ชื่อ my notes.txt ต้องพิมพ์ข้อไหน?', a: 'cat "my notes.txt"',
        x: ['cat my notes.txt', '"cat my notes.txt"', 'cat my_notes.txt'], why: 'ครอบเฉพาะชื่อที่มีช่องว่างด้วย "..."', mono: true },
      { id: '4c', q: 'error นี้แปลว่าอะไร?', code: 'bash: LS: command not found', a: 'Linux แยกตัวเล็กตัวใหญ่ ต้องเป็น ls ตัวเล็ก',
        x: ['เครื่องนี้ไม่มีคำสั่ง ls ติดตั้งไว้', 'ห้องนี้ว่างเปล่า ไม่มีไฟล์ให้ดู', 'ต้องใช้ sudo นำหน้าคำสั่งนี้'], why: 'LS กับ ls เป็นคนละชื่อกันในสายตาของ Linux' },
      { id: '4d', q: 'error นี้แปลว่าอะไร?', code: "mv: cannot move 'club' to a subdirectory of itself, 'club/old'", a: 'จะย้ายโฟลเดอร์ไปไว้ในตัวมันเอง ซึ่งทำไม่ได้',
        x: ['ไม่มีโฟลเดอร์ club/old อยู่จริง', 'ไม่มีสิทธิ์ย้ายโฟลเดอร์ club', 'โฟลเดอร์ club ว่างเปล่า ย้ายไม่ได้'], why: 'subdirectory of itself = โฟลเดอร์ย่อยของตัวเอง (หลุมดำ)' },
      { id: '4e', q: 'บรรทัด [exit 0] หลังคำสั่ง หมายความว่าอะไร?', a: 'คำสั่งทำสำเร็จ (ถ้าไม่ใช่ 0 แปลว่ามีปัญหา)',
        x: ['คำสั่งที่พิมพ์ไปพังเสียหาย', 'ออกจากเกมนี้ไปแล้วเรียบร้อย', 'ในห้องนี้ไม่มีไฟล์เลยสักไฟล์'], why: 'exit code 0 = สำเร็จ, เลขอื่น = ล้มเหลว' },
      { id: '4g', q: 'พิมพ์ cp scores.csv lab backup/ แล้วเจอ error นี้ ผลคืออะไร?', code: "cp: -r not specified; omitting directory 'lab'", a: 'scores.csv ก๊อปไปแล้ว แต่ lab ไม่ถูกก๊อป',
        x: ['ไม่มีอะไรถูกก๊อปไปเลยสักอย่าง', 'ก๊อปครบทั้งสองอย่าง ไม่มีอะไรตกหล่น', 'lab ถูกลบทิ้งไปเลยแทนที่จะก๊อป'], why: 'error บอกแค่ lab ที่ถูกข้าม ของอื่นทำไปแล้ว อ่านให้ครบว่าบ่นเรื่องอะไร' },
      { id: '4h', q: 'ls -l ต่างจาก ls ยังไง?', a: 'แสดงแบบละเอียด: สิทธิ์ เจ้าของ ขนาด วันที่',
        x: ['แสดงไฟล์ที่ซ่อนอยู่ด้วยทั้งหมด', 'แสดงแค่บรรทัดเดียวเท่านั้น', 'ลบไฟล์ที่มีชื่อยาวเกินไปทิ้ง'], why: '-l = long listing' },
      { id: '4i', q: 'error นี้แปลว่าอะไร?', code: 'bash: cd: exam_room: Not a directory', a: 'exam_room เป็นไฟล์ ไม่ใช่โฟลเดอร์ เข้าไม่ได้',
        x: ['ไม่มี exam_room อยู่ในที่นี้เลย', 'ไม่มีสิทธิ์เข้าไปใน exam_room', 'exam_room เป็นโฟลเดอร์ที่ว่างเปล่า'], why: 'Not a directory = อันนี้ไม่ใช่ห้อง ls ดูก่อนว่าอันไหนเป็นโฟลเดอร์ (สีฟ้า)' },
      { id: '4j', q: 'พิมพ์ mkdir เฉยๆ แล้วเจอ error นี้ เพราะอะไร?', code: "mkdir: missing operand\nTry 'mkdir --help' for more information.", a: 'ไม่ได้บอกว่าจะสร้างอะไร (ลืมใส่ชื่อ)',
        x: ['มีโฟลเดอร์ชื่อนี้อยู่แล้วในห้อง', 'ไม่มีสิทธิ์สร้างโฟลเดอร์ในห้องนี้', 'ต้องใส่ -p ต่อท้ายทุกครั้งที่ใช้'], why: 'missing operand = ขาดของที่ต้องใส่ต่อท้าย' },
      { id: '4k', q: 'error นี้แปลว่าอะไร?', code: "cp: missing destination file operand after 'scores.csv'\nTry 'cp --help' for more information.", a: 'ลืมบอกว่าจะก๊อปไปไว้ที่ไหน (ปลายทาง)',
        x: ['ไม่มีไฟล์ scores.csv อยู่ในห้อง', 'ลืมใส่ -r ต่อท้ายคำสั่ง cp', 'ไฟล์ scores.csv ใหญ่เกินไป'], why: 'missing destination = ไม่มีปลายทาง cp ต้องบอกเสมอว่า เอาอะไร แล้วไปไว้ที่ไหน' },
      { id: '4l', q: 'หลังพิมพ์คำสั่งแล้วเห็น [exit 127] หมายความว่าอะไร?', a: 'ไม่มีคำสั่งชื่อนี้อยู่ในเครื่อง',
        x: ['คำสั่งนี้ทำสำเร็จเรียบร้อย', 'ไม่มีสิทธิ์ใช้คำสั่งนี้', 'ไฟล์หายไป 127 ไฟล์'], why: '0 = สำเร็จ, 127 = ไม่มีคำสั่งนี้ (command not found)' },
    ],
  },
};

// Lines ป้าเซิร์ฟ says during any quiz (fixed, so they can be voiced).
export const REACT = {
  right: ['ถูกต้องจ้ะ', 'เก่งมาก', 'ใช่เลย'],
  wrong: ['ยังไม่ใช่นะ อ่านคำอธิบายก่อน', 'ผิดไม่เป็นไร อ่านเหตุผลแล้วจำไว้นะ'],
  fail: ['ยังไม่ถึงสี่ข้อจ้ะ ทบทวนข้อที่พลาดแล้วลองใหม่ได้เลย ข้อสอบจะสุ่มใหม่ทุกรอบ'],
};

export const quizLines = () => [
  ...Object.values(CHECKPOINTS).flatMap(c => [...c.intro, ...c.pass]),
  ...Object.values(REACT).flat().map(t => ['serv', t]),
];

const shuffle = a => { a = [...a]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const pickOne = a => a[Math.floor(Math.random() * a.length)];

// One attempt, played in the terminal like everything else: the question is printed, the player types 1-4 at the
// prompt. t = { print(html, cls), ask(promptText) -> Promise<string|null>, say(who, text) }.
// Resolves with { cp, score, total, passed, answers, next: 'continue' | 'retry' | 'back' }.
export async function runQuiz(cp, t) {
  const C = CHECKPOINTS[cp];
  const qs = shuffle(C.bank).slice(0, PICK).map(q => ({ ...q, opts: shuffle([q.a, ...q.x]) }));
  const answers = [];
  t.print(`=== ${esc(C.title)} ===`, 'qz-h');
  t.print(`ตอบ ${PICK} ข้อ พิมพ์เลข 1-4 แล้วกด Enter · ถูก ${PASS} ข้อขึ้นไปเปิดโซนถัดไป`, 'cmt');
  for (const [who, text] of C.intro) t.say(who, text);

  for (let i = 0; i < qs.length; i++) {
    const q = qs[i];
    t.print('&nbsp;');
    t.print(`[${i + 1}/${PICK}] ${esc(q.q)}`, 'qz-q');
    if (q.code) for (const line of q.code.split('\n')) t.print('    ' + esc(line), q.code.includes(': ') ? 'err' : 'out');
    q.opts.forEach((o, k) => t.print(`  ${k + 1}) ${esc(o)}`, 'out'));
    let k;
    for (;;) {
      const v = await t.ask('ตอบ> ');
      if (v === null) return { cp, score: 0, total: PICK, passed: false, answers, next: 'back', quit: true };   // Ctrl+C
      k = parseInt(String(v).trim(), 10) - 1;
      if (k >= 0 && k < q.opts.length) break;
      t.print('พิมพ์เลข 1-4 เท่านั้น', 'cmt');
    }
    const ok = q.opts[k] === q.a;
    answers.push({ id: q.id, q: q.q, chosen: q.opts[k], ok });
    if (ok) t.print(`✓ ถูกต้อง  <span class="a-gray">${esc(q.why)}</span>`, 'qz-ok');
    else t.print(`✗ ยังไม่ใช่ คำตอบคือ ${q.opts.indexOf(q.a) + 1}) ${esc(q.a)}  <span class="a-gray">${esc(q.why)}</span>`, 'qz-no');
    t.say('serv', pickOne(ok ? REACT.right : REACT.wrong));
  }

  const score = answers.filter(a => a.ok).length;
  const passed = score >= PASS;
  t.print('&nbsp;');
  t.print(`คะแนน ${score}/${PICK}  ${passed ? 'ผ่านเช็กพอยต์ ประตูโซนถัดไปเปิดแล้ว' : `ยังไม่ผ่าน (ต้อง ${PASS} ข้อขึ้นไป)`}`, passed ? 'qz-ok' : 'qz-no');
  for (const [who, text] of passed ? C.pass : REACT.fail.map(x => ['serv', x])) t.say(who, text);
  const r = { cp, score, total: PICK, passed, answers };
  if (passed) {
    const v = await t.ask('กด Enter เพื่อไปต่อ ');
    return { ...r, next: v === null ? 'back' : 'continue' };
  }
  const v = await t.ask('ลองใหม่ไหม? ข้อจะสุ่มใหม่ (y/n) ');
  return { ...r, next: v !== null && /^\s*(y|ใช่|$)/i.test(v) ? 'retry' : 'back' };
}
