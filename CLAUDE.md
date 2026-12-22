# waggle

Two web apps for a beekeeping class lab. Students decode honey bee waggle dances from observation hive video, and the
class sees where its bees were foraging. They replace ImageJ/MTrackJ, an R/JAGS script and QGIS. The old lab is in
`local/old/` (reference only; the spreadsheet contains student names, so never publish it).

- **waggle-student** is basically ImageJ with MTrackJ. Students step through a video, click the bee's thorax at the first and
  last waggle of each run, and get a results table (**Export Data**: copy, or download as CSV). It does not submit anything and has no map.
- **Class sheet** (Google): students copy their rows from the results table, paste them into the gray columns, and describe the
  video and give the sun's azimuth by hand. The sheet holds only raw data (clicks) and no formulas.
- **waggle-teacher** reads the sheet through its link every 30 s and draws all dances as a probability surface on OpenStreetMap.

## Principles
- **Nothing about a particular class in the apps.** The student app has no link to the class sheet; teachers share it themselves. The
  teacher app asks for the sheet's link and keeps it in the page address (`?sheet=`). It can also open the sheet as an
  Excel file, which is read once. Hives and sections come from the sheet.
- **Clunky on purpose.** Copy and paste, looking up the azimuth, and judging the first and last waggle are part of the lab.
  Do not automate them, and do not compute, prefill or hint at the azimuth.
- Video never leaves the student's computer. No installs, no accounts, no server: both apps are static sites.
- The teacher app only reads the sheet, never shows student names, and says which rows it cannot use and why.
- **Every frame counts.** Stepping must never skip a frame. `waggle-student/src/frames.ts` reads frame times from the MP4/MOV
  index; do not guess the rate from playback (Firefox drops frames), and do not trust `mediaTime` after a seek in Firefox.

## Science
- Dance angle: clockwise from vertical (up on the comb), corrected for camera tilt, averaged with a *circular* mean.
- Heading = dance angle + sun azimuth (mod 360). Distance (km) = (mean duration - intercept) / slope.
- Map: von Mises heading (kappa 24.9, from `local/old/analysis.R`) x normal distance, on a 25 m grid; dances combine as
  1 - prod(1 - p), as in Schürch et al. 2013. Hives closer than two map extents share one grid (`waggle-teacher/src/hives.ts`). Constants are in `waggle-teacher/public/config.json`.
- `durationSdSec` (0.25) is a provisional guess. Replace it if `ESM_5.csv` and `ESM_3.jag` turn up.
- The teacher app works out durations, angles and headings from the raw clicks (`readRows` in `sheet.ts`). Do not store anything that can be calculated.

## Layout
- `shared/`: maths, theme, help panel, and `columns.ts`, the sheet columns that both apps and the template must agree on.
- Controls carry `data-help="<name>"`; the help guide (`guide.ts` in each app) and walkthrough outline them by that name.
- Class sheet tabs: `Marks` (pasted, one row for each click), `Videos` (one row for each file: student name, section, hive, year, azimuth)
  and `Hives`. `file` links marks to a video. The app reads a Google Sheet through its Excel export, which holds all tabs. Each class makes its own Google Sheet from
  `waggle-teacher/public/class-sheet-template.xlsx`, which ships inside the teacher app so that no link can break. Change the template only
  through `scripts/make_template.py`, which takes the columns from `shared/columns.ts`.
- `waggle-teacher/public/demo/example.json`: anonymous dances from `local/old/data.xlsx`, made by `scripts/extract_past.py`.
- `README.md` is only the overview and setup. How to run the lab, check data and fix problems is in the Help menu of each app
  (`guide.ts`). Keep each instruction in one place, and keep both in step with the apps and the template.

## Interface
Dark slate workspace after SeeNote (`~/Documents/bioacoustics/SeeNote`): panels, icon buttons, transport bar, timeline.
Sky blue = current frame or live; rose = play and selection. In the student app each dancer has her own color (`dancerColor`),
never sky blue. Each video keeps its own marks in the browser; the practice video always starts empty. Say "dancer" for one bee and "run" for one waggle run; the code and saved sessions still call a dancer `Dance`. The walkthrough checks the first run of the practice video against known frames and positions (`FIRST`, `LAST` in
`practice.ts`); measure them again if that video changes. No instructional text over the video, except when the end of a run is not after its start and while the camera tilt is set: other instructions belong in the walkthrough and the Help menu. No decoration without a purpose (the confetti after the first run is wanted), no emoji, no marketing copy,
and no text about how the app is built.
