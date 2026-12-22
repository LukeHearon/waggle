"""Makes the class sheet template, waggle-teacher/public/class-sheet-template.xlsx. Teachers import it into Google Sheets."""
import re
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

src = open('shared/columns.ts').read()
columns = lambda name: re.findall(r"'([^']+)'", re.search(name + r' = \[(.*?)\]', src, re.S)[1])
videos, marks = columns('VIDEO_COLUMNS'), columns('MARK_COLUMNS')
HIVE = 'Ohio Stadium (example)'
bold, gray, yellow = Font(bold=True), PatternFill('solid', fgColor='D9D9D9'), PatternFill('solid', fgColor='FFF2CC')

wb = Workbook()
vs = wb.active; vs.title = 'Videos'
vs.append(videos)
vs.append(['example.mp4', 'Example', '', HIVE, 2016, 106.7])

ms = wb.create_sheet('Marks')
ms.append(marks + ['exclude'])
for run, x, y, t, X, Y, T in [(1, 300, 200, 1.0, 317, 300, 3.5), (2, 310, 190, 6.2, 322, 292, 9.4)]:
    ms.append(['example.mp4', 1, run, x, y, t, 0, 'example'])
    ms.append(['example.mp4', 1, run, X, Y, T, 0, 'example'])
for r in range(1, 2001):
    for c in range(1, len(marks) + 1): ms.cell(r, c).fill = gray
    ms.cell(r, len(marks) + 1).fill = yellow

hs = wb.create_sheet('Hives')
hs.append(['hive', 'lat', 'lon', 'notes'])
hs.append([HIVE, 40.0017, -83.0197, 'Example row. Replace it with your own hive. Use one row for each hive.'])

for ws, widths in ((vs, (34, 24, 14, 26, 10, 10)), (ms, (34,) + (10,) * 7), (hs, (30, 13, 13, 70))):
    ws.freeze_panes = 'A2'
    for i, w in enumerate(widths):
        ws.cell(1, i + 1).font = bold
        ws.column_dimensions[get_column_letter(i + 1)].width = w

def rule(col, **k):
    v = DataValidation(allow_blank=True, showErrorMessage=True, **k); vs.add_data_validation(v)
    c = get_column_letter(videos.index(col) + 1); v.add(f'{c}2:{c}1000')
rule('hive', type='list', formula1='Hives!$A$2:$A$50', error='Choose a hive from the Hives tab.')
rule('year', type='whole', operator='between', formula1='1950', formula2='2100', error='The year of the recording, such as 2026.')
rule('azimuth', type='decimal', operator='between', formula1='0', formula2='360', error='The azimuth is a number from 0 to 360.')
wb.save('waggle-teacher/public/class-sheet-template.xlsx')
