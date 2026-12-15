# รูปแบบไฟล์ถอดค่า built-in (docs/builtins/<ไฟล์แบบ>.md)

พิกัดท้องถิ่นของชิ้น (มม.) มองตั้งฉากเข้าหาผนังที่ตู้ติด:
- u = ระยะตามแนวผนัง จากปลายซ้ายสุดของชิ้น (มองจากในห้อง) ไปทางขวา
- z = ความสูงจากพื้นสำเร็จ
- d = ระยะจากผิวผนังออกมาในห้อง (0 = ชิดผนัง)

ไฟล์ markdown มี: หัวข้อ, ตารางทุกค่าที่อ่านได้ (ค่า / แหล่ง: แบบ, คำนวณ, มาตรฐาน, ประมาณ), บริบทซ้าย-ขวา (ผนัง ประตู หน้าต่าง ที่เห็นในแบบ), ข้อสังเกต/ข้อขัดแย้ง และบล็อก ```json ตามนี้:

```json
{
  "file": "17-fl1-kitchen-sink-wall.jpg",
  "title": "ครัว ผนังซิงก์",
  "overall": {"w": 2750, "h": 2600, "d": 600},
  "context": {"left": "เสาผนังสั้น แล้วประตูกระจก", "right": "ประตูกระจกเลื่อนออกนอก", "ceiling_h": null},
  "elements": [
    {"id": "base1", "name": "ตู้ล่างลิ้นชัก", "type": "carcass", "u": [0, 625], "z": [100, 860], "d": [0, 600], "finish": "dark_wood", "src": "แบบ"},
    {"id": "base1_dr1", "type": "drawer", "u": [0, 625], "z": [700, 860], "d": [580, 600], "finish": "dark_wood", "handle": "none", "src": "ประมาณ"}
  ],
  "issues": ["..."]
}
```

type: carcass (กล่องตัวตู้), door (บาน), drawer (หน้าลิ้นชัก), open_niche (ช่องเปิดโล่ง: u/z/d คือช่องว่างภายใน), shelf (ชั้น), top (ท็อป/เคาน์เตอร์), toe_kick (ฐานเว้า), panel (แผงผนัง/แผงข้าง/ระแนง), led (แถบไฟ), rod (ราวแขวน), pants_rack, mirror, glass_door (บานกระจก/กระจกลอน ระบุ finish), appliance (ตู้เย็น เครื่องล้างจาน เตา ฮูด ระบุ note), sink, bed_platform, headboard, curved (ชิ้นโค้ง ระบุ radius และด้านที่โค้งใน note), socket (ปลั๊ก)
finish: dark_wood (ไม้เข้มวอลนัทอมเทา), light_wood (ไม้อ่อน), white (ขาวด้าน), stone_grey (หินเทาลายเส้น), stone_white, black, glass_clear, glass_fluted, mirror, metal, fabric
handle: none (push/ไม่มี), groove_top, groove_side, j_pull, bar_vertical, bar_horizontal, recessed
