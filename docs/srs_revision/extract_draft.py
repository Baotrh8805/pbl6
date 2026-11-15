from pathlib import Path
from zipfile import ZipFile
from lxml import etree
R=Path(__file__).parent
with ZipFile(R/'SRS_hoan_thien.docx') as z:
 r=etree.fromstring(z.read('word/document.xml'))
 ns={'w':'http://schemas.openxmlformats.org/wordprocessingml/2006/main'}
 lines=[''.join(p.xpath('.//w:t/text()',namespaces=ns)) for p in r.xpath('//w:p',namespaces=ns)]
 (R/'draft_text.txt').write_text('\n'.join(lines),encoding='utf8')
 print('paragraphs',len(lines),'new screenshot captions',sum('HY-MT local' in t for t in lines))
