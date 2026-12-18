# Grand Theft San Mateu — 19 Carrer St Francesc

A playable **GTA-style 3D web explorer** of **19 Carrer St Francesc** (San Mateu, Spain), built from the architectural Blender 5.3 model based on real-life site photos and measured SketchUp floor plans, powered by Three.js.

**Play Live (GitHub Pages):** https://avalet.github.io/san-mateu-house-gta/

## Features
- Exact trapezoidal townhouse footprint (`7.77 m × 2.44 → 2.22 m`) with all 4 levels:
  - **Street & RDC:** Limestone ashlar doorway, green diamond-grille double door (auto-opens or press `E`), 6 E–W dark timber beams, Catalan-vault L-shaped stairs, stone meter niche, rear kitchen zone.
  - **1er Étage:** Smooth white ceiling, soot flue scar, Juliette balcony with green/blue/red railing, vaulted arch to rear beamed room.
  - **2ème Étage:** Front bedroom with 6 N–S dark beams, enamel pendant lamp, and brick-floored rear attic beneath the corrugated skylight.
  - **Azotea (Rooftop):** Bulkhead room with white timber ceiling & fiberglass water tank, plus the L-shaped mossy terracotta brick terrace and brick-red parapet.
- **3 Camera Modes (`V`):** 3rd-Person Close (interior-safe), 3rd-Person Wide, and 1st-Person Walkthrough.
- **GTA Radar Minimap**, **5-Star Landmark Discovery**, **Time-of-Day Cycle (`T`)**, **Pre-Demo Original Overlay (`R`)**, and **Cutaway Dollhouse Mode (`C`)**.
- **Zero-CDN Vendored Three.js:** Loads 100% locally from `vendor/` and `assets/19_carrer_st_francesc.glb`.

## Controls
| Key | Action |
| --- | --- |
| `WASD` / Arrows | Walk / Move |
| `Mouse` (Click or Drag) | Look / Orbit camera |
| `Shift` | Sprint |
| `Space` | Jump |
| `E` | Open / close green front door |
| `V` | Switch camera (`3rd Close` / `3rd Wide` / `1st Person`) |
| `T` | Cycle time of day (`16:30` / `20:15` / `23:30`) |
| `R` | Toggle Pre-Demo original interior overlay |
| `C` | Toggle cutaway dollhouse view |
| `1` – `4` | Teleport to Street, 1F, 2F, or Rooftop Terrace |
| `H` | Collapse / expand controls panel |

## Project Structure
- `index.html`, `style.css`, `js/` — Three.js GTA-style web game
- `vendor/` — Vendored Three.js r170 ES modules (`three.module.min.js`, `GLTFLoader.js`, `BufferGeometryUtils.js`)
- `assets/19_carrer_st_francesc.glb` — Exported 3D house model
- `build_san_mateu_house.py`, `export_glb.py`, `19_carrer_st_francesc.blend` — Blender 5.3 parametric source
