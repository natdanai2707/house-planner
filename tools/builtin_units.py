"""Built-in units from the dimensioned drawings (docs/builtins/<file>.md JSON blocks).

PLACE says where each drawing sits in the plan:
  room    room id
  origin  plan point (mm) of u=0, d=0: the wall face at the unit's left end, as seen from the room
  right   unit vector of +u in plan (viewer's right when facing the wall)
  avail   [left, right] u of the free wall span (between the bounding walls/openings) for the ±20 mm fit check
  wall    which As-Built elements bound it (text, for the report)
  replaces  ids of older estimated BUILTINS this unit supersedes
  finish  {element id: finish} overrides (site photo beats drawing for colour)
"""
import json, os, re, glob

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DOCS = os.path.join(ROOT, "docs", "builtins")

PLACE = {
    "17-fl1-kitchen-sink-wall": dict(
        room="fl1_kitchen", origin=[7999, 5397], right=[0, -1], avail=[0, 2899],
        wall="ผนังครัว fl1_w09 (หน้า x 7999) ชิดผนังสั้น fl1_w11 (y 5397); เหลือ 149 ที่ปลาย y 2498 = ฝั่งทิศใต้จริง (เจ้าของบ้าน; ทิศจริงกลับ 180° จากแผ่นแบบ)",
        replaces=["bi_kitchen_sink_run", "bi_kitchen_sink_uppers", "bi_kitchen_laundry"],
        finish={}),  # final render: white backsplash (was cream from the site photo)
    "18-fl1-dining-pantry-wall": dict(
        room="fl1_dining", origin=[2600, 6298], right=[-1, 0], avail=[-40, 2500],
        wall="ผนังใต้ห้องทานข้าว fl1_w14-16 (หน้า y 6298) จากขอบประตู D9 (x 2560) ถึงผนังตะวันตก (x 100); ยึดปลายขวาชนผนังตะวันตก",
        replaces=["bi_pantry"]),
    "19-fl1-dining-coffee-counter": dict(
        room="fl1_living", origin=[5690, 6270], right=[-1, 0], avail=[0, 1890],
        wall="ผนังเบา fl1_w13 (หน้า y 6270) x 5690 (ขอบกระจก D6) ถึง x 3800",
        replaces=[]),
    "20-fl1-living-tv-wall": dict(
        room="fl1_living", origin=[7680, 2760], right=[0, 1], avail=[-260, 2750],
        wall="ผนังเบา fl1_w03 (หน้า x 7680) y 2500 (กระจก D7) ถึง 5510 (ช่องเปิดไปโถง); ยึดปลาย y 5510 เหลือ 260 ติดกระจก D7 = ฝั่งทิศใต้จริง ไว้เก็บม่าน (เจ้าของบ้าน)",
        replaces=["bi_tv_wall_living", "bi_fluted_cab_living_n", "bi_fluted_cab_living_s"]),
    "13-mezzanine-study-wall": dict(
        room="mz_study", origin=[4901, 12050], right=[0, -1], avail=[0, 2560],
        wall="เว้น 200 จากกระจก D17 ไว้เก็บม่าน (เจ้าของบ้าน); ผนังตะวันตกชั้นลอย fl2_w55 (หน้า x 4901) จากเสา c12 (y 12250) ถึงปลายห้อง y 9690; ตู้ขาว 900 ด้านขวาเกินไปถึง y 9050 ทับเสา c10",
        replaces=["bi_mezz_bookcase"]),
    "12-fl2-bedroom2-bed-wall": dict(
        room="fl2_bedroom2", origin=[4701, 9397], right=[0, 1], avail=[0, 3603],
        wall="ผนังตะวันออกห้องนอน 2 (หน้า x 4701) y 9397 ถึง 13000 (กระจก D18)",
        replaces=["bi_br2_bed"]),
    "16-fl1-kitchen-cooking-wall": dict(
        room="fl1_kitchen", origin=[10800, 2498], right=[0, 1], avail=[0, 4099],
        wall="ผนังครัวตะวันออก fl1_w10 (หน้า x 10800) จากผนังเหนือ (y 2498) ถึงผนังใต้ fl1_w19 (y 6597)",
        replaces=["bi_kitchen_hob_run", "bi_kitchen_hob_uppers", "bi_kitchen_tall"]),
    "14-fl1-bedroom-wardrobe-dressing": dict(
        room="fl1_bedroom1", origin=[3802, 10179], right=[0, 1], avail=[0, 3501],
        wall="ผนังตะวันออกห้องนอน 1 (หน้า x 3802) ถึงผนังยื่น fl1_w67 (y 13680) ยาว 3181 ตู้ 3500 จึงยื่นขึ้นเหนือขอบห้อง 320 เข้าทางเดินหน้าห้อง (เปิดโล่ง กว้าง 1.70) ทางเดินช่วงนั้นเหลือ 1.00",
        replaces=["bi_br1_wardrobe", "bi_br1_dresser"]),
    "15-fl1-bedroom-bed-wall": dict(
        room="fl1_bedroom1", origin=[2910, 13798], right=[-1, 0], avail=[0, 2810],
        wall="ผนังใต้ห้องนอน 1 (หน้า y 13798) จากผนังยื่น fl1_w68 (x 2910) ถึงผนังตะวันตก (x 100)",
        replaces=["bi_br1_headboard"]),
    "21-fl1-foyer-altar": dict(
        room="fl1_hall", origin=[3750, 6698], right=[1, 0], avail=[50, 1900],
        wall="ผนังอิฐ fl1_w18 + หน้าเสา c05 ด้านโถง (หน้า y 6698) x 3800 ถึง 5610 ยาว 1810; หิ้งพระรวมแผงหิน 1900 ปลายขวาชิดขอบช่องประตู D6 (x 5650) ปลายซ้ายเลยมุมเสา 50",
        replaces=["bi_altar"]),
    "01-fl2-walkin-01-mirror-door": dict(
        room="fl2_walkin", origin=[8620, 4298], right=[1, 0], avail=[0, 1125],
        wall="ผนังเหนือห้องแต่งตัว (หน้า y 4298) ช่องประตู D11 ไปห้องน้ำ 4 (x 8700-9700) รวมวงกบ x 8620-9745",
        # owner: the bathroom door at D11 is a built-in wooden sliding leaf, not glass/mirror
        finish={"door": "light_wood"},
        replaces=["bi_walkin_mirror"]),
    "02-fl2-walkin-02-glass-wardrobe": dict(
        room="fl2_walkin", origin=[10800, 4200], right=[0, 1], avail=[0, 2290],
        wall="ผนังห้องแต่งตัว (หน้า x 10800) y 4200 (ผนัง fl2_w19) ถึง 6490; ชิดปลาย y 4200 = ฝั่งทิศใต้จริง เหลือ 190 ฝั่งเหนือ (เจ้าของบ้าน)",
        # owner: wardrobe fronts are clear fluted (reeded) glass, not the dark smoked glass that read as a mirror
        finish={"door_front": "glass_fluted", "door_rear": "glass_fluted"},
        replaces=["bi_walkin_open_e"]),
    "03-fl2-walkin-03-tall-cabinet": dict(
        room="fl2_walkin", origin=[8000, 5397], right=[0, -1], avail=[0, 1099],
        wall="ผนังตะวันตกห้องแต่งตัว (หน้า x 8000) จากผนังสั้น fl2_w22 (y 5397) ถึงผนังเหนือ (y 4298)",
        replaces=["bi_walkin_fluted_w"]),
    "04-fl2-sitting-tv-wall": dict(
        room="fl2_bedroom3", origin=[7701, 2710], right=[0, 1], avail=[-210, 2750],
        wall="ผนังเบา fl2_w11 (หน้า x 7701) y 2500 (กระจก D20) ถึง 5460 (ช่องเข้าห้องแต่งตัว); ยึดปลายขวาที่ปลายผนัง เหลือซ้าย 210 (แผงไม้อ่อนในแบบ)",
        replaces=["bi_br3_tv_wall"]),
    "05-fl2-master-dressing-table": dict(
        room="fl2_bedroom3", origin=[3590, 5347], right=[0, 1], avail=[33, 2050],
        wall="ผนัง fl2_w20 (หน้า x 3590) เริ่ม y 5380 ปลายขวาชนตู้เสื้อผ้าแบบ 07 ที่ y 7397 (ผนังใต้ y 7997 ลบลึกตู้ 600)",
        replaces=["bi_br3_dresser"]),
    "06-fl2-master-corner-desk": dict(
        room="fl2_bedroom3", walls={"back": {"origin": [1699, 8650], "right": [-1, 0]}, "right": {"origin": [-598, 8650], "right": [0, -1]}},
        avail=[0, 2297], fit_u=[0, 2297],
        wall="มุม nook ตะวันตกเฉียงใต้: ผนังหลัง = ผนังใต้ (หน้า y 8650) เต็มช่วง x 1699 (ชิดข้างเสา/ผนังซอก) ถึงผนังตะวันตก (x -598) ตามภาพหน้างานห้องนอน 3; ผนังขวา = ผนังตะวันตก fl2_w29 (หน้า x -598) จากมุม",
        shift={"right": {"ids": ["r_upper", "r_band", "r_d1", "r_d2", "r_d3"], "du": 350}},
        # site photos 9-10: the wood side of the curved column (bu_07 col_side, 110 thick, x 1590-1700) runs back to this wall,
        # so the back run starts at u 110; the four upper doors and three drawers share what is left evenly
        trim={k: [110, 9999] for k in ("b_upper", "b_band", "b_niche", "b_niche_back", "b_shelf", "b_sp1", "b_top", "b_knee", "b_low1")},
        uset={"b_d1": [110, 567], "b_d2": [570, 1027], "b_d3": [1030, 1487], "b_d4": [1490, 1947],
              "b_dr1": [110, 834], "b_dr2": [839, 1563], "b_dr3": [1568, 2297]},
        replaces=["bi_br3_nook_closet", "bi_br3_desk"]),
    "07-fl2-master-wardrobe-curved-desk": dict(
        room="fl2_bedroom3", origin=[3590, 7997], right=[-1, 0], avail=[0, 1890], fit_u=[0, 2000],
        wall="ผนังใต้ห้องนอนใหญ่ (หน้า y 7997) x 3590 ถึงขอบซอก x 1700; เสาโค้ง 400 ยื่นเลยขอบซอก 110. ส่วนซอกโต๊ะ (u 2000-3900) ซ้ำกับแบบ 06 จึงใช้แบบ 06",
        drop=["wd_d1l", "wd_d2l", "dk", "dk_top", "dk_dr1", "dk_dr2", "dk_dr3", "dk_fill", "dk_d1", "dk_d2", "dk_curve", "dk_sock",
              "up", "up_niche", "up_d1", "up_d2", "up_d3", "up_fill", "up_top"],
        # site photo 2: the wardrobe has two full-height doors (no split at 800, which the drawing note only estimated)
        zset={"wd_d1u": [100, 2700], "wd_d2u": [100, 2700]},
        # site photos 9-10: the column is solid back to the wall (no 150 slot behind it), and its right side is one wood
        # face that runs straight back past the nook jog (x 1700) to the desk wall, where the white upper cabinets start
        dset={k: [0, None] for k in ("col_base", "col_base_top", "col_back", "col_canopy")},
        add=[{"id": "col_side", "name": "แผงไม้ข้างเสาโค้ง ต่อถึงผนังหลังซอกโต๊ะ", "type": "panel", "u": [1890, 2000], "z": [0, 2800],
              "d": [-653, 0], "finish": "light_wood", "src": "ภาพหน้างาน 9-10",
              "note": "ข้างเสาด้านซอกโต๊ะเป็นไม้ผืนเดียวยาวถึงผนังหลังซอก ตู้แขวนขาวชนแผงนี้ (เจ้าของบ้าน)"}],
        replaces=["bi_br3_wardrobe"]),
    "08-fl2-master-bed-wall": dict(
        room="fl2_bedroom3", origin=[100, 7000], right=[0, -1], avail=[403, 4500],
        wall="ผนังตะวันตก fl2_w10 (หน้า x 100) y 6597 ถึง 2500 (กระจก D13); ทั้งชุดเลื่อนใต้ 200 เว้นที่ม่านหน้า D13 (ปลายเหนือ y 3000); ช่อง 600 ตรงหน้าต่าง W7 (y 5500-6100 ตามภาพหน้างาน); แผง 900 ซ้ายเกินมุมห้อง 200 (ตัดจาก 403 ให้โต๊ะ 1.20 ในซอกวางได้ ปลายใต้ y 6800)",
        drop=["g600_glass", "g600_stile"],  # site photo: the 600 bay is window W7 itself in a wood-lined niche, no cabinet door
        # owner: the nook needs a free-standing 1200 desk on the west wall (y 8050 -> 6850, final render "corner desk");
        # cut the 900 panel's overhang past the room corner from 403 to 200 so it stops at y 6800, slot stays on W7
        trim={k: [200, 9999] for k in ("p900_ul", "p900_ll")},
        # site photo 5: the headboard is one band of warm brown wood, not four upholstered panels
        finish={"hb1": "teak_wood", "hb2": "teak_wood", "hb3": "teak_wood", "hb4": "teak_wood"},
        replaces=["bi_br3_bed", "bi_br3_headboard"]),
    "09-fl2-bedroom2-glass-wardrobe": dict(
        room="fl2_bedroom2", origin=[100, 12750], right=[0, -1], avail=[0, 1050],
        wall="ผนังตะวันตกส่วนล่างห้องนอน 2 (หน้า x 100) y 12750 ถึงผนัง fl2_w58 (y 11700, ประตู D19 ห้องน้ำ 3)",
        replaces=["bi_br2_wardrobe"]),
    "10-fl2-bedroom2-curved-cabinet": dict(
        room="fl2_bedroom2", origin=[1802, 9299], right=[0, -1], avail=[0, 1200],
        wall="ผนังตะวันตก fl2_w35 (หน้า x 1802) จาก y 9299 ถึงผนังเหนือ (y 8099)",
        replaces=["bi_br2_tall_white"]),
    "11-fl2-bedroom2-desk": dict(
        room="fl2_bedroom2", origin=[3451, 9397], right=[1, 0], avail=[49, 1250],
        wall="ผนังเหนือห้องนอน 2 fl2_w49 (หน้า y 9397) x 3500 ถึงมุมผนังตะวันออก x 4701; โต๊ะต่อขนานผนังตะวันออก (render 17, 19)",
        replaces=["bi_br2_desk"]),
}

HANDLE_ALIAS = {"recessed": "groove_side"}


def load_json(path):
    txt = open(path, encoding="utf-8").read()
    m = re.findall(r"```json\s*(\{.*?\})\s*```", txt, re.S)
    return json.loads(m[-1]) if m else None


def build():
    units, fit, replaced = [], [], set()
    for path in sorted(glob.glob(os.path.join(DOCS, "[0-9][0-9]-*.md"))):
        key = os.path.basename(path)[:-3]
        js = load_json(path)
        if not js:
            fit.append({"file": key, "status": "no-json"}); continue
        pl = PLACE.get(key)
        if not pl:
            fit.append({"file": key, "status": "not-placed", "w": js.get("overall", {}).get("w")}); continue
        groups = {}
        for e in js["elements"]:
            groups.setdefault(e.get("wall") or "_", []).append(e)
        multi = "walls" in pl
        for wk, gels in groups.items():
            anchor = pl["walls"][wk] if multi else {"origin": pl["origin"], "right": pl["right"]}
            unit = place_one(key, js, pl, gels, anchor, ("_" + wk) if multi else "", wk if multi else None)
            units.append(unit)
        u0, u1 = pl.get("fit_u") or (min(e["u"][0] for e in js["elements"]), max(e["u"][1] for e in js["elements"]))
        a0, a1 = pl["avail"]
        fit.append({"file": key, "status": "placed", "room": pl["room"], "unit_u": [u0, u1], "avail": [a0, a1],
                    "w": u1 - u0, "avail_w": a1 - a0, "diff": round((a1 - a0) - (u1 - u0)), "ok": abs((a1 - a0) - (u1 - u0)) <= 20,
                    "wall": pl["wall"]})
        replaced.update(pl.get("replaces", []))
    return units, fit, replaced


# owner (site photo, bedroom 3): wall panels are one smooth sheet, no 3 mm reveals between the drawn panel pieces
SEAMLESS_ROOMS = {"fl2_bedroom3"}


def merge_panels(els, gap=5):
    """Join flat panels of the same finish and depth that share a whole edge (gap <= 5 mm) into one panel."""
    def key(e): return (e["type"], e.get("finish"), tuple(e["d"]))
    done = False
    while not done:
        done = True
        for i, a in enumerate(els):
            if a["type"] != "panel" or a.get("radius") or a.get("round"): continue
            for j, b in enumerate(els):
                if j == i or key(a) != key(b) or b.get("radius") or b.get("round"): continue
                if a["z"] == b["z"] and 0 <= b["u"][0] - a["u"][1] <= gap: a["u"] = [a["u"][0], b["u"][1]]
                elif a["u"] == b["u"] and 0 <= b["z"][0] - a["z"][1] <= gap: a["z"] = [a["z"][0], b["z"][1]]
                else: continue
                a["name"] = a["name"] + " + " + b["name"]; a["note"] = ((a.get("note") or "") + " (รวมเป็นแผ่นเดียว ไม่มีร่อง ตามภาพหน้างาน)").strip()
                del els[j]; done = False; break
            if not done: break
    return els

def place_one(key, js, pl, src_els, anchor, suffix, wk):
    if True:
        els = []
        shift = pl.get("shift", {}).get(wk or "_", {})
        for e in src_els:
            if e["id"] in pl.get("drop", []): continue
            e = dict(e)
            e.setdefault("name", e["id"])
            if e.get("handle") in HANDLE_ALIAS: e["handle"] = HANDLE_ALIAS[e["handle"]]
            if e["id"] in pl.get("finish", {}): e["finish"] = pl["finish"][e["id"]]
            for k in ("u", "z", "d"): e[k] = [float(e[k][0]), float(e[k][1])]
            tr = pl.get("trim", {}).get(e["id"])
            if tr:
                e["u"] = [max(e["u"][0], tr[0]), min(e["u"][1], tr[1])]; e["note"] = (e.get("note") or "") + f" (ตัดเหลือ u {tr[0]}-{tr[1]})"
            zr = pl.get("zset", {}).get(e["id"])
            if zr: e["z"] = [float(zr[0]), float(zr[1])]; e["note"] = (e.get("note") or "") + f" (สูง z {zr[0]}-{zr[1]} ตามภาพหน้างาน)"
            ur = pl.get("uset", {}).get(e["id"])
            if ur: e["u"] = [float(ur[0]), float(ur[1])]
            dr = pl.get("dset", {}).get(e["id"])
            if dr: e["d"] = [float(dr[0]) if dr[0] is not None else e["d"][0], float(dr[1]) if dr[1] is not None else e["d"][1]]
            if e["id"] in shift.get("ids", []): e["u"] = [e["u"][0] + shift["du"], e["u"][1] + shift["du"]]; e["note"] = (e.get("note") or "") + f" (เลื่อน {shift['du']} พ้นมุมตู้ผนังหลัง)"
            els.append(e)
        if wk is None or wk == "_":
            for a in pl.get("add", []): els.append({**a, "u": [float(a["u"][0]), float(a["u"][1])], "z": [float(a["z"][0]), float(a["z"][1])], "d": [float(a["d"][0]), float(a["d"][1])]})
        if pl["room"] in SEAMLESS_ROOMS: els = merge_panels(els)
        return {"id": "bu_" + key[:2] + suffix, "key": key + suffix, "room": pl["room"], "file": js["file"], "title": js["title"] + (f" ({wk})" if wk else ""),
                "anchor": anchor, "elements": els, "overall": js.get("overall"), "issues": js.get("issues", [])}
