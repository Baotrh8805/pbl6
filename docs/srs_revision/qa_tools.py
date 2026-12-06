from pathlib import Path
from PIL import Image, ImageOps, ImageDraw
import sys, json
R=Path(__file__).parent
def sheets(files,out,cols=3,tw=560,th=440):
 out.mkdir(exist_ok=True,parents=True)
 for start in range(0,len(files),12):
  batch=files[start:start+12]; canvas=Image.new('RGB',(cols*tw,((len(batch)+cols-1)//cols)*th),'#dddddd');d=ImageDraw.Draw(canvas)
  for i,f in enumerate(batch):
   im=Image.open(f).convert('RGB');im.thumbnail((tw-12,th-32));x=(i%cols)*tw;y=(i//cols)*th
   canvas.paste(im,(x+(tw-im.width)//2,y+26));d.text((x+10,y+5),f.stem,fill='black')
  canvas.save(out/f'sheet-{start//12+1:02}.png')
if __name__=='__main__' and sys.argv[1]=='assets':
 sheets(sorted((R/'screenshots').glob('*.png')),R/'qa_assets')
 sheets(sorted((R/'diagrams').glob('*.png')),R/'qa_diagrams',2,840,650)
elif __name__=='__main__' and sys.argv[1]=='pdf':
 import pypdfium2 as pdfium
 p=pdfium.PdfDocument(str(R/'final_qa.pdf'));out=R/'qa_pages';out.mkdir(exist_ok=True)
 texts=[]
 for i in range(len(p)):
  pg=p[i];txt=pg.get_textpage().get_text_range();texts.append({'page':i+1,'text':txt})
  pg.render(scale=1.4).to_pil().save(out/f'page-{i+1:03}.png')
 (R/'qa_text.json').write_text(json.dumps(texts,ensure_ascii=False,indent=2),encoding='utf8')
 sheets(sorted(out.glob('page-*.png')),R/'qa_sheets',4,300,440)
 print('Pages',len(p))
