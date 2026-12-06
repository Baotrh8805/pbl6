from pathlib import Path
from copy import deepcopy
import re, json, hashlib
from docx import Document
from docx.shared import Cm, Pt, RGBColor
from docx.enum.text import WD_ALIGN_PARAGRAPH
from docx.oxml import OxmlElement
from docx.oxml.ns import qn
from PIL import Image

ROOT=Path(__file__).parent
SOURCE=Path(r'D:\University\PBL6\SRS.docx')
BACKUP=Path(r'D:\University\PBL6\SRS_truoc_cap_nhat_2026-11-10.docx')
if BACKUP.exists():SOURCE=BACKUP
OUT=ROOT/'SRS_hoan_thien.docx'
doc=Document(SOURCE); ps=list(doc.paragraphs); ts=list(doc.tables)
def replace_p(i,text): ps[i].text=text
def setcell(c,text):
    c.text=str(text)
    for p in c.paragraphs:
        p.paragraph_format.space_after=Pt(4)
        for r in p.runs:r.font.name='Times New Roman';r.font.size=Pt(11)
def para(text,style=None):
    p=doc.add_paragraph(text,style=style)
    if not style:
        p.paragraph_format.space_after=Pt(6);p.paragraph_format.line_spacing=1.15
        for r in p.runs:r.font.name='Times New Roman';r.font.size=Pt(12)
    return p
def heading(text,level=2): return para(text,'Heading '+str(level))
def table(headers,rows,widths=None):
    t=doc.add_table(rows=1,cols=len(headers));t.autofit=False
    if widths:
        for c,w in zip(t.columns,widths):c.width=Cm(w)
    for c,v in zip(t.rows[0].cells,headers):setcell(c,v)
    for row in rows:
        for c,v in zip(t.add_row().cells,row):setcell(c,v)
    pr=t._tbl.tblPr
    bd=OxmlElement('w:tblBorders')
    for side in ['top','left','bottom','right','insideH','insideV']:
        e=OxmlElement('w:'+side);e.set(qn('w:val'),'single');e.set(qn('w:sz'),'4');e.set(qn('w:color'),'D9D9D9');bd.append(e)
    pr.append(bd)
    for i,row in enumerate(t.rows):
        if i==0:
            rep=OxmlElement('w:tblHeader');row._tr.get_or_add_trPr().append(rep)
        for j,c in enumerate(row.cells):
            if widths:c.width=Cm(widths[j])
            cp=c._tc.get_or_add_tcPr(); sh=OxmlElement('w:shd');sh.set(qn('w:fill'),'DCEAF0' if i==0 else ('F5F8FA' if i%2==0 else 'FFFFFF'));cp.append(sh)
            mar=OxmlElement('w:tcMar')
            for s in ['top','bottom','left','right']:
                m=OxmlElement('w:'+s);m.set(qn('w:w'),'85');m.set(qn('w:type'),'dxa');mar.append(m)
            cp.append(mar)
            if i==0:
                for p in c.paragraphs:
                    for r in p.runs:r.bold=True
    para('')
    return t
def replace_table(index,headers,rows,widths=None):
    t=table(headers,rows,widths);ts[index]._tbl.addprevious(t._tbl);ts[index]._tbl.getparent().remove(ts[index]._tbl)
def figure(name,caption,maxh=18):
    path=ROOT/'diagrams'/f'{name}.png'
    im=Image.open(path);w,h=im.size;cw=min(15.6,maxh*w/h)
    p=para('');p.alignment=WD_ALIGN_PARAGRAPH.CENTER;p.paragraph_format.keep_with_next=True
    p.add_run().add_picture(str(path),width=Cm(cw));c=para(caption,'Caption');c.alignment=WD_ALIGN_PARAGRAPH.CENTER
    return p
def replace_image_before(index,name):
    p=ps[index]._p.getprevious()
    while p is not None and not p.xpath('.//w:drawing'):p=p.getprevious()
    if p is None:return
    for child in list(p):
        if child.tag!=qn('w:pPr'):p.remove(child)
    from docx.text.paragraph import Paragraph
    pp=Paragraph(p,doc._body);path=ROOT/'diagrams'/f'{name}.png';im=Image.open(path);w,h=im.size
    pp.add_run().add_picture(str(path),width=Cm(min(15.6,18*w/h)))
def insert_block_before(anchor,fn):
    before=set(doc.element.body);fn()
    new=[e for e in doc.element.body if e not in before and e.tag!=qn('w:sectPr')]
    for e in new:anchor.addprevious(e)
def source(s):
    p=para('Đối chiếu mã nguồn: '+s)
    for r in p.runs:r.italic=True;r.font.size=Pt(10)

# Những đoạn cũ không còn khớp nhánh đang chạy được thay bằng mô tả hiện hành.
revisions={
13:'Đà Nẵng, tháng 11 năm 2026',
417:'Đề tài Nền tảng tự động sinh Flashcard và Quiz từ tài liệu tiếng Nhật xây dựng hệ thống NihonGen nhằm hỗ trợ người học chuyển tài liệu thành học liệu có thể chỉnh sửa, ôn tập theo lịch và tự kiểm tra. Hệ thống kết hợp xử lý tài liệu, dữ liệu ngôn ngữ, thuật toán học tập và quản lý lớp học. Kết quả sinh tự động là đầu vào hỗ trợ học tập, cần được người học hoặc giáo viên rà soát trước khi sử dụng.',
418:'Báo cáo đặc tả các nhóm chức năng tài khoản, bóc tách tài liệu, bộ thẻ và thư mục, luyện tập, lộ trình học, từ điển cộng đồng, sơ đồ chữ Hán, lớp học và quản trị. Phần đặc tả giữ hệ mã UC001 đến UC060 của báo cáo trước và bổ sung UC061 đến UC068 cho lớp học. UC054 mô tả sơ đồ chữ Hán đang hiển thị tại /graph; UC055 ghi nhận API GraphRAG còn tồn tại, không coi đó là một tab người học đang được cung cấp. Dịch câu Nhật Việt sử dụng mô hình HY-MT local và không dùng chuỗi dự phòng Gemini hay M2M100 của phiên bản trước.',
419:'Kiến trúc gồm frontend React và TypeScript, backend Spring Boot và dịch vụ FastAPI. PostgreSQL là nơi lưu nghiệp vụ; các migration V1 đến V42 khai báo 50 bảng, chưa tính flyway_schema_history. Neo4j là kho phụ phục vụ nhóm API đồ thị, còn sơ đồ chữ Hán trên giao diện sử dụng dữ liệu từ điển local. Báo cáo gồm khảo sát bài toán, đặc tả yêu cầu, thiết kế chương trình và kết quả minh họa khi chạy dự án. Cấu hình, thuật toán và các giới hạn được trình bày theo mã nguồn hiện hành.',
422:'Tiếng Nhật sử dụng đồng thời chữ Hán, hiragana và katakana. Người học cần liên kết cách viết, cách đọc, nghĩa và ngữ cảnh sử dụng thay vì chỉ ghi nhớ một cặp từ và bản dịch. Khi dùng tài liệu riêng, các thao tác chép từ, tra cứu, biên soạn thẻ, chia lịch học và kiểm tra kết quả thường nằm ở nhiều công cụ khác nhau. Đề tài tập trung kết nối các thao tác đó trong một hệ thống.',
423:'Nhóm thực hiện NihonGen với luồng tài liệu → nhận dạng và phân tích → rà soát kết quả → tạo bộ thẻ → ôn tập và kiểm tra. Âm Hán-Việt, furigana, cấp JLPT và sơ đồ chữ Hán cung cấp thêm ngữ cảnh học. Giáo viên có thể tạo lớp, gán học liệu theo buổi, duyệt thành viên, tạo bài kiểm tra và theo dõi bài nộp. Người học chủ động chỉnh sửa kết quả bóc tách và báo lỗi nội dung khi phát hiện sai sót.',
424:'Backend giữ quyền quyết định về phân quyền, lịch ôn và chấm bài. FastAPI phụ trách xử lý ngôn ngữ và mô hình; React đảm nhiệm tương tác, canvas, âm thanh và bộ phân tích giáo trình lớp học. Dịch câu HY-MT local khác với dịch nghĩa hoặc ví dụ còn dùng Gemini ở các nghiệp vụ khác. ViHSD và HLR có runtime numpy; thành phần đánh dấu từ ViHOS dùng PhoBERT khi có đủ thư viện và trọng số.',
425:'Báo cáo gồm bốn chương. Chương 1 xác định bài toán và phạm vi nghiệp vụ. Chương 2 đặc tả tác nhân, use case và dữ liệu đầu vào. Chương 3 trình bày trình tự xử lý, cơ sở dữ liệu, các lớp và kiến trúc. Chương 4 mô tả môi trường chạy, dữ liệu minh họa, ảnh chụp kết quả, kiểm thử và giới hạn quan sát được.',
483:'Sơ đồ chữ Hán tại /graph có ba chế độ Phân tích từ, Cấu tạo và Từ ghép. Dữ liệu được dựng từ kanji_parts.csv, Unihan, JLPT, JMdict và nghĩa tiếng Việt; không yêu cầu Neo4j. Người học có thể tìm chữ hoặc từ, chọn node, đổi tâm, mở thêm tầng và thêm từ vào bộ thẻ.',
484:'Mã nguồn vẫn duy trì API Neo4j và GraphRAG cùng chức năng quản trị dựng hoặc đồng bộ đồ thị. Các API này tách biệt với trang /graph hiện hành; giao diện người học không còn các tab Hỏi đáp, Đường nối và Gợi ý của thiết kế cũ. Khi Neo4j không khả dụng, nhóm API này có thể trả GRAPH_UNAVAILABLE nhưng sơ đồ chữ Hán local không phụ thuộc vào Neo4j.',
491:'Tab Câu và Dịch tại trang Từ điển kết hợp tìm câu ví dụ và dịch câu. Đầu vào tối đa 1.000 ký tự, hỗ trợ tự nhận hướng hoặc chọn Nhật sang Việt và Việt sang Nhật. Mỗi lần bấm Dịch chạy mô hình HY-MT local; không đọc bộ nhớ dịch chung, không trừ quota Gemini và không chuyển sang M2M100. Câu Nhật được phân tích theo cụm để hiển thị cách đọc, furigana, JLPT và thông tin từ điển. Khi mô hình bận, thiếu hoặc quá hạn, giao diện hiển thị trạng thái phù hợp; không bảo đảm luôn có bản dịch.',
504:'Danh mục chức năng và phạm vi hiện thực theo mã nguồn',
512:'Khảo sát bài toán được tổ chức theo nhu cầu xử lý tài liệu, tổ chức học liệu, ghi nhớ và học theo lớp. Các nhu cầu dưới đây là cơ sở phân tích nghiệp vụ và thiết kế chức năng; không thay thế một khảo sát định lượng có bộ câu trả lời gốc.',
515:'Việc chép từ và tra cứu thủ công tạo thêm thao tác trước khi người học có thể bắt đầu ôn tập.',
525:'Quy trình thủ công gồm thu thập tài liệu, chép từ, tra cách đọc và nghĩa, tạo thẻ, chia lịch và tự soạn câu hỏi. NihonGen tích hợp các bước này nhưng vẫn giữ khâu rà soát vì OCR và dịch máy có thể sai. Thời gian xử lý phụ thuộc định dạng, dung lượng, tài nguyên máy và dịch vụ được cấu hình; không đặt một thời gian hoàn thành cố định cho mọi tài liệu.',
530:'d) Tiêu chí đánh giá nhu cầu và khả năng đáp ứng',
531:'Các tiêu chí dưới đây được dùng để đối chiếu bài toán với chức năng của hệ thống. Việc đánh giá mức độ hài lòng, tỷ lệ sử dụng và hiệu quả học tập cần một nghiên cứu người dùng riêng với dữ liệu gốc, phương pháp và thời điểm khảo sát rõ ràng.',
532:'Tiêu chí đối chiếu nhu cầu và chức năng',
534:'Kết quả phân tích nghiệp vụ ưu tiên khả năng tạo và sửa học liệu, ôn tập, kiểm tra kết quả và quản lý buổi học. Chương 4 kiểm chứng các thao tác bằng một bộ dữ liệu minh họa có giới hạn; các kết quả đó không được suy rộng thành tỷ lệ hài lòng hoặc hiệu quả học tập của một quần thể người dùng.',
561:'Nghiệp vụ nhóm API đồ thị Neo4j và GraphRAG',
942:'Đặc tả use case UC054 Sơ đồ chữ Hán',943:'Đặc tả use case UC054 Sơ đồ chữ Hán',
945:'Dữ liệu đầu vào của sơ đồ chữ Hán gồm câu tìm, chế độ hiển thị và chữ đang chọn trong từ.',946:'Dữ liệu đầu vào chức năng Sơ đồ chữ Hán',
948:'Đặc tả use case UC055 API hỏi đáp GraphRAG',949:'Đặc tả use case UC055 API hỏi đáp GraphRAG',
951:'API GraphRAG vẫn tồn tại ở backend và ai-service nhưng không có tab tương ứng trên trang /graph hiện hành.',
952:'Dữ liệu đầu vào API GraphRAG',
1102:'Biểu đồ trình tự dịch câu bằng HY-MT local',
1103:'SentenceTranslateTab chỉ phát yêu cầu dịch khi người học bấm Dịch hoặc Ctrl Enter. Tìm câu ví dụ là thao tác riêng có debounce. DictionaryService.translateText kiểm đầu vào, nhận hướng dịch và gọi DictionaryAiClient; mỗi lần gọi đều suy luận lại. Đường xử lý này không đọc hoặc ghi dict_text_translations và không dùng dictionary_translate_hourly_limit để quyết định có dịch hay không. Phản hồi đặt cached=false, aiLeft=0, aiLimit=0 để tương thích cấu trúc cũ.',
1104:'FastAPI phân tích phía tiếng Nhật bằng Sudachi và từ điển. Với Nhật sang Việt, phân tích câu nguồn; với Việt sang Nhật, phân tích bản dịch nếu có. local_translation chọn runtime theo cấu hình và điều kiện máy: CUDA dùng PyTorch; CPU có thể dùng llama.cpp với GGUF hợp lệ hoặc PyTorch. Ngân sách router là 150 giây. Mô hình sinh bản dịch đầy đủ; lỗi quá dài, bận, quá giờ hoặc đầu ra không hợp lệ được trả thành trạng thái, không ghép nghĩa từ điển thành bản dịch giả.',
1105:'Backend ánh xạ kết quả thành OK, BUSY, TOO_LONG, UNAVAILABLE hoặc AI_DOWN và áp nghĩa Việt từ điển lên các token. engine hiện tại là local. Một request HTTP thành công không đồng nghĩa luôn có translation; giao diện phải kiểm state và trường bản dịch. Cơ chế này khác hoàn toàn với dịch nghĩa mục từ bằng Gemini ở chức năng tra cứu.',
1108:'PostgreSQL lưu dữ liệu nghiệp vụ. Mã nguồn hiện có 42 migration tăng dần V1 đến V42 và migration lặp lại nạp bộ thẻ mẫu; tổng cộng 50 tên bảng nghiệp vụ được khai báo bởi các lệnh CREATE TABLE, không tính flyway_schema_history. V39 bổ sung bảng bộ nhớ dịch của phiên bản trước, V40 bổ sung lớp học, V41 bổ sung bảng tin, V42 bổ sung bài kiểm tra lớp học. Bảng dict_text_translations vẫn tồn tại nhưng không được đường dịch câu HY-MT hiện hành sử dụng để cache bản dịch.',
1438:'Neo4j là kho phụ mà ai-service truy cập qua Bolt. PostgreSQL vẫn là nguồn dữ liệu nghiệp vụ. API đồ thị cung cấp dựng lớp tham chiếu, đồng bộ lớp người học, truy vấn quan hệ và GraphRAG. Trang /graph hiện hành đã chuyển sang sơ đồ chữ Hán lấy từ dữ liệu local nên không sử dụng API GraphRAG để hiển thị. Khi Neo4j tắt, các endpoint phụ thuộc Neo4j không hoạt động; chức năng sơ đồ chữ Hán vẫn có thể chạy nếu dữ liệu ngôn ngữ sẵn sàng.',
1447:'Kiến trúc dịch câu Nhật Việt bằng mô hình local',1449:'Kiến trúc dịch câu HY-MT local và phân tích ngôn ngữ',
1450:'Dịch câu sử dụng trọng số HY-MT đã được chuẩn bị trong models/translation. MODEL_NAME trả về là local:hy-mt1.5-1.8b-ja-vi. Runtime llama.cpp sử dụng GGUF chuyển từ trọng số local; runtime PyTorch sử dụng safetensors. Cấu hình auto ưu tiên CUDA khi phù hợp, còn CPU chọn llama.cpp nếu công cụ và dữ liệu hợp lệ. Không tự thay trọng số đã huấn luyện bằng một mô hình tải khác và không có fallback sang Gemini hoặc M2M100 trong request dịch câu.',
1452:'Các thành phần phối hợp trong dịch câu local',
1453:'Worker native được tái sử dụng giữa các request; nhận lượt suy luận có thời gian chờ hữu hạn, mặc định 2 giây. Native CPU hỗ trợ lô câu theo cấu hình, mặc định 2; không trả đoạn dịch bị cắt như kết quả hoàn chỉnh. TRANSLATION_PRELOAD điều khiển nạp trước; startup chờ preload hoàn tất nếu bật. Trình duyệt chống gửi request trùng do vòng setup và cleanup của React StrictMode bằng scheduleTranslationRequest. Những lựa chọn này giảm công việc lặp nhưng không tạo ra một cam kết độ trễ chung cho mọi máy.',
1454:'Cấu hình và hợp đồng runtime dịch local',1456:'Các trạng thái phản hồi dịch câu',
1458:'Kiểm thử liên quan nằm trong test_local_translation.py, test_local_translation_cpp.py, test_translate_text.py, test_dictionary.py, DictionaryIT.java và selfcheck/translationRequests.ts. Cần phân biệt unit test có giả lập với phép chạy trọng số thật. Kết quả minh họa và kiểm tra đã thực hiện trong lần lập báo cáo được ghi riêng tại Chương 4; không dùng kết quả benchmark M2M100 của phiên bản cũ để mô tả HY-MT.',
1462:'Môi trường phát triển khởi động frontend, backend và ai-service riêng. Môi trường minh họa dùng backend cổng 8082 với profile e2e và PostgreSQL nhúng; frontend dev cổng 5173 và bản preview cổng 5174. PostgreSQL Docker trong cấu hình dự án dùng phiên bản 16, còn PostgreSQL nhúng của phép chạy sử dụng 17.11. Neo4j là dịch vụ tùy chọn cho API đồ thị. Các thông số DB, JWT, SMTP và khóa AI được lấy từ cấu hình môi trường; không đưa bí mật vào tài liệu. Chương 4 ghi rõ lệnh kiểm chứng và kết quả, không coi số lượng test hoặc tỷ lệ coverage ở một lần chạy cũ là số liệu hiện tại.'
}
for i,text in revisions.items():replace_p(i,text)
# Sửa các phát biểu tổng quát cũ, giữ phần còn đúng.
for p in doc.paragraphs:
    if not p.text.strip() and p._p.xpath('.//w:fldChar[@w:fldCharType="end"]'):
        p.paragraph_format.space_before=Pt(0);p.paragraph_format.space_after=Pt(0)
        p.paragraph_format.line_spacing=Pt(1)
        for r in p.runs:r.font.size=Pt(1)
    t=p.text
    if 'Tổng cộng 47 use case' in t: p.text='Danh mục chức năng bao quát tài khoản, xử lý tài liệu, học liệu, luyện tập, lộ trình, cộng đồng và quản trị. Bản hiện hành bổ sung lớp học gồm giáo viên và học viên trong phạm vi vai trò USER. Chức năng có mã nguồn được phân biệt với chức năng đã được kiểm chứng khi chạy; bảng không thay thế kết quả kiểm thử ở Chương 4.'
    elif '120/120' in t:p.text='Các công cụ từ điển gồm nhận dạng chữ viết tay từ nét người dùng vẽ, tìm câu ví dụ, tra nhanh theo cụm và sổ tay. Nhận dạng chữ viết tay dùng nét mẫu KanjiVG cùng so khớp hình học; chất lượng phụ thuộc cách vẽ và dữ liệu có sẵn. Sổ tay và lịch sử được lưu ở backend để sử dụng qua các phiên đăng nhập.'
    elif '52 sinh viên' in t:p.text='Nghiên cứu người dùng định lượng cần thu thập và lưu bộ câu trả lời gốc trước khi công bố tỷ lệ; phần này chỉ sử dụng phân tích nghiệp vụ.'
    elif 'Neo4j tắt chỉ làm' in t:p.text=t.replace('Neo4j tắt chỉ làm trang Đồ thị trả 503','Neo4j tắt làm nhóm API đồ thị phụ thuộc nó trả trạng thái không khả dụng')

replace_table(3,['Công đoạn','Cách làm thủ công','Khả năng hỗ trợ của NihonGen'],[
['Thu thập học liệu','Chép nội dung từ tài liệu vào công cụ ghi chú','Tiếp nhận ảnh, PDF, DOCX, TXT, MD hoặc văn bản dán'],
['Tra cứu','Tra từng từ rồi ghép cách đọc và nghĩa','Sudachi, furigana, Hán-Việt, JLPT và từ điển'],
['Rà soát','So sánh lại với tài liệu ban đầu','Sửa OCR, sửa từng mục, bỏ chọn, kiểm tra mâu thuẫn'],
['Ôn tập','Tự chọn ngày và nội dung cần học','Lịch SRS do server tính, phiên học và thống kê'],
['Học theo lớp','Chia sẻ file và tổng hợp bài nộp thủ công','Buổi học, thành viên, bộ thẻ, quiz, tiến độ và bảng tin']],[2.6,5.0,8.0])
replace_table(4,['Nhu cầu','Cơ chế đáp ứng','Điều kiện đánh giá'],[
['Tạo học liệu từ tài liệu riêng','Pipeline bóc tách và khâu duyệt','Đối chiếu từ được trích với văn bản đầu vào'],
['Ghi nhớ cách viết và cách đọc','Flashcard, Kanji, âm Hán-Việt','Xem lịch ôn và kết quả sau thao tác'],
['Tra cứu gắn với việc học','Từ điển và thêm từ vào bộ thẻ','Kiểm bản ghi bộ thẻ sau khi thêm'],
['Tổ chức học theo lớp','Giáo viên, học viên, buổi học và quiz','Kiểm quyền, trạng thái và dữ liệu bài nộp'],
['Đánh giá chất lượng sản phẩm','Kịch bản và ảnh thật ở Chương 4','Không suy rộng mẫu minh họa thành khảo sát người dùng']],[3.7,5.5,6.4])
replace_table(18,['Tác vụ','Đầu vào','Xử lý hiện hành','Đầu ra'],[
['Dịch câu','text tối đa 1.000 ký tự; direction','Kiểm dữ liệu; gọi HY-MT local mỗi lần; không cache, không quota Gemini','translation hoặc trạng thái không có bản dịch; engine=local'],
['Phân tích câu','Câu Nhật nguồn hoặc câu Nhật đã dịch','Sudachi, cách đọc, furigana, JLPT, liên kết từ điển; backend áp nghĩa Việt','tokens, reading, romaji khi có dữ liệu'],
['Chọn runtime','TRANSLATION_BACKEND và thiết bị','auto: ưu tiên CUDA, CPU dùng llama.cpp hợp lệ hoặc PyTorch','Runtime đọc trọng số local'],
['Điều phối suy luận','Một request có thể gồm nhiều câu','Nhận lượt có timeout; lô native theo cấu hình; ngân sách 150 s','Kết quả đầy đủ hoặc BUSY / TOO_LONG / UNAVAILABLE / AI_DOWN'],
['Tương thích schema','Các trường từ giao diện trước','Bảng dict_text_translations và khóa quota vẫn còn trong migration','Không dùng chúng để cache hoặc tính quota đường dịch local']],[2.4,3.7,6.0,3.5])
replace_table(190,['Tham số hoặc thành phần','Giá trị và ý nghĩa hiện hành'],[
['MODEL_NAME','local:hy-mt1.5-1.8b-ja-vi'],['TRANSLATION_BACKEND','auto, torch hoặc llama_cpp'],['TRANSLATION_DEVICE','auto, cpu hoặc cuda cho PyTorch'],['TRANSLATION_BATCH_SIZE','Mặc định 2; native CPU giới hạn 1 đến 4'],['TRANSLATION_QUEUE_WAIT_S','Mặc định 2 giây chờ nhận lượt'],['TRANSLATION_PRELOAD','Mặc định bật; startup chờ nạp model nếu cấu hình không tắt'],['REQUEST_BUDGET_S','150 giây tại router; đây là ngân sách xử lý, không phải số đo tốc độ'],['Dữ liệu','Safetensors local hoặc GGUF được chuyển từ chính trọng số local']],[5,10.6])
replace_table(191,['Trạng thái','Ý nghĩa','Cách trình bày kết quả'],[
['OK','Có translation và không có reason','Hiển thị bản dịch cùng phân tích'],['BUSY','Không nhận được lượt suy luận trong thời gian chờ','Cho biết mô hình đang bận và cho thử lại'],['TOO_LONG','Đầu vào vượt khả năng xử lý được model báo về','Yêu cầu chia nhỏ văn bản'],['UNAVAILABLE','Không kết nối được hoặc hết thời gian chờ','Không hiển thị bản dịch giả'],['AI_DOWN','Model thiếu, lỗi hoặc đầu ra không hợp lệ','Giữ phần phân tích khả dụng nếu có']],[2.6,6,7])

def uc_replace(index,code,name,actor,pre,steps,alt,post):
    replace_table(index,['Mục','Đặc tả'],[['Mã use case',code],['Tên',name],['Tác nhân',actor],['Tiền điều kiện',pre],['Luồng chính','\n'.join(f'{i+1}. {v}' for i,v in enumerate(steps))],['Luồng thay thế',alt],['Hậu điều kiện',post]],[3.1,12.5])
uc_replace(118,'UC054','Khám phá sơ đồ chữ Hán','Người học USER; backend và ai-service','Đăng nhập; dữ liệu sơ đồ và từ điển khả dụng.',[
 'Mở /graph và nhập chữ, từ hoặc âm Hán-Việt.', 'Frontend gửi q, mode và k khi cần qua kanjiDiagramService.', 'Backend gọi endpoint sơ đồ của ai-service; dịch vụ dựng node và cạnh từ dữ liệu local.', 'Giao diện hiển thị Phân tích từ, Cấu tạo hoặc Từ ghép phù hợp.', 'Người học chọn node, đổi tâm hoặc mở thêm một tầng.', 'Có thể chọn từ để thêm vào bộ thẻ thuộc quyền sở hữu.'
],'Không tìm được dữ liệu: hiển thị kết quả rỗng hoặc thông báo. Neo4j không phải tiền điều kiện. Giới hạn câu tìm 32 ký tự; thao tác mở nhiều node bị giới hạn ở frontend.','Trạng thái tìm được lưu trên URL và bộ nhớ phiên; thêm từ chỉ ghi bộ thẻ khi người học xác nhận.')
replace_table(119,['Trường','Kiểu và giới hạn','Ý nghĩa'],[['q','Chuỗi tối đa 32 ký tự','Chữ, từ, âm Hán-Việt hoặc nghĩa để tra'],['mode','word / structure / compounds','Chế độ sơ đồ; có thể để dịch vụ tự nhận'],['k','Chữ đang chọn nếu có','Chọn một chữ trong từ nhiều chữ']],[3,5,7.6])
uc_replace(120,'UC055','API hỏi đáp GraphRAG','Người gọi API có quyền; ai-service; Neo4j; Gemini tùy cấu hình','Neo4j và lớp dữ liệu đồ thị đã được chuẩn bị; API được xác thực.',[
 'Gửi câu hỏi tới nhóm API graph của backend.', 'Backend bảo vệ phạm vi người dùng và chuyển tới ai-service.', 'Dịch vụ nhận diện thực thể, truy xuất đồ thị và văn bản liên quan.', 'Ngữ cảnh được hợp nhất để tạo câu trả lời bằng Gemini hoặc mẫu khi không có khóa.', 'Phản hồi chứa câu trả lời, nguồn và dữ liệu đồ thị liên quan.'
],'Neo4j không khả dụng: trả lỗi nhóm graph. Không có tab Hỏi đáp trên giao diện /graph hiện hành; không mô tả luồng API thành một màn hình đã triển khai.','Không tạo thêm một chức năng giao diện người học; việc tồn tại API không chứng minh chất lượng mọi câu trả lời.')
uc_replace(129,'UC060','Dịch câu Nhật Việt bằng HY-MT local','Người học USER; backend; FastAPI; mô hình local','Đăng nhập; model và runtime khả dụng để có bản dịch.',[
 'Mở tab Câu và Dịch; nhập văn bản và chọn hướng hoặc tự nhận.', 'Bấm Dịch hoặc Ctrl Enter; frontend ngăn gửi trùng trong khi đang xử lý.', 'Backend kiểm văn bản rỗng, độ dài và hướng rồi gọi ai-service.', 'Dịch vụ phân tích câu Nhật, nhận lượt suy luận và gọi HY-MT local.', 'Với chiều Việt Nhật, phân tích bản dịch tiếng Nhật nếu sinh thành công.', 'Backend áp nghĩa Việt lên token và trả engine=local, cached=false.', 'Giao diện hiển thị bản dịch, cách đọc và bảng phân tích; có thể tra nhanh từng cụm.'
],'Mô hình bận → BUSY; quá khả năng đầu vào → TOO_LONG; không kết nối hoặc timeout → UNAVAILABLE; lỗi model → AI_DOWN. Không chuyển sang Gemini/M2M100 và không bảo đảm luôn có translation.','Mỗi lần dịch có suy luận mới; không ghi hoặc tái sử dụng dict_text_translations, không trừ quota dịch câu Gemini.')

# Loại số liệu hiệu năng lịch sử khỏi bảng yêu cầu; chỉ giữ hợp đồng kỹ thuật.
for r in ts[2].rows[1:]:
    key=r.cells[0].text
    if 'Hiệu năng' in key:setcell(r.cells[-1],'Tác vụ bóc tách chạy worker bất đồng bộ; giao diện theo dõi trạng thái. Cache tra cứu không đồng nghĩa cache dịch câu. Router dịch local có ngân sách 150 giây. Độ trễ cần đo trên môi trường cụ thể và nêu rõ mẫu, điều kiện cùng phiên bản. Kết quả chạy của báo cáo đặt ở Chương 4.')
    if 'Độ chính xác' in key:setcell(r.cells[-1],'Kết quả OCR, dịch, gán cấp và chấm luyện tập là hỗ trợ; người học có thể sửa và báo lỗi. Chất lượng ngôn ngữ không được suy ra từ HTTP 200 hoặc một ảnh chụp minh họa. Không đưa tỷ lệ chính xác chưa có dữ liệu đối chứng vào tiêu chí đã đạt.')
    if 'sẵn sàng' in key:setcell(r.cells[-1],'Thiếu Gemini làm giảm các tác vụ dùng Gemini; thiếu model dịch local có thể không có bản dịch. HLR lỗi dùng SM-2; model kiểm duyệt thiếu có thể giữ PENDING. API Neo4j và trang sơ đồ chữ Hán có phụ thuộc khác nhau. Các dịch vụ báo trạng thái để người vận hành nhận biết.')

# Các bảng mô tả cơ chế cũ còn ở lớp/nguồn dữ liệu được sửa theo từng dòng.
for ti,t in enumerate(ts):
    if ti in [3,4,18,118,119,120,129,190,191]:continue
    for row in t.rows:
        unique=[];seen=set()
        for c in row.cells:
            if id(c._tc) not in seen:unique.append(c);seen.add(id(c._tc))
        for c in unique:
            old=c.text;new=old
            new=new.replace('Neo4j tắt → chỉ /graph trả 503','Neo4j tắt → nhóm API graph phụ thuộc Neo4j không khả dụng; trang /graph local không bị phụ thuộc này')
            new=new.replace('39 bảng nghiệp vụ','50 bảng được khai báo trong migration').replace('V1..V38','V1..V42').replace('V1..V39','V1..V42')
            new=new.replace('âm thanh không rời trình duyệt','ứng dụng không gửi file âm thanh lên backend; dịch vụ nhận dạng của trình duyệt có thể xử lý âm thanh bên ngoài')
            if 'm2m100' in old.lower() or 'CTranslate2' in old:
                if ti==5:
                    if c==row.cells[0]:new='HY-MT local'
                    elif 'Mô hình' in old or 'CTranslate2' in old:new='Dịch câu Nhật Việt bằng HY-MT đã chuẩn bị trong models/translation; runtime PyTorch hoặc llama.cpp.'
                    elif 'MIT' in old:new='Giấy phép theo model và dữ liệu huấn luyện được sử dụng; không áp dụng nhãn MIT của M2M100 cho HY-MT.'
                    else:new='local_translation.py; local_translation_cpp.py; prepare_translation_runtime.py'
                elif ti not in [129,130]:new='Đường dịch câu hiện hành dùng HY-MT local qua local_translation.py và local_translation_cpp.py; không fallback Gemini/M2M100. Xem đặc tả UC060 và kiến trúc dịch local.'
            if new!=old and not c._tc.xpath('.//w:tbl'):setcell(c,new)

for i,name in [(588,'learner_uc'),(634,'kanji'),(650,'translation'),(1102,'translation'),(1449,'translation'),(1452,'translation'),(1437,'architecture'),(1406,'architecture'),(1083,'graph_api'),(1088,'graphrag_api')]:replace_image_before(i,name)

def add_scope():
    heading('Phạm vi lớp học và cách diễn giải kết quả hiện hành')
    para('Lớp học là phạm vi nghiệp vụ mới bổ sung cho học theo nhóm. Vai trò hệ thống vẫn là USER, ADMIN và SUPER_ADMIN; TEACHER và STUDENT là vai trò trong classroom_members. Người tạo lớp phải có isPremium=true tại thời điểm tạo; giáo viên là chủ lớp và được thêm thành viên APPROVED ngay khi lớp được lưu.')
    table(['Phân hệ','Chức năng','Phụ thuộc và giới hạn'],[
    ['Lớp học','Tạo lớp, mã tham gia, lớp công khai hoặc riêng tư, duyệt thành viên','Chủ lớp quyết định các thao tác quản lý; số APPROVED hiện gồm cả giáo viên'],
    ['Giáo trình','Xem trước bài học và thẻ trước khi tạo lớp','Parser frontend dựa tên file, TXT và mẫu Minna; không OCR PDF tùy ý'],
    ['Bài kiểm tra','Sinh đề từ bộ thẻ, chọn dải thẻ, lưu snapshot và chấm server','Quiz lớp học khác quiz cá nhân; không mặc nhiên có đủ năm loại câu'],
    ['Bảng tin','Thông báo, ghim, bình luận và xóa theo quyền','Dữ liệu thuộc lớp; không coi là hệ thống email hoặc chat thời gian thực'],
    ['Dịch câu','HY-MT local và phân tích cụm tiếng Nhật','Không cache bản dịch; không cam kết đầu ra luôn đúng'],
    ['Sơ đồ chữ Hán','Tìm từ, cấu tạo chữ, họ chỉ âm và từ ghép','Dữ liệu local; GraphRAG là nhóm API khác']],[2.8,6.4,6.4])
    para('Phân biệt ba mức kết luận: chức năng được tìm thấy trong mã nguồn; chức năng đã chạy qua một kịch bản cụ thể; và chất lượng tổng quát đã được đo bằng bộ kiểm thử hoặc nghiên cứu riêng. Báo cáo không đồng nhất ba mức này. Các số đếm trong ảnh minh họa thuộc cơ sở dữ liệu thử nghiệm của Chương 4.')
    source('frontend/src/routes/AppRoutes.tsx; features/classroom/aiCurriculumParser.ts; backend-core/.../service/ClassroomService.java; ClassroomQuizService.java; ai-service/app/api/dict_router.py.')
insert_block_before(ps[569]._p,add_scope)

NEW_UCS=[
('061','Tạo lớp học','Giáo viên là USER có Premium','Tài khoản đã đăng nhập, isPremium=true.','Tên lớp 3–100 ký tự; mô tả; JLPT; PUBLIC hoặc PRIVATE; sĩ số; các buổi học.',[
'Người dùng mở Lớp học và chọn Tạo lớp học mới.','Nhập thông tin, lựa chọn học liệu và xem trước các buổi.','Frontend tạo các bộ thẻ cần thiết rồi gửi danh sách lessons và deckIds.','ClassroomService kiểm Premium, chuẩn hóa tên và tạo mã duy nhất.','Lưu classrooms; thêm người tạo với TEACHER và APPROVED.','Lưu từng classroom_lessons và các liên kết bộ thẻ; trả chi tiết lớp.'
],'Không Premium → 403. Tên không hợp lệ → validation. Nếu tạo bộ thẻ trước rồi tạo lớp thất bại, các request không tạo thành một giao dịch phân tán; cần kiểm tra học liệu đã lưu.','Lớp có chủ sở hữu, mã, thành viên giáo viên và buổi học.','ClassroomController; ClassroomService.createClassroom; CreateClassroomRequest'),
('062','Chuẩn bị giáo trình và xem trước học liệu','Giáo viên','Đang ở quy trình tạo lớp.','File; danh sách bài; term, reading, meaning, hanViet. ',[
'Chọn file trên trình duyệt.','Parser xét tên có dấu hiệu Minna hoặc N5 trước khi đọc nội dung.','Nếu khớp tên, lấy 25 bài Minna có sẵn; nếu TXT hợp lệ thì tách chương có thẻ.','Nếu không khớp, chọn 12 hoặc 25 bài mẫu theo dung lượng file.','Giao diện cho xem từng bài, sửa, thêm hoặc bỏ thẻ.','Khi xác nhận, tạo bộ thẻ qua API rồi gán vào các buổi.'
],'TXT chỉ có một chương có thẻ không được nhánh TEXT_PARSED chấp nhận. PDF/DOCX không được bóc OCR bởi parser này. Tên file có thể làm nhận diện sai loại giáo trình.','Danh sách bài và thẻ đã được người dùng rà soát; chưa được coi là nội dung trích nguyên vẹn từ mọi file.','aiCurriculumParser.parseCurriculumFromFile; CreateClassroomModal; PreviewAiDeckModal'),
('063','Tham gia lớp và duyệt thành viên','Học viên và chủ lớp','Đăng nhập; có mã lớp hợp lệ.','code; classroomId; targetUserId. ',[
'Học viên nhập mã lớp.','Backend chuẩn hóa mã, tìm lớp và kiểm thành viên hiện có.','Kiểm số thành viên APPROVED so với maxStudents.','PUBLIC: lưu STUDENT và APPROVED; PRIVATE: lưu STUDENT và PENDING.','Giáo viên mở danh sách đang chờ và chọn duyệt hoặc từ chối.','Sau khi APPROVED, học viên được mở nội dung lớp.'
],'Mã sai → 404. Lớp đầy → 400. Yêu cầu đã tồn tại trả trạng thái hiện tại. PENDING không được xem chi tiết lớp.','Thành viên có trạng thái rõ ràng; quyền xem phụ thuộc tư cách thành viên được chấp nhận.','ClassroomService.joinClassroom; getPendingMembers; approveMember; rejectMember'),
('064','Quản lý buổi học và học liệu của lớp','Chủ lớp và học viên','Lớp đã tồn tại; chủ lớp cho thao tác quản lý.','Tiêu đề buổi; ngày học; orderIndex; deckIds; lessonId. ',[
'Chủ lớp mở chi tiết lớp và thêm hoặc quản lý buổi học.','Backend xác định quyền chủ sở hữu trước khi ghi thay đổi.','Danh sách bộ thẻ được gắn vào classroom_lesson_decks.','Học viên mở buổi để học bộ thẻ được gán.','Thao tác hoàn thành cập nhật tiến độ của học viên theo lesson_id và user_id.','Chi tiết lớp hiển thị số thành viên đã hoàn thành từng buổi.'
],'Sai lớp hoặc không có quyền bị từ chối. Xóa buổi gây tác động đến dữ liệu phụ thuộc theo khóa ngoại. Dữ liệu hoàn thành thể hiện thao tác hoặc kết quả quiz, không chứng minh học viên đã thuộc tất cả thẻ.','Thông tin buổi và tiến độ được lưu riêng cho từng người.','ClassroomService.addLesson; deleteLesson; completeLesson; ClassroomLesson'),
('065','Tạo và quản lý bài kiểm tra lớp học','Chủ lớp','Có lớp sở hữu và bộ thẻ nguồn có thể sử dụng.','title; lessonId tùy chọn; deckIds; questionCount; durationMinutes; cardRange. ',[
'Giáo viên mở tạo bài kiểm tra từ lớp hoặc buổi học.','Nhập tên, số câu, thời lượng và bộ thẻ.','Nếu gắn buổi mà không chỉ định bộ thẻ, dịch vụ lấy bộ thẻ của buổi.','Nếu chưa nhập cardRange, dịch vụ thử nhận dạng dải số trong tiêu đề buổi.','Backend lưu classroom_quizzes với isPublished=true.','Nếu gắn buổi, cập nhật hasQuiz và quizDurationMinutes.'
],'Không có bộ thẻ nguồn → 400. Buổi thuộc lớp khác → 400. Nếu số câu yêu cầu lớn hơn số thẻ, khi phát đề chỉ lấy số thẻ khả dụng.','Lớp có bài kiểm tra; đề cụ thể được tạo khi mỗi học viên bắt đầu.','ClassroomQuizService.createQuiz; CreateClassroomQuizRequest'),
('066','Làm và nộp bài kiểm tra lớp học','Học viên hoặc thành viên được phép','Đã được chấp nhận trong lớp; quiz thuộc lớp; bộ thẻ có dữ liệu.','classroomId; quizId; attemptId; answers theo index; timeSpentSeconds. ',[
'Frontend gọi start khi mở trang làm bài.','Backend kiểm thành viên, xóa attempt cũ của cùng quiz và người dùng, thu thập thẻ nguồn.','Lọc cardRange, trộn và chọn min(questionCount, số thẻ).','Mỗi câu có nghĩa đúng và tối đa ba nghĩa khác; server lưu snapshot chứa đáp án.','Client nhận câu hỏi không kèm đáp án đúng; chọn đáp án và nộp.','Server kiểm attempt thuộc người dùng và quiz, so chuỗi đáp án không phân biệt hoa thường.','Điểm = round(số đúng × 100 / tổng câu); lưu submission và xóa attempt.','Nếu có lessonId, đánh dấu hoàn thành buổi và giữ điểm cao nhất.'
],'Bộ thẻ rỗng → 400; attempt mất → 404; attempt sai chủ → 403. Số lựa chọn có thể dưới bốn nếu thiếu nghĩa khác nhau. expiresAt được tạo với thời lượng cộng 120 giây; submit hiện không kiểm hạn server.','Có bài nộp, điểm và chi tiết; không được đồng nhất với cơ chế quiz cá nhân năm loại câu.','ClassroomQuizService.startQuiz; submitQuiz; ClassroomQuizPage'),
('067','Theo dõi bài nộp và bảng xếp hạng lớp','Chủ lớp và thành viên được phép','Lớp có thành viên; có tiến độ hoặc bài nộp để tổng hợp.','classroomId; lessonId hoặc quizId. ',[
'Mở tab Học viên hoặc Bảng xếp hạng.','Dịch vụ kiểm quyền theo endpoint.','Truy vấn các thành viên APPROVED và tiến độ các buổi.','Chủ lớp xem danh sách bài nộp của quiz.','Hệ thống trình bày điểm, số câu đúng, thời gian người dùng gửi và thời điểm nộp.','Giáo viên dùng kết quả để theo dõi và điều chỉnh việc học.'
],'Chưa có bài nộp thì danh sách rỗng; số liệu thử nghiệm không thể hiện năng lực chung. Thời gian làm bài do client gửi, không phải phép đo độc lập chống gian lận.','Chỉ đọc và tổng hợp dữ liệu đã ghi; không tự cấp chứng chỉ.','ClassroomQuizService.getQuizSubmissions; getLeaderboard; ClassroomService.getLessonSubmissions'),
('068','Tạo thông báo và bình luận bảng tin lớp','Chủ lớp và thành viên','Đã có quyền truy cập lớp.','title tùy chọn; content; isPinned; announcementId; commentId. ',[
'Chủ lớp tạo thông báo và chọn ghim nếu cần.','Backend kiểm quyền và lưu classroom_announcements.','Thành viên mở Bảng tin để đọc nội dung.','Thành viên gửi bình luận, hệ thống lưu liên kết đến thông báo và người viết.','Người có quyền thực hiện xóa thông báo hoặc bình luận theo kiểm tra của service.','Giao diện tải lại danh sách để phản ánh trạng thái mới.'
],'Không có quyền hoặc đối tượng không thuộc lớp bị từ chối. Đây là bảng tin REST, không có bảo đảm gửi email hay truyền thời gian thực bằng WebSocket.','Thông báo và bình luận được lưu trong phạm vi lớp.','ClassroomService; ClassroomAnnouncement; ClassroomAnnouncementComment; classroomService.ts')]
def add_ucs():
    figure('class_uc','Hình 2.15 Phân rã use case lớp học')
    for code,name,actor,pre,inputs,steps,alt,post,src in NEW_UCS:
        heading(f'Đặc tả use case UC{code} {name}',3)
        para(f'UC{code} tổ chức nghiệp vụ {name.lower()} trong phân hệ lớp học. Các bước dưới đây phản ánh đường xử lý hiện có và phân biệt điều kiện giao diện với kiểm tra phía máy chủ.')
        table(['Thuộc tính','Nội dung'],[['Mã','UC'+code],['Tác nhân',actor],['Tiền điều kiện',pre],['Dữ liệu đầu vào',inputs]],[3.3,12.3])
        for r in para('Luồng xử lý chính').runs:r.bold=True
        for i,step in enumerate(steps):para(f'{i+1}. {step}')
        para('Luồng thay thế và điều kiện biên. '+alt)
        para('Hậu điều kiện. '+post)
        source(src)
insert_block_before(ps[981]._p,add_ucs)

def add_design():
    heading('Thiết kế chi tiết phân hệ lớp học')
    para('Phân hệ lớp học bổ sung tổ chức học theo nhóm vào hệ thống học cá nhân. Lớp chứa chủ sở hữu, thành viên, buổi học, học liệu, bảng tin và bài kiểm tra. Các dữ liệu này được lưu trong PostgreSQL, không lưu trong Neo4j. Frontend gọi REST API qua cùng apiClient của các phân hệ khác.')
    heading('Phân tách vai trò hệ thống và vai trò trong lớp',3)
    table(['Khái niệm','Nơi lưu hoặc kiểm','Ý nghĩa'],[['USER','users.role','Tài khoản người học; cũng là tài khoản tạo lớp nếu đủ Premium'],['ADMIN và SUPER_ADMIN','users.role và SecurityConfig','Vai trò quản trị hệ thống; không đồng nhất với giáo viên'],['TEACHER','classroom_members.role','Vai trò của chủ lớp được tạo khi tạo lớp'],['STUDENT','classroom_members.role','Vai trò thành viên tham gia bằng mã'],['PENDING và APPROVED','classroom_members.status','Trạng thái yêu cầu và tư cách thành viên được chấp nhận'],['owner_id','classrooms','Nguồn kiểm quyền chủ lớp cho thao tác quản lý']],[3,5,7.6])
    figure('membership','Hình 3.66 Luồng trạng thái tham gia lớp học')
    para('Số thành viên được dùng trong kiểm sĩ số là số bản ghi APPROVED. Vì chủ lớp cũng là một thành viên APPROVED, màn hình minh họa một giáo viên và một học viên hiển thị 2/30. Điều này khác với cách hiểu 30 chỉ tính học viên; khi mô tả phải giữ đúng hành vi đang chạy.')
    heading('Trình tự tạo lớp và chuẩn bị giáo trình',3)
    figure('class_create','Hình 3.67 Trình tự tạo lớp và bộ thẻ theo buổi')
    para('Việc tạo bộ thẻ xảy ra trước request tạo lớp và được điều phối tại CreateClassroomModal. Mỗi API có giao dịch riêng. Nếu một bước sau lỗi, không được khẳng định tất cả bước trước đã tự rollback. Giáo viên cần rà soát danh sách bộ thẻ khi quy trình không hoàn tất.')
    figure('curriculum','Hình 3.68 Các nhánh thực tế của bộ phân tích giáo trình')
    para('parseCurriculumFromFile xét dấu hiệu trong tên file trước. Tên chứa tập 1, tap 1, minna, bản dịch, ngữ pháp hoặc n5 dẫn tới MINNA_1 và trả toàn bộ 25 bài được định nghĩa trong MINNA_I_LESSONS. Điều kiện này không xác minh nội dung tài liệu. Một file được đặt tên có dấu hiệu trên có thể được nhận là Minna dù nội dung khác.')
    para('Đối với TXT không khớp nhánh tên, parser đọc file.text(), tách dòng và nhận tiêu đề bài hoặc chương bằng biểu thức chính quy. Một dòng từ vựng được chia theo dấu gạch, dấu hai chấm hoặc tab; term là phần đầu, reading hiện bằng term và meaning là các phần còn lại nối lại. Chỉ khi thu được từ hai chương có thẻ thì trả TEXT_PARSED. Không mô tả parser này như một thuật toán phân tích ngữ nghĩa cách đọc.')
    para('Nhánh GENERIC_EXTRACTED chọn 25 bài mẫu nếu file lớn hơn 2 MiB và 12 bài nếu không. Nhãn trích xuất trên giao diện không thay đổi bản chất dùng dữ liệu có sẵn. Bóc tách tài liệu bằng OCR thật thuộc pipeline ExtractionService → FastAPI riêng; muốn áp dụng chính pipeline đó cho mọi giáo trình lớp học cần một thay đổi triển khai khác.')
    source('frontend/src/features/classroom/aiCurriculumParser.ts; components/CreateClassroomModal.tsx; frontend/src/services/deckService.ts.')
    heading('Trình tự tham gia và xét duyệt',3)
    figure('class_join','Hình 3.69 Trình tự tham gia lớp riêng tư và duyệt yêu cầu')
    para('Mã được chuẩn hóa bằng trim và uppercase. Nếu người dùng đã có bản ghi thành viên, backend trả trạng thái hiện tại. Lớp công khai duyệt ngay; lớp riêng tư tạo PENDING. API chi tiết lớp từ chối người chưa có thành viên hoặc đang PENDING. Các thao tác duyệt, từ chối và gỡ thành viên được thực hiện trong phạm vi chủ lớp.')
    heading('Trình tự tạo đề và chấm bài kiểm tra',3)
    figure('class_quiz','Hình 3.70 Trình tự làm bài kiểm tra của lớp')
    para('Nguồn đề là các flashcard trong deckIds. cardRange được hiểu theo chỉ số một bắt đầu từ 1; backend chuyển về chỉ số mảng và cắt theo số thẻ thực có. Nếu dải không tạo được đoạn hợp lệ, code giữ pool ban đầu. Các thẻ được trộn trước khi lấy số câu; phương án nhiễu lấy từ các nghĩa headline khác trong toàn bộ nguồn. Vì số nghĩa phân biệt có thể ít, một câu không nhất thiết có bốn phương án.')
    para('Server lưu items_json chứa câu hỏi, các lựa chọn, đáp án đúng và giải thích. Response phát đề không đưa trường correct. Khi nộp, server lấy snapshot và so sánh chosen.trim() với correct.trim() không phân biệt hoa thường. Câu bỏ trống là sai. Điểm là phần trăm làm tròn. Bài nộp chứa chi tiết từng câu, được dùng cho màn hình kết quả và thống kê lớp.')
    para('Đề cấu hình 15 phút được gắn expiresAt bằng thời điểm tạo cộng 15 phút và thêm 120 giây bù mạng; frontend đếm ngược theo expiresAt nên có thể hiển thị gần 17 phút. Hàm submitQuiz hiện không kiểm expiresAt trước khi chấm, do đó không được khẳng định hạn giờ đã được cưỡng chế ở server. Đây là giới hạn cần hoàn thiện của bài kiểm tra lớp học, khác với cơ chế quiz cá nhân.')
    para('Sau khi nộp thành công, attempt bị xóa. Nếu bài kiểm tra gắn buổi, buổi được đánh dấu hoàn thành bất kể điểm đạt, và quiz_score giữ điểm cao nhất. Không áp ngưỡng 80% của kiểm tra chương trong lộ trình cá nhân vào buổi học lớp.')
    source('backend-core/src/main/java/com/pbl6/flashcard/service/ClassroomQuizService.java; frontend/src/pages/ClassroomQuizPage.tsx.')
    heading('Cơ sở dữ liệu bổ sung từ V39 đến V42',3)
    para('V39 giữ một cấu trúc bộ nhớ dịch từ phiên bản cũ; các migration V40, V41 và V42 tạo tổng cộng 10 bảng lớp học. Mỗi bảng dưới đây được mô tả theo DDL của migration, gồm kiểu dữ liệu và ràng buộc ngay trong CSDL. Các điều kiện kiểm ở service không tự trở thành CHECK constraint.')
    figure('class_erd','Hình 3.71 Các nhóm dữ liệu và liên kết của lớp học')
    figure('quiz_erd','Hình 3.72 Dữ liệu phát đề và bài nộp của lớp học')
    mig=Path('backend-core/src/main/resources/db/migration')
    for v in [39,40,41,42]:
        p=next(mig.glob(f'V{v}__*.sql'));text=p.read_text(encoding='utf8')
        for match in re.finditer(r'CREATE TABLE\s+(?:IF NOT EXISTS\s+)?(\w+)\s*\((.*?)\n\);',text,re.S|re.I):
            name,body=match.groups();heading('Bảng '+name,3)
            rows=[]
            for line in body.splitlines():
                line=line.split('--')[0].strip().rstrip(',')
                if not line:continue
                fields=line.split(None,2)
                if fields[0].upper()=='CONSTRAINT':rows.append(['Ràng buộc',fields[1],fields[2] if len(fields)>2 else ''])
                else:
                    col=re.match(r'(\w+)\s+(TIMESTAMP\s+WITH\s+TIME\s+ZONE|DOUBLE\s+PRECISION|\w+(?:\(\d+\))?)\s*(.*)',line,re.I)
                    if col:
                        colname,coltype,constraint=col.groups()
                        rows.append([colname,coltype,constraint or 'Cho phép NULL nếu không có ràng buộc khác'])
            table(['Cột','Kiểu hoặc tên','Ràng buộc và mặc định'],rows,[4.5,3,8.1])
            if name=='dict_text_translations':para('Bảng tồn tại để tương thích lịch sử schema. Đường dịch câu HY-MT hiện tại không đọc hoặc ghi bảng này; vì vậy sự tồn tại của bảng không có nghĩa bản dịch đang được cache.')
            if name=='classroom_quiz_submissions':para('answers_json lưu kết quả chấm chi tiết. time_spent_seconds được nhận từ client và kiểm không âm ở service; không dùng cột này như bằng chứng chống gian lận thời gian.')
            source(str(p).replace('\\','/'))
    heading('Các lớp và trách nhiệm của phân hệ lớp học',3)
    table(['Thành phần','Trách nhiệm','Dữ liệu chính'],[
    ['ClassroomController','Nhận và xác thực hình dạng request; lấy người dùng hiện tại','CreateClassroomRequest, memberId, lessonId'],
    ['ClassroomService','Quyền chủ lớp, Premium, mã tham gia, thành viên, buổi, bảng tin','Classroom, ClassroomMember, ClassroomLesson, progress, announcement'],
    ['ClassroomQuizService','Tạo quiz, phát đề, snapshot, chấm và tổng hợp','ClassroomQuiz, ClassroomQuizAttempt, ClassroomQuizSubmission'],
    ['Repository JPA','Truy vấn và ghi trong giao dịch service','Các bảng V40 đến V42'],
    ['classroomService.ts','Gói các REST API cho frontend','Classroom và các DTO TypeScript'],
    ['CreateClassroomModal','Thu thập dữ liệu lớp; preview; tạo bộ thẻ rồi tạo lớp','File, các bài, AiCard, deckIds'],
    ['aiCurriculumParser.ts','Chọn bộ mẫu hoặc tách TXT theo luật','MINNA_I_LESSONS, ParsedCurriculumResult'],
    ['ClassroomDetailPage','Lộ trình buổi, thành viên, bảng tin và bảng xếp hạng','Thông tin tổng hợp của lớp'],
    ['ClassroomQuizPage','Phát request start, đếm giờ, lựa chọn và submit','attemptId, questions, userAnswers, result']],[4.2,6.1,5.3])
    heading('Hợp đồng API lớp học',3)
    table(['Phương thức và đường dẫn sau /api','Mục đích','Kiểm quyền nghiệp vụ'],[
    ['POST /classrooms','Tạo lớp','USER có Premium'],['GET /classrooms/my-teaching','Danh sách lớp sở hữu','Người dùng hiện tại'],['GET /classrooms/my-enrolled','Lớp đang theo học','Thành viên APPROVED, loại lớp sở hữu'],['POST /classrooms/join','Tham gia bằng mã','Mã, sĩ số và thành viên hiện có'],['GET /classrooms/{id}','Chi tiết lớp','Chủ lớp hoặc thành viên được duyệt'],['PUT /classrooms/{id}','Sửa thông tin','Chủ lớp'],['POST /classrooms/{id}/members/{uid}/approve','Duyệt thành viên','Chủ lớp'],['POST /classrooms/{id}/members/{uid}/reject','Từ chối','Chủ lớp'],['POST /classrooms/{id}/lessons','Thêm buổi','Chủ lớp'],['POST /classrooms/{id}/lessons/{lid}/complete','Đánh dấu hoàn thành','Thành viên được phép'],['GET hoặc POST /classrooms/{id}/announcements','Đọc hoặc tạo thông báo','Đọc trong lớp; tạo theo quyền chủ lớp'],['POST /classrooms/{id}/quizzes','Tạo bài kiểm tra','Chủ lớp'],['POST /classrooms/{id}/quizzes/{qid}/start','Phát đề','Thành viên'],['POST /classrooms/{id}/quizzes/{qid}/submit','Nộp bài','Thành viên và chủ attempt'],['GET /classrooms/{id}/quizzes/{qid}/submissions','Xem bài nộp','Chủ lớp'],['GET /classrooms/{id}/leaderboard','Bảng xếp hạng','Thành viên']],[7.1,4.2,4.3])
    heading('Cập nhật thuật toán ôn và sơ đồ chữ Hán')
    figure('srs','Hình 3.73 Phân tách hàng đợi trong phiên và lịch ôn server')
    para('Đặt e là ease cũ, I là intervalDays cũ và Δ lần lượt là −0,20; −0,15; 0; +0,15 cho Lại, Khó, Tốt và Dễ. Ease mới là round2(clamp(e + 0,1 × (2,5 − e) + Δ, 1,3, 3,0)). Với Lại, khoảng ôn là max(1, round(0,3 × I)). Với thẻ có I = 0, Dễ cho 4 ngày, Khó và Tốt cho 1 ngày. Với I > 0, hệ số là 1,2 cho Khó, ease mới cho Tốt và ease mới × 1,3 cho Dễ; khoảng mới không thấp hơn I + 1.')
    para('Số reps tăng khi không chọn Lại; dueAt bằng now cộng số ngày. Phanh HLR, nếu được áp dụng sau schedule, giữ khoảng không tăng quá khoảng trước và không đổi ease hoặc reps. Trong frontend, nhãn Lại là Sau 3 thẻ để diễn tả việc xếp lại ngay trong phiên; nó không thay thế quy tắc intervalDays phía server. Phiên học nhận trạng thái server trả về để cập nhật các nút ngày ôn cho lần gặp lại.')
    source('SrsService.schedule và brake; ReviewService; frontend/src/lib/srs.ts; features/study/reviewQueue.ts; pages/StudyPage.tsx.')
    figure('kanji','Hình 3.74 Luồng dựng sơ đồ chữ Hán không phụ thuộc Neo4j')
    para('Sơ đồ sử dụng mode word, structure hoặc compounds. URL mang q, mode và chữ k khi có; đổi tâm có lịch sử quay lại. Dữ liệu các node đã mở thêm và tọa độ kéo gắn với khóa truy vấn để không lẫn khi đổi từ. Giới hạn mở thêm nhiều node ở frontend là 8. Phần này là công cụ trực quan để học cấu tạo và từ ghép, không phải màn hình truy vấn tùy ý toàn bộ Neo4j.')
    source('KnowledgeGraphPage.tsx; KanjiDiagramCanvas.tsx; diagramLayout.ts; kanjiDiagramService.ts; ai-service/app/api/kanji_info_router.py.')
    heading('Giới hạn thực thi cần phân biệt với yêu cầu mục tiêu')
    table(['Vấn đề','Hành vi hiện tại','Hướng hoàn thiện'],[
    ['Bóc tách giáo trình lớp','Parser tên file và TXT; fallback dùng bài mẫu','Kết nối pipeline tài liệu thật và hiển thị nguồn từng bài'],
    ['Hạn giờ quiz lớp','expiresAt có thêm 120 giây; submit chưa kiểm hết hạn','Cưỡng chế hạn ở server và định nghĩa rõ thời gian bù'],
    ['Tính nhất quán tạo lớp','Tạo bộ thẻ rồi tạo lớp qua nhiều request','Thêm cơ chế phục hồi hoặc cleanup có kiểm soát'],
    ['Trùng request start','Start xóa attempt cũ trước khi tạo mới','Thiết kế idempotency và kiểm đồng thời'],
    ['Độ chính xác dịch','Mô hình có thể dịch sai; không có đảm bảo luôn thành công','Đánh giá bộ câu hai chiều và phân loại lỗi'],
    ['Thời gian bài làm','timeSpentSeconds do client gửi','Dùng thời điểm server cho kiểm tra độc lập'],
    ['Báo cáo số liệu','Ảnh và test phản ánh môi trường mẫu','Đo tải, chất lượng và người dùng bằng thí nghiệm riêng']],[3.7,6.0,5.9])
add_design()

def shot(file,title,steps,observed,limit):
    heading(title,3)
    para('Thao tác. '+steps).paragraph_format.keep_with_next=True
    path=ROOT/'screenshots'/file
    if not path.exists(): raise FileNotFoundError(path)
    im=Image.open(path);w,h=im.size
    p=para('');p.alignment=WD_ALIGN_PARAGRAPH.CENTER;p.paragraph_format.keep_with_next=True
    p.add_run().add_picture(str(path),width=Cm(min(15.6,17*w/h)))
    cap=para(f'Hình 4.{shot.n} {title}','Caption');cap.alignment=WD_ALIGN_PARAGRAPH.CENTER;shot.n+=1
    para('Kết quả quan sát. '+observed)
    para('Phạm vi diễn giải. '+limit)
shot.n=1
heading('KẾT QUẢ MINH HỌA',1)
heading('Mục tiêu và môi trường chạy')
para('Chương này minh họa hành vi của NihonGen bằng các ảnh chụp từ ứng dụng chạy cục bộ ngày 09 tháng 11 năm 2026. Mã nguồn được cập nhật đến commit 4fca2ea của origin/main trên nhánh translation, đồng thời giữ các thay đổi local hiện có liên quan đến dịch HY-MT. Ảnh là giao diện thật của frontend gọi backend và dịch vụ AI; dữ liệu lớp học được tạo phục vụ minh họa trong PostgreSQL thử nghiệm.')
table(['Thành phần','Môi trường minh họa'],[['Backend','Spring Boot 3.5.16; chạy spring-boot:test-run với profile e2e, cổng 8082'],['Cơ sở dữ liệu','PostgreSQL nhúng 17.11 do E2eDatabaseConfig cấp; tách cơ sở dữ liệu sử dụng thông thường'],['Frontend','Vite dev cổng 5173; bản build production được chạy preview tại 5174'],['Dịch vụ AI','FastAPI/Uvicorn tại 127.0.0.1:8000; Python venv của dự án'],['Trình duyệt','Microsoft Edge headless; viewport 1440 × 1000'],['Tài khoản','Giáo viên minh họa có Premium, Học viên minh họa và quản trị thử nghiệm'],['Học liệu','Bộ 8 từ về trường học; lớp riêng tư có 2 buổi; quiz 5 câu'],['Ngôn ngữ và thời gian','Giao diện tiếng Việt, dữ liệu tiếng Nhật; ngày theo Asia/Saigon']],[4.0,11.6])
para('Profile e2e chủ động tạo cơ sở dữ liệu nhúng. Cấu hình datasource dự phòng trỏ địa chỉ e2e-guard.invalid để ứng dụng không âm thầm ghi vào DB khác nếu cấu hình nhúng không được nạp. Các tài khoản và số liệu xuất hiện trong ảnh chỉ thuộc môi trường này. Không đưa mật khẩu, token hoặc khóa API vào ảnh và bảng báo cáo.')
heading('Dữ liệu đầu vào và chuỗi kịch bản')
table(['Nhóm','Dữ liệu mẫu','Mục đích'],[['Từ vựng','学生, 先生, 学校, 日本, 本, 図書館, 勉強, 友達','Kiểm bộ thẻ, furigana, học và quiz'],['Lớp','Tiếng Nhật N5 — Lớp minh họa; PRIVATE; giới hạn 30','Kiểm tham gia, duyệt, buổi học và thành viên'],['Buổi','Buổi 1 Trường học và học tập; Buổi 2 Ôn tập từ vựng','Kiểm gán cùng bộ thẻ và hiển thị theo lịch'],['Quiz','5 câu; cấu hình 15 phút; gắn Buổi 1','Kiểm phát đề và chấm server'],['Bóc tách','Hai nhóm từ trường học và sinh hoạt, văn bản dán','Kiểm nhận văn bản, phân tích và duyệt mục'],['Từ điển và sơ đồ','学生; chữ 時; chữ 学','Kiểm tìm từ, cấu tạo chữ và thông tin Kanji']],[3.2,7,5.4])
para('Kịch bản được thực hiện theo chuỗi: khởi động dịch vụ → tạo tài khoản và học liệu → tạo lớp → học viên tham gia → giáo viên duyệt → học flashcard → làm quiz → xem tiến độ → bóc tách văn bản → tra từ và sơ đồ → kiểm tra trang quản trị. Bài kiểm tra lớp được kiểm thêm trên bản frontend production vì chế độ phát triển phát hiện vấn đề request start đồng thời.')
heading('Minh họa tài khoản và quản lý học liệu')
shot('01_login.png','Biểu mẫu đăng nhập','Mở trang đăng nhập.','Biểu mẫu có email, mật khẩu, ghi nhớ đăng nhập và các liên kết hỗ trợ tài khoản.','Ảnh tập trung vào biểu mẫu; các số 45K, 1.2M, 98.4% và 8 giây trong phần quảng bá của trang không được dùng làm số liệu kết quả nghiên cứu.')
shot('02_dashboard.png','Bảng điều khiển người học','Đăng nhập giáo viên minh họa sau khi có bộ 8 thẻ.','Dashboard hiển thị bộ thẻ mới, mục tiêu học, số lượt ôn và lối tắt. Ở thời điểm chụp chưa có lịch sử học.','Mục tiêu 800 từ N5 và 20 thẻ/ngày là chỉ tiêu giao diện, không phải thành tích đã đạt.')
shot('03_decks.png','Danh sách bộ thẻ','Mở Bộ thẻ của tôi.','Bộ Trường học và học tập có 8 thẻ; có lọc trình độ, thư mục và sắp xếp.','Số thẻ thuộc dữ liệu mẫu và phản ánh bản ghi backend.')
shot('04_deck.png','Chi tiết bộ thẻ và dữ liệu từ vựng','Mở bộ thẻ vừa tạo.','Các thẻ hiển thị chữ Nhật, cách đọc, nghĩa và âm Hán-Việt đã cung cấp.','Hán-Việt do học liệu cung cấp không chứng minh tính đúng của mọi mục; người dùng có thể sửa.')
shot('05_editor.png','Biểu mẫu chỉnh sửa bộ thẻ','Mở chỉnh sửa bộ.','Mỗi thẻ có thuật ngữ, cách đọc và nội dung; giao diện cho thêm hoặc xóa hàng.','Ảnh minh họa khả năng biên tập; chưa diễn giải mọi trường hợp đồng thời hoặc mất mạng.')
heading('Minh họa ôn tập và kết quả bài kiểm tra')
shot('06_study.png','Mặt trước thẻ trong phiên học','Bắt đầu học bộ 8 từ.','Thẻ 学生 xuất hiện trước đáp án; hàng đợi ban đầu có 8 thẻ mới.','Chế độ và thứ tự có thể thay đổi theo lựa chọn xáo thẻ hoặc chiều hỏi.')
shot('14_study_answer.png','Mặt sau thẻ và các mức đánh giá','Bấm Hiện đáp án.','Giao diện hiện nội dung và các nút Lại, Khó, Tốt, Dễ với gợi ý thời gian.','Số ngày trên nút là dự đoán client; kết quả lịch cuối cùng do server trả về.')
shot('15_study_progress.png','Tiến độ sau một lượt chấm','Chọn Tốt cho thẻ đầu tiên.','Phiên chuyển sang thẻ tiếp theo và cập nhật số thẻ đã học.','Một lần chấm chỉ chứng minh thao tác được ghi nhận, không chứng minh đã ghi nhớ dài hạn.')
shot('18_classroom_quiz.png','Đề kiểm tra từ vựng lớp học','Mở bài kiểm tra trên bản frontend đã build.','Đề có 5 câu từ bộ mẫu, danh sách câu hỏi, lựa chọn nghĩa và đồng hồ đếm ngược.','Thời gian hiển thị gần 17 phút do expiresAt có cộng 120 giây dù cấu hình bài là 15 phút.')
shot('19_quiz_result.png','Kết quả chấm bài kiểm tra lớp học','Chọn đáp án theo bộ học liệu mẫu và nộp bài.','Kết quả thực tế của lần nộp được thể hiện trên ảnh; server chấm từ snapshot câu hỏi.','Đây là kiểm chứng luồng phát đề và chấm, không phải một phép đo năng lực tiếng Nhật của người dùng thật.')
heading('Minh họa quản lý lớp học')
shot('07_classrooms.png','Danh sách lớp đang giảng dạy','Mở Lớp học với tài khoản giáo viên.','Lớp riêng tư xuất hiện trong nhóm lớp tôi giảng dạy với mã tham gia.','Mã trên ảnh chỉ thuộc dữ liệu thử nghiệm.')
shot('08_classroom.png','Chi tiết lớp và lộ trình buổi học','Mở lớp đã tạo và duyệt học viên.','Có hai buổi, bộ thẻ gán kèm, quiz 5 câu và các công cụ quản lý. Sĩ số hiển thị 2/30.','Số 2 bao gồm giáo viên và học viên theo cách đếm APPROVED của code.')
shot('17_members.png','Danh sách thành viên của lớp','Mở tab Học viên sau khi duyệt yêu cầu.','Giáo viên và học viên được hiển thị trong phạm vi lớp.','Trạng thái được lưu trong classroom_members; quyền quản lý còn được kiểm ở service.')
shot('16_announcements.png','Bảng tin và thông báo lớp','Chủ lớp tạo thông báo hướng dẫn học rồi mở Bảng tin.','Thông báo Hướng dẫn học buổi 1 hiển thị nội dung đã nhập.','Đây là dữ liệu bảng tin local; không gửi thông báo tới người thật hoặc dịch vụ email bên ngoài.')
shot('21_leaderboard.png','Màn hình bảng xếp hạng lớp','Mở Bảng xếp hạng.','Giao diện tổng hợp dữ liệu sẵn có ở thời điểm chụp.','Ảnh có thể được chụp trước lần nộp quiz sau cùng; không dùng ảnh khác thời điểm để suy ra đồng bộ tức thì giữa mọi màn hình.')
heading('Minh họa bóc tách và công cụ ngôn ngữ')
shot('20_extraction_result.png','Kết quả bóc tách văn bản dán','Gửi văn bản hai nhóm từ qua API multipart rồi mở job.','Job hoàn tất; giao diện ghi 9 từ, gồm 8 mục N5 và 1 mục N2. Ký tự 第 trong tiêu đề được nhận thêm thành một mục.','Đầu vào là văn bản, không phải ảnh OCR. Mục 第 cho thấy vẫn cần bỏ chọn dữ liệu không phù hợp trước khi tạo bộ thẻ.')
shot('10_dictionary.png','Tìm từ trong từ điển Nhật Việt','Tìm 学生.','Giao diện trả danh sách mục từ có cách đọc và nghĩa; có nhiều kết quả liên quan.','Các nghĩa Việt có thể đến từ nguồn dịch sẵn hoặc bản quản trị; kết quả tìm không phải đo độ chính xác dịch câu.')
shot('25_translation.png','Kết quả dịch câu bằng HY-MT local','Nhập 私は学生です。日本語を勉強しています。 trong tab Câu và Dịch rồi gửi yêu cầu.','Mô hình trả Tôi là sinh viên. Tôi đang học tiếng Nhật. Giao diện đồng thời hiển thị phân tích các thành phần tiếng Nhật.','Bản dịch câu và nghĩa tra theo từng token là hai kết quả khác nhau. Trong mẫu này, phần tra token có nghĩa không hợp ngữ cảnh như は và います; không suy ra mọi chú giải đều chính xác từ một bản dịch câu phù hợp.')
shot('22_kanji.png','Thông tin chữ Hán trong từ điển','Mở tab Hán tự với 学.','Giao diện trình bày thông tin chữ theo dữ liệu từ điển khả dụng.','Nét mẫu và các thao tác luyện phụ thuộc bộ dữ liệu KanjiVG; chưa coi ảnh tĩnh là kiểm chứng chấm viết.')
shot('11_graph.png','Sơ đồ cấu tạo chữ Hán','Tìm chữ 時 tại /graph.','Sơ đồ và bảng từ ghép hiển thị từ dữ liệu local, có các liên kết phục vụ học chữ.','Không cần Neo4j cho màn hình này; không phải ảnh GraphRAG.')
shot('09_library.png','Thư viện cộng đồng','Mở danh sách thư viện trong môi trường thử nghiệm.','Các bộ thẻ seed hiển thị tiêu đề, trình độ, số thẻ và thao tác xem hoặc lưu.','Danh tính tác giả và nội dung seed được giữ theo dữ liệu dự án; số bộ không đại diện quy mô triển khai thực.')
shot('12_roadmap.png','Trạng thái lộ trình khi chưa có kế hoạch','Mở Lộ trình học tập với tài khoản mẫu.','Trang có công cụ tạo lộ trình và thông báo chưa có lộ trình; phần bổ khuyết cần đủ thẻ yếu.','Đây là minh họa trạng thái rỗng; chưa dùng ảnh này để khẳng định luồng kích hoạt hay hoàn thành lộ trình đã được kiểm tay.')
shot('26_roadmap_draft.png','Lộ trình ở trạng thái nháp sau khi xử lý tài liệu','Gửi văn bản hai nhóm từ qua API tạo lộ trình, chọn 7 ngày từ 09/11/2026, dailyCap bằng 10 và học cả 7 ngày trong tuần; sau đó mở giao diện.','Job hoàn tất, lộ trình chuyển từ PROCESSING sang DRAFT; nhận diện hai chương với tổng cộng 8 từ N5.','Đầu vào là văn bản dán. Kịch bản gọi API tạo rồi quan sát giao diện, không xác nhận đã thao tác toàn bộ biểu mẫu tạo trên trình duyệt.')
shot('27_roadmap_active.png','Lộ trình đã kích hoạt và nhiệm vụ học hôm nay','Kích hoạt bản nháp qua API rồi tải lại giao diện lộ trình.','Trạng thái ACTIVE; hai chương có 4 thẻ mỗi chương. Ngày đầu được giao 2 thẻ; chương thứ hai còn khóa. Tổng tiến độ ban đầu là 0/8.','Kết quả xác nhận tạo, chia lịch và kích hoạt. Chưa chạy đủ 7 ngày để kiểm chứng hoàn thành, nhắc học hoặc độ chính xác dự báo lượt ôn.')
heading('Minh họa quản trị và giám sát')
shot('23_admin.png','Dashboard quản trị trên dữ liệu thử nghiệm','Đăng nhập tài khoản quản trị đã hoàn thành đổi mật khẩu khởi tạo.','Trang tổng hợp người dùng, bộ thẻ, lượt bóc tách và trạng thái thành phần.','Các phép đếm có bao gồm tài khoản do smoke test tạo, không phải thống kê sử dụng sản phẩm thật.')
shot('24_admin_users.png','Danh sách người dùng trong quản trị','Mở trang người dùng.','Có danh sách và các công cụ lọc hoặc xem tài khoản theo quyền quản trị.','Ảnh thuộc DB thử nghiệm; không chứa danh sách tài khoản thực của hệ thống đang dùng.')
heading('Kết quả kiểm chứng và các vấn đề phát hiện')
table(['Kiểm tra','Kết quả trong lần chạy','Giới hạn'],[
['git fetch và cập nhật','Fast-forward tới 4fca2ea; khôi phục thay đổi local, không có conflict','Báo cáo áp dụng cả các sửa local về dịch, không chỉ commit remote'],
['smoke-auth.mjs','Đạt: đăng ký, kiểm dữ liệu, đăng nhập, refresh, logout','Chạy profile e2e tắt bắt buộc xác thực email'],
['smoke-crud.mjs','Đạt các nhóm CRUD, quyền sai, giữ định danh thẻ và xử lý xóa','Không thay thế toàn bộ bộ kiểm thử backend'],
['npm run build','Đạt; có cảnh báo bundle lớn hơn 500 kB','Cảnh báo tối ưu tải trang, không phải lỗi build'],
['npm run selfcheck','Lệnh mặc định lỗi vì Node 22.14 chưa tự chạy .ts','Đã chạy node --experimental-strip-types scripts/selfCheck.ts và đạt'],
['Bóc tách văn bản','Job DONE; 9 mục, có 第 từ tiêu đề','Cần khâu duyệt; chưa đo CER của ảnh OCR'],
['Làm quiz lớp','Đã chạy phát đề và chấm trên bản production','Dev ghi nhận lỗi cạnh tranh khi start lặp, xem mô tả dưới'],
['Dịch câu HY-MT','Mẫu hai câu Nhật trả bản dịch Việt và hiển thị phân tích','Chưa đo BLEU, chrF hoặc chất lượng trên tập câu độc lập'],
['Tạo và kích hoạt lộ trình','PROCESSING → DRAFT → ACTIVE; 2 chương, 8 thẻ, 7 ngày','Tạo và kích hoạt qua API; đã quan sát giao diện, chưa chạy trọn lịch học'],
['Từ điển và sơ đồ','Có kết quả tra 学生 và sơ đồ 時','Chỉ xác nhận mẫu đã chạy'],
['Phát âm và trọng âm','Có mã nguồn và đặc tả','Chưa kiểm microphone hoặc giọng nói thật trong phiên headless'],
['Neo4j và GraphRAG','Có mã nguồn/API; không dùng cho màn hình graph đã chụp','Chưa kiểm câu trả lời GraphRAG trong lần chạy này']],[4,6.5,5.1])
para('Ở chế độ phát triển, trang ClassroomQuizPage gọi start trong useEffect. React StrictMode và việc tải lại trang có thể phát các request start gần nhau; log backend trong lần chạy ghi StaleObjectStateException đối với ClassroomQuizAttempt khi các thao tác xóa attempt cũ cạnh tranh. Ảnh kết quả cuối được thực hiện trên bản build production để kiểm chứng luồng thông thường. Hiện tượng dev vẫn là phát hiện cần xử lý, không được loại khỏi đánh giá chỉ vì đường production chạy được.')
para('Các giới hạn được xác định thêm từ code gồm kiểm hạn giờ submit chưa thực hiện ở server, parser giáo trình dùng mẫu cho nhiều loại file, và timeSpentSeconds do client gửi. Các vấn đề này được mô tả đúng tại Chương 3 và không được chuyển thành một khẳng định hệ thống đã chống gian lận hoặc tự động đọc chính xác mọi giáo trình.')
heading('Đánh giá kết quả và hướng hoàn thiện')
para('Kết quả minh họa cho thấy các thành phần có thể phối hợp trong những kịch bản đã chạy: quản lý tài khoản và học liệu, ghi lượt ôn, tổ chức lớp, xem thành viên và bảng tin, phát đề, tra từ, dựng sơ đồ chữ Hán và xử lý văn bản dán. Hệ thống có các ranh giới dữ liệu rõ giữa backend, ai-service và trình duyệt; việc lưu kết quả phía server giúp truy lại trạng thái nghiệp vụ.')
para('Các bước hoàn thiện ưu tiên là làm start quiz idempotent, bổ sung kiểm hết hạn khi submit, thống nhất cách tính thời gian bài thi, thay fallback giáo trình bằng luồng trích nội dung thật hoặc ghi nhãn dữ liệu mẫu rõ ràng, và bổ sung kiểm phục hồi cho tạo bộ thẻ rồi tạo lớp. Với mô hình dịch, cần bộ câu hai chiều có đáp án tham chiếu, phân loại lỗi và số đo trên cùng cấu hình máy. Với OCR, cần bộ ảnh thật và số đo CER; với trải nghiệm học, cần nghiên cứu người dùng độc lập.')
heading('Danh mục mã nguồn và bằng chứng đối chiếu')
table(['Nội dung báo cáo','Tệp nguồn hoặc bằng chứng'],[
['Route và phạm vi giao diện','frontend/src/routes/AppRoutes.tsx; pages/DictionaryPage.tsx; pages/KnowledgeGraphPage.tsx'],
['Tài khoản và quyền','backend-core/src/main/java/com/pbl6/flashcard/config/SecurityConfig.java; controller/AuthController.java'],
['Lớp học','backend-core/.../service/ClassroomService.java; controller/ClassroomController.java'],
['Quiz lớp','backend-core/.../service/ClassroomQuizService.java; frontend/src/pages/ClassroomQuizPage.tsx'],
['Parser giáo trình','frontend/src/features/classroom/aiCurriculumParser.ts; components/CreateClassroomModal.tsx'],
['Schema','backend-core/src/main/resources/db/migration/V1__*.sql đến V42__classroom_quizzes.sql'],
['Dịch local','ai-service/app/extract/local_translation.py; local_translation_cpp.py; app/api/dict_router.py; backend-core/.../service/dictionary/DictionaryService.java'],
['SRS','backend-core/.../service/SrsService.java; ReviewService.java; frontend/src/lib/srs.ts; pages/StudyPage.tsx'],
['Bóc tách','backend-core/.../service/ExtractionService.java; ExtractionWorker.java; ai-service/app/extract/'],
['Môi trường thử nghiệm','backend-core/src/test/java/com/pbl6/flashcard/support/E2eDatabaseConfig.java; application-e2e.properties'],
['Nhật ký kiểm chứng','docs/srs_revision/smoke-auth.log; smoke-crud.log; frontend-build.log; frontend-selfcheck-compatible.log'],
['Ảnh gốc','docs/srs_revision/screenshots/; ảnh được chụp từ frontend chạy thật']],[4.0,11.6])

# Đối chiếu lần hai các bảng lồng, chú thích và các số liệu phiên bản cũ.
from revision_v2 import apply as apply_revision_v2
apply_revision_v2(doc,ps,ts,replace_p,setcell,ROOT)
# Sửa style màu và tránh ảnh vượt khổ; giữ bìa, numbering và các bảng gốc.
for name in ['Title','Heading 1','Heading 2','Heading 3','Heading 4']:
    if name in doc.styles:
        doc.styles[name].font.color.rgb=RGBColor(0,0,0)
for p in doc.paragraphs:
    if p.style.name.startswith('Heading') or p.style.name=='Title':
        for r in p.runs:r.font.color.rgb=RGBColor(0,0,0)
    if p.style.name=='Caption':p.paragraph_format.keep_with_next=False
for shape in doc.inline_shapes:
    if shape.width>Cm(15.8):
        ratio=Cm(15.8)/shape.width;shape.width=int(shape.width*ratio);shape.height=int(shape.height*ratio)
    if shape.height>Cm(22):
        ratio=Cm(22)/shape.height;shape.width=int(shape.width*ratio);shape.height=int(shape.height*ratio)
settings=doc.settings.element
uf=OxmlElement('w:updateFields');uf.set(qn('w:val'),'true');settings.append(uf)
doc.core_properties.title='Nền tảng tự động sinh Flashcard và Quiz từ tài liệu tiếng Nhật'
doc.core_properties.subject='Đặc tả yêu cầu thiết kế và kết quả minh họa hệ thống NihonGen'
doc.core_properties.comments=''
doc.save(OUT)
(ROOT/'build_summary.json').write_text(json.dumps({'source_sha256':hashlib.sha256(SOURCE.read_bytes()).hexdigest(),'output':str(OUT),'paragraphs':len(doc.paragraphs),'tables':len(doc.tables),'images':len(doc.inline_shapes)},indent=2),encoding='utf8')
print(OUT)
