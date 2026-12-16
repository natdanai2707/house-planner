# สรุปขั้นที่ 1: ข้อมูลบ้านจากแบบ

สร้างจาก `data/house-data.json` ด้วย `tools/step1_tables.py` ห้ามแก้ไฟล์นี้ด้วยมือ

ความเชื่อมั่น: **measured** = มีตัวเลขในแบบ, **scaled** = วัดจากเวกเตอร์ ±20 มม., **estimate** = ตีความ/ประมาณ ต้องตรวจ

แปลนวาดใหม่เทียบต้นฉบับ: เปิด `docs/step1/index.html` (SVG จากข้อมูล ซ้าย / A-12, A-13 ขวา / ภาพซ้อนทับ)


## 1. ห้อง

| id | ชั้น | ห้อง | ระดับพื้น | ฝ้าสูง | กล่องขอบเขต x0,y0 → x1,y1 | กว้าง x ลึก (กล่อง) | ขนาดในแบบ | พื้นที่ ตร.ม. | พื้น/ฝ้า | conf |
|---|---|---|---|---|---|---|---|---|---|---|
| fl1_dining | FL1 | ทานอาหาร | +0.40 | 2.90 | 100,2500 → 3850,6300 | 3.75 x 3.80 | 7.60 x 3.80 | 14.2 | 3 / 2 | scaled |
| fl1_living | FL1 | รับแขก/พักผ่อน | +0.40 | 2.90 | 3850,2500 → 7700,6500 | 3.85 x 4.00 |  | 15.0 | 3 / 2 | scaled |
| fl1_kitchen | FL1 | ครัว | +0.40 | 2.88 | 8000,2500 → 10800,6600 | 2.80 x 4.10 | 2.80 x 4.00 | 11.5 | 3 / 3 | scaled |
| fl1_wash | FL1 | ซักล้าง | +0.30 | - | 7900,-500 → 10900,2400 | 3.00 x 2.90 | 3.10 x 2.90 | 8.1 | 4 / 4 | scaled |
| fl1_hall | FL1 | โถง | +0.40 | 2.90 | 3900,6700 → 7850,8500 | 3.95 x 1.80 | 5.60 x 1.80 | 6.9 | 3 / 2 | scaled |
| fl1_corridor | FL1 | ทางเดินห้องนอน 1 | +0.40 | 2.60 | 2200,6400 → 3900,10450 | 1.70 x 4.05 |  | 5.1 | 3 / 2 | scaled |
| fl1_bath2 | FL1 | ห้องน้ำ 2 (บน) | +0.37 | 2.60 | 0,6400 → 2100,8000 | 2.10 x 1.60 | 2.10 x 1.60 | 3.4 | 5 / 3 | scaled |
| fl1_basin | FL1 | อ่างล้างมือหน้าห้องน้ำ | +0.40 | 2.60 | 0,8100 → 2100,9400 | 2.10 x 1.30 |  | 2.7 | 3 / 2 | estimate |
| fl1_bath1 | FL1 | ห้องน้ำ 1 (ล่าง) | +0.37 | 2.60 | 100,9400 → 2100,10400 | 2.00 x 1.00 | 2.60 x 2.20 | 2.0 | 5 / 3 | scaled |
| fl1_shaft_w | FL1 | ช่องท่อ/ชาฟท์ | +0.40 | - | -600,9500 → 0,10200 | 0.60 x 0.70 |  | 0.4 | - / - | scaled |
| fl1_bedroom1 | FL1 | ห้องนอน 1 | +0.40 | 2.90 | 100,10450 → 3900,13800 | 3.80 x 3.35 | 3.90 x 3.30 | 12.7 | 6 / 2 | scaled |
| fl1_closet_hall | FL1 | ตู้เก็บของโถง (D16) | +0.40 | 2.90 | 3400,7900 → 3880,8500 | 0.48 x 0.60 |  | 0.3 | 3 / 2 | scaled |
| fl1_garage_store | FL1 | เก็บของโรงรถ (D12) | +0.33 | 2.90 | 3400,8700 → 3880,9600 | 0.48 x 0.90 |  | 0.4 | 4 / 1 | scaled |
| fl1_porch | FL1 | ชานหน้าประตู +0.33 | +0.33 | 2.93 | 3900,8700 → 6040,9600 | 2.14 x 0.90 |  | 1.9 | 1 / 1 | scaled |
| fl1_landing | FL1 | ชานพักบันได +0.76 | +0.76 | - | 6040,8400 → 7240,9500 | 1.20 x 1.10 | 1.20 x 1.10 | 1.3 | 2 / 2 | scaled |
| fl1_ramp | FL1 | ทางลาด/ลานบริการ | +0.10 | - | 8000,6700 → 10800,8200 | 2.80 x 1.50 | 2.40 x 1.50 | 4.2 | 1 / 4 | scaled |
| fl1_store | FL1 | เก็บของใต้บันได | +0.30 | 2.03 | 9600,8400 → 10800,9500 | 1.20 x 1.10 |  | 1.3 | 4 / 1 | scaled |
| fl1_carport | FL1 | จอดรถ | +0.15 | 2.93 | 4000,9600 → 12400,14600 | 8.40 x 5.00 | 8.40 x 5.00 | 42.0 | 1 / 1 | scaled |
| mz_study | MEZZ | ชั้นลอย | +3.28 | 3.52 | 4900,9700 → 10700,12300 | 5.80 x 2.60 | 5.80 x 2.55 | 14.4 | 6 / 2 | scaled |
| mz_balcony | MEZZ | ระเบียงชั้นลอย | +3.18 | - | 4900,12350 → 10500,13600 | 5.60 x 1.25 | 5.60 x 1.30 | 7.0 | 4 / 4 | scaled |
| fl2_bedroom3 | FL2 | ห้องนอน 3 | +4.00 | 2.80 | -600,2500 → 7700,8650 | 8.30 x 6.15 | 7.60 x 4.00 x 4.20 | 38.7 | 6 / 2 | scaled |
| fl2_bath4 | FL2 | ห้องน้ำ 4 | +3.97 | 2.70 | 8000,900 → 10800,4100 | 2.80 x 3.20 | 2.80 x 3.20 | 9.0 | 5 / 3 | scaled |
| fl2_walkin | FL2 | แต่งตัว | +4.00 | 2.80 | 8000,4300 → 10800,6600 | 2.80 x 2.30 | 2.10 x 2.40 | 6.4 | 6 / 2 | scaled |
| fl2_hall | FL2 | โถง | +4.00 | 2.80 | 3450,6700 → 6550,9300 | 3.10 x 2.60 | 3.20 x 2.60 | 6.3 | 6 / 2 | scaled |
| fl2_bedroom2 | FL2 | ห้องนอน 2 | +4.00 | 2.80 | 100,8100 → 4800,13050 | 4.70 x 4.95 | 3.00 x 4.90 x 4.60 | 15.3 | 6 / 2 | scaled |
| fl2_bath3 | FL2 | ห้องน้ำ 3 | +3.97 | 2.70 | -600,8750 → 1700,11650 | 2.30 x 2.90 | 2.30 x 2.85 | 5.8 | 5 / 2 | scaled |
| fl2_balcony_n | FL2 | ระเบียงทิศเหนือ | +3.90 | - | 0,1500 → 7300,2300 | 7.30 x 0.80 | 0.90 | 5.8 | 4 / 4 | scaled |
| fl2_balcony_sw | FL2 | ระเบียงห้องนอน 2 | +3.90 | - | 0,13150 → 4750,13800 | 4.75 x 0.65 | 0.70 | 3.1 | 4 / 4 | scaled |

## 2. ประตูหน้าต่าง

ตำแหน่งเป็นกล่องในแปลน (มม.) ความสูงเป็นระดับ z จาก ±0.00

| id | รหัส | ชั้น | ตำแหน่ง x0,y0 → x1,y1 | กว้างในแปลน | กว้างตามตาราง | สูงตามตาราง | ขอบล่าง z | ขอบบน z | การเปิด | กรอบ | conf | หมายเหตุ |
|---|---|---|---|---|---|---|---|---|---|---|---|---|
| fl1_d1 | D1 | FL1 | 7850,6750 → 7950,8250 | 1.50 | 2.9 | 2.8 | +0.40 | +6.25 | swing+fixed | อลูมิเนียม ORG/PREMIER Semi  | estimate | ผนังกระจกสูงถึง +6.25 เหนือบันได ความกว้างบนแปลน 1.50 ไม่ตรงตาราง 2.90 ดู issues |
| fl1_d2 | D2 | FL1 | 4380,8500 → 5380,8700 | 1.00 | 1.0 | 2.25 | +0.40 | +2.65 | swing | ประตูเหล็ก/โรงงาน พร้อมกุญแจ | scaled | ประตูทางเข้าหลัก |
| fl1_d3 | D3 | FL1 | 9800,8200 → 10700,8400 | 0.90 | 0.9 | 1.95 | +0.30 | +2.25 | swing | อลูมิเนียม ORG/PREMIER Semi  | scaled | ห้องเก็บของใต้บันได |
| fl1_d4 | D4 | FL1 | 7900,5450 → 8000,6450 | 1.00 | 1.0 | 2.25 | +0.40 | +2.65 | slide | อลูมิเนียม ORG/PREMIER Semi  | scaled | บานเลื่อนกระจก ครัว-โถง ราง x 2.90 vary |
| fl1_d5 | D5 | FL1 | 2200,7800 → 3300,7900 | 1.10 | 1.0 | 2.25 | +0.40 | +2.65 | swing | ไม้ HDF ลามิเนต หนา 40 มม. | estimate | ตำแหน่ง/ทิศเปิดอ่านจากเส้นโค้งไม่ชัด ดู issues |
| fl1_d5_1 | D5.1 | FL1 | 2100,6420 → 2200,7350 | 0.93 | 1.0 | 2.25 | +0.37 | +2.62 | swing | ไม้ทนน้ำ | estimate | ตารางระบุ ห้องน้ำ 1 แต่แปลนอยู่ที่ห้องน้ำบน (ห้องน้ำ 2) ดู issues |
| fl1_d6 | D6 | FL1 | 5650,6450 → 7700,6600 | 2.05 | 2.5 | 2.25 | +0.40 | +2.65 | slide | อลูมิเนียมกรอบบรอนซ์ กระจกใส | estimate | 2 บานเลื่อนเก็บเข้าช่องผนังคู่ x 3900..5600 |
| fl1_d7a | D7 | FL1 | 225,2300 → 3725,2500 | 3.50 | 3.5 | 2.9 | +0.40 | +3.30 | slide+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | ผนังกระจกทิศเหนือ ห้องทานอาหาร |
| fl1_d7b | D7 | FL1 | 4050,2300 → 7550,2500 | 3.50 | 3.5 | 2.9 | +0.40 | +3.30 | slide+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | ผนังกระจกทิศเหนือ ห้องรับแขก |
| fl1_d8 | D8 | FL1 | 8600,2300 → 10200,2500 | 1.60 | 1.6 | 2.25 | +0.40 | +2.65 | slide | อลูมิเนียม ORG/PREMIER Semi  | scaled | ครัว-ซักล้าง |
| fl1_d9 | D9 | FL1 | 2560,6300 → 3760,6400 | 1.20 | 1.2 | 2.25 | +0.40 | +2.65 | pocket_slide | ไม้ | scaled | ความสูงไม่ได้ระบุชัด ใช้ 2.25 |
| fl1_d10 | D10 | FL1 | 9600,9500 → 10700,9600 | 1.10 | 1.1 | 2.3 | +0.15 | +2.45 | double_swing | อลูมิเนียม ORG/PREMIER Semi  | scaled | บน 2.00 + เกล็ด 0.30 |
| fl1_d12 | D12 | FL1 | 3880,8750 → 3980,9550 | 0.80 | 0.75 | 2.9 | +0.33 | +3.23 | bifold | อลูมิเนียม | scaled | บาน 2.00 + เกล็ด 0.90 |
| fl1_d14 | D14 | FL1 | -100,10700 → 100,12600 | 1.90 | 1.9 | 2.25 | +0.40 | +2.65 | slide | อลูมิเนียม ORG/PREMIER Semi  | scaled |  |
| fl1_d15 | D15 | FL1 | -100,2725 → 100,5525 | 2.80 | 2.8 | 2.9 | +0.40 | +3.30 | slide | อลูมิเนียม ORG/PREMIER Semi  | scaled | ห้องทานอาหาร ทิศตะวันตก |
| fl1_d16 | D16 | FL1 | 3880,7900 → 3980,8500 | 0.60 | 0.6 | 2.9 | +0.40 | +3.30 | bifold | ไม้ | scaled | บาน 2.00 + เกล็ด 0.90 |
| fl1_d11a | D11A | FL1 | 2100,9450 → 2200,10350 | 0.90 | 0.9 | 2.25 | +0.37 | +2.62 | slide | ไม้ | scaled | ตารางระบุใช้ที่ห้องน้ำ 2,3 |
| fl1_w1 | W1 | FL1 | 6050,9450 → 7750,9550 | 1.70 | 1.7 | 1.23 | +1.66 | +2.89 | fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | วัดสูงจากชานพัก +0.76 |
| fl1_w2 | W2 | FL1 | 2950,13800 → 3750,13900 | 0.80 | 0.8 | 2.0 | +0.65 | +2.65 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled |  |
| fl1_w3 | W3 | FL1 | 8050,6550 → 10250,6650 | 2.20 | 2.2 | 2.0 | +0.65 | +2.65 | fixed+awning | อลูมิเนียม ORG/PREMIER Semi  | scaled |  |
| fl1_w4 | W4 | FL1 | 7990,2350 → 8490,2450 | 0.50 | 0.5 | 2.0 | +0.65 | +2.65 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled |  |
| fl1_w5a | W5 | FL1 | -100,6800 → 0,7900 | 1.10 | 1.1 | 2.0 | +0.62 | +2.62 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | ห้องน้ำบน |
| fl1_w5b | W5 | FL1 | -100,8450 → 0,9550 | 1.10 | 1.1 | 2.0 | +0.62 | +2.62 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | โซนอ่างล้างมือ/ห้องน้ำล่าง |
| fl2_d1_upper | D1 | FL2 | 7900,6700 → 8000,8300 | 1.60 | - | - | +4.00 | +6.25 | fixed | อลูมิเนียม ORG/PREMIER Semi  | estimate | กระจกส่วนบนของ D1 ต่อจากชั้น 1 |
| fl2_glass_stair_n | GL | FL2 | 7950,8200 → 10700,8300 | 2.75 | - | - | +4.00 | +6.25 | fixed | อลูมิเนียม ORG/PREMIER Semi  | estimate | ผนังกระจกเหนือบันได (เส้นกรอบมีเสาเอ็นที่ x 8700, 9500, 10500) ไม่มีในตาราง |
| fl2_d5_br3 | D5 | FL2 | 4230,6550 → 5230,6650 | 1.00 | 1.0 | 2.25 | +4.00 | +6.25 | swing | ไม้ HDF ลามิเนต หนา 40 มม. | scaled |  |
| fl2_d5_br2 | D5 | FL2 | 3300,8150 → 3400,9150 | 1.00 | 1.0 | 2.25 | +4.00 | +6.25 | swing | ไม้ HDF ลามิเนต หนา 40 มม. | scaled |  |
| fl2_d11 | D11 | FL2 | 8700,4100 → 9700,4300 | 1.00 | 1.0 | 2.85 | +3.97 | +6.87 | slide | ไม้ | scaled |  |
| fl2_d13 | D13 | FL2 | 150,2300 → 2450,2500 | 2.30 | 2.3 | 2.25 | +4.00 | +6.25 | slide | อลูมิเนียม ORG/PREMIER Semi  | scaled |  |
| fl2_d17 | D17 | MEZZ | 4900,12250 → 10500,12350 | 5.60 | 5.6 | 2.8 | +3.28 | +7.58 | slide+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | บานเลื่อน 4.40 + ช่องแสงตาย 1.05, ช่องแสงบนถึง 4.30 vary |
| fl2_d18 | D18 | FL2 | 800,13000 → 4700,13100 | 3.90 | 3.9 | 2.4 | +4.00 | +6.40 | slide+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | เลื่อน 2.10 + ตาย 1.65 + ช่องแสงบน 0.65 vary |
| fl2_d19 | D19 | FL2 | 700,11600 → 1600,11700 | 0.90 | 0.9 | 2.25 | +3.97 | +6.22 | swing | ไม้ | scaled |  |
| fl2_d20 | D20 | FL2 | 4000,2300 → 7000,2500 | 3.00 | 3.0 | 2.25 | +4.00 | +6.25 | slide | อลูมิเนียม ORG/PREMIER Semi  | scaled | ตารางระบุ 'ห้องนอน 4' แต่อยู่ที่ห้องนอน 3 |
| fl2_d21 | D21 | FL2 | 3650,2550 → 3750,5450 | 2.90 | 2.9 | 2.8 | +4.00 | +6.80 | slide_partition | อลูมิเนียม ORG/PREMIER Semi  | estimate | ผนังกระจกบานเลื่อน กั้นโซนดูทีวี (ตะวันตก) กับโซนเตียง (ตะวันออก) ยืนยันโดยเจ้าของบ้าน ตอนเปิดเก็บซ้อนที่ y 5400..6450 |
| fl2_w6_bath3 | W6 | FL2 | -100,10400 → 100,10900 | 0.50 | 0.5 | 0.5 | +5.77 | +6.27 | awning | อลูมิเนียม ORG/PREMIER Semi  | scaled |  |
| fl2_w7 | W7 | FL2 | -100,5300 → 100,5900 | 0.60 | 0.6 | 2.0 | +4.25 | +6.25 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled |  |
| fl2_w8 | W8 | FL2 | 7800,1050 → 8000,2350 | 1.30 | 1.3 | 2.0 | +4.22 | +6.22 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | ตารางระบุ 'ห้องน้ำ 5' แต่อยู่ห้องน้ำ 4 โซนอ่าง |
| fl2_w9a | W9 | FL2 | 6800,6550 → 7700,6650 | 0.90 | 0.9 | 2.0 | +4.25 | +6.25 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | มองลงช่องโล่งบันได |
| fl2_w9b | W9 | FL2 | 9200,6550 → 10100,6650 | 0.90 | 0.9 | 2.0 | +4.25 | +6.25 | awning+fixed | อลูมิเนียม ORG/PREMIER Semi  | scaled | ห้องแต่งตัว มองออกลานบริการ |
| fl2_walkin_open | OPEN | FL2 | 7700,5500 → 8000,6500 | 1.00 | - | - | +4.00 | +6.25 | open |  | scaled | ช่องเปิดเข้าห้องแต่งตัวจากห้องนอน 3 (render 11) |

## 3. Built-in

| id | ห้อง | รายการ | กล่อง x0,y0 → x1,y1 | กว้าง x ลึก | สูง z (จากพื้นห้อง) | วัสดุ | สี | ที่มา | conf |
|---|---|---|---|---|---|---|---|---|---|
| bi_tv_wall_living | fl1_living | ผนังทีวีขาว มุมโค้ง + ตู้บน | 7300,3400 → 7700,5600 | 0.40 x 2.20 | 0.00..2.90 | ลามิเนตขาวด้าน | #BCAF9B | render 01 | estimate |
| bi_fluted_cab_living_n | fl1_living | ตู้สูงกระจกลอน | 7250,2550 → 7700,3400 | 0.45 x 0.85 | 0.00..2.40 | กระจกลอนสีชา กรอบดำ | #C2A47B | render 01 | estimate |
| bi_fluted_cab_living_s | fl1_living | ตู้สูงกระจกลอน | 7250,5600 → 7700,6450 | 0.45 x 0.85 | 0.00..2.40 | กระจกลอนสีชา กรอบดำ | #C2A47B | render 01 | estimate |
| bi_pantry | fl1_dining | ตู้ pantry: ตู้สูงไม้ + ตู้บนกระจก + เคาน์เตอร์ขาว | 200,5700 → 2500,6300 | 2.30 x 0.60 | 0.00..2.40 | ลามิเนตไม้/ขาว | #D3BC9F | render 01, 02 | estimate |
| bi_kitchen_hob_run | fl1_kitchen | เคาน์เตอร์ฝั่งเตา (ตู้ล่างไม้ ท็อปควอตซ์) | 10200,2600 → 10800,5100 | 0.60 x 2.50 | 0.00..0.90 | ลามิเนตไม้ + ท็อปควอตซ์ | #D3BC9F | A-15, render 04 | estimate |
| bi_kitchen_hob_uppers | fl1_kitchen | ตู้บนขาว + บานกระจกลอน | 10450,2600 → 10800,5100 | 0.35 x 2.50 | 1.50..2.30 | ลามิเนตขาว/กระจกลอน | #BCAF9B | render 04 | estimate |
| bi_kitchen_tall | fl1_kitchen | ตู้สูงไม้ + ช่องตู้เย็นดำ | 10200,5100 → 10800,6500 | 0.60 x 1.40 | 0.00..2.40 | ลามิเนตไม้ | #D3BC9F | A-15, render 04 | estimate |
| bi_kitchen_sink_run | fl1_kitchen | เคาน์เตอร์ฝั่งซิงก์ (ซิงก์ดำ) | 8000,2600 → 8600,4900 | 0.60 x 2.30 | 0.00..0.90 | ลามิเนตไม้ + ท็อปควอตซ์ | #D3BC9F | A-15, render 05 | estimate |
| bi_kitchen_sink_uppers | fl1_kitchen | ตู้บนขาว + ชั้นเปิดไฟ LED | 8000,2600 → 8350,4900 | 0.35 x 2.30 | 1.50..2.30 | ลามิเนตขาว | #BCAF9B | render 05 | estimate |
| bi_kitchen_laundry | fl1_kitchen | ช่องเครื่องซักผ้า + ตู้สูงราวแขวน | 8000,4900 → 8600,5400 | 0.60 x 0.50 | 0.00..2.40 | ลามิเนตขาว/ไม้ | #BCAF9B | A-12 (ช่อง 0.80), render 05 | scaled |
| bi_bath2_vanity | fl1_bath2 | ตู้ลอยไม้ ท็อปหินดำ อ่างวางบน + กระจกกลม | 1300,6900 → 2100,7400 | 0.80 x 0.50 | 0.45..0.85 | ไม้ + หินดำ | #957F65 | A-37, render 03 | estimate |
| bi_bath2_counter | fl1_bath2 | เคาน์เตอร์คอนกรีต ท็อปหินสังเคราะห์ | 100,7700 → 2100,7950 | 2.00 x 0.25 | 0.00..0.85 | คอนกรีต + หินสังเคราะห์ | #2D2926 | A-37 | scaled |
| bi_basin_counter | fl1_basin | เคาน์เตอร์อ่างล้างมือ | 100,8100 → 2100,8450 | 2.00 x 0.35 | 0.00..0.85 | คอนกรีต + หินสังเคราะห์ | #2D2926 | A-12 | scaled |
| bi_br1_wardrobe | fl1_bedroom1 | ตู้เสื้อผ้าบานกระจกลอน กรอบดำ | 3300,10550 → 3900,11800 | 0.60 x 1.25 | 0.00..2.40 | กระจกลอนสีชา กรอบดำ | #C2A47B | A-15, render 07 | estimate |
| bi_br1_dresser | fl1_bedroom1 | โต๊ะแป้ง + ตู้บนขาว มุมโค้ง | 3400,11800 → 3900,12900 | 0.50 x 1.10 | 0.00..2.40 | ลามิเนตขาว/ไม้ | #BCAF9B | render 07 | estimate |
| bi_br1_headboard | fl1_bedroom1 | แผงหัวเตียงไม้ | 500,13700 → 2500,13800 | 2.00 x 0.10 | 0.00..1.30 | ลามิเนตไม้ | #D3BC9F | render 08 | estimate |
| bi_altar | fl1_hall | ผนังหิ้งพระไม้ โค้งเว้า ไฟซ่อน | 4000,6700 → 5600,7000 | 1.60 x 0.30 | 0.00..2.60 | ไม้ | #C6B092 | render 09 | estimate |
| bi_closet_hall | fl1_closet_hall | ชั้นในตู้เก็บของ | 3400,7900 → 3880,8500 | 0.48 x 0.60 | 0.00..2.90 | ลามิเนตขาว | #BCAF9B | A-12 | scaled |
| bi_mezz_bookcase | mz_study | ตู้หนังสือกระจก + ตู้บนขาว + ตู้สูงขาว | 4900,9800 → 5300,12200 | 0.40 x 2.40 | 0.00..2.60 | ลามิเนตขาว + กระจก | #BCAF9B | render 10 | estimate |
| bi_br3_tv_wall | fl2_bedroom3 | ผนังทีวีขาว มุมโค้ง + ตู้บน | 100,2700 → 400,5200 | 0.30 x 2.50 | 0.00..2.80 | ลามิเนตขาว | #BEB099 | render 11, A-16 | estimate |
| bi_br3_bed | fl2_bedroom3 | เตียงไม้ลอย ไฟใต้ฐาน | 5680,2950 → 7550,5150 | 1.87 x 2.20 | 0.00..0.45 | ลามิเนตไม้ | #D3BC9F | A-16, render 12 | scaled |
| bi_br3_headboard | fl2_bedroom3 | ผนังหัวเตียงขาว + แผงบุหัวเตียง + โต๊ะข้างเตียงลอย | 7550,2700 → 7700,5400 | 0.15 x 2.70 | 0.00..2.80 | ลามิเนตขาว | #BCAF9B | render 12 | estimate |
| bi_br3_dresser | fl2_bedroom3 | โต๊ะแป้ง + กระจก ปลายโค้ง | 3750,5500 → 4200,6500 | 0.45 x 1.00 | 0.00..2.00 | ลามิเนตไม้/ขาว | #D3BC9F | render 13 | estimate |
| bi_br3_wardrobe | fl2_bedroom3 | ตู้โชว์กระจก + ตู้เสื้อผ้าสูงไม้ | 5250,6000 → 6150,6600 | 0.90 x 0.60 | 0.00..2.60 | ลามิเนตไม้ + กระจก | #D3BC9F | render 13 | estimate |
| bi_br3_desk | fl2_bedroom3 | โต๊ะทำงาน + ตู้บนขาว + ชั้นไฟ LED | 6150,6050 → 7700,6600 | 1.55 x 0.55 | 0.00..2.60 | ลามิเนตไม้/ขาว | #D3BC9F | render 12, 13 | estimate |
| bi_br3_nook_closet | fl2_bedroom3 | ตู้เสื้อผ้าเปิด ราวแขวน (มุม nook) | -600,8050 → 1700,8650 | 2.30 x 0.60 | 0.00..2.40 | ลามิเนตไม้ | #D3BC9F | render 11 (มองผ่านช่องเปิด) | estimate |
| bi_walkin_open_e | fl2_walkin | ตู้เปิดไม้ ราวแขวน ตะแกรงกางเกง | 10200,4350 → 10800,6500 | 0.60 x 2.15 | 0.00..2.40 | ลามิเนตไม้ | #D3BC9F | A-16, render 14, 15 | estimate |
| bi_walkin_fluted_w | fl2_walkin | ตู้บานกระจกลอน | 8000,5500 → 8600,6500 | 0.60 x 1.00 | 0.00..2.40 | กระจกลอนสีชา กรอบดำ | #C2A47B | render 16 | estimate |
| bi_walkin_mirror | fl2_walkin | กระจกเงาเต็มตัว | 8000,4350 → 8030,4900 | 0.03 x 0.55 | 0.10..2.10 | กระจกเงา | - | render 15 | estimate |
| bi_br2_bed | fl2_bedroom2 | เตียงไม้ลอย + ผนังหัวเตียงขาว | 2800,10700 → 4800,12600 | 2.00 x 1.90 | 0.00..0.45 | ลามิเนตไม้ | #D3BC9F | A-16, render 17 | estimate |
| bi_br2_desk | fl2_bedroom2 | โต๊ะทำงานโค้ง + ตู้บนไม้โค้ง | 1800,8100 → 3300,8700 | 1.50 x 0.60 | 0.00..2.40 | ลามิเนตไม้ | #D3BC9F | render 17, 19 | estimate |
| bi_br2_tall_white | fl2_bedroom2 | ตู้สูงขาว มุมโค้ง | 1800,8700 → 2400,9300 | 0.60 x 0.60 | 0.00..2.40 | ลามิเนตขาว | #BCAF9B | render 19 | estimate |
| bi_br2_wardrobe | fl2_bedroom2 | ตู้เสื้อผ้าบานกระจกลอน | 1800,9300 → 2400,11600 | 0.60 x 2.30 | 0.00..2.40 | กระจกลอนสีชา | #C2A47B | render 18, 20 | estimate |

### สุขภัณฑ์

| id | ห้อง | ชนิด | ตำแหน่ง | ที่มา | conf |
|---|---|---|---|---|---|
| fx_b2_wc | fl1_bath2 | wc | [650, 7100] | A-12, A-37 | scaled |
| fx_b2_basin | fl1_bath2 | basin | [1700, 7150] | A-12, A-37 | scaled |
| fx_basin_out | fl1_basin | basin | [1100, 8280] | A-12 | scaled |
| fx_b1_wc | fl1_bath1 | wc | [600, 9950] | A-12, A-36 | scaled |
| fx_b1_shower | fl1_bath1 | shower | [1700, 9850] | A-36 | scaled |
| fx_b3_shower | fl2_bath3 | shower | [200, 8950] | A-13, A-38 | scaled |
| fx_b3_wc | fl2_bath3 | wc | [400, 10100] | A-13, A-38 | scaled |
| fx_b3_basin | fl2_bath3 | basin_counter | [100, 10800, 700, 11500] | A-13, A-38 | scaled |
| fx_b4_tub | fl2_bath4 | bathtub | [8300, 1100, 10200, 1950] | A-13, A-39 | scaled |
| fx_b4_basin | fl2_bath4 | basin_counter | [8050, 2750, 8650, 3950] | A-13, A-39 | scaled |
| fx_b4_wc | fl2_bath4 | wc | [10300, 3500] | A-13, A-39 | scaled |
| fx_b4_basin2 | fl2_bath4 | basin_counter | [9800, 2450, 10700, 2700] | A-13 | estimate |

### เฟอร์นิเจอร์ลอยตัว (layout เริ่มต้น A-15, A-16)

| id | ห้อง | ชนิด | กล่อง | สูง | เปิดใช้ | หมายเหตุ |
|---|---|---|---|---|---|---|
| ff_dining_table | fl1_dining | dining_table | [700, 3650, 3100, 4600] | 750 | ใช่ | โต๊ะ 8 ที่นั่ง 2.40 x 0.95 ตามเรนเดอร์ (เจ้าของบ้านเลือก) A-15 เป็นโต๊ะ 2.00 x 0.80 |
| ff_dining_chairs_n | fl1_dining | chair_row | [750, 3150, 3050, 3650] | 800 | ใช่ |  |
| ff_dining_chairs_s | fl1_dining | chair_row | [750, 4600, 3050, 5100] | 800 | ใช่ |  |
| ff_sofa_l | fl1_living | sofa_l | [4300, 2900, 5000, 5200] | 800 | ใช่ |  |
| ff_armchair_a | fl1_living | armchair | [5100, 2900, 6200, 3600] | 800 | ใช่ |  |
| ff_armchair_b | fl1_living | armchair | [5600, 3700, 6200, 5000] | 800 | ใช่ |  |
| ff_br1_bed | fl1_bedroom1 | bed | [650, 11730, 2350, 13730] | 450 | ใช่ |  |
| ff_br1_side_a | fl1_bedroom1 | side_table_round | [600, 11800, 1000, 12200] | 500 | ใช่ |  |
| ff_br1_side_b | fl1_bedroom1 | side_table_round | [2350, 11800, 2750, 12200] | 500 | ใช่ |  |
| ff_br1_armchair | fl1_bedroom1 | armchair_round | [3000, 12300, 3800, 13100] | 750 | ใช่ |  |
| ff_br1_desk | fl1_bedroom1 | desk | [700, 10700, 1200, 11200] | 750 | ใช่ |  |
| ff_car_1 | fl1_carport | car | [4300, 10200, 6100, 14400] | 1500 | ใช่ |  |
| ff_car_2 | fl1_carport | car | [6600, 10200, 8500, 14400] | 1600 | ใช่ |  |
| ff_car_3 | fl1_carport | car | [10000, 10200, 11800, 14400] | 1600 | ใช่ |  |
| ff_br3_bench | fl2_bedroom3 | bench | [4730, 3080, 5320, 5090] | 450 | ใช่ | ม้านั่งปลายเตียง |
| ff_br3_sofa | fl2_bedroom3 | sofa | [2420, 3290, 3220, 5110] | 800 | ใช่ |  |
| ff_br3_lounge | fl2_bedroom3 | lounge_chair | [1060, 2530, 1990, 3500] | 800 | ใช่ |  |
| ff_br3_coffee | fl2_bedroom3 | coffee_table | [1380, 3710, 2080, 4920] | 400 | ใช่ |  |
| ff_br3_console | fl2_bedroom3 | console | [85, 2970, 490, 4900] | 750 | ไม่ | แทนด้วย built-in bi_br3_tv_wall ตำแหน่งเดียวกัน |
| ff_br3_nook_chair | fl2_bedroom3 | armchair | [300, 6900, 1100, 7700] | 800 | ใช่ |  |
| ff_br2_armchair | fl2_bedroom2 | armchair_round | [3000, 9400, 3600, 10200] | 750 | ใช่ |  |
| ff_mezz_desk | mz_study | desk_long | [5800, 11300, 8800, 11900] | 750 | ใช่ |  |
| ff_mezz_chairs | mz_study | chair_row | [6000, 10800, 8600, 11250] | 800 | ใช่ |  |

## 4. วัสดุและสี

### Palette ที่ใช้ในโมเดล

| key | HEX | ค่าดิบจากเรนเดอร์ | ที่มา | conf |
|---|---|---|---|---|
| wall_interior | `#E6DED2` | #918371 | render 08 (ปรับความสว่าง) | estimate |
| wall_bath_tile | `#A9A398` | #958D7E | render 03 | estimate |
| floor_tile_fl1 | `#E0D6CC` |  | render 04 | scaled |
| floor_wood_fl2 | `#D7BC91` |  | render 11 | scaled |
| floor_wood_mezz | `#E0D1BC` |  | render 10 | scaled |
| floor_bath | `#34312D` |  | render 03 | scaled |
| ceiling | `#F1ECE4` | #B8AB9E | render 04 (ปรับ) | estimate |
| cabinet_white | `#E9E2D6` | #BCAF9B | render 04 (ปรับ) | estimate |
| wood_oak | `#D3BC9F` |  | render 04 | scaled |
| quartz_top | `#E9DCCA` |  | render 05 | scaled |
| black_stone | `#2D2926` |  | render 03 | scaled |
| fluted_glass | `#C2A47B` |  | render 15 | scaled |
| frame_bronze | `#7C705F` |  | render 09 | scaled |
| altar_wood | `#C6B092` |  | render 09 | scaled |
| ext_wall | `#E8D9BF` | #D7B478 | ภาพปก A-01 (แสงเย็น ปรับ) | estimate |
| ext_planter | `#E1D9CF` |  | ภาพปก A-01 | scaled |
| ext_soffit_louvre | `#DEC593` |  | ภาพปก A-01 | scaled |
| fence_bronze | `#827D62` |  | ภาพปก A-01 | scaled |
| glass_green | `#9DB8B0` |  | A-03 (กระจกเขียวตัดแสง) | estimate |
| roof_metal | `#5E5A55` |  | ไม่มีในแบบ/เรนเดอร์ | estimate |

### รายห้อง

| ห้อง | ผนัง | พื้น | ฝ้า | legend ผนัง |
|---|---|---|---|---|
| fl1_dining | wall_interior | floor_tile_fl1 | ceiling |  |
| fl1_living | wall_interior | floor_tile_fl1 | ceiling |  |
| fl1_kitchen | wall_interior | floor_tile_fl1 | ceiling | 4 |
| fl1_hall | wall_interior | floor_tile_fl1 | ceiling |  |
| fl1_corridor | wall_interior | floor_tile_fl1 | ceiling |  |
| fl1_bath1 | wall_bath_tile | floor_bath | ceiling | 6 |
| fl1_bath2 | wall_bath_tile | floor_bath | ceiling | 6 |
| fl1_bedroom1 | wall_interior | floor_wood_fl2 | ceiling |  |
| fl1_carport | ext_wall | ext_planter | ext_soffit_louvre |  |
| mz_study | wall_interior | floor_wood_mezz | ceiling |  |
| fl2_bedroom3 | wall_interior | floor_wood_fl2 | ceiling |  |
| fl2_bedroom2 | wall_interior | floor_wood_fl2 | ceiling |  |
| fl2_walkin | wall_interior | floor_wood_fl2 | ceiling |  |
| fl2_hall | wall_interior | floor_wood_fl2 | ceiling |  |
| fl2_bath3 | wall_bath_tile | floor_bath | ceiling | 6 |
| fl2_bath4 | wall_bath_tile | floor_bath | ceiling | 6 |
| exterior | ext_wall |  |  |  |

### Legend ตามรายการประกอบแบบ (A-03)

- **wall**: 1 อิฐมวลเบาฉาบเรียบทาสีเทา; 2 อิฐมวลเบาฉาบเรียบทาสีครีม; 3 บล็อกช่องลม ALH 29x9 หนา 9 ซม.; 4 อิฐแดงฉาบ (ครัว); 5 ยิปซัม 10 มม. โครงเคร่า ทาสีเทา; 6 อิฐมวลเบา + กระเบื้องพอร์ซเลน 30x60; 7 โมเสก COTTO 30x30; 8 เสาเหล็ก ทาสีกันไฟ
- **floor**: 1 พอร์ซเลนกันลื่น; 2 บันได Smart Matt 22 มม.; 3 พอร์ซเลน 60x60 ขึ้นไป; 4 พอร์ซเลน 30x60 กันลื่น; 5 พอร์ซเลน 60x60 กันลื่น; 6 ไวนิลลายไม้ Smart click Vista 5 มม.; 7 หญ้า; 8 COTTO 30x30
- **ceiling**: 1 ท้องพื้นทาสี; 2 ยิปซัม 9 มม.; 3 ยิปซัมกันชื้น; 4 SCG Weather Block (ภายนอก)
- **paint**: exterior Jotun Jotashield Ultra Clean; interior Jotun Majestic True Beauty; ceiling Jotun Essence Easy Ceiling; colour เลือกภายหลัง (ไม่มีรหัสสีในแบบ)

ค่า HEX เป็น median ของ patch ในเรนเดอร์ แสงวอร์มและเงาทำให้ค่าเข้มกว่าสีจริง ค่าเพดาน/ผนังขาวในเรนเดอร์มืดกว่าจริงมาก จึงใช้ค่าปรับ (adjusted) สำหรับโมเดลและเก็บค่าดิบไว้เทียบ

ภาพ patch ที่ sample: `docs/img/color-samples.png`


## 5. ระดับ

| ชื่อ | z (ม.) |
|---|---|
| road | +0.00 |
| ramp | +0.10 |
| carport | +0.15 |
| wash_yard | +0.30 |
| store_under_stair | +0.30 |
| porch_033 | +0.33 |
| bath_fl1 | +0.37 |
| shower_fl1 | +0.35 |
| fl1 | +0.40 |
| landing_low | +0.76 |
| landing_mid | +2.56 |
| mezz_balcony | +3.18 |
| mezz | +3.28 |
| slab_sw | +3.13 |
| planter_top_a | +3.58 |
| planter_top_b | +3.63 |
| balcony | +3.90 |
| shower_fl2 | +3.95 |
| bath_fl2 | +3.97 |
| fl2 | +4.00 |
| top_beam | +7.20 |
| roof_top | +8.66 |

## 6. จำนวนรายการ

- rooms: 28
- walls: 139
- columns: 39
- openings: 40
- builtins: 33
- fixtures: 12
- furniture: 23
- walls conf estimate (snap ไม่ได้ทั้งสองข้าง): 35
