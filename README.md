# House Planner · บ้าน B8 The Olive Nature Park

แอป 3D สำหรับวางแผนจัดเฟอร์นิเจอร์ บ้าน 2 ชั้นแบบ B8 สร้างจากแบบก่อสร้างจริง (Vite + TypeScript + Three.js)

**ใช้งานออนไลน์:** https://natdanai2707.github.io/house-planner/

## ใช้งาน
- **มุมมอง** 3D (ค่าเริ่มต้น) · แปลน 2D พร้อมกริดและขนาด · เดิน (WASD + เมาส์ / จอยสติ๊กบนมือถือ, ชนผนัง, ขึ้นบันไดได้)
- **ตัดหน้า** สไลเดอร์ความสูง, ปุ่ม ชั้น 1 / ชั้น 2 / ทั้งหลัง, หลังคาซ่อนเองเมื่อตัด, โหมดผนังเตี้ย ~1.0 ม.
- **ห้อง** เลือกจากเมนูด้านบน กล้องซูมไปที่ห้อง
- **เฟอร์นิเจอร์** เพิ่มจากคลัง ลากย้าย (สแนป 50 มม. + ชิดผนัง) หมุน 90° หรืออิสระ แก้ ก×ล×ส และสี เตือนเมื่อชนผนัง/บิลท์อิน/ชิ้นอื่น บังวงเปิดประตู และแสดงระยะทางเดินที่เหลือ
- **บิลท์อิน** ล็อกตำแหน่ง ซ่อน/แสดงได้ · ม่าน/มู่ลี่ ซ่อน/แสดงได้
- **แสงและไฟ** (ปุ่มรูปดวงอาทิตย์มุมขวาล่าง หรือกด `L`) สไลเดอร์เวลา 05:00 ถึง 23:30 ตำแหน่งดวงอาทิตย์คำนวณจริงที่หาดใหญ่ (ละติจูด 7°N วันที่ปัจจุบัน) · ไฟภายใน อัตโนมัติ/เปิด/ปิด · โคม 61 ดวงตามแบบไฟฟ้า E-11 (ชั้น 1) และ E-15 (ชั้น 2) · แสดงตำแหน่งโคมบนแปลน · สรุปจำนวนดวงและลูเมนรายห้อง · เปิดด้วยเวลาที่ต้องการได้ที่ `?t=20`
- **ภาพเหมือนจริง** ในแผงแสงและไฟ: path tracing (นิ่งกล้องแล้วภาพคมขึ้นเรื่อยๆ) บันทึก PNG ได้ · คุณภาพภาพ สูง/ประหยัด (มือถือเริ่มที่ประหยัด)
- **วัดระยะ** คลิก 2 จุด แสดงเป็น มม.
- **ไฟล์** บันทึกหลายเลย์เอาต์ในเบราว์เซอร์, ส่งออก/นำเข้า JSON, บันทึกภาพ PNG, ย้อนกลับ/ทำซ้ำ (Ctrl+Z / Ctrl+Y)
- คีย์ลัด: `R` หมุน 90°, `Delete` ลบ, ลูกศร ขยับ 50 มม. (Shift = 10 มม.), `M` วัด, `Esc` ยกเลิก

## ข้อมูล
โมเดลทั้งหมดสร้างจาก `data/house-data.json` ไม่มีพิกัดฝังในโค้ด แก้ข้อมูลแล้วสร้างใหม่:

```bash
npm run data     # tools/build_house_data.py -> data/house-data.json
npm run dev      # เปิดที่ http://localhost:5173
npm run build    # dist/ สำหรับ GitHub Pages
```

- แบบ: `input/plans/` · เรนเดอร์: `input/renders/` · สารบัญแบบ: `docs/sheet-index.md`
- ข้อสงสัยและสิ่งที่ประมาณ: `docs/issues.md`
- ความเหมือนจริง (PROMPT-2): `docs/realism/` คะแนนก่อน/หลังรายเฟส `docs/realism/scores.md` · แผน bake: `docs/bake-plan.md`
- ขั้นที่ 1 (สกัดข้อมูล): `docs/step1/`
- โคมไฟ: `python3 tools/lighting/extract.py` อ่านสัญลักษณ์สีจาก As-Built หน้า 78 (E-11) และ 82 (E-15) -> `tools/extracted/lights-raw.json` แล้ว `tools/lights.py` จัดเข้าห้องและความสูงฝ้า

## ตรวจก่อนส่ง (ขั้นที่ 3)
ต้องรัน preview ก่อน (Chromium ของ Playwright):

```bash
npm run build && npm run serve:check   # http://localhost:4173 (เปิดค้างไว้อีกหน้าต่าง)
npm run check:dims      # docs/check-dimensions.md วัดโมเดลด้วย ray เทียบข้อมูล ±10 มม.
npm run check:capture   # docs/overlay-fl1.png, overlay-fl2.png, docs/elevations/A-17..A-20.png
npm run check:fitcams   # ฟิตกล้องเรนเดอร์ -> tools/extracted/camera-fit.json (แล้ว npm run data)
npm run check:compare   # docs/compare.html เรนเดอร์ | โมเดล
npm run test:e2e        # docs/tests/e2e-results.md
```

## โครงสร้างโค้ด
- `src/build/house.ts` สร้างพื้น ผนังเจาะช่องเปิด เสา คาน บันได ราว กระบะต้นไม้ กันสาด หลังคา ระแนง รั้ว ประตูหน้าต่าง บิลท์อิน สุขภัณฑ์ ม่าน
- `src/furniture/catalog.ts` เฟอร์นิเจอร์แบบพาราเมตริก
- `src/app/furniture.ts` สถานะ ชน/ประตู/ระยะทางเดิน สแนป undo/redo
- `src/app/walk.ts` โหมดเดิน
- `src/main.ts` ฉาก มุมมอง UI
