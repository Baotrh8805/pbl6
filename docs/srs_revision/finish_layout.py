from pathlib import Path
from docx import Document
from docx.oxml.ns import qn
R=Path(__file__).parent
p=R/'SRS_hoan_thien.docx';d=Document(p)
n=0
for para in list(d.paragraphs):
    if para.text.strip() or not para._p.xpath('.//w:fldChar[@w:fldCharType="end"]'):continue
    prev=para._p.getprevious()
    if prev is None or prev.tag!=qn('w:p'):continue
    for child in list(para._p):
        if child.tag!=qn('w:pPr'):prev.append(child)
    para._p.getparent().remove(para._p);n+=1
d.save(p);print('Merged empty field end paragraphs',n)
