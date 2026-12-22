# Waggle dance lab

In this lab, students decode the waggle dances of honey bees from video of an observation hive. The class then sees on a map
where its bees were foraging.

| Part | Who uses it | What it does |
|---|---|---|
| **Waggle Student** (web app) | Students | Plays the video one frame at a time, measures the dances, and makes a table of results |
| **Class sheet** (Google Sheet) | Everyone | Collects the results of the whole class |
| **Waggle Teacher** (web app) | Teacher | Reads the class sheet, by link or as an Excel file, and draws the dances on a map |

Students copy their results into the class sheet by hand, and look up the position of the sun themselves. This is on purpose:
these steps are part of what they learn.

**You need:** videos of an observation hive, a Google account, and a computer with a mouse or trackpad for each group. Students
do not need an account, and nobody has to install anything.

This page covers setup only. For everything else, open the **Help** menu in each app.

## Setup

### 1. Put the apps online

The apps are ordinary web pages, and they contain nothing about any particular class. One copy can serve many classes. If
someone has already put them online, use those addresses and go to step 2. There is a copy at
[lukehearon.com/waggle](https://www.lukehearon.com/waggle/).

This step takes some experience with the command line, and [Node.js](https://nodejs.org) 22.18 or later.

    npm install
    npm run build

This makes two folders, `waggle-student/dist` and `waggle-teacher/dist`. Upload each one to any static web host, such as GitHub
Pages, Netlify or the web space of your school. Use an `https` address. There is no server or database to set up.

Things you may want to change before you build:

- `waggle-student/public/config.json`: `azimuthUrl` (link to the calculator).
- `waggle-teacher/public/config.json`: calibration, how often the sheet is read, and the size of the map.
- `waggle-teacher/public/class-sheet-template.xlsx`: the template. `python3 scripts/make_template.py` makes it (needs `openpyxl`).
- `waggle-teacher/public/demo/example.json`: the example data. Delete the file to leave the example out.

### 2. Set up a class

Open Waggle Teacher. The pages under **Before class** in its **Help** menu give the details of each step.

1. **Make the class sheet.** Import the [template](waggle-teacher/public/class-sheet-template.xlsx) into a new Google Sheet, enter
   your hive, and share the sheet with *Anyone with the link* as *Editor*.
2. **Connect it.** Paste the link of the sheet into Waggle Teacher, and bookmark the page.
3. **Prepare the videos**, and write down the date, time and time zone of each recording.
4. **Try the lab once yourself**, from the video to the map.
5. **Give students** the address of Waggle Student, the link to the class sheet, and the videos.

## For developers

`npm run dev:student`, `npm run dev:teacher`, `npm test`. The design is described in `CLAUDE.md`.
