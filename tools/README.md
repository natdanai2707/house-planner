# tools (ขั้นที่ 1)

ต้องการ: python3, pymupdf, pillow, numpy, scipy

| สคริปต์ | หน้าที่ |
|---|---|
| vec.py, lines.py | อ่านเส้นเวกเตอร์จาก PDF แปลงเป็น มม. (1:75, กริด A ที่ x=244.62 pt, กริด 0 ที่ y=94.43 pt) |
| cols.py | หาเสา (เส้นสีแดง) |
| wallmask.py, wallrects.py | rasterize hatch ผนัง แยกผนังก่อ/ผนังเบา แล้วแตกเป็นสี่เหลี่ยม |
| snapwalls.py | ขยายสี่เหลี่ยม hatch ให้ชนเส้นขอบผนังจริง ผลอยู่ใน extracted/ |
| crop.py, plotvec.py, viewrects.py, frames.py | เครื่องมือดูแบบพร้อมกริด มม. |
| sample_colors.py | sample สีจากเรนเดอร์ → data/render-color-samples.json, docs/img/color-samples.png |
| build_house_data.py | ประกอบ data/house-data.json |
| render_plan_svg.py | วาดแปลน SVG จาก house-data.json + ภาพซ้อนทับต้นฉบับ → docs/step1/ |
| renders_index.py | docs/renders-index.md จาก render_cameras |
| step1_tables.py | ตารางสรุป docs/step1/summary.md และหน้าเทียบ docs/step1/index.html |

ลำดับ regenerate: `python3 tools/sample_colors.py && python3 tools/build_house_data.py && python3 tools/render_plan_svg.py && python3 tools/step1_tables.py && python3 tools/renders_index.py`
