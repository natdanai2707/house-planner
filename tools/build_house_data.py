"""Compose data/house-data.json (step 1).

Sources
- walls: tools/extracted/walls-fl{1,2}-snapped.json (hatch of A-12/A-13 vectors, faces snapped to outline lines; see wallmask.py, wallrects.py, snapwalls.py)
- columns: red strokes of A-12/A-13 (cols.py) and S-02..S-04
- everything else read off the sheets by eye at 1:75 with the mm grid overlay (crop.py) and typed in below.

Every item carries `src` (sheet) and, where not read from a dimension, `conf` = "measured" | "scaled" | "estimate".
  measured: a written dimension on the drawing
  scaled:   measured off the vector drawing (+-20 mm)
  estimate: inferred (render, typical value); needs review
Coordinates: mm, x from grid A to the right (east on sheet), y from grid 0 downward (toward the street, grid 9).
Z: mm above road level +-0.00 (FFL values in the drawings are metres above the same datum).
"""
import json, os, sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
J = lambda *p: os.path.join(ROOT, *p)

GRID = {
    "x": {"A": 0, "B": 3900, "C": 4800, "D": 6160, "E": 7900, "F": 9500, "G": 9700, "H": 10800},
    "y": {"0": 0, "1": 2400, "2": 6600, "3": 8300, "4": 9600, "5": 9650, "6": 12300, "7": 12700, "8": 13100, "9": 13800},
}

FLOORS = [
    {"id": "FL1", "name": "ชั้น 1", "ffl": 400, "slab_thk": 100, "ceiling_default": 2900, "src": "A-12, A-21..A-23",
     "note": "FFL ภายใน +0.40 / ห้องน้ำ +0.37 (โซนอาบน้ำ +0.35) / จอดรถ +0.15 / ซักล้าง +0.30 / ทางลาด +0.10"},
    {"id": "MEZZ", "name": "ชั้นลอย", "ffl": 3280, "slab_thk": 100, "ceiling_default": 3520, "src": "A-13, A-21..A-23",
     "note": "ฝ้าสูงสุด 4.30 จากพื้นชั้นลอย ตามรูปตัด"},
    {"id": "FL2", "name": "ชั้น 2", "ffl": 4000, "slab_thk": 100, "ceiling_default": 2800, "src": "A-13, A-21..A-23",
     "note": "ห้องน้ำ +3.97 (อาบน้ำ/อ่าง +3.95) / ระเบียง +3.90 / ระเบียงชั้นลอย +3.18"},
    {"id": "ROOF", "name": "หลังคา", "top_beam": 7200, "roof_low": 8380, "roof_high": 8660, "column_top": 8860,
     "src": "A-14, A-17..A-23", "note": "อะเส +7.20, หลังคาสูงสุด +8.66 (A-14 เขียน +8.56 ดู issues)"},
]
LEVELS = {
    "road": 0, "ramp": 100, "carport": 150, "wash_yard": 300, "store_under_stair": 300, "porch_033": 330,
    "bath_fl1": 370, "shower_fl1": 350, "fl1": 400, "landing_low": 760, "landing_mid": 2560,
    "mezz_balcony": 3180, "mezz": 3280, "slab_sw": 3130, "planter_top_a": 3580, "planter_top_b": 3630,
    "balcony": 3900, "shower_fl2": 3950, "bath_fl2": 3970, "fl2": 4000, "top_beam": 7200, "roof_top": 8660,
}

# ---------------- rooms ----------------
def R(id, floor, name, poly, level, ceiling, floor_mat, ceil_mat, src="A-12", conf="scaled", note=None, **kw):
    d = {"id": id, "floor": floor, "name": name, "polygon": poly, "level": level, "ceiling_height": ceiling,
         "floor_finish": floor_mat, "ceiling_finish": ceil_mat, "src": src, "conf": conf}
    if note: d["note"] = note
    d.update(kw)
    return d

ROOMS = [
    # FL1
    R("fl1_dining", "FL1", "ทานอาหาร", [[100, 2500], [3850, 2500], [3850, 6300], [100, 6300]], 400, 2900, 3, 2,
      note="ห้องเดียวกับรับแขก (open plan 7.60 x 3.80) แบ่งเส้นที่ x=3850 เพื่อแยกป้าย", dims_on_drawing={"w": 7600, "d": 3800}),
    R("fl1_living", "FL1", "รับแขก/พักผ่อน", [[3850, 2500], [7700, 2500], [7700, 6500], [5650, 6500], [5650, 6270], [3850, 6270]], 400, 2900, 3, 2),
    R("fl1_kitchen", "FL1", "ครัว", [[8000, 2500], [10800, 2500], [10800, 6600], [8000, 6600]], 400, 2900, 3, 3,
      dims_on_drawing={"w": 2800, "d": 4000}, note="ฝ้าครัว 2900 ตามความสูงตู้บิวท์อิน 16/17 (ชนฝ้าตามภาพหน้างาน) เดิมคำนวณจากรูปตัด 2880", ceiling_conf="builtin"),
    R("fl1_wash", "FL1", "ห้องซักล้าง (ต่อเติม)", [[7900, -275], [10800, -275], [10800, 1600], [10200, 1600], [10200, 2400], [7900, 2400]], 300, None, 4, 4,
      dims_on_drawing={"w": 3100, "d": 2900}, note="ต่อเติมเป็นห้องปิด (เจ้าของบ้าน): ผนัง คสล. 3 ด้าน ลึกถึงแนวกำแพงรั้วหลัง ประตูสวิงด้านตะวันออก (ออกลานหลังบ้าน) และตะวันตก (ออกทางข้างบ้าน) หลังคาอะคริลิค, ช่องชาฟท์ 0.70x0.90 มุมเดิม"),
    R("fl1_patio", "FL1", "ลานหลังบ้าน (ต่อเติม)", [[3900, -425], [7750, -425], [7750, 2300], [3900, 2300]], 300, None, 4, 4,
      conf="estimate", note="ลานใต้หลังคาอะคริลิคหน้ากระจกห้องรับแขก ยาวจากห้องซักล้างถึงแนวเสากลางห้องนั่งเล่น (เสา x 3.90) ลึกถึงแนวกำแพงรั้วหลัง (เจ้าของบ้าน)"),
    R("fl1_hall", "FL1", "โถง", [[3900, 6700], [7850, 6700], [7850, 8400], [6040, 8400], [6040, 8500], [3900, 8500]], 400, 2900, 3, 2,
      ceiling_poly=[[3900, 6700], [6550, 6700], [6550, 8500], [3900, 8500]], ceiling_edge_top=3800,
      dims_on_drawing={"w": 5600, "d": 1800}, note="ฝ้า 2900 ยืนยันโดยเจ้าของบ้าน (แบบบิวท์อิน 20 ระบุ 2900 ถึงฝ้า, หิ้งพระ 21 + ภาพหน้างาน 01 ชนฝ้า) ค่าเดิม 2.23 อ่านผิดจากรูปตัดตอนขั้นที่ 1 ส่วนเหนือบันไดเป็นช่องโล่งสูงถึง +6.25"),
    R("fl1_corridor", "FL1", "ทางเดินห้องนอน 1", [[2200, 6400], [3990, 6400], [3990, 7800], [3370, 7800], [3370, 9650], [3900, 9650], [3900, 10450], [2200, 10450]], 400, 2600, 3, 2,
      conf="scaled", note="กว้าง 1.10 (บน) / 1.70 (ล่าง) ไม่มีป้ายห้อง ใช้วัสดุตามโถง"),
    R("fl1_bath2", "FL1", "ห้องน้ำ 2 (บน)", [[0, 6400], [2100, 6400], [2100, 8000], [0, 8000]], 370, 2600, 5, 3,
      dims_on_drawing={"w": 2100, "d": 1600}, note="ตรงกับรายละเอียด WC-2 (A-37)"),
    R("fl1_basin", "FL1", "อ่างล้างมือหน้าห้องน้ำ", [[0, 8100], [2100, 8100], [2100, 9400], [0, 9400]], 400, 2600, 3, 2,
      conf="estimate", note="ไม่มีป้ายห้อง ระดับพื้นไม่ระบุ ใช้ +0.40"),
    R("fl1_bath1", "FL1", "ห้องน้ำ 1 (ล่าง)", [[100, 9400], [2100, 9400], [2100, 10400], [100, 10400]], 370, 2600, 5, 3,
      dims_on_drawing={"w": 2600, "d": 2200}, note="ตรงกับ WC-1 (A-36) ฝักบัว +0.35 ฝั่งตะวันออก"),
    R("fl1_shaft_w", "FL1", "ช่องท่อ/ชาฟท์", [[-600, 9500], [0, 9500], [0, 10200], [-600, 10200]], 400, None, None, None, conf="scaled"),
    R("fl1_bedroom1", "FL1", "ห้องนอน 1", [[100, 10450], [3900, 10450], [3900, 13800], [100, 13800]], 400, 2900, 6, 2,
      dims_on_drawing={"w": 3900, "d": 3300}),
    R("fl1_closet_hall", "FL1", "ตู้เก็บของโถง (D16)", [[3400, 7900], [3880, 7900], [3880, 8500], [3400, 8500]], 400, 2900, 3, 2, conf="scaled"),
    R("fl1_garage_store", "FL1", "ห้องไฟ (เข้าจากหน้าบ้าน D12)", [[3400, 8700], [3880, 8700], [3880, 9600], [3400, 9600]], 330, 2900, 4, 1, conf="scaled"),
    R("fl1_porch", "FL1", "ชานหน้าประตู +0.33", [[3900, 8700], [6040, 8700], [6040, 9600], [3900, 9600]], 330, 2930, 1, 1, conf="scaled"),
    R("fl1_landing", "FL1", "ชานพักบันได +0.76", [[6040, 8400], [7240, 8400], [7240, 9500], [6040, 9500]], 760, None, 2, 2,
      dims_on_drawing={"w": 1200, "d": 1100}),
    R("fl1_ramp", "FL1", "ทางลาด/ลานบริการ", [[8000, 6700], [10800, 6700], [10800, 8200], [8000, 8200]], 100, None, 1, 4,
      dims_on_drawing={"w": 2400, "d": 1500}, note="ภายนอก A-12 เขียน 'ทางลาด' ดู issues"),
    R("fl1_store", "FL1", "เก็บของใต้บันได", [[9600, 8400], [10800, 8400], [10800, 9500], [9600, 9500]], 300, 2030, 4, 1),
    R("fl1_car_store", "FL1", "ห้องเก็บอุปกรณ์รถ (ใต้บันได)", [[9600, 9600], [10700, 9600], [10700, 10250], [9600, 10250]], 150, None, 1, 1,
      src="เจ้าของบ้าน", conf="design", note="ห้องเล็กใต้บันไดขึ้นชั้นลอย ผนังทึบ ประตูบานเปิดด้านหน้า เข้าจากโรงรถ ห้องเก็บของใต้บันไดหลัง (fl1_store) เข้าจากประตูหลัง D3 เท่านั้น"),
    R("fl1_carport", "FL1", "จอดรถ", [[4000, 9600], [12400, 9600], [12400, 14600], [4000, 14600]], 150, 2920, 1, 1,  # 2930 on the drawing: 10 mm lower so it does not z-fight the mezzanine slab underside (+3.08)
      dims_on_drawing={"w": 8400, "d": 5000}, note="กว้าง 5.40 + 2.80, ฝ้า 2.93/2.43/2.78 ตามตำแหน่ง",
      # the stair to the mezzanine (f3) is walled off inside the carport; no carport ceiling over it (owner screenshot 2026-12-19)
      ceiling_holes=[[9600, 9597, 10700, 10250]]),
    # MEZZ
    R("mz_study", "MEZZ", "ชั้นลอย", [[4900, 9050], [5400, 9050], [5400, 9700], [9600, 9700], [9600, 10300], [10700, 10300], [10700, 12300], [4900, 12300]], 3280, 4620, 6, 2,
      src="A-13", dims_on_drawing={"w": 5800, "d": 2550}, ceiling_follows_roof=True,
      ceiling_drops=[{"rect": [4900, 9050, 5400, 9700], "height": 3510}, {"rect": [4900, 9700, 9600, 10880], "height": 3510}, {"rect": [9600, 10300, 10700, 10880], "height": 3510},
                     {"rect": [5400, 9050, 9600, 9700], "height": 3510},
                     {"rect": [5400, 8650, 6550, 9050], "height": 3510},
                     {"rect": [6550, 6700, 7900, 9050], "height": 3510}, {"rect": [7900, 8300, 10700, 9050], "height": 3510},
                     {"rect": [9600, 9050, 10700, 10300], "height": 3510}],
      note="ฝ้า 4620 ที่ขอบทิศเหนือจริง (ฝั่งถนน y 12300, เจ้าของบ้านยืนยัน = แผงไม้ตู้ 13) ลาดลงตามหลังคาไปทางใต้; "
           "ฝั่งเหนือ y<10880 (ถึงมุมขั้นแผงไม้ตู้ 13 u 1170) ฝ้าลดระดับ 3510 ปิดคาน fl2_b44 ตาม render 10 (เจ้าของบ้าน)"),
    R("mz_balcony", "MEZZ", "ระเบียงชั้นลอย", [[4900, 12350], [10500, 12350], [10500, 13600], [4900, 13600]], 3180, None, 4, 4,
      src="A-13", dims_on_drawing={"w": 5600, "d": 1300}),
    # FL2
    R("fl2_bedroom3", "FL2", "ห้องนอน 3", [[100, 2500], [7700, 2500], [7700, 6600], [3700, 6600], [3700, 8000], [1700, 8000], [1700, 8650], [-600, 8650], [-600, 6600], [100, 6600]],
      4000, 2800, 6, 2, src="A-13", dims_on_drawing={"w": 7600, "d": 4000, "nook_w": 4200},
      note="ห้องใหญ่ชั้น 2 รวมมุม nook ทิศใต้-ตะวันตก (ยืนยันโดยเจ้าของบ้าน) แบ่งโซนด้วยผนังกระจกบานเลื่อน D21: ตะวันตก = ดูทีวี, ตะวันออก = เตียง", zones=[{"name": "โซนดูทีวี", "x": [100, 3650]}, {"name": "โซนเตียง", "x": [3750, 7700]}, {"name": "nook", "y": [6600, 8650]}]),
    R("fl2_bath4", "FL2", "ห้องน้ำ 4", [[8000, 900], [10800, 900], [10800, 4100], [8000, 4100]], 3970, 2700, 5, 3,
      src="A-13, A-39", dims_on_drawing={"w": 2800, "d": 3200}, note="โซนอ่างอาบน้ำ y 900..2400 (+3.95)"),
    R("fl2_walkin", "FL2", "แต่งตัว", [[8000, 4300], [10800, 4300], [10800, 6600], [8000, 6600]], 4000, 2800, 6, 2,
      src="A-13", dims_on_drawing={"w": 2100, "d": 2400}),
    R("fl2_hall", "FL2", "โถง", [[3900, 6700], [6550, 6700], [6550, 8650], [5400, 8650], [5400, 9050], [4800, 9050], [4800, 9300], [3450, 9300], [3450, 8100], [3900, 8100]],
      4000, 2800, 6, 2, src="A-13", dims_on_drawing={"w": 3200, "d": 2600}),
    R("fl2_bedroom2", "FL2", "ห้องนอน 2", [[1800, 8100], [3350, 8100], [3350, 9400], [4800, 9400], [4800, 13050], [100, 13050], [100, 11700], [1800, 11700]],
      4000, 2800, 6, 2, src="A-13", dims_on_drawing={"w": 3000, "d": 4900, "w_south": 4600}),
    R("fl2_bath3", "FL2", "ห้องน้ำ 3", [[-600, 8750], [1700, 8750], [1700, 11650], [0, 11650], [0, 10200], [-600, 10200]], 3970, 2700, 5, 2,
      src="A-13, A-38", dims_on_drawing={"w": 2300, "d": 2850}),
    R("fl2_balcony_n", "FL2", "ระเบียงทิศใต้", [[0, 1500], [7300, 1500], [7300, 2300], [0, 2300]], 3900, None, 4, 4,
      src="A-13, A-42", conf="scaled", dims_on_drawing={"d": 900}, note="ราวกันตก 7.20 ม. ตาม A-42"),
    R("fl2_balcony_sw", "FL2", "ระเบียงห้องนอน 2", [[0, 13150], [4750, 13150], [4750, 13800], [0, 13800]], 3900, None, 4, 4,
      src="A-13", dims_on_drawing={"d": 700}),
]

# ---------------- walls ----------------
WALL_TOP = {"FL1": 4000, "FL2": 7200}
WALL_BASE = {"FL1": 400, "FL2": 4000}

def load_walls(fl, fn):
    out = []
    for i, w in enumerate(json.load(open(J("tools", "extracted", fn)))):
        t = (w["x1"] - w["x0"]) if w["o"] == "v" else (w["y1"] - w["y0"])
        wtype = "light" if w["cross"] > 0.5 else "brick"
        out.append({
            "id": f"{fl.lower()}_w{i:02d}", "floor": fl, "rect": [w["x0"], w["y0"], w["x1"], w["y1"]],
            "orient": w["o"], "thk": t, "base": WALL_BASE[fl], "top": WALL_TOP[fl], "type": wtype,
            "src": "A-12" if fl == "FL1" else "A-13",
            "conf": "scaled" if w["ok"] else "estimate",
        })
    return out

WALLS = load_walls("FL1", "walls-fl1-snapped.json") + load_walls("FL2", "walls-fl2-snapped.json")
# hatch-tracing artefacts: fl2_w48 is the "ขึ้น" arrow crossing a tread line of the mezzanine stair on A-13, not a wall
DROP_WALLS = {"fl2_w48"}
WALLS = [w for w in WALLS if w["id"] not in DROP_WALLS]
# W7 follows the 08 window bay (set shifted 200 S for curtain room at D13, site photo); close the gaps either side of W7
WALL_FIX = {"fl2_w10": [-100, 2480, 100, 5500], "fl2_w23": [-100, 6100, 100, 6500]}
for w in WALLS:
    if w["id"] in WALL_FIX:
        w["rect"] = WALL_FIX[w["id"]]; w["thk"] = 200
    # site photo 12: the A-12 stub fl1_w43 belongs outside the landing window W1; it crossed the glass as a post
    if w["id"] == "fl1_w43":
        w["rect"] = [7510, 9600, 7620, 9710]
    # wall between the +2.56 landing and the flight up to the mezzanine: stops at landing level, so the stair runs through
    # side of the main flight f2 facing the service yard: glass down to a stringer upstand that follows the stair (site photos
    # 2026-12-18), not a brick wall up to the slab. The upstand top runs 250 above the nosing line; glass fl1_glass_stair_n sits above it.
    if w["id"] == "fl1_w29":
        w["top_slope"] = {"axis": "x", "y0": 7240, "z0": 760 + 250, "y1": 9580, "z1": 2560 + 250, "max": 2810}
        w["keep_under_opening"] = True
        w["note"] = "ผนังกันตกข้างบันไดหลัก ขอบบนลาดตามบันได กระจกอยู่ด้านบน (ภาพหน้างาน)"
    if w["id"] == "fl1_w46":
        w["top"] = 2360; w["note"] = "ผนังใต้ชานพัก +2.56 หยุดที่ระดับชานพัก บันไดขึ้นชั้นลอยเดินผ่านได้ (เจ้าของบ้าน)"
# walls drawn on A-13 but missed by the extraction (tools/check/envelope.py): FL2 west wall of bath 3 / bedroom 2
for i, r in enumerate([[-100, 10197, 100, 10400], [-100, 10900, 100, 12600], [-100, 12800, 100, 12920]]):
    WALLS.append({"id": f"fl2_wx{i}", "floor": "FL2", "rect": r, "orient": "v", "thk": 200, "base": WALL_BASE["FL2"],
                  "top": WALL_TOP["FL2"], "type": "brick", "src": "A-13 (เพิ่มจากการตรวจช่องผนัง)", "conf": "scaled"})
WALLS += [
    {"id": "fl1_w_landing_w", "floor": "FL1", "rect": [5980, 8700, 6060, 9550], "orient": "v", "thk": 80, "base": 400, "top": 3080,
     "type": "brick", "src": "A-12 (เส้นกรอบ W1 รูปตัว L รอบชานพัก)", "conf": "scaled",
     "note": "ด้านชานพักบันไดติดชานหน้าประตู: ผนังล่าง กระจกบน (เจ้าของบ้าน) เดิมไม่มีผนัง เปิดโล่ง"},
    # ---- laundry extension (owner): RC walls on 3 sides, up to the acrylic roof ----
    # corner at column C13 beside the +2.56 landing: beams/walls met with a gap at slab level (hole seen from the mezzanine stair)
    {"id": "fl1_wf_c13", "floor": "FL1", "rect": [10700, 9480, 10901, 9700], "orient": "v", "thk": 200, "base": 2560, "top": 4000, "type": "brick", "src": "ตรวจรูผนัง", "conf": "design",
     "full_height": True, "note": "ขึ้นเต็มถึงพื้นชั้น 2 (ไม่ถูกตัดตามชั้นลอย) ปิดช่องเหนือชานพัก +2.56"},
    # end wall of the +2.56 landing (owner, 2026-12-18): the wall sat 100 behind columns C10/C13 and beam B16, so the column return
    # caught a bright slit of light; fill it flush with the column and beam faces (x 10700) so the end wall reads as one plane
    {"id": "fl1_wf_landing_e", "floor": "FL1", "rect": [10700, 8400, 10800, 9480], "orient": "v", "thk": 100, "base": 2560, "top": 3500, "type": "brick", "src": "เจ้าของบ้าน (ผนังเรียบก่อนขึ้นชั้นลอย)", "conf": "design"},
    # sides of the flight up to the mezzanine (f3): the under-stair walls follow the stair, the FL2 walls above start at +3.08;
    # the strip between them opened onto the carport (owner screenshot 2026-12-19, bright gap beside the first steps)
    {"id": "fl1_wf_f3_e", "floor": "FL1", "rect": [10700, 9600, 10850, 10350], "orient": "v", "thk": 150, "base": 2560, "top": 3280, "type": "brick",
     "src": "เจ้าของบ้าน (ช่องแสงข้างบันไดขึ้นชั้นลอย)", "conf": "design", "full_height": True},
    {"id": "fl1_wf_f3_w", "floor": "FL1", "rect": [9450, 9600, 9600, 10300], "orient": "v", "thk": 150, "base": 2560, "top": 3280, "type": "brick",
     "src": "เจ้าของบ้าน (ช่องแสงข้างบันไดขึ้นชั้นลอย)", "conf": "design", "full_height": True},
    # electrical room behind D12: opens only to the front, closed off from the corridor (owner)
    {"id": "fl1_elec_w", "floor": "FL1", "rect": [3300, 8670, 3400, 9600], "orient": "v", "thk": 100, "base": 400, "top": 4000, "type": "brick", "src": "เจ้าของบ้าน", "conf": "design"},
    # under-stair car-equipment room (owner): solid side walls follow the flight, front wall up to the soffit
    {"id": "fl1_cs_e", "floor": "FL1", "rect": [9450, 9600, 9600, 10350], "orient": "v", "thk": 150, "base": 150, "top": 3260, "type": "brick", "top_slope": {"y0": 9600, "z0": 2540, "y1": 10300, "z1": 3260}, "src": "เจ้าของบ้าน", "conf": "design"},
    {"id": "fl1_cs_w", "floor": "FL1", "rect": [10700, 9600, 10850, 10350], "orient": "v", "thk": 150, "base": 150, "top": 3260, "type": "brick", "top_slope": {"y0": 9600, "z0": 2540, "y1": 10300, "z1": 3260}, "src": "เจ้าของบ้าน", "conf": "design"},
    {"id": "fl1_cs_n", "floor": "FL1", "rect": [9600, 10250, 10700, 10350], "orient": "h", "thk": 100, "base": 150, "top": 2880, "type": "brick", "src": "เจ้าของบ้าน", "conf": "design"},
    {"id": "fl1_wash_we", "floor": "FL1", "rect": [7750, -425, 7900, 2300], "orient": "v", "thk": 150, "base": 300, "top": 3790, "top_slope": {"y0": -300, "z0": 3410, "y1": 1500, "z1": 3680, "max": 3790},
     "type": "concrete", "src": "ต่อเติม (เจ้าของบ้าน)", "conf": "design", "note": "ผนัง คสล. ด้านตะวันออก แทนบล็อกช่องลมเดิม มีประตูสวิงออกลานหลังบ้าน"},
    {"id": "fl1_wash_wn", "floor": "FL1", "rect": [7900, -425, 10800, -275], "orient": "h", "thk": 150, "base": 300, "top": 3790, "top_slope": {"y0": -300, "z0": 3410, "y1": 1500, "z1": 3680, "max": 3790},
     "type": "concrete", "src": "ต่อเติม (เจ้าของบ้าน)", "conf": "design", "note": "ผนัง คสล. ด้านหลัง แปะหน้าในกำแพงรั้วหลัง (y -0.425) ไม่ล้ำเข้าไปในกำแพง"},
    {"id": "fl1_wash_ww", "floor": "FL1", "rect": [10800, -425, 10950, 1600], "orient": "v", "thk": 150, "base": 300, "top": 3790, "top_slope": {"y0": -300, "z0": 3410, "y1": 1500, "z1": 3680, "max": 3790},
     "type": "concrete", "src": "ต่อเติม (เจ้าของบ้าน)", "conf": "design", "note": "ผนัง คสล. ด้านตะวันตก มีประตูสวิงออกทางข้างบ้าน"},
]
# per-wall finish overrides (by location); default finish set per room in MATERIALS
WALL_NOTES = {
    "fl1_w03": "ผนังเบายิปซัม (wall-5) หลังผนังทีวี ห้องรับแขก",
    "fl1_w13": "ผนังเบา (wall-5) ด้านห้องรับแขก ของผนังคู่ หิ้งพระ/ช่องเก็บบานเลื่อน D6",
    "fl1_w09": "ผนังก่ออิฐ ครัว ทาสี (wall-4)",
    "fl2_w11": "ผนังเบา ผนังทีวี ห้องนอน 3",
}
for w in WALLS:
    if w["id"] in WALL_NOTES: w["note"] = WALL_NOTES[w["id"]]

# ---------------- columns ----------------
def cols(fl, lst, src):
    out = []
    for i, (x, y, w, d) in enumerate(lst):
        out.append({"id": f"{fl.lower()}_c{i:02d}", "floor": fl, "center": [x, y], "size": [w, d],
                    "base": WALL_BASE[fl] if fl != "FL1" else 0, "top": 4000 if fl == "FL1" else 8860,
                    "finish": "wall-8 สีกันไฟ (โครงเหล็ก) / ฉาบทาสีตามผนัง", "src": src, "conf": "scaled"})
    return out
C1, C2, C3 = (200, 200), (200, 300), (200, 400)
COLS = cols("FL1", [
    (0, 2400, *C1), (3900, 2400, *C1), (7900, 2400, *C1), (10800, 2400, *C1),
    (0, 6600, *C1), (3900, 6600, *C1), (7900, 6600, *C1), (10800, 6600, *C1),
    (7900, 8300, *C1), (9700, 8300, *C1), (10800, 8300, *C1),
    (3900, 9600, *C2), (9500, 9600, *C1), (10800, 9600, *C1), (0, 9650, *C2),
    (9500, 12300, *C3), (3900, 12300, *C2), (0, 13100, *C3), (3900, 13100, *C3), (0, 13800, *C1), (3900, 13800, *C1),
], "A-12, S-02") + cols("FL2", [
    (0, 2400, *C1), (3900, 2400, *C1), (7900, 2400, *C1), (10800, 2400, *C1),
    (0, 6600, *C1), (3900, 6600, *C1), (7900, 6600, *C1), (10800, 6600, *C1),
    (10800, 8300, *C1), (0, 9600, *C1), (4800, 9600, *C1), (10800, 9600, *C1),
    (4800, 12300, *C2), (10800, 12300, *C2), (0, 12700, *C1), (10800, 13050, *C2), (0, 13060, 200, 280), (4800, 13720, 200, 350),
], "A-13, S-03")

# C15 at the mezzanine glass wall: stops under the mezzanine floor, the double-height glass (D17) runs clear above it (owner)
for c in COLS:
    if c["id"] == "fl1_c15":
        c["top"] = 3080; c["note"] = "หยุดใต้พื้นชั้นลอย ไม่โผล่หน้ากระจกสูงสองชั้น (เจ้าของบ้าน)"
    # C09 stands in the stair glass line between the flight glass and the landing glass: above the upstand it is a bronze post (owner, 2026-12-19)
    if c["id"] == "fl1_c09":
        c["glass_from"] = 2810; c["note"] = "เหนือผนังกันตก +2.81 เป็นเสาอลูมิเนียมสีบรอนซ์ระหว่างกระจก (เจ้าของบ้าน)"

# ---------------- openings ----------------
FRAME_ALU = "อลูมิเนียม ORG/PREMIER Semi Euro สีบรอนซ์ (สีตามเรนเดอร์) กระจกเขียวตัดแสง"
def O(id, code, floor, rect, sill, head, op, src, conf="scaled", **kw):
    d = {"id": id, "code": code, "floor": floor, "rect": rect, "sill": sill, "head": head, "operation": op, "src": src, "conf": conf}
    d.update(kw)
    return d

OPENINGS = [
    # ---- FL1 doors ----
    O("fl1_dwe", "DW1", "FL1", [7750, 1250, 7900, 2150], 300, 2400, "swing", "ต่อเติม (เจ้าของบ้าน)", conf="design",
      width_schedule=900, height_schedule=2100, swing={"hinge": [7825, 2150], "dir": "out", "into": "fl1_patio"},
      frame=FRAME_ALU, note="ประตูสวิงห้องซักล้าง ด้านตะวันออก ออกลานหลังบ้าน"),
    O("fl1_dww", "DW2", "FL1", [10800, 650, 10950, 1550], 300, 2400, "swing", "ต่อเติม (เจ้าของบ้าน)", conf="design",
      width_schedule=900, height_schedule=2100, swing={"hinge": [10875, 1550], "dir": "out"},
      frame=FRAME_ALU, note="ประตูสวิงห้องซักล้าง ด้านตะวันตก ออกทางข้างบ้าน ชิดฝั่งทิศเหนือ (ฝั่งตัวบ้าน) ตามเจ้าของบ้าน"),
    O("fl1_d1", "D1", "FL1", [7850, 6750, 7950, 8250], 400, 6250, "swing+fixed", "A-24, A-12", conf="estimate",
      width_schedule=2900, height_schedule=2800, leaf_width=1200, swing={"hinge": [7900, 8250], "into": "fl1_ramp", "dir": "out"},
      frame=FRAME_ALU, glass="กระจกนิรภัยเทมเปอร์", note="ผนังกระจกสูงถึง +6.25 เหนือบันได ความกว้างบนแปลน 1.50 ไม่ตรงตาราง 2.90 ดู issues"),
    O("fl1_d2", "D2", "FL1", [4380, 8500, 5380, 8700], 400, 2650, "swing", "A-24, A-12",
      width_schedule=1000, height_schedule=2250, swing={"hinge": [5380, 8700], "dir": "out", "into": "fl1_porch"},
      frame="ประตูเหล็ก/โรงงาน พร้อมกุญแจคีย์การ์ด", note="ประตูทางเข้าหลัก"),
    O("fl1_d3", "D3", "FL1", [9800, 8200, 10700, 8400], 300, 2250, "swing", "A-25, A-12",
      width_schedule=900, height_schedule=1950, swing={"hinge": [10700, 8200], "dir": "out", "into": "fl1_ramp"},
      frame=FRAME_ALU, note="ห้องเก็บของใต้บันได"),
    O("fl1_d4", "D4", "FL1", [7900, 5450, 8000, 6450], 400, 2650, "slide", "A-25, A-12",
      width_schedule=1000, height_schedule=2250, panels=1, track_side="hall", frame=FRAME_ALU, note="บานเลื่อนกระจก ครัว-โถง ราง x 2.90 vary"),
    O("fl1_d5", "D5", "FL1", [2200, 7800, 3300, 7900], 400, 2650, "swing", "A-26, A-12", conf="estimate",
      width_schedule=1000, height_schedule=2250, swing={"hinge": [3300, 7850], "dir": "in", "into": "fl1_corridor"},
      frame="ไม้ HDF ลามิเนต หนา 40 มม.", note="ตำแหน่ง/ทิศเปิดอ่านจากเส้นโค้งไม่ชัด ดู issues"),
    O("fl1_d5_1", "D5.1", "FL1", [2100, 6420, 2200, 7350], 370, 2620, "swing", "A-26, A-12", conf="estimate",
      width_schedule=1000, height_schedule=2250, swing={"hinge": [2200, 6420], "dir": "out", "into": "fl1_corridor"},
      frame="ไม้ทนน้ำ", note="ตารางระบุ ห้องน้ำ 1 แต่แปลนอยู่ที่ห้องน้ำบน (ห้องน้ำ 2) ดู issues"),
    O("fl1_d6", "D6", "FL1", [5650, 6450, 7700, 6600], 400, 2650, "slide", "A-26, A-12", conf="estimate",
      width_schedule=2500, height_schedule=2250, panels=2, frame="อลูมิเนียมกรอบบรอนซ์ กระจกใส (render 09)", note="2 บานเลื่อนเก็บเข้าช่องผนังคู่ x 3900..5600"),
    O("fl1_d7a", "D7", "FL1", [225, 2300, 3725, 2500], 400, 3300, "slide+fixed", "A-27, A-12",
      width_schedule=3500, height_schedule=2900, panels=3, frame=FRAME_ALU, note="ผนังกระจกทิศใต้ ห้องทานอาหาร"),
    O("fl1_d7b", "D7", "FL1", [4050, 2300, 7550, 2500], 400, 3300, "slide+fixed", "A-27, A-12",
      width_schedule=3500, height_schedule=2900, panels=3, frame=FRAME_ALU, note="ผนังกระจกทิศใต้ ห้องรับแขก"),
    O("fl1_d8", "D8", "FL1", [8600, 2300, 10200, 2500], 400, 2650, "slide", "A-27, A-12",
      width_schedule=1600, height_schedule=2250, panels=2, frame=FRAME_ALU, note="ครัว-ซักล้าง"),
    O("fl1_d9", "D9", "FL1", [2560, 6300, 3760, 6400], 400, 2650, "pocket_slide", "A-28, A-12", conf="scaled",
      width_schedule=1200, height_schedule=2250, panels=1, frame="ไม้", note="ความสูงไม่ได้ระบุชัด ใช้ 2.25"),
    O("fl1_d10", "D10", "FL1", [9750, 10250, 10550, 10350], 150, 2250, "swing", "เจ้าของบ้าน",
      width_schedule=800, height_schedule=2100, swing={"hinge": [10550, 10350], "dir": "out", "into": "fl1_carport"}, frame="ไม้",
      conf="design", note="ประตูบานเปิดห้องเก็บอุปกรณ์รถใต้บันได (แทนประตูกระจกคู่เดิม ผนังด้านห้องเก็บของหลังเป็นผนังทึบ)"),
    O("fl1_d12", "D12", "FL1", [3880, 8720, 3980, 9560], 330, 3230, "double_swing", "A-29, A-12, ภาพหน้างาน",
      width_schedule=750, height_schedule=2000, frame="อลูมิเนียม", glass="กระจกฝ้าเรียบ", louvre=True,
      note="บาน 2.00 + เกล็ด 0.90; ภาพหน้างาน: ประตูบานคู่กระจกฝ้า เกล็ดอลูมิเนียมแนวตั้งด้านบน"),
    O("fl1_d14", "D14", "FL1", [-100, 10700, 100, 12600], 400, 2650, "slide", "A-30, A-12",
      width_schedule=1900, height_schedule=2250, panels=2, frame=FRAME_ALU, glass="ติดฟิล์มฝ้า"),
    O("fl1_d15", "D15", "FL1", [-100, 2725, 100, 5525], 400, 3300, "slide", "A-30, A-12",
      width_schedule=2800, height_schedule=2900, panels=2, frame=FRAME_ALU, note="ห้องทานอาหาร ทิศตะวันออก"),
    O("fl1_d16", "D16", "FL1", [3880, 7900, 3980, 8500], 400, 3300, "bifold", "A-31, A-12",
      width_schedule=600, height_schedule=2900, frame="ไม้", note="บาน 2.00 + เกล็ด 0.90"),
    O("fl1_d11a", "D11A", "FL1", [2100, 9450, 2200, 10350], 370, 2620, "slide", "A-29, A-12",
      width_schedule=900, height_schedule=2250, panels=1, frame="ไม้", note="ตารางระบุใช้ที่ห้องน้ำ 2,3"),
    # ---- FL1 windows ----
    O("fl1_w1", "W1", "FL1", [6050, 9450, 7750, 9550], 760 + 900, 760 + 900 + 1230, "fixed", "A-33, A-12",
      width_schedule=1700, height_schedule=1230, frame=FRAME_ALU, glass="กระจกฝ้า", note="วัดสูงจากชานพัก +0.76"),
    O("fl1_w1b", "W1", "FL1", [5980, 8750, 6060, 9450], 760 + 900, 760 + 900 + 1230, "fixed", "A-33, A-12",
      width_schedule=700, height_schedule=1230, frame=FRAME_ALU, glass="กระจกฝ้า", note="W1 ด้านที่สอง (มุมตัว L) ฝั่งชานหน้าประตู วัดสูงจากชานพัก +0.76"),
    O("fl1_w2", "W2", "FL1", [2950, 13800, 3750, 13900], 650, 2650, "awning+fixed", "A-33, A-12",
      width_schedule=800, height_schedule=2000, frame=FRAME_ALU),
    O("fl1_w3", "W3", "FL1", [8050, 6550, 10250, 6650], 650, 2650, "fixed+awning", "A-33, A-12",
      width_schedule=2200, height_schedule=2000, frame=FRAME_ALU),
    O("fl1_w4", "W4", "FL1", [7990, 2350, 8490, 2450], 650, 2650, "awning+fixed", "A-34, A-12",
      width_schedule=500, height_schedule=2000, frame=FRAME_ALU),
    O("fl1_w5a", "W5", "FL1", [-100, 6800, 0, 7900], 620, 2620, "awning+fixed", "A-34, A-12",
      width_schedule=1100, height_schedule=2000, frame=FRAME_ALU, glass="ฝ้า", note="ห้องน้ำบน"),
    O("fl1_w5b", "W5", "FL1", [-100, 8450, 0, 9550], 620, 2620, "awning+fixed", "A-34, A-12",
      width_schedule=1100, height_schedule=2000, frame=FRAME_ALU, glass="ฝ้า", note="โซนอ่างล้างมือ/ห้องน้ำล่าง"),
    # ---- FL2 doors ----
    O("fl2_d1_upper", "D1", "FL2", [7900, 6700, 8000, 8300], 4000, 6250, "fixed", "A-24, A-13", conf="estimate",
      frame=FRAME_ALU, transoms=[5850], note="กระจกส่วนบนของ D1 ต่อจากชั้น 1; ภาพหน้างาน: คานกรอบนอนแบ่ง 3 ช่วง"),
    O("fl1_glass_stair_n", "GL", "FL1", [8000, 8200, 9600, 8300], 1000, 4000, "fixed", "ภาพหน้างาน", conf="design",
      frame=FRAME_ALU, note="ผนังกระจกข้างบันไดหลักฝั่งลานบริการ ต่อลงมาจากชั้น 2 ขอบล่างลาดตามบันได (ผนังกันตก fl1_w29 บังส่วนล่าง)"),
    # side of the +2.56 landing toward the service yard: glass above a 250 upstand (+2.81), the same as along the flight; it was a solid wall (owner, 2026-12-19)
    O("fl1_glass_landing_n", "GL", "FL1", [9800, 8200, 10700, 8300], 2810, 4000, "fixed", "เจ้าของบ้าน + ภาพหน้างาน", conf="design",
      frame=FRAME_ALU, note="กระจกข้างชานพัก +2.56 ต่อจากกระจกข้างบันได เหนือผนังกันตกสูง 0.25"),
    # sill 3900 (not 4000): the frames of the two glass rows meet as one bronze transom (site photo), no white 100 mm wall strip
    O("fl2_glass_stair_n", "GL", "FL2", [7950, 8200, 10700, 8300], 3900, 6250, "fixed", "A-13", conf="estimate",
      frame=FRAME_ALU, transoms=[5850], note="ผนังกระจกเหนือบันได (เส้นกรอบมีเสาเอ็นที่ x 8700, 9500, 10500) ไม่มีในตาราง; ภาพหน้างาน: มีคานกรอบนอนแบ่ง 3 ช่วง"),
    O("fl2_d5_br3", "D5", "FL2", [4230, 6550, 5230, 6650], 4000, 6250, "swing", "A-26, A-13",
      width_schedule=1000, height_schedule=2250, swing={"hinge": [4230, 6600], "dir": "in", "into": "fl2_bedroom3"},
      frame="ไม้ HDF ลามิเนต หนา 40 มม."),
    O("fl2_d5_br2", "D5", "FL2", [3300, 8150, 3400, 9150], 4000, 6250, "swing", "A-26, A-13",
      width_schedule=1000, height_schedule=2250, swing={"hinge": [3350, 8150], "dir": "in", "into": "fl2_bedroom2"},
      frame="ไม้ HDF ลามิเนต หนา 40 มม."),
    O("fl2_d11", "D11", "FL2", [8700, 4100, 9700, 4300], 3970, 6870, "slide", "A-29, A-13",
      width_schedule=1000, height_schedule=2850, panels=1, track_side="walkin", frame="ไม้"),
    O("fl2_d13", "D13", "FL2", [150, 2300, 2450, 2500], 4000, 6250, "slide", "A-29, A-13",
      width_schedule=2300, height_schedule=2250, panels=2, frame=FRAME_ALU),
    O("fl2_d17", "D17", "MEZZ", [4900, 12250, 10500, 12350], 3280, 7580, "slide+fixed", "A-31, A-13",
      width_schedule=5600, height_schedule=2800, panels=4, frame=FRAME_ALU, note="บานเลื่อน 4.40 + ช่องแสงตาย 1.05, ช่องแสงบนถึง 4.30 vary"),
    O("fl2_d18", "D18", "FL2", [800, 13000, 4700, 13100], 4000, 6400, "slide+fixed", "A-31, A-13",
      width_schedule=3900, height_schedule=2400, panels=3, frame=FRAME_ALU, note="เลื่อน 2.10 + ตาย 1.65 + ช่องแสงบน 0.65 vary"),
    O("fl2_d19", "D19", "FL2", [700, 11600, 1600, 11700], 3970, 6220, "swing", "A-32, A-13",
      width_schedule=900, height_schedule=2250, swing={"hinge": [1600, 11650], "dir": "in", "into": "fl2_bath3"}, frame="ไม้"),
    O("fl2_d20", "D20", "FL2", [4000, 2300, 7000, 2500], 4000, 6250, "slide", "A-32, A-13",
      width_schedule=3000, height_schedule=2250, panels=2, frame=FRAME_ALU, note="ตารางระบุ 'ห้องนอน 4' แต่อยู่ที่ห้องนอน 3"),
    O("fl2_d21", "D21", "FL2", [3650, 2550, 3750, 5450], 4000, 6800, "slide_partition", "A-32, A-13", conf="estimate",
      width_schedule=2900, height_schedule=2800, panels=3, stack_at=[3650, 5400, 3750, 6450], frame=FRAME_ALU, glass="กระจกใส",
      note="ผนังกระจกบานเลื่อน กั้นโซนดูทีวี (ตะวันตก) กับโซนเตียง (ตะวันออก) ยืนยันโดยเจ้าของบ้าน ตอนเปิดเก็บซ้อนที่ y 5400..6450"),
    # ---- FL2 windows ----
    O("fl2_w6_bath3", "W6", "FL2", [-100, 10400, 100, 10900], 3970 + 1800, 3970 + 2300, "awning", "A-35, A-13",
      width_schedule=500, height_schedule=500, frame=FRAME_ALU, glass="ฝ้า"),
    O("fl2_w7", "W7", "FL2", [-100, 5500, 100, 6100], 4250, 6250, "awning+fixed", "A-35, A-13",
      width_schedule=600, height_schedule=2000, frame=FRAME_ALU),
    O("fl2_w8", "W8", "FL2", [7800, 1050, 8000, 2350], 4220, 6220, "awning+fixed", "A-35, A-13",
      width_schedule=1300, height_schedule=2000, frame=FRAME_ALU, glass="ฝ้า", note="ตารางระบุ 'ห้องน้ำ 5' แต่อยู่ห้องน้ำ 4 โซนอ่าง"),
    O("fl2_w9a", "W9", "FL2", [6800, 6550, 7700, 6650], 4250, 6250, "awning+fixed", "A-35, A-13",
      width_schedule=900, height_schedule=2000, frame=FRAME_ALU, note="มองลงช่องโล่งบันได"),
    O("fl2_w9b", "W9", "FL2", [9200, 6550, 10100, 6650], 4250, 6250, "awning+fixed", "A-35, A-13",
      width_schedule=900, height_schedule=2000, frame=FRAME_ALU, note="ห้องแต่งตัว มองออกลานบริการ"),
    # ---- openings without door ----
    O("fl2_walkin_open", "OPEN", "FL2", [7700, 5500, 8000, 6500], 4000, 6250, "open", "A-13", conf="scaled",
      note="ช่องเปิดเข้าห้องแต่งตัวจากห้องนอน 3 (render 11)"),
]

# ---------------- stair / voids ----------------
STAIR = {
    "id": "stair", "src": "A-40, A-12, A-13, A-21..A-23",
    "risers_total": 20, "riser": 180, "tread": 260, "tread_upper": 300,
    "flights": [
        {"id": "f1", "from_level": 400, "to_level": 760, "risers": 2, "dir": "+y", "rect": [6040, 8100, 7240, 8400], "conf": "scaled",
         "note": "จากโถงขึ้นชานพัก +0.76"},
        {"id": "f2", "from_level": 760, "to_level": 2560, "risers": 10, "dir": "+x", "rect": [7240, 8400, 9580, 9500], "width": 1100, "conf": "scaled"},
        {"id": "f3", "from_level": 2560, "to_level": 3280, "risers": 4, "dir": "+y", "rect": [9600, 9600, 10700, 10300], "conf": "scaled",
         "note": "ชานพักขึ้นชั้นลอย ลูกนอน 0.26"},
        {"id": "f4", "from_level": 3280, "to_level": 4000, "risers": 4, "dir": "-y", "rect": [5400, 8650, 6500, 9650], "width": 1100, "conf": "scaled",
         "note": "ชั้นลอยขึ้นชั้น 2 ลูกนอน 0.30 ตามแบบ A-13 ห่างผนัง 0.50 กว้าง 1.10; ตู้ขาวแบบ 13 (ลึก 600) กินความกว้างบันไดด้านผนัง 100 ช่วง y 9050-9650 ตามที่เจ้าของบ้านตัดสิน"},
    ],
    "landings": [
        {"level": 760, "rect": [6040, 8400, 7240, 9500]},
        {"level": 2560, "rect": [9580, 8400, 10700, 9600], "note": "A-13 เขียน +2.46 ดู issues; ต่อถึง y 9.60 ชนขั้นแรกบันไดขึ้นชั้นลอย ให้เดินต่อเนื่อง"},
        {"level": 3280, "rect": [5400, 9640, 6500, 9720], "note": "ขั้นแรกบันได f4 ห่างขอบพื้นชั้นลอย (y 9.70) 50 มม. ไม่มีพื้น โหมดเดินขึ้นชั้น 2 ไม่ได้ (เจ้าของบ้าน) เติมพื้นต่อ"},
    ],
    "handrail": {"material": "ไม้จริงสีธรรมชาติ 1\"x2\" / 1.5\"", "height": 900},
    "balusters": {"material": "เหล็กแบน 12 มม. @0.10 ทาสีบรอนซ์", "height": 900},
    "finish": "floor-2 Smart Matt 22 มม. (ไม้ลามิเนตตามเรนเดอร์)",
}
VOIDS = [
    {"id": "void_stair", "floor": "FL2", "polygon": [[6550, 6700], [7900, 6700], [7900, 8300], [10700, 8300], [10700, 9550], [6550, 9550]],
     "src": "A-13", "conf": "scaled", "note": "ช่องโล่งบันได/โถงสูง 2 ชั้น"},
]
RAILINGS = [
    {"id": "rail_void_w", "floor": "FL2", "path": [[6550, 6700], [6550, 8650]], "height": 900, "type": "steel_flat_bar", "src": "A-13, A-40", "conf": "estimate"},
    {"id": "rail_mezz_stair", "floor": "MEZZ", "path": [[6500, 9650], [9580, 9650]], "height": 900, "type": "timber_slat",
     "src": "A-13, render 10", "conf": "estimate", "note": "render 10 ราวระแนงไม้; เว้นช่องบันได f4 (x 5400-6500) ที่ขึ้นชั้น 2 และตู้ขาวแบบ 13 (x 4901-5501)"},
    {"id": "rail_f4_e", "floor": "MEZZ", "path": [[6500, 9650], [6500, 8650]], "height": 900, "type": "timber_slat", "base_levels": [3280, 4000],
     "src": "render 10", "conf": "estimate", "note": "ราวข้างบันไดชั้นลอยขึ้นชั้น 2 ด้านช่องโล่ง ไต่ตามความชันบันไดจนสุดบันไดที่ชั้น 2 ต่อกับราวช่องโล่งชั้น 2 (เจ้าของบ้าน เทียบ render 10)"},
    {"id": "rail_balcony_n", "floor": "FL2", "path": [[50, 1500], [7250, 1500], [7250, 2290]], "height": 900, "type": "steel_flat_bar",
     "spec": "เหล็กแบน 75x6 / 50x6 @0.12/0.07", "src": "A-42"},
    {"id": "rail_balcony_sw", "floor": "FL2", "path": [[0, 13800], [4750, 13800]], "height": 900, "type": "acrylic_panel",
     "spec": "อะคริลิก ShinkoLite Noble Green Heat Cut", "src": "A-41"},
    {"id": "rail_mezz_balcony", "floor": "MEZZ", "path": [[4900, 13600], [10500, 13600]], "height": 1100, "type": "steel_rail",
     "spec": "เหล็กกัลวาไนซ์ 1.5\"x3\"", "src": "A-41"},
]
BALCONIES = [r["id"] for r in ROOMS if "balcony" in r["id"]]
PLANTERS = [
    {"id": "planter_s_w", "floor": "FL2", "rect": [0, 13850, 4800, 14350], "top": 3630, "bottom": 3130, "src": "A-13, A-14, A-41", "conf": "estimate",
     "note": "กระบะต้นไม้ค.ส.ล. กันซึม มุมตัด"},
    {"id": "planter_s_e", "floor": "MEZZ", "rect": [4900, 13700, 9400, 14200], "top": 3580, "bottom": 3080, "src": "A-13, A-41", "conf": "estimate"},
    {"id": "planter_corner_e", "floor": "FL2", "rect": [9400, 13400, 10800, 14200], "top": 4500, "bottom": 3080, "src": "A-13, cover", "conf": "estimate",
     "round_r": 450,
     "note": "กระบะมุมโค้งด้านหน้า กรุโมเสคหินอ่อนเทาขาว ตามภาพหน้างาน (ยังไม่มีต้นไม้)"},
]
CANOPIES = [
    {"id": "canopy_wash", "floor": "FL1", "polygon": [[3900, -300], [10950, -300], [10950, 1500], [7800, 1500], [7800, 2300], [7300, 2300], [7300, 1500], [3900, 1500]], "level": 3410,
     "material": "acrylic", "slope": {"y0": -300, "z0": 3410, "y1": 1500, "z1": 3680},
     "frame": {"rafter_step": 1000, "posts": [[3950, -375], [5850, -375]]}, "gutter": 120, "rain_chain": [[4150, -360]],
     "src": "ต่อเติม (เจ้าของบ้าน) อ้างอิงภาพตัวอย่าง", "conf": "design",
     "note": "หลังคาอะคริลิคเพิงหมาแหงนโครงเหล็ก ชัน ~15% ขอบสูงสอดใต้พื้นระเบียง/ห้องน้ำ 4 ชั้น 2 (โครงล่าง +3.68 ที่ y 1.50) ลาดลงไปรางน้ำที่ขอบในกำแพงรั้วหลัง (โครงล่าง +3.41 ที่ y -0.30 รางน้ำ y -0.42 ถึง -0.30) ไม่ล้ำกำแพง ยาว x 3.90 (แนวเสากลางห้องนั่งเล่น) ถึง 10.95 ผืนเดียวกันยื่นต่อเข้าช่องโล่งข้างกล่องห้องน้ำ 4 (x 7.30-7.80 ถึง y 2.30 ชนผนังห้องนอน 3) ระนาบลาดเดียวกัน ฝั่งซักล้างวางบนผนัง คสล. ฝั่งลานมีเสาเหล็ก 2 ต้นแปะหน้าในกำแพงรั้ว โซ่รับน้ำฝนที่มุมลาน"},
]
ROOF = {
    "type": "mono_pitch", "material": "เมทัลชีท Snaplock SCG 0.35 มม. พร้อมฉนวน", "slope_deg": 4.5, "high_side": "south", "low_side": "north",
    "outline": [[-900, 1150], [7300, 1150], [7300, 450], [11400, 450], [11400, 8500], [10900, 8500], [10900, 14300], [-900, 14300]],
    "level_low": 7340, "level_high": 8430, "fascia_top": 8660, "fascia_s_h": 780, "eave_n": 1250, "eave_s": 500, "fascia": "เหล็กรางน้ำ C", "src": "A-14, A-22 (เส้นหลังคาเวกเตอร์ ชัน 4.5°), A-18", "conf": "scaled",
    "note": "ขั้นที่ 3 แก้: วัดเส้นหลังคาในรูปตัด B (A-22) ผิวบน +7.39 ที่ y 1.18 ม. ชัน 4.5° -> ขอบเหนือ (y 0.45) +7.34, ขอบใต้ (y 14.30) +8.43, เชิงชายด้านใต้สูง 0.78 ถึง +8.66 (∇+8.66 ในแบบ) ผนังภายนอกชั้น 2 ก่อขึ้นชนใต้หลังคา (A-18)",
}
FACADE = [
    {"id": "louvre_box", "type": "louvre", "material": "อลูมิเนียมลายไม้ 2\"x3\" โครง 2\"x6\"", "colour_key": "ext_soffit_beige",
     "path": [[-1050, 12500], [-1050, 14400], [-550, 14950], [4250, 14950], [4750, 14450], [4750, 14100]], "base": 5200, "height": 3650, "slats": 15, "spacing": 250,
     "src": "A-43, A-17, cover", "conf": "measured", "note": "ระดับ: A-43 รูปตัด A-A ฐานสูงจากพื้นชั้น 2 1.20 ม. (+5.20) สูง 3.65 ม. (ขั้นที่ 3 แก้จาก +3.90) แนวจากเส้นประใน A-13 (ห่อด้านตะวันตกและด้านหน้าห้องนอน 2) A-43 ระบุยาว 5.16 มุมตัด 0.48 ความยาวด้านหน้าบนแปลน ~5.3 ดู issues"},
]

# ---------------- built-ins ----------------
WOOD, WHITE, FLUTE, QUARTZ = "wood_oak_laminate", "cabinet_white_cream", "fluted_glass_tinted", "kitchen_top_quartz"
def B(id, room, name, box, z0, z1, mat, colour, src, conf="estimate", **kw):
    d = {"id": id, "room": room, "name": name, "box": box, "z": [z0, z1], "material": mat, "colour_key": colour, "src": src, "conf": conf}
    d.update(kw)
    return d

BUILTINS = [
    # dining / living (render 01, 02)
    B("bi_tv_wall_living", "fl1_living", "ผนังทีวีขาว มุมโค้ง + ตู้บน", [7300, 3400, 7700, 5600], 0, 2900, "ลามิเนตขาวด้าน", WHITE, "render 01",
      radius=150, parts=[{"name": "คอนโซลไม้ลอย", "box": [7250, 3600, 7700, 5400], "z": [300, 700], "colour_key": WOOD}],
      led="ไฟซ่อนใต้ตู้บน"),
    B("bi_fluted_cab_living_n", "fl1_living", "ตู้สูงกระจกลอน", [7250, 2550, 7700, 3400], 0, 2400, "กระจกลอนสีชา กรอบดำ", FLUTE, "render 01"),
    B("bi_fluted_cab_living_s", "fl1_living", "ตู้สูงกระจกลอน", [7250, 5600, 7700, 6450], 0, 2400, "กระจกลอนสีชา กรอบดำ", FLUTE, "render 01"),
    B("bi_pantry", "fl1_dining", "ตู้ pantry: ตู้สูงไม้ + ตู้บนกระจก + เคาน์เตอร์ขาว", [200, 5700, 2500, 6300], 0, 2400, "ลามิเนตไม้/ขาว", WOOD, "render 01, 02",
      parts=[{"name": "เคาน์เตอร์ล่างขาว", "z": [0, 900], "colour_key": WHITE},
             {"name": "ตู้บนกระจกใส", "z": [1500, 2400], "colour_key": WOOD}]),
    # kitchen (render 04-06)
    B("bi_kitchen_hob_run", "fl1_kitchen", "เคาน์เตอร์ฝั่งเตา (ตู้ล่างไม้ ท็อปควอตซ์)", [10200, 2600, 10800, 5100], 0, 900, "ลามิเนตไม้ + ท็อปควอตซ์", WOOD, "A-15, render 04",
      top={"thk": 20, "colour_key": QUARTZ}, appliances=[{"type": "hob", "at": [10500, 3500]}, {"type": "hood", "at": [10500, 3500], "z": [1600, 2500]}]),
    B("bi_kitchen_hob_uppers", "fl1_kitchen", "ตู้บนขาว + บานกระจกลอน", [10450, 2600, 10800, 5100], 1500, 2300, "ลามิเนตขาว/กระจกลอน", WHITE, "render 04",
      led="ไฟซ่อนใต้ตู้บน"),
    B("bi_kitchen_tall", "fl1_kitchen", "ตู้สูงไม้ + ช่องตู้เย็นดำ", [10200, 5100, 10800, 6500], 0, 2400, "ลามิเนตไม้", WOOD, "A-15, render 04",
      appliances=[{"type": "fridge", "box": [10150, 5200, 10800, 6050], "colour": "#1E1E1E"}]),
    B("bi_kitchen_sink_run", "fl1_kitchen", "เคาน์เตอร์ฝั่งซิงก์ (ซิงก์ดำ)", [8000, 3150, 8600, 5450], 0, 900, "ลามิเนตไม้ + ท็อปควอตซ์", WOOD, "A-15, render 05",
      top={"thk": 20, "colour_key": QUARTZ}, appliances=[{"type": "sink", "at": [8300, 4300], "colour": "#1E1E1E"}]),
    B("bi_kitchen_sink_uppers", "fl1_kitchen", "ตู้บนขาว + ชั้นเปิดไฟ LED", [8000, 3150, 8350, 5450], 1500, 2300, "ลามิเนตขาว", WHITE, "render 05", led="ชั้นเปิดไฟซ่อน"),
    B("bi_kitchen_laundry", "fl1_kitchen", "ช่องเครื่องซักผ้า + ตู้สูงราวแขวน", [8000, 2600, 8600, 3150], 0, 2400, "ลามิเนตขาว/ไม้", WHITE, "render 05, 06 (เครื่องซักผ้าอยู่ปลายทิศเหนือ ใกล้กล้อง render 06)", conf="estimate"),
    # bathrooms FL1
    B("bi_bath2_vanity", "fl1_bath2", "ตู้ลอยไม้ ท็อปหินดำ อ่างวางบน + กระจกกลม", [1250, 7350, 2000, 7700], 450, 850, "ไม้ + หินดำ", "bath_vanity_wood", "A-12 (อ่างที่ x 1.3..1.9 ชิดเคาน์เตอร์ใต้), render 03",
      top={"thk": 20, "colour_key": "bath_top_black_stone"}, mirror={"shape": "round", "d": 600, "z": 1300}),
    B("bi_bath2_counter", "fl1_bath2", "เคาน์เตอร์คอนกรีต ท็อปหินสังเคราะห์", [100, 7700, 2100, 7950], 0, 850, "คอนกรีต + หินสังเคราะห์", "bath_top_black_stone", "A-37", conf="scaled"),
    B("bi_basin_counter", "fl1_basin", "เคาน์เตอร์อ่างล้างมือ", [100, 8100, 2100, 8450], 0, 850, "คอนกรีต + หินสังเคราะห์", "bath_top_black_stone", "A-12", conf="scaled"),
    # bedroom 1 (render 07, 08)
    B("bi_br1_wardrobe", "fl1_bedroom1", "ตู้เสื้อผ้าบานกระจกลอน กรอบดำ", [3300, 10550, 3900, 11800], 0, 2400, "กระจกลอนสีชา กรอบดำ", FLUTE, "A-15, render 07"),
    B("bi_br1_dresser", "fl1_bedroom1", "โต๊ะแป้ง + ตู้บนขาว มุมโค้ง", [3400, 11800, 3900, 12900], 0, 2400, "ลามิเนตขาว/ไม้", WHITE, "render 07", radius=200,
      parts=[{"name": "ท็อปโต๊ะแป้ง", "z": [700, 750], "colour_key": WOOD}, {"name": "ตู้บน", "z": [1600, 2400], "colour_key": WHITE}]),
    B("bi_br1_headboard", "fl1_bedroom1", "แผงหัวเตียงไม้", [500, 13700, 2500, 13800], 0, 1300, "ลามิเนตไม้", WOOD, "render 08"),
    # hall
    B("bi_altar", "fl1_hall", "ผนังหิ้งพระไม้ โค้งเว้า ไฟซ่อน", [4000, 6700, 5600, 7000], 0, 2600, "ไม้", "altar_wood", "render 09",
      curve="concave", led="ไฟซ่อนขอบ"),
    B("bi_closet_hall", "fl1_closet_hall", "ชั้นในตู้เก็บของ", [3400, 7900, 3880, 8500], 0, 2900, "ลามิเนตขาว", WHITE, "A-12", conf="scaled"),
    # mezz (render 10)
    B("bi_mezz_bookcase", "mz_study", "ตู้หนังสือกระจก + ตู้บนขาว + ตู้สูงขาว + โต๊ะในช่องตู้", [4900, 9800, 5300, 12200], 0, 2600, "ลามิเนตขาว + กระจก", WHITE, "render 10",
      parts=[{"name": "ท็อปโต๊ะทำงานในช่องตู้", "box": [5300, 11000, 5850, 12150], "z": [720, 760], "colour_key": WHITE},
             {"name": "ตู้ลิ้นชักใต้โต๊ะ", "box": [5300, 11650, 5800, 12150], "z": [0, 720], "colour_key": WHITE}],
      note="โต๊ะทำงานอยู่ในช่องตู้หนังสือผนังตะวันตก (render 10) ไม่มีโต๊ะยาวริมกระจก D17"),
    # bedroom 3 (render 11-13)
    # bedroom 3: renders 11-13 are mirrored left-right against A-13/A-16 (see issues D1); positions below are mirrored back to the plan
    # owner (step 3 review): renders 11-13 are NOT mirrored; bed zone and TV zone are swapped against A-16:
    # bed in the west zone, headboard on the west wall, bed facing east towards the TV wall on the east wall
    B("bi_br3_tv_wall", "fl2_bedroom3", "ผนังทีวีขาว มุมโค้ง + ตู้บน", [7400, 2700, 7700, 5200], 0, 2800, "ลามิเนตขาว", "tv_wall_white", "render 11, เจ้าของบ้าน", radius=150,
      front=[-1, 0], parts=[{"name": "ชั้นวางทีวีไม้ลอย", "box": [7250, 3000, 7700, 4900], "z": [250, 550], "colour_key": WOOD}],
      note="โซนดูทีวี ผนังตะวันออก (เจ้าของบ้านยืนยัน สลับกับ A-16)"),
    B("bi_br3_bed", "fl2_bedroom3", "เตียงไม้ลอย ไฟใต้ฐาน", [250, 2950, 2120, 5150], 0, 450, "ลามิเนตไม้", WOOD, "render 12, 13, เจ้าของบ้าน",
      conf="estimate", front=[1, 0], led="ไฟซ่อนใต้ฐาน", note="โซนตะวันตก หัวเตียงชิดผนังตะวันตก หันไปทางตะวันออก (เจ้าของบ้านยืนยัน)"),
    B("bi_br3_headboard", "fl2_bedroom3", "ผนังหัวเตียงขาว + แผงบุหัวเตียง + โต๊ะข้างเตียงลอย", [100, 2700, 250, 5400], 0, 2800, "ลามิเนตขาว", WHITE, "render 12, เจ้าของบ้าน",
      front=[1, 0],
      parts=[{"name": "แผงบุหัวเตียง", "box": [250, 3300, 300, 4800], "z": [450, 1300], "colour_key": WHITE},
             {"name": "โต๊ะข้างเตียงลอย (เหนือ)", "box": [250, 2750, 650, 3250], "z": [350, 550], "colour_key": WHITE},
             {"name": "โต๊ะข้างเตียงลอย (ใต้)", "box": [250, 4850, 650, 5350], "z": [350, 550], "colour_key": WHITE}]),
    B("bi_br3_dresser", "fl2_bedroom3", "โต๊ะแป้ง + กระจก ปลายโค้ง", [3140, 5550, 3590, 6550], 0, 2000, "ลามิเนตไม้/ขาว", WOOD, "render 13 (ผนังซ้ายของภาพ ใต้แนว D21)", radius=200, front=[-1, 0]),
    B("bi_br3_wardrobe", "fl2_bedroom3", "ตู้โชว์กระจก + ตู้เสื้อผ้าสูงไม้", [2650, 7400, 3590, 7997], 0, 2600, "ลามิเนตไม้ + กระจก", WOOD, "render 12, 13 (ผนังหลังส่วน nook)", front=[0, -1]),
    B("bi_br3_desk", "fl2_bedroom3", "โต๊ะทำงาน + ตู้บนขาว + ชั้นไฟ LED", [1700, 7450, 2650, 7997], 0, 2600, "ลามิเนตไม้/ขาว", WOOD, "render 12, 13",
      front=[0, -1], led="ไฟซ่อนใต้ตู้บน"),
    B("bi_br3_nook_closet", "fl2_bedroom3", "ตู้เสื้อผ้าเปิด ราวแขวน (มุม nook)", [-600, 8050, 1700, 8650], 0, 2400, "ลามิเนตไม้", WOOD, "render 11 (มองผ่านช่องเปิด)"),
    # walk-in (render 14-16)
    B("bi_walkin_open_e", "fl2_walkin", "ตู้เปิดไม้ ราวแขวน ตะแกรงกางเกง", [10200, 4350, 10800, 6500], 0, 2400, "ลามิเนตไม้", WOOD, "A-16, render 14, 15"),
    B("bi_walkin_fluted_w", "fl2_walkin", "ตู้บานกระจกลอน", [8000, 5500, 8600, 6500], 0, 2400, "กระจกลอนสีชา กรอบดำ", FLUTE, "render 16"),
    B("bi_walkin_mirror", "fl2_walkin", "กระจกเงาเต็มตัว", [8000, 4350, 8030, 4900], 100, 2100, "กระจกเงา", None, "render 15"),
    # bedroom 2 (render 17-20)
    B("bi_br2_bed", "fl2_bedroom2", "เตียงไม้ลอย + ผนังหัวเตียงขาว", [2800, 10700, 4800, 12600], 0, 450, "ลามิเนตไม้", WOOD, "A-16, render 17", led="ไฟซ่อนใต้ฐาน",
      parts=[{"name": "ผนังหัวเตียงขาว", "box": [4700, 10500, 4800, 12800], "z": [0, 1200], "colour_key": WHITE}]),
    B("bi_br2_desk", "fl2_bedroom2", "โต๊ะทำงานโค้ง + ตู้บนไม้โค้ง", [1800, 8100, 3300, 8700], 0, 2400, "ลามิเนตไม้", WOOD, "render 17, 19", radius=250),
    B("bi_br2_tall_white", "fl2_bedroom2", "ตู้สูงขาว มุมโค้ง", [1800, 8700, 2400, 9300], 0, 2400, "ลามิเนตขาว", WHITE, "render 19", radius=250),
    B("bi_br2_wardrobe", "fl2_bedroom2", "ตู้เสื้อผ้าบานกระจกลอน", [1800, 9300, 2400, 11600], 0, 2400, "กระจกลอนสีชา", FLUTE, "render 18, 20"),
]
# sanitary fixtures (A-36..A-39 + plans)
FIXTURES = [
    # laundry extension: the masonry wash pit and the wall drying rail are loose furniture (ff_wash_pit, ff_wash_rail)
    {"id": "fx_b2_wc", "room": "fl1_bath2", "type": "wc", "at": [650, 7100], "rot": 0, "src": "A-12, A-37", "conf": "scaled"},
    {"id": "fx_b2_basin", "room": "fl1_bath2", "type": "basin", "at": [1700, 7150], "src": "A-12, A-37", "conf": "scaled"},
    {"id": "fx_basin_out", "room": "fl1_basin", "type": "basin", "at": [1100, 8280], "src": "A-12", "conf": "scaled"},
    {"id": "fx_b1_wc", "room": "fl1_bath1", "type": "wc", "at": [600, 9950], "rot": 0, "src": "A-12, A-36", "conf": "scaled"},
    {"id": "fx_b1_shower", "room": "fl1_bath1", "type": "shower", "at": [1700, 9850], "z": 2200, "src": "A-36", "conf": "scaled", "zone": [1100, 9400, 2100, 10400]},
    {"id": "fx_b3_shower", "room": "fl2_bath3", "type": "shower", "at": [200, 8950], "z": 2200, "src": "A-13, A-38", "conf": "scaled", "zone": [-600, 8750, 1700, 9600]},
    {"id": "fx_b3_wc", "room": "fl2_bath3", "type": "wc", "at": [400, 10100], "src": "A-13, A-38", "conf": "scaled"},
    {"id": "fx_b3_basin", "room": "fl2_bath3", "type": "basin_counter", "box": [100, 10800, 700, 11500], "src": "A-13, A-38", "conf": "scaled"},
    {"id": "fx_b4_tub", "room": "fl2_bath4", "type": "bathtub", "box": [8300, 1100, 10200, 1950], "src": "A-13, A-39", "conf": "scaled"},
    {"id": "fx_b4_basin", "room": "fl2_bath4", "type": "basin_counter", "box": [8050, 2750, 8650, 3950], "src": "A-13, A-39", "conf": "scaled"},
    {"id": "fx_b4_wc", "room": "fl2_bath4", "type": "wc", "at": [10300, 3500], "src": "A-13, A-39", "conf": "scaled"},
    {"id": "fx_b4_basin2", "room": "fl2_bath4", "type": "basin_counter", "box": [9800, 2450, 10700, 2700], "src": "A-13", "conf": "estimate"},
]
MOUNTING = {"shower": 2200, "towel_bar": 1600, "soap": 1100, "shelf": 900, "basin_top": 850, "paper": 600, "led_cove_drop": 230, "kerb": 100, "src": "A-36..A-39"}

# ---------------- loose furniture (A-15, A-16) ----------------
def F(id, room, kind, box, h, src, **kw):
    d = {"id": id, "room": room, "type": kind, "box": box, "height": h, "src": src, "conf": "scaled"}
    d.update(kw)
    return d
FURNITURE = [
    # laundry extension (owner): the masonry wash pit and the stainless wall rail, as editable pieces (move/resize/delete)
    F("ff_wash_pit", "fl1_wash", "wash_pit", [9300, -275, 10800, 550], 1500, "เจ้าของบ้าน (ภาพตัวอย่างที่ซักล้างก่อพื้น)", conf="design", facing="south",
      note="ที่ซักล้างก่อคอนกรีตบนพื้น ขอบก่อสูง 25 ซม. หนา 10 ซม. กรุหินอ่อน ผนังสองด้านปูกระเบื้องขาว (ซับเวย์) สูง 1.50 ท่อระบายน้ำที่พื้น ก๊อกน้ำติดผนังสูง 65 ซม."),
    F("ff_wash_rail", "fl1_wash", "wall_drying_rail", [7950, -275, 9200, 125], 64, "เจ้าของบ้าน", conf="design", facing="south", elev=1860,
      note="ราวตากผ้าสแตนเลสติดผนังคอนกรีตฝั่งกำแพงรั้ว ยื่น 40 ซม. สูง 1.90"),
    # owner's choice (Dec 2026): dark walnut table 2.00 x 1.00 under the pendant lt_28, 6 bentwood armchairs (3 per side)
    F("ff_dining_table_w", "fl1_dining", "dining_table_walnut", [900, 3625, 2900, 4625], 750, "เจ้าของบ้าน", conf="design",
      top="ไม้วอลนัทเข้ม", note="โต๊ะ 2.00 x 1.00 ไม้สีเข้มชุดเดียวกับเก้าอี้ กลางโต๊ะใต้โคมแขวน lt_28 (แทนโต๊ะ 2.40 ตามเรนเดอร์เดิม)"),
    F("ff_dining_armchair_1", "fl1_dining", "dining_armchair", [966, 3130, 1534, 3660], 765, "เจ้าของบ้าน (รูปเก้าอี้ที่เลือก)", conf="design", facing="south"),
    F("ff_dining_armchair_2", "fl1_dining", "dining_armchair", [1616, 3130, 2184, 3660], 765, "เจ้าของบ้าน (รูปเก้าอี้ที่เลือก)", conf="design", facing="south"),
    F("ff_dining_armchair_3", "fl1_dining", "dining_armchair", [2266, 3130, 2834, 3660], 765, "เจ้าของบ้าน (รูปเก้าอี้ที่เลือก)", conf="design", facing="south"),
    F("ff_dining_armchair_4", "fl1_dining", "dining_armchair", [966, 4590, 1534, 5120], 765, "เจ้าของบ้าน (รูปเก้าอี้ที่เลือก)", conf="design", facing="north"),
    F("ff_dining_armchair_5", "fl1_dining", "dining_armchair", [1616, 4590, 2184, 5120], 765, "เจ้าของบ้าน (รูปเก้าอี้ที่เลือก)", conf="design", facing="north"),
    F("ff_dining_armchair_6", "fl1_dining", "dining_armchair", [2266, 4590, 2834, 5120], 765, "เจ้าของบ้าน (รูปเก้าอี้ที่เลือก)", conf="design", facing="north"),
    F("ff_sofa_l", "fl1_living", "sofa_l", [4300, 2900, 5000, 5200], 800, "render 02 (โซฟาหันหาทีวี)", facing="east"),
    F("ff_br1_bed", "fl1_bedroom1", "bed_5", [710, 11630, 2310, 13778], 450, "render 07, 08 (กลางแผงหัวเตียงแบบ 15)", headboard="south", facing="north"),
    F("ff_br1_side", "fl1_bedroom1", "side_table_round", [230, 13300, 630, 13700], 500, "render 08 (ข้างเตียงฝั่งประตูกระจก)"),
    F("ff_br1_bench", "fl1_bedroom1", "bench", [810, 11180, 2210, 11580], 450, "render 07, 08 (ม้านั่งปลายเตียง)"),
    F("ff_br1_stool", "fl1_bedroom1", "stool", [3050, 12800, 3450, 13200], 450, "render 07, 08 (สตูลโต๊ะเครื่องแป้ง)"),
    F("ff_br3_sofa", "fl2_bedroom3", "sofa", [4580, 3290, 5380, 5110], 800, "render 11", facing="east"),
    F("ff_br3_standing_desk", "fl2_bedroom3", "desk", [-598, 6850, 2, 8050], 750, "เรนเดอร์ final มุมโต๊ะทำงาน: โต๊ะปรับระดับ 1.20 ชิดผนังตะวันตกในซอก ต่อจากโต๊ะบิ้วอิน 06", facing="east",
      note="เจ้าของบ้าน: มุมโต๊ะต้องวางโต๊ะเพิ่มกว้าง 120 ซม. ได้"),
    F("ff_br3_desk_chair", "fl2_bedroom3", "chair", [150, 7200, 670, 7720], 800, "เรนเดอร์ final มุมโต๊ะทำงาน (หันเข้าโต๊ะ 1.20)", facing="west"),
    F("ff_br3_stool", "fl2_bedroom3", "stool", [2950, 6170, 3350, 6570], 450, "render 13 (สตูลโต๊ะเครื่องแป้ง แบบ 05)"),
    F("ff_br2_desk_chair", "fl2_bedroom2", "chair", [3750, 9800, 4250, 10320], 800, "render 17, 19 (โต๊ะแบบ 11)", facing="north"),
    F("ff_mezz_armchair", "mz_study", "armchair_wood", [7350, 9800, 8150, 10520], 800, "render 10 อาร์มแชร์โครงไม้ พนักพิงชิดราวระแนงฝั่งใต้ หันหน้าไปทางทิศเหนือ (กระจก D17)", facing="south"),
    # bedding on the built-in bed platforms (drawings 08 and 12; platform top +0.35): renders 12, 13, 18 show made beds
    F("ff_br3_bedding", "fl2_bedroom3", "bedding", [200, 3425, 2200, 5225], 350, "render 12, 13 บนฐานเตียงแบบ 08 (ชุดเลื่อนใต้ 200)", headboard="west", elev=350),
    F("ff_br2_bedding", "fl2_bedroom2", "bedding", [2560, 10697, 4560, 12297], 350, "render 18, 20 บนฐานเตียงแบบ 12", headboard="east", elev=350),
]

# ---------------- materials ----------------
LEGEND = {
    "wall": {"1": "อิฐมวลเบาฉาบเรียบทาสีเทา", "2": "อิฐมวลเบาฉาบเรียบทาสีครีม", "3": "บล็อกช่องลม ALH 29x9 หนา 9 ซม.",
             "4": "อิฐแดงฉาบ (ครัว)", "5": "ยิปซัม 10 มม. โครงเคร่า ทาสีเทา", "6": "อิฐมวลเบา + กระเบื้องพอร์ซเลน 30x60",
             "7": "โมเสก COTTO 30x30", "8": "เสาเหล็ก ทาสีกันไฟ"},
    "floor": {"1": "พอร์ซเลนกันลื่น", "2": "บันได Smart Matt 22 มม.", "3": "พอร์ซเลน 60x60 ขึ้นไป", "4": "พอร์ซเลน 30x60 กันลื่น",
              "5": "พอร์ซเลน 60x60 กันลื่น", "6": "ไวนิลลายไม้ Smart click Vista 5 มม.", "7": "หญ้า", "8": "COTTO 30x30"},
    "ceiling": {"1": "ท้องพื้นทาสี", "2": "ยิปซัม 9 มม.", "3": "ยิปซัมกันชื้น", "4": "SCG Weather Block (ภายนอก)"},
    "paint": {"exterior": "Jotun Jotashield Ultra Clean", "interior": "Jotun Majestic True Beauty", "ceiling": "Jotun Essence Easy Ceiling",
              "colour": "เลือกภายหลัง (ไม่มีรหัสสีในแบบ)"},
    "src": "A-03..A-10",
}
SAMPLES = json.load(open(J("data", "render-color-samples.json")))
HEX = {k: v["hex"] for k, v in SAMPLES.items()}
BASE_COLOURS = {  # colour per finish code, from render samples (see render-color-samples.json); fallback values flagged
    "floor": {"1": HEX["ext_planter_white"], "2": HEX["floor_wood_vinyl_fl2"], "3": HEX["floor_tile_fl1"], "4": "#BFB6AA",
              "5": HEX["bath_floor_tile_dark"], "6": HEX["floor_wood_vinyl_fl2"]},
    "ceiling": {"1": HEX["ext_planter_white"], "2": "#EEE8DE", "3": "#EEE8DE", "4": HEX["ext_soffit_beige"]},
}
MATERIALS = {
    "legend": LEGEND,
    "render_samples": SAMPLES,
    "sampling_note": "ค่า HEX เป็น median ของ patch ในเรนเดอร์ แสงวอร์มและเงาทำให้ค่าเข้มกว่าสีจริง ค่าเพดาน/ผนังขาวในเรนเดอร์มืดกว่าจริงมาก จึงใช้ค่าปรับ (adjusted) สำหรับโมเดลและเก็บค่าดิบไว้เทียบ",
    "palette": {
        "wall_interior": {"hex": "#E6DED2", "raw": HEX["wall_paint_beige_grey"], "src": "render 08 (ปรับความสว่าง)", "conf": "estimate"},
        "wall_bath_tile": {"hex": "#A9A398", "raw": HEX["bath_wall_tile_grey"], "src": "render 03", "conf": "estimate"},
        "floor_tile_fl1": {"hex": "#E6E5E1", "raw": "#bbc0c1", "src": "ภาพหน้างาน 01 (หินอ่อนขาวลายเทา ปรับแสง)", "conf": "estimate"},
        "laminate_dark": {"hex": "#4A3D36", "raw": "#3b322b / #594a4b", "src": "ภาพหน้างาน 01, 02 (ลามิเนตวอลนัทเทาเข้ม ลายตรง)"},
        "door_white": {"hex": "#ECEBE6", "raw": "#bcc1ba", "src": "ภาพหน้างาน 02 (ขาวด้าน ปรับแสง)", "conf": "estimate"},
        "backsplash_cream": {"hex": "#DCCFB2", "raw": "#ad9c79", "src": "ภาพหน้างาน 02 (แผงครีมหลังเคาน์เตอร์ ใต้ไฟ LED)", "conf": "estimate"},
        "stone_panel": {"hex": "#B4B1AA", "raw": "#80766d / #9a9d98", "src": "ภาพหน้างาน 01 (แผ่นหินเทาอ่อนลายแนวตั้ง)", "conf": "estimate"},
        "light_wood": {"hex": "#D9C4A3", "src": "ภาพหน้างาน 01 (ตู้ไม้อ่อนด้านหลัง)", "conf": "estimate"},
        "floor_wood_fl2": {"hex": HEX["floor_wood_vinyl_fl2"], "src": "render 11"},
        "floor_wood_mezz": {"hex": HEX["mezz_wood_floor"], "src": "render 10"},
        "floor_bath": {"hex": HEX["bath_floor_tile_dark"], "src": "render 03"},
        "ceiling": {"hex": "#F1ECE4", "raw": HEX["ceiling_white"], "src": "render 04 (ปรับ)", "conf": "estimate"},
        "cabinet_white": {"hex": "#E9E2D6", "raw": HEX["cabinet_white_cream"], "src": "render 04 (ปรับ)", "conf": "estimate"},
        "wood_oak": {"hex": HEX["wood_oak_laminate"], "src": "render 04"},
        "quartz_top": {"hex": HEX["kitchen_top_quartz"], "src": "render 05"},
        "black_stone": {"hex": HEX["bath_top_black_stone"], "src": "render 03"},
        "fluted_glass": {"hex": HEX["fluted_glass_tinted"], "opacity": 0.55, "src": "render 15"},
        "frame_bronze": {"hex": HEX["frame_bronze"], "src": "render 09"},
        "altar_wood": {"hex": HEX["altar_wood"], "src": "render 09"},
        "ext_wall": {"hex": "#E8D9BF", "raw": HEX["ext_wall_beige"], "src": "ภาพปก A-01 (แสงเย็น ปรับ)", "conf": "estimate"},
        "ext_planter": {"hex": HEX["ext_planter_white"], "src": "ภาพปก A-01"},
        "ext_soffit_louvre": {"hex": HEX["ext_soffit_beige"], "src": "ภาพปก A-01"},
        "fence_bronze": {"hex": HEX["ext_fence_bronze"], "src": "ภาพปก A-01"},
        "glass_green": {"hex": "#9DB8B0", "opacity": 0.35, "src": "A-03 (กระจกเขียวตัดแสง)", "conf": "estimate"},
        "roof_metal": {"hex": "#5E5A55", "src": "ไม่มีในแบบ/เรนเดอร์", "conf": "estimate"},
    },
    "per_room": {
        "fl1_dining": {"wall": "wall_interior", "floor": "floor_tile_fl1", "ceiling": "ceiling", "skirting": "ไม่ระบุ"},
        "fl1_living": {"wall": "wall_interior", "floor": "floor_tile_fl1", "ceiling": "ceiling"},
        "fl1_kitchen": {"wall": "wall_interior", "wall_legend": "4", "floor": "floor_tile_fl1", "ceiling": "ceiling"},
        "fl1_hall": {"wall": "wall_interior", "floor": "floor_tile_fl1", "ceiling": "ceiling"},
        "fl1_corridor": {"wall": "wall_interior", "floor": "floor_tile_fl1", "ceiling": "ceiling"},
        "fl1_bath1": {"wall": "wall_bath_tile", "wall_legend": "6", "floor": "floor_bath", "ceiling": "ceiling"},
        "fl1_bath2": {"wall": "wall_bath_tile", "wall_legend": "6", "floor": "floor_bath", "ceiling": "ceiling"},
        "fl1_bedroom1": {"wall": "wall_interior", "floor": "floor_wood_fl2", "ceiling": "ceiling"},
        "fl1_carport": {"wall": "ext_wall", "floor": "ext_planter", "ceiling": "ext_soffit_louvre"},
        "mz_study": {"wall": "wall_interior", "floor": "floor_wood_mezz", "ceiling": "ceiling"},
        "fl2_bedroom3": {"wall": "wall_interior", "floor": "floor_wood_fl2", "ceiling": "ceiling"},
        "fl2_bedroom2": {"wall": "wall_interior", "floor": "floor_wood_fl2", "ceiling": "ceiling"},
        "fl2_walkin": {"wall": "wall_interior", "floor": "floor_wood_fl2", "ceiling": "ceiling"},
        "fl2_hall": {"wall": "wall_interior", "floor": "floor_wood_fl2", "ceiling": "ceiling"},
        "fl2_bath3": {"wall": "wall_bath_tile", "wall_legend": "6", "floor": "floor_bath", "ceiling": "ceiling"},
        "fl2_bath4": {"wall": "wall_bath_tile", "wall_legend": "6", "floor": "floor_bath", "ceiling": "ceiling"},
        "exterior": {"wall": "ext_wall", "frames": "frame_bronze", "glass": "glass_green", "roof": "roof_metal", "fence": "fence_bronze"},
    },
}

# ---------------- render cameras ----------------
CAMERAS = [
    {"render": "01-fl1-dining-living-01.jpg", "room": "fl1_dining", "pos": [400, 4500], "look": [7700, 4300], "fov_h": 75, "conf": "estimate"},
    {"render": "02-fl1-dining-living-02.jpg", "room": "fl1_dining", "pos": [500, 2900], "look": [5000, 6000], "fov_h": 75, "conf": "estimate"},
    {"render": "03-fl1-bathroom-01.jpg", "room": "fl1_bath2", "pos": [1100, 6450], "look": [1000, 8000], "fov_h": 90, "conf": "estimate"},
    {"render": "04-fl1-kitchen-01-cooking.jpg", "room": "fl1_kitchen", "pos": [7950, 4500], "look": [10800, 4500], "fov_h": 85, "conf": "estimate"},
    {"render": "05-fl1-kitchen-02-laundry-sink.jpg", "room": "fl1_kitchen", "pos": [10850, 4300], "look": [8000, 4300], "fov_h": 85, "conf": "estimate"},
    {"render": "06-fl1-kitchen-03-galley.jpg", "room": "fl1_kitchen", "pos": [9400, 2700], "look": [9400, 6600], "fov_h": 75, "conf": "estimate"},
    {"render": "07-fl1-bedroom-01.jpg", "room": "fl1_bedroom1", "pos": [250, 11500], "look": [3800, 11100], "fov_h": 88, "conf": "estimate"},
    {"render": "08-fl1-bedroom-02.jpg", "room": "fl1_bedroom1", "pos": [1700, 10650], "look": [1500, 13800], "fov_h": 80, "conf": "estimate"},
    {"render": "09-fl1-foyer-altar.jpg", "room": "fl1_hall", "pos": [4880, 8480], "look": [4880, 6700], "fov_h": 90, "conf": "estimate"},
    {"render": "10-mezzanine-study.jpg", "room": "mz_study", "pos": [9500, 11500], "look": [4900, 11000], "fov_h": 75, "conf": "estimate"},
    {"render": "11-fl2-sitting-tv.jpg", "room": "fl2_bedroom3", "pos": [3900, 4050], "look": [7700, 4050], "fov_h": 80, "conf": "estimate"},
    {"render": "12-fl2-master-bedroom-01.jpg", "room": "fl2_bedroom3", "pos": [3500, 4100], "look": [100, 4050], "fov_h": 80, "conf": "estimate"},
    {"render": "13-fl2-master-bedroom-02.jpg", "room": "fl2_bedroom3", "pos": [2900, 2650], "look": [2300, 8000], "fov_h": 85, "conf": "estimate"},
    {"render": "14-fl2-walkin-closet-01.jpg", "room": "fl2_walkin", "pos": [9400, 6400], "look": [9300, 4300], "fov_h": 80, "conf": "estimate"},
    {"render": "15-fl2-walkin-closet-02.jpg", "room": "fl2_walkin", "pos": [10100, 4700], "look": [8000, 6300], "fov_h": 80, "conf": "estimate"},
    {"render": "16-fl2-walkin-closet-03.jpg", "room": "fl2_walkin", "pos": [9500, 6450], "look": [9100, 4300], "fov_h": 75, "conf": "estimate"},
    {"render": "17-fl2-bedroom-01.jpg", "room": "fl2_bedroom2", "pos": [1000, 12200], "look": [4700, 11650], "fov_h": 80, "conf": "estimate"},
    {"render": "18-fl2-bedroom-02.jpg", "room": "fl2_bedroom2", "pos": [700, 12700], "look": [4700, 10600], "fov_h": 85, "conf": "estimate"},
    {"render": "19-fl2-bedroom-03.jpg", "room": "fl2_bedroom2", "pos": [3200, 12850], "look": [2700, 8200], "fov_h": 80, "conf": "estimate"},
    {"render": "20-fl2-bedroom-04-balcony.jpg", "room": "fl2_bedroom2", "pos": [3000, 9600], "look": [2400, 13800], "fov_h": 75, "conf": "estimate"},
]
FIT_REJECT = {  # fits that matched the wrong wall on visual review (docs/compare.html); hand-placed camera kept
    "03-fl1-bathroom-01.jpg", "04-fl1-kitchen-01-cooking.jpg", "05-fl1-kitchen-02-laundry-sink.jpg",
    "07-fl1-bedroom-01.jpg", "09-fl1-foyer-altar.jpg", "11-fl2-sitting-tv.jpg", "12-fl2-master-bedroom-01.jpg",
    "13-fl2-master-bedroom-02.jpg", "10-mezzanine-study.jpg"}

def finalize():
    lv = {r["id"]: r["level"] for r in ROOMS}
    for c in CAMERAS:
        c["eye"] = lv[c["room"]] + 1200
        c["eye_note"] = "z ตา = ระดับพื้นห้อง + 1.20 ม."
    # step 3: camera fit by edge-map correlation (tools/check/fitcams.cjs); kept only where it improved the match
    fit_path = os.path.join(ROOT, "tools", "extracted", "camera-fit.json")
    fits = json.load(open(fit_path, encoding="utf-8")) if os.path.exists(fit_path) else {}
    for c in CAMERAS:
        f = fits.get(c["render"])
        if not f or c["render"] in FIT_REJECT or f["score"] < f["score_start"]:
            continue
        c.update(pos=f["pos"], look=f["look"], fov_h=f["fov_h"], eye=f["eye"], conf="fitted")
        c["fit_score"] = f["score"]
        c["eye_note"] = "ฟิตจากภาพเรนเดอร์ (correlation ขอบภาพ) ด้วย tools/check/fitcams.cjs"

# ---------------- site / fence (A-11.2) ----------------
SITE = {
    "boundary": [[-2100, -500], [12400, -500], [12400, 16500], [-2100, 16500]],
    "ground_level": 200, "road_level": 0, "src": "A-11.2", "conf": "scaled",
    "note": "ที่ดิน 14.50 x 17.00 ม. ระยะร่น ตะวันตก 2.00 ตะวันออก 1.50 เหนือ 2.80 ใต้ 2.60",
    "fences": [
        {"id": "fence_meter", "type": "wall", "path": [[-2100, 16500], [-400, 16500]], "height": 1600, "src": "A-45 แปลน/รูปด้านรั้ว", "conf": "measured",
         "note": "ตู้มิเตอร์/ผนังทึบ 1.70 ลึก 0.70 มีประตูตู้"},
        {"id": "fence_front_w", "type": "wall_bar", "path": [[-400, 16500], [2600, 16500]], "wall_h": 900, "height": 1600, "colour_key": "fence_bronze",
         "src": "A-45 รูปตัด B-B", "conf": "measured", "note": "ผนังทึบล่าง + ระแนงเหล็กแนวตั้งด้านบน ยาว 3.00 สูง 1.60"},
        {"id": "fence_pillar", "type": "wall", "path": [[2600, 16500], [4000, 16500]], "height": 1600, "src": "A-45 (ตู้จดหมาย BS01L)", "conf": "measured"},
        {"id": "gate_front", "type": "sliding_gate", "path": [[4000, 16500], [12300, 16500]], "height": 1600, "colour_key": "fence_bronze",
         "src": "A-45, A-46", "conf": "measured", "note": "ประตูรั้วเลื่อน ช่อง 6.00~8.30 (เต็มหน้าที่ดิน 8.30) สูง 1.60"},
        {"id": "fence_front_e", "type": "wall", "path": [[12300, 16500], [12400, 16500]], "height": 1600, "src": "A-45 (เสา 0.10)", "conf": "measured"},
        {"id": "fence_w", "type": "wall", "path": [[-2100, -500], [-2100, 16500]], "height": 1800, "src": "A-44, A-47, A-48", "conf": "scaled"},
        {"id": "fence_e", "type": "wall", "path": [[12400, -500], [12400, 16500]], "height": 1800, "src": "A-44, A-47, A-48", "conf": "scaled"},
        {"id": "fence_n", "type": "wall", "path": [[-2100, -500], [12400, -500]], "height": 1800, "src": "A-44, A-47, A-48", "conf": "scaled"},
    ],
    "paving": [{"id": "drive", "polygon": [[4000, 14600], [12300, 14600], [12300, 16500], [4000, 16500]], "level": 100, "src": "A-11.2 (ทางลาด), A-45 (ลานจอดรถ +0.20 ลาด 1:8~10)"}],
}

# ---------------- curtains / blinds (renders) ----------------
DRESSINGS = [
    {"id": "cur_d7a", "opening": "fl1_d7a", "type": "curtain", "layers": ["sheer", "drape"], "colour_key": "curtain_sheer", "src": "render 01, 02"},
    {"id": "cur_d7b", "opening": "fl1_d7b", "type": "curtain", "layers": ["sheer", "drape"], "colour_key": "curtain_sheer", "src": "render 01"},
    {"id": "cur_d15", "opening": "fl1_d15", "type": "curtain", "layers": ["sheer", "drape"], "colour_key": "curtain_sheer", "src": "render 02"},
    {"id": "cur_d14", "opening": "fl1_d14", "type": "curtain", "layers": ["sheer", "drape"], "colour_key": "curtain_sheer", "src": "render 08"},
    {"id": "cur_d13", "opening": "fl2_d13", "type": "curtain", "layers": ["sheer", "drape"], "colour_key": "curtain_sheer", "src": "render 11"},
    {"id": "cur_d20", "opening": "fl2_d20", "type": "curtain", "layers": ["sheer", "drape"], "colour_key": "curtain_sheer", "src": "render 12"},
    {"id": "cur_d18", "opening": "fl2_d18", "type": "curtain", "layers": ["sheer"], "colour_key": "curtain_sheer", "src": "render 17, 20"},
    {"id": "cur_d17", "opening": "fl2_d17", "type": "curtain", "layers": ["sheer"], "colour_key": "curtain_sheer", "src": "render 10"},
    {"id": "bl_w7", "opening": "fl2_w7", "type": "roller", "colour_key": "wood_oak_laminate", "src": "ภาพหน้างาน 5: ม่านม้วนผ้าสีเทาอ่อน (render 11 เป็นมู่ลี่ไม้)"},
    {"id": "bl_w9a", "opening": "fl2_w9a", "type": "blind", "colour_key": "wood_oak_laminate", "src": "render 12"},
    {"id": "bl_w9b", "opening": "fl2_w9b", "type": "blind", "colour_key": "wood_oak_laminate", "src": "render 14"},
    {"id": "bl_w2", "opening": "fl1_w2", "type": "blind", "colour_key": "wood_oak_laminate", "src": "estimate"},
]

# ---------------- beams (S-02..S-04; generated along column lines) ----------------
def gen_beams():
    out = []
    for fl, z_top, depth in (("FL1", 3900, 400), ("FL2", 7200, 400)):
        cs = [c["center"] for c in COLS if c["floor"] == fl]
        seen = set()
        for i, a in enumerate(cs):
            for j, b in enumerate(cs):
                if j <= i: continue
                for ax in (0, 1):
                    o = 1 - ax
                    if abs(a[o] - b[o]) > 60: continue
                    lo, hi = sorted((a[ax], b[ax]))
                    if hi - lo > 6500: continue
                    # nearest neighbour only
                    if any(abs(c[o] - a[o]) <= 60 and lo < c[ax] < hi for c in cs): continue
                    key = (fl, ax, round(a[o]), lo, hi)
                    if key in seen: continue
                    seen.add(key)
                    if ax == 1:
                        r = [a[0] - 100, lo, a[0] + 100, hi]
                    else:
                        r = [lo, a[1] - 100, hi, a[1] + 100]
                    out.append({"id": f"{fl.lower()}_b{len(out):02d}", "floor": fl, "rect": r, "top": z_top, "bottom": z_top - depth,
                                "size": "200x400", "src": "S-02..S-04", "conf": "estimate", "note": "สร้างจากแนวเสาที่อยู่ติดกัน ขนาดทั่วไป 200x400"})
    return out
# open light well over the service yard (between the dressing room and the stair glass): no beams on its open edges.
# Site photo from the dressing room window (owner, 2026-12-17): open to the sky, the stair glass runs full height.
OPEN_WELL_BEAMS = {("FL1", 7800, 6600), ("FL1", 10700, 6600), ("FL2", 10700, 6600)}
BEAMS = [b for b in gen_beams() if (b["floor"], b["rect"][0], b["rect"][1]) not in OPEN_WELL_BEAMS]

SNAP_TOL = 130
SNAP_LOG = []
def _inside(x, y, poly):
    c = False; n = len(poly)
    for i in range(n):
        (xi, yi), (xj, yj) = poly[i], poly[i - 1]
        if (yi > y) != (yj > y) and x < (xj - xi) * (y - yi) / (yj - yi) + xi: c = not c
    return c

def snap_rooms():
    """Move each axis-aligned room edge onto the wall face behind it (within SNAP_TOL mm),
    so floors, labels and areas follow the clear inside of the walls. Logs every move."""
    for r in ROOMS:
        fl = ("FL1",) if r["floor"] == "FL1" else ("FL2", "MEZZ")
        # wall faces and the infill of openings (columns may stand proud of the face, so they are left out)
        walls = [w["rect"] for w in WALLS if w["floor"] in fl] + [o["rect"] for o in OPENINGS if o["floor"] in fl and o["code"] != "OPEN"]
        P = [list(p) for p in r["polygon"]]
        n = len(P)
        for i in range(n):
            a, b = P[i], P[(i + 1) % n]
            vert = abs(a[0] - b[0]) < 1 and abs(a[1] - b[1]) > 1
            horz = abs(a[1] - b[1]) < 1 and abs(a[0] - b[0]) > 1
            if not (vert or horz): continue
            k = 0 if vert else 1          # coordinate that is constant on this edge
            c = a[k]; lo, hi = sorted((a[1 - k], b[1 - k])); L = hi - lo
            mid = (lo + hi) / 2
            probe = (c + 5, mid) if vert else (mid, c + 5)
            inner = 1 if _inside(probe[0], probe[1], P) else -1   # +1: room lies on the + side
            best = None
            for w in walls:
                w0, w1 = (w[0], w[2]) if vert else (w[1], w[3])
                s0, s1 = (w[1], w[3]) if vert else (w[0], w[2])
                ov = min(hi, s1) - max(lo, s0)
                if ov < min(300, 0.3 * L): continue
                face = w1 if inner == 1 else w0      # face looking into the room
                body = (w0 + w1) / 2
                if (body - face) * inner > 0: continue   # wall must lie outside the room
                d = face - c
                if abs(d) <= SNAP_TOL and (best is None or d * inner > best * inner): best = d   # innermost face
            if best and abs(best) >= 3:
                nc = round(c + best)
                SNAP_LOG.append((r["id"], "x" if vert else "y", c, nc))
                a[k] = nc; b[k] = nc
        r["polygon"] = P

def snap_openings():
    """Align each opening's thickness to the wall it sits in (walls on both/either side along its axis)."""
    for o in OPENINGS:
        fl = ("FL1",) if o["floor"] == "FL1" else ("FL2", "MEZZ")
        if o["code"] == "OPEN": continue   # passage through a double wall: keep full thickness
        x0, y0, x1, y1 = o["rect"]; vert = (y1 - y0) > (x1 - x0)
        A0, A1 = (x0, x1) if vert else (y0, y1); L0, L1 = (y0, y1) if vert else (x0, x1)
        best = None
        for w in WALLS:
            if w["floor"] not in fl: continue
            r = w["rect"]; a0, a1 = (r[0], r[2]) if vert else (r[1], r[3]); l0, l1 = (r[1], r[3]) if vert else (r[0], r[2])
            if (l1 - l0) < (a1 - a0): continue                     # wall must run along the opening
            gap = max(L0 - l1, l0 - L1)                              # distance between ends along the axis
            if gap > 400 or gap < -50: continue
            dc = abs((a0 + a1) / 2 - (A0 + A1) / 2)
            if dc > 90 or min(a1, A1) - max(a0, A0) <= 0: continue
            if best is None or dc < best[0]: best = (dc, a0, a1)
        if best and (abs(best[1] - A0) >= 3 or abs(best[2] - A1) >= 3):
            n = [best[1], L0, best[2], L1] if vert else [L0, best[1], L1, best[2]]
            SNAP_LOG.append((o["id"], "thickness", [A0, A1], [best[1], best[2]]))
            o["rect"] = n
        # a column standing into the end of an opening (<= 120 mm): stop the opening at the column face
        x0, y0, x1, y1 = o["rect"]
        for c in COLS:
            if c["floor"] != ("FL1" if o["floor"] == "FL1" else "FL2"): continue
            cx0, cy0 = c["center"][0] - c["size"][0] / 2, c["center"][1] - c["size"][1] / 2
            cx1, cy1 = cx0 + c["size"][0], cy0 + c["size"][1]
            if vert and min(x1, cx1) - max(x0, cx0) > 0:
                if cy0 < y1 <= cy1 and 0 < y1 - cy0 <= 120: SNAP_LOG.append((o["id"], "end@column", y1, cy0)); y1 = cy0
                if cy0 <= y0 < cy1 and 0 < cy1 - y0 <= 120: SNAP_LOG.append((o["id"], "start@column", y0, cy1)); y0 = cy1
            if not vert and min(y1, cy1) - max(y0, cy0) > 0:
                if cx0 < x1 <= cx1 and 0 < x1 - cx0 <= 120: SNAP_LOG.append((o["id"], "end@column", x1, cx0)); x1 = cx0
                if cx0 <= x0 < cx1 and 0 < cx1 - x0 <= 120: SNAP_LOG.append((o["id"], "start@column", x0, cx1)); x0 = cx1
        o["rect"] = [round(x0), round(y0), round(x1), round(y1)]

def main():
    finalize()
    import builtin_units
    units, unit_fit, replaced = builtin_units.build()
    BUILTINS[:] = [b for b in BUILTINS if b["id"] not in replaced]
    json.dump(unit_fit, open(J("tools", "extracted", "builtin-fit.json"), "w"), ensure_ascii=False, indent=1)
    snap_openings()
    snap_rooms()
    import lights
    LIGHTS = lights.build(ROOMS)
    # a fitted render camera must not stand inside a built-in placed from the drawings: step it out in front of the unit
    for c in CAMERAS:
        for u in units:
            if u["room"] != c["room"]: continue
            (ox, oy), (rx, ry) = u["anchor"]["origin"], u["anchor"]["right"]; nx, ny = -ry, rx
            for e in u["elements"]:
                if e["type"] not in ("carcass", "panel", "door", "glass_door", "bed_platform") or e["z"][0] > 1500: continue
                pu = (c["pos"][0] - ox) * rx + (c["pos"][1] - oy) * ry; pd = (c["pos"][0] - ox) * nx + (c["pos"][1] - oy) * ny
                if e["u"][0] < pu < e["u"][1] and e["d"][0] - 1 < pd < e["d"][1] + 100:
                    k = e["d"][1] + 150 - pd
                    c["pos"] = [round(c["pos"][0] + k * nx), round(c["pos"][1] + k * ny)]
                    c["look"] = [round(c["look"][0] + k * nx), round(c["look"][1] + k * ny)]
                    c["eye_note"] = c.get("eye_note", "") + f" · ขยับกล้องออก {round(k)} มม. เพราะอยู่ในตู้ {u['key']} ตามแบบ"
                    c["conf"] = "fitted+moved"
                    print("camera", c["render"], "moved out of", u["key"], round(k))
    data = {
        "meta": {
            "project": "บ้าน 2 ชั้น แบบ B8 The Olive Nature Park",
            "units": "mm",
            "coords": "x = ระยะจากกริด A ไปทางขวาของแผ่น (ตะวันออก), y = ระยะจากกริด 0 ลงล่างของแผ่น (ไปทางถนน/กริด 9), z = ระดับจาก ±0.00 (ถนน)",
            "north": "ด้านล่างของแผ่น A-12/A-13 (ฝั่งถนน) เจ้าของบ้านยืนยัน: ห้องนอน 3 กระจกอยู่ทิศใต้ ทีวีอยู่ทิศตะวันตก แบบไม่มีลูกศรทิศ; คำว่า north/south/east/west ใน id และ note เก่า หมายถึงทิศบนแผ่นแบบ (กลับ 180°)",
            "scale_source": "แบบ 1:75 บน A3, 1 pt = 26.458 มม.; กริด A ที่ x=244.62 pt, กริด 0 ที่ y=94.43 pt (Floor_Plan_FL1-2.pdf และ As_Built_B8.pdf หน้า A-12/A-13)",
            "conf_legend": {"measured": "มีตัวเลขบอกในแบบ", "scaled": "วัดจากเวกเตอร์ในแบบ ±20 มม.", "estimate": "ตีความ/ประมาณ ต้องตรวจ"},
            "version": "step1",
        },
        "grid": GRID, "floors": FLOORS, "levels": LEVELS, "rooms": ROOMS, "walls": WALLS, "columns": COLS,
        "openings": OPENINGS, "stair": STAIR, "voids": VOIDS, "balconies": BALCONIES, "railings": RAILINGS,
        "planters": PLANTERS, "canopies": CANOPIES, "roof": ROOF, "facade": FACADE, "site": SITE, "dressings": DRESSINGS, "beams": BEAMS,
        "builtins": BUILTINS, "builtin_units": units, "fixtures": FIXTURES, "mounting_heights": MOUNTING, "furniture": FURNITURE,
        "materials": MATERIALS, "render_cameras": CAMERAS, "lights": LIGHTS,
    }
    # close wall junction gaps and floor slits found by the envelope audit
    sys.path.insert(0, J("tools", "check"))
    import envelope
    # a wall end that pokes a few mm past the far face of the wall it runs into: its corner vertex sits outdoors in the
    # bake and the bright value smears along the room face as a vertical light line (owner: bath 4 corner by the tub)
    for a in data["walls"]:
        for b in data["walls"]:
            if a is b or a["floor"] != b["floor"]: continue
            A, B = a["rect"], b["rect"]
            for ax in (0, 1):
                o = 1 - ax
                if not (A[o] < B[o + 2] and A[o + 2] > B[o]): continue
                if 0 < B[ax] - A[ax] <= 15 and A[ax + 2] > B[ax + 2]: A[ax] = B[ax]
                if 0 < A[ax + 2] - B[ax + 2] <= 15 and A[ax] < B[ax]: A[ax + 2] = B[ax + 2]
    wf = envelope.wall_fills(data)
    data["walls"] += wf
    # open light well between the rear balcony end (x 7300) and the bath 4 wall (x 7800): A-13 shows it open to below, not a slit
    OPEN = [("FL2", [7300, 1500, 7800, 2300])]
    def is_open(f):
        r = f["rect"]
        return any(g == f["floor"] and r[0] < o[2] and r[2] > o[0] and r[1] < o[3] and r[3] > o[1] for g, o in OPEN)
    def on_stair(f):
        r = f["rect"]; st = [fl["rect"] for fl in data["stair"]["flights"]] + [l["rect"] for l in data["stair"]["landings"]]
        return any(r[0] < a[2] and r[2] > a[0] and r[1] < a[3] and r[3] > a[1] for a in st)
    data["floor_fills"] = [f for f in envelope.fills(data) if not is_open(f) and not (f["floor"] in ("MEZZ", "FL2") and on_stair(f))]
    # slab under the FL1 stair flights above the landing (ground showed through between the treads)
    for f in data["stair"]["flights"]:
        if f["from_level"] >= 760 and f["to_level"] <= 2560:
            data["floor_fills"].append(dict(id=f"fill_under_{f['id']}", floor="FL1", room="fl1_hall", rect=f["rect"], top=397))
    print("wall fills", len(wf), "floor fills", len(data["floor_fills"]))
    json.dump(data, open(J("data", "house-data.json"), "w"), ensure_ascii=False, indent=1)
    json.dump(SNAP_LOG, open(J("tools", "extracted", "room-snap-log.json"), "w"), ensure_ascii=False, indent=0)
    print("snapped edges", len(SNAP_LOG))
    print("rooms", len(ROOMS), "walls", len(WALLS), "cols", len(COLS), "openings", len(OPENINGS), "builtins", len(BUILTINS), "furniture", len(FURNITURE))

if __name__ == "__main__":
    main()
