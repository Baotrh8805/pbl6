import sys
from pathlib import Path
import win32com.client
sys.stdout.reconfigure(encoding='utf-8')
w = win32com.client.DispatchEx('Word.Application')
w.Visible = False
w.DisplayAlerts = 0
try:
    d = w.Documents.Open(str(Path(sys.argv[1]).resolve()), ReadOnly=len(sys.argv)<4, AddToRecentFiles=False)
    if len(sys.argv)>3:
        d.Fields.Update()
        for toc in d.TablesOfContents: toc.Update()
        for tof in d.TablesOfFigures: tof.Update()
        d.Repaginate()
        d.Save()
    print('Pages', d.ComputeStatistics(2), flush=True)
    d.ExportAsFixedFormat(str(Path(sys.argv[2]).resolve()), 17)
    d.Close(False)
finally:
    w.Quit()
