from pathlib import Path
import win32com.client
R=Path(__file__).parent.resolve()
w=win32com.client.DispatchEx('Word.Application');w.Visible=False;w.DisplayAlerts=0
try:
 d=w.Documents.Open(str(R/'SRS_hoan_thien.docx'),AddToRecentFiles=False)
 d.Repaginate()
 for t in d.TablesOfContents:t.UpdatePageNumbers()
 for t in d.TablesOfFigures:t.UpdatePageNumbers()
 d.Repaginate();d.Save()
 print('Pages',d.ComputeStatistics(2),flush=True)
 d.ExportAsFixedFormat(str(R/'final_front_qa.pdf'),17,Range=3,From=1,To=30)
 d.Close(False)
finally:w.Quit()
