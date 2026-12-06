from pathlib import Path
import json,re
import pypdfium2 as pdfium
from qa_tools import sheets
R=Path(__file__).parent
pdf=pdfium.PdfDocument(str(R/'final_qa_v2.pdf'))
out=R/'qa_final_pages';out.mkdir(exist_ok=True)
pages=[]
for i in range(len(pdf)):
    p=pdf[i];t=p.get_textpage().get_text_range();pages.append({'page':i+1,'text':t})
    p.render(scale=1.4).to_pil().save(out/f'page-{i+1:03}.png')
(R/'qa_final_text.json').write_text(json.dumps(pages,ensure_ascii=False,indent=2),encoding='utf8')
sheets(sorted(out.glob('page-*.png')),R/'qa_final_sheets',4,300,440)
summary={'pages':len(pdf),'chapter_headings':[], 'blank_pages':[], 'field_errors':[]}
for p in pages:
    t=p['text']
    for h in re.findall(r'CHƯƠNG\s+\d+[^\r\n]*',t):
        if '...' not in h:summary['chapter_headings'].append({'page':p['page'],'heading':h})
    if len(t.strip())<20:summary['blank_pages'].append(p['page'])
    if re.search(r'Error!|Reference source not found|Bookmark not defined',t,re.I):summary['field_errors'].append(p['page'])
(R/'final_qa_summary.json').write_text(json.dumps(summary,ensure_ascii=False,indent=2),encoding='utf8')
print(json.dumps(summary,ensure_ascii=False))
