"""Second source reconciliation pass. Called inside build_report.py before save."""
def apply(doc,ps,ts,replace_p,setcell,ROOT):
    from docx.oxml import OxmlElement
    from docx.oxml.ns import qn
    from docx.text.paragraph import Paragraph
    from docx.shared import Pt,RGBColor
    import re
    updates={
    581:'Danh mục dưới đây giữ các mã UC001–UC060 của báo cáo trước và bổ sung UC061–UC068 cho lớp học. UC054 được cập nhật thành sơ đồ chữ Hán local. UC055 ghi nhận API GraphRAG còn trong mã nguồn; không đồng nhất API này với một tab người học đang được cung cấp. Các yêu cầu tổng hợp ở Chương 1 và use case chi tiết ở Chương 2 là hai mức phân tích khác nhau.',
    590:'Sau khi đăng nhập, người học sử dụng chuỗi chức năng tài liệu, học liệu, ôn tập, kiểm tra, luyện kỹ năng, lộ trình và công cụ ngôn ngữ. Lớp học bổ sung không gian học theo buổi, mã tham gia, bài kiểm tra và bảng tin. Tài khoản USER có Premium có thể tạo lớp và trở thành chủ lớp; người tham gia được phân quyền theo trạng thái thành viên. Sơ đồ chữ Hán ở /graph dùng dữ liệu local. Nhóm API Neo4j và GraphRAG được mô tả riêng vì không có tab người học tương ứng trên giao diện hiện hành.',
    650:'Các thao tác dịch câu Nhật Việt bằng mô hình local',
    651:'Người học nhập câu, chọn hoặc tự nhận hướng dịch, gửi yêu cầu và xem bản dịch kèm phân tích tiếng Nhật. Mỗi yêu cầu hợp lệ gọi HY-MT local; không tra bộ nhớ dịch, không dùng quota Gemini và không chuyển sang M2M100. Người học có thể tra nhanh thành phần được phân tích. Trường hợp mô hình bận, thiếu hoặc quá hạn phải được thể hiện bằng trạng thái lỗi phù hợp; không coi phần phân tích câu là bằng chứng đã dịch thành công.',
    1298:'Bảng dict_text_translations được tạo ở V39 cho bộ nhớ dịch của phiên bản trước. Schema vẫn còn để tương thích; đường dịch câu HY-MT hiện hành không đọc hoặc ghi bảng này. Các cột source, model, created_at và last_used_at dưới đây mô tả cấu trúc lưu trữ lịch sử, không phải hoạt động cache đang áp dụng cho tab Câu và Dịch.',
    514:'Các nhu cầu chức năng được xác định từ quy trình học với tài liệu riêng gồm các nội dung sau:',
    516:'Cần hiển thị và liên kết âm Hán-Việt để người học có thêm cách ghi nhớ hoặc phân biệt các chữ gần nghĩa.',
    518:'Tra cứu và tạo thẻ nên được kết nối để giảm thao tác chép lại; người học cần cơ chế báo lỗi khi nghĩa hoặc cách đọc không phù hợp.',
    520:'b) Đối chiếu quy trình thủ công và chức năng hỗ trợ',
    521:'Bảng sau đối chiếu các công đoạn trong quy trình học và cơ chế hệ thống cung cấp. Phạm vi đối chiếu là quy trình nghiệp vụ, không khẳng định các sản phẩm khác không có những tính năng tương tự.',
    522:'Đối chiếu quy trình học và chức năng hỗ trợ',
    526:'Tài liệu đầu vào có thể chứa chữ ngang, chữ dọc, furigana, nhiều cột hoặc ảnh nghiêng và bóng đổ. Đây là các điều kiện ảnh hưởng OCR. Reader xử lý ảnh trong ai-service có các bước tiền xử lý và chọn cách đọc; đánh giá chất lượng cần một tập ảnh có văn bản chuẩn để tính sai số. Không suy ra chất lượng OCR từ một ví dụ văn bản dán.',
    528:'Trang Từ điển tích hợp tìm theo chữ Nhật, tiếng Anh và nghĩa Việt, cách đọc, Hán-Việt, JLPT, ví dụ, bình luận và báo lỗi. Những công cụ này hướng tới nhu cầu tra cứu và lưu học liệu ngay trong một phiên học.',
    529:'Các yêu cầu bảo mật và tiện dụng được phản ánh trong mã nguồn gồm chính sách mật khẩu, xử lý tài khoản chưa xác thực, link bộ thẻ có mật khẩu, xuất CSV và sắp xếp theo thời gian cập nhật. Báo cáo mô tả các cơ chế này mà không gán chúng cho một nghiên cứu người dùng chưa có dữ liệu gốc kèm theo.',
    632:'Phân rã chức năng sơ đồ chữ Hán và API đồ thị',
    634:'Các thao tác sơ đồ chữ Hán trên giao diện hiện hành',
    635:'Người học mở sơ đồ chữ Hán, nhập truy vấn, chọn chế độ, chọn node, đổi tâm và thêm từ vào bộ thẻ. Trang dùng kanjiDiagramService để gọi dữ liệu local. Nhóm API Neo4j và GraphRAG được duy trì riêng cho dựng, đồng bộ và truy vấn đồ thị; không có tab GraphAskPanel hoặc GraphExplorePanel đang được gắn vào route người học.',
    1081:'Quy trình API dựng đồng bộ và truy vấn đồ thị Neo4j',
    1083:'Trình tự API đồ thị Neo4j và các tác vụ quản trị',
    1085:'GraphSyncJob thực hiện đồng bộ theo lịch; quản trị có thể yêu cầu đồng bộ dữ liệu học. Các phương thức đồng bộ và truy vấn còn được duy trì ở API graph. Truy vấn được tham số hóa và có lọc phạm vi người dùng. Trang /graph hiện không gọi luồng khám phá Neo4j của giao diện cũ; nó dùng sơ đồ cấu tạo chữ Hán từ dữ liệu local.',
    1086:'Quy trình API hỏi đáp GraphRAG',
    1088:'Trình tự API hỏi đáp GraphRAG ở lớp dịch vụ',
    1090:'Bước sinh câu trả lời dùng Gemini với ngữ cảnh đã truy xuất và đánh số nguồn; khi không có khóa hoặc không dùng được dịch vụ, code có thể tạo câu trả lời mẫu. Backend giới hạn câu hỏi và số lượt qua nhóm API graph. Kết quả là một hợp đồng API, không phải bằng chứng rằng giao diện hiện hành đã có tab hỏi đáp hoặc tương tác mở nguồn theo thiết kế trước.',
    1407:'Frontend React và TypeScript gọi REST API của backend, quản lý phiên và cập nhật giao diện. Canvas hỗ trợ nét viết; WebAudio tách đường cao độ; Web Speech API đọc mẫu và nhận dạng. Ứng dụng không gửi file âm thanh tới backend hoặc ai-service, nhưng trình duyệt có thể sử dụng dịch vụ nhận dạng bên ngoài. Do đó không khẳng định mọi âm thanh đều không rời thiết bị.',
    1446:'Các lớp bảo vệ gồm kiểm biên HTTP, xác thực, phân quyền, chống lạm dụng, bảo vệ dữ liệu và truy vết. Password và token lưu dưới dạng băm phù hợp; API nội bộ dùng khóa; truy vấn được giới hạn theo người dùng. Dịch câu local không gửi văn bản sang Gemini. Những chức năng khác có dùng Gemini cần cấu hình và có thể gửi phần nội dung phục vụ tác vụ đó. Ứng dụng không tải file âm thanh lên backend, nhưng dịch vụ nhận dạng của trình duyệt có thể xử lý bên ngoài.',
    }
    for i,t in updates.items():replace_p(i,t)
    for n,title,desc,actor in [
        (61,'Tạo lớp học','Tạo lớp, mã tham gia và các buổi; kiểm Premium','Chủ lớp'),
        (62,'Chuẩn bị giáo trình','Chọn mẫu hoặc phân tích TXT; rà soát thẻ trước khi lưu','Chủ lớp'),
        (63,'Tham gia và duyệt','Nhập mã, kiểm sĩ số, duyệt yêu cầu lớp riêng tư','Học viên, chủ lớp'),
        (64,'Quản lý buổi học','Gán bộ thẻ, quản lý buổi, ghi nhận hoàn thành','Chủ lớp, học viên'),
        (65,'Quản lý bài kiểm tra','Chọn bộ nguồn, dải thẻ, số câu và thời lượng','Chủ lớp'),
        (66,'Làm bài kiểm tra lớp','Phát đề, lưu snapshot, nộp và chấm phía server','Thành viên lớp'),
        (67,'Theo dõi kết quả lớp','Bài nộp, tiến độ và bảng xếp hạng','Chủ lớp, thành viên'),
        (68,'Tương tác bảng tin','Thông báo, ghim và bình luận trong lớp','Chủ lớp, thành viên')]:
        for c,t in zip(ts[21].add_row().cells,[str(n),f'UC{n:03}',title,desc,actor,'Trung bình']):setcell(c,t)
    # Những bảng gốc còn giữ được vị trí được sửa theo hàng và cột đã đối chiếu.
    def row(ti,ri,values):
        for c,t in zip(ts[ti].rows[ri].cells,values):setcell(c,t)
    row(5,18,['HY-MT local','Dịch câu Nhật Việt bằng trọng số trong models/translation; PyTorch hoặc llama.cpp.','Giấy phép theo mô hình và dữ liệu huấn luyện được sử dụng; không áp dụng giấy phép M2M100 cho HY-MT.','local_translation.py; local_translation_cpp.py; prepare_translation_runtime.py'])
    row(6,11,['Sơ đồ chữ Hán','q tối đa32 ký tự; mode word, structure hoặc compounds; chữ k khi cần','Tra cấu tạo, từ ghép, đổi tâm và thêm từ vào bộ thẻ'])
    setcell(ts[15].rows[1].cells[-1],'Các node tham chiếu, quan hệ và số lượng thực tế do endpoint trạng thái trả sau mỗi lần dựng; không dùng số đếm hoặc thời gian cũ làm benchmark hiện hành.')
    setcell(ts[15].rows[3].cells[-1],'{center, nodes, edges} theo hợp đồng API đồ thị; không phải dữ liệu mà trang sơ đồ chữ Hán hiện hành đang yêu cầu.')
    row(188,8,['POST /dict/translate-text + translate_text.py','MAX_CHARS 1000; REQUEST_BUDGET_S 150','Phân tích câu Nhật, gọi local_translation, trả translation hoặc reason; engine=local','Sudachi, JMdict, local_translation'])
    row(188,10,['extract/local_translation.py và local_translation_cpp.py','HY-MT local; auto/torch/llama_cpp; chờ lượt có giới hạn','Chọn runtime, kiểm trọng số, tách câu, suy luận và kiểm đầu ra; không cache bản dịch','Transformers/PyTorch hoặc llama.cpp với GGUF từ trọng số local'])
    setcell(ts[193].rows[8].cells[3],'Unit test và tích hợp trên PostgreSQL nhúng; một số client AI được giả lập. Số ca chạy phải lấy từ báo cáo kiểm thử của lần chạy tương ứng.')
    setcell(ts[193].rows[27].cells[3],'Công cụ kiểm thử và đo độ phủ. Kết quả kiểm chứng đã thực hiện trong lần lập báo cáo được ghi ở Chương 4; không công bố lại coverage lịch sử như số đo hiện tại.')
    row(193,28,['Runtime dịch local','llama.cpp','Theo công cụ đã chuẩn bị','Suy luận GGUF chuyển từ trọng số HY-MT local','ai-service/models/runtime'])
    row(193,29,['Runtime dịch local','PyTorch và Transformers','Theo môi trường ML của dự án','Suy luận safetensors trên CPU hoặc CUDA','ai-service/requirements-ml.txt'])
    row(193,30,['Mô hình dịch','HY-MT local','local:hy-mt1.5-1.8b-ja-vi','Dịch Nhật Việt trong tab Câu và Dịch','ai-service/models/translation'])
    for r in ts[1].rows[1:]:
        label=r.cells[1].text
        if 'Đồ thị' in label or 'đồ thị' in label:
            setcell(r.cells[-1],'Mã nguồn duy trì API Neo4j và chức năng Admin; trang /graph hiện là sơ đồ chữ Hán local, không còn giao diện khám phá Neo4j của bản cũ.')
        if 'GraphRAG' in label:setcell(r.cells[-1],'API có triển khai truy xuất và trả lời từ đồ thị; giao diện người học hiện không có tab GraphRAG. Chưa kiểm kết quả hỏi đáp trong lần chạy minh họa.')
        if 'Hạn mức' in label or 'hạn mức' in label:
            setcell(r.cells[-1],'Hạn mức bóc tách và các nghiệp vụ dùng Gemini được cấu hình riêng. Dịch câu HY-MT local không dùng quota Gemini; có giới hạn đầu vào và chờ lượt suy luận.')
        if r.cells[3].text=='Xong':setcell(r.cells[3],'Có mã nguồn')
    for r in ts[2].rows[1:]:
        label=r.cells[0].text
        if 'Quyền riêng tư' in label:setcell(r.cells[-1],'Ứng dụng không tải file âm thanh lên backend; dịch vụ nhận dạng của trình duyệt có thể xử lý âm thanh bên ngoài. Dịch câu HY-MT chạy local. Những tác vụ Gemini khác có thể gửi nội dung cần xử lý tới dịch vụ được cấu hình. Quyền truy cập dữ liệu học do backend kiểm theo tài khoản.')
        if 'bảo trì' in label:setcell(r.cells[-1],'Flyway V1 đến V42 quản lý schema; backend có unit test và integration test, frontend có build/selfcheck, ai-service có pytest. Cần phân biệt kết quả từng lần chạy với số lượng test đếm từ mã nguồn; các kiểm chứng thực hiện được trình bày ở Chương 4.')
        if 'Chi phí' in label:setcell(r.cells[-1],'Ưu tiên tra cứu dữ liệu local, OCR cục bộ và mô hình tự vận hành; Gemini phục vụ các tác vụ còn được cấu hình. Dịch câu HY-MT không tốn lượt Gemini nhưng vẫn sử dụng CPU/GPU, RAM và dung lượng lưu trữ. Không coi chạy local là không có chi phí vận hành.')
    # Sửa câu cũ nằm trong bảng lồng mà không thay cấu trúc bảng.
    for pxml in doc.element.body.xpath('.//w:p'):
        p=Paragraph(pxml,doc._body);t=p.text
        if 'câu người học dịch chỉ gửi Gemini' in t:
            p.text='Dịch câu HY-MT chạy local; các tác vụ Gemini khác giữ phạm vi nội dung theo từng chức năng. Bộ nhớ dịch cũ không được đường dịch câu hiện hành sử dụng.'
        elif 'câu lặp lại dùng bộ nhớ dịch chung' in t:p.text='Mỗi lượt dịch câu chạy HY-MT local, không cache bản dịch; cần tính tài nguyên CPU/GPU và RAM khi vận hành.'
        elif 'âm thanh không bao giờ rời máy người học' in t:p.text=t.replace('âm thanh không bao giờ rời máy người học','ứng dụng không gửi file âm thanh lên backend; trình duyệt có thể dùng dịch vụ nhận dạng bên ngoài')
        elif '– Tra từ điển, bình luận, báo lỗi từ điển; khám phá đồ thị tri thức, hỏi đáp GraphRAG.' in t:p.text='– Tra từ điển, bình luận, báo lỗi và khám phá sơ đồ chữ Hán; GraphRAG còn ở lớp API, chưa có tab người học hiện hành.'
        elif '594 phương thức test' in t or '730 hàm test' in t or '90 % lệnh / 77 % nhánh / 92 % dòng' in t:
            p.text='Mã nguồn có các bộ unit test, integration test và kiểm tra frontend. Kết quả đã chạy ở môi trường minh họa được ghi tại Chương 4; không sử dụng số lượng hoặc coverage của phiên bản trước làm số liệu hiện hành.'
        elif 'nhận dạng chữ vẽ' in t and '120/120' in t:p.text='Nhận dạng chữ viết tay dựa trên dữ liệu nét và thuật toán so khớp; cần kiểm với dữ liệu người dùng thật để đánh giá độ chính xác.'
        elif 'production được chạy preview tại 5174' in t:p.text=t.replace('production được chạy preview tại 5174','production được chạy preview trên cùng cổng 5173 sau khi dừng dev server')
        elif 'bản preview cổng 5174' in t:p.text=t.replace('bản preview cổng 5174','bản preview sau đó trên cổng 5173')
        elif 'bản preview cổng 5174' in t or 'preview cổng 5174' in t:p.text=t.replace('preview cổng 5174','preview cổng 5173')
        elif 'Kết quả thực tế của lần nộp được thể hiện' in t:
            p.text='Kết quả quan sát. Server trả 100/100, đúng 5/5 câu trong lần chạy tự động theo đáp án của bộ dữ liệu mẫu. Thời gian giao diện ghi 00:01 vì các đáp án được công cụ tự động chọn nhanh.'
        elif 'Đây là kiểm chứng luồng phát đề và chấm' in t:
            p.text='Phạm vi diễn giải. Điểm 100% thuộc phép kiểm chức năng với đáp án biết trước; không phải tỷ lệ chính xác của mô hình AI hoặc kết quả đánh giá năng lực một người học thật.'
        elif 'phân tích câu + Gemini dịch cả đoạn' in t:
            p.text='Phân tích câu và gọi HY-MT local; trả translation hoặc reason cùng engine. Không cache và không có fallback sang Gemini/M2M100.'
        elif 'bộ nhớ dịch dict_text_translations của tab Dịch' in t:
            p.text=t.replace('bộ nhớ dịch dict_text_translations của tab Dịch (V39, không gắn người dùng)','bảng bộ nhớ dịch lịch sử dict_text_translations (V39, không gắn người dùng, không được đường dịch HY-MT hiện tại sử dụng)')
        elif 'hai use case UC-34 / UC-35' in t:
            p.text=t.replace('cho hai use case UC-34 / UC-35','cho các API khám phá và hỏi đáp đồ thị cùng nhóm quản trị dựng/đồng bộ').replace('nên không cần sao lưu riêng','nên có thể dựng lại theo nguồn dữ liệu tương ứng')
        elif 'toàn bộ đo được 73 giây trên máy phát triển' in t:
            p.text=t.replace('bước chậm nhất là gắn mẫu ngữ pháp cho 15 571 câu ví dụ (tokenizer + matcher), toàn bộ đo được 73 giây trên máy phát triển','bước gắn mẫu ngữ pháp cho câu ví dụ dùng tokenizer và matcher; thời gian chạy phụ thuộc dữ liệu và môi trường, chưa đo lại trong lần minh họa này')
        elif 'đo thật 73 giây' in t:
            p.text='Neo4j lưu lớp tham chiếu từ dữ liệu từ điển và lớp người học được đồng bộ theo phạm vi. Số node, quan hệ và thời gian dựng cần lấy từ một lần chạy có log; phiên minh họa của báo cáo chưa kiểm luồng này.'
        elif 'Dịch câu (D33): bảng dict_text_translations' in t:
            p.text='V39 tạo dict_text_translations và cấu hình dictionary_translate_hourly_limit cho thiết kế dịch trước đây. Các đối tượng schema còn tồn tại; dịch câu HY-MT local hiện tại không sử dụng bộ nhớ dịch hoặc quota này.'
        elif 'Sơ đồ tổng quan chia 40 bảng' in t:
            p.text='Sơ đồ này trình bày 40 bảng của các phân hệ có trước lớp học, chia theo bảy nhóm chức năng. Mười bảng lớp học được bổ sung ở V40–V42 và mô tả riêng trong phần thiết kế lớp học phía sau; tổng schema hiện tại là 50 bảng nghiệp vụ. Các sơ đồ và bảng chi tiết dưới đây giữ cách nhóm để thuận tiện đối chiếu.'
        elif 'âm thanh không rời máy người học' in t:
            p.text=t.replace('Toàn bộ xử lý âm thanh nằm ở trình duyệt theo quyết định thiết kế “âm thanh không rời máy người học”.','Ứng dụng thực hiện giao diện thu âm và xử lý cao độ trong trình duyệt; không tải file âm thanh lên backend. SpeechRecognition có thể dựa vào dịch vụ nhận dạng bên ngoài của trình duyệt.').replace('âm thanh không rời máy người học','ứng dụng không tải file âm thanh lên backend; dịch vụ nhận dạng của trình duyệt có thể xử lý bên ngoài')
    # Dùng hệ caption và numbering có sẵn để danh mục Hình/Bảng cập nhật đầy đủ.
    for p in doc.paragraphs:
        if p.style.name=='Caption' and p.text.startswith('Hình '):
            p.text=re.sub(r'^Hình\s+\d+\.\d+\s+','',p.text);p.style=doc.styles['Hình']
            p.paragraph_format.keep_with_next=False
    last_heading='Dữ liệu và thông số'
    chapter_started=False
    for element in list(doc.element.body):
        if element.tag==qn('w:p'):
            p=Paragraph(element,doc._body)
            if p.style.name.startswith('Heading') and p.text:last_heading=p.text
            if p.style.name=='Heading 1':chapter_started=True
        elif element.tag==qn('w:tbl'):
            if not chapter_started:continue
            prev=element.getprevious();has_caption=False
            for _ in range(4):
                if prev is None:break
                if prev.tag!=qn('w:p'):break
                pp=Paragraph(prev,doc._body)
                if pp.style.name=='Bảng':has_caption=True;break
                if pp.text.strip():break
                prev=prev.getprevious()
            if not has_caption:
                cp=doc.add_paragraph('Tổng hợp '+last_heading[0].lower()+last_heading[1:],style='Bảng')
                cp.paragraph_format.keep_with_next=True;element.addprevious(cp._p)
    for sty in ['Hình','Bảng']:
        doc.styles[sty].font.color.rgb=RGBColor(0,0,0)
        doc.styles[sty].paragraph_format.space_before=Pt(5)
        doc.styles[sty].paragraph_format.space_after=Pt(6)
