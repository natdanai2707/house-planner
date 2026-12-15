# แผน bake lightmap ใน Blender (ยังไม่ทำ)

ใช้เมื่อโหมดเรียลไทม์ + path tracing ยังไม่พอ ทำบน PC ของเจ้าของบ้าน

1. ส่งออกฉาก: เพิ่มปุ่ม (หรือสคริปต์ Playwright) เรียก `GLTFExporter` ส่งออกทุก layer ของบ้าน (ไม่รวมเฟอร์นิเจอร์ลอยตัว) เป็น `house.glb` ชื่อ mesh = `FLOOR|category|material`
2. Blender 4.x: import GLB, Smart UV Project ช่อง UV2 (margin 0.002) ทีละ mesh, ตั้ง Cycles GPU, แสงตามเวลา 10:00 (sun + sky texture Nishita ละติจูด 7°N) และ 20:00 (ดาวน์ไลท์ 3000K ตาม data/house-data.json `lights`)
3. Bake: Diffuse (direct + indirect, ไม่มี color) 2048 px ต่อชั้น 2 ชุด (กลางวัน/กลางคืน) denoise OIDN
4. Export GLB กลับ ใส่ lightmap เป็น texture ช่อง UV2 แล้วในเว็บใช้ `material.lightMap` + `lightMapIntensity` ไล่ระหว่างชุดกลางวัน/กลางคืนตามสไลเดอร์เวลา (lerp ใน shader)
5. ข้อจำกัด: เฟอร์นิเจอร์ที่ย้ายได้ไม่อยู่ใน lightmap (ใช้ AO + แสงเรียลไทม์ต่อ), แก้ data แล้วต้อง bake ใหม่
6. ขนาดไฟล์โดยประมาณ: geometry ~3 MB + lightmap 4 ภาพ x 2048 (KTX2) ~6 MB
