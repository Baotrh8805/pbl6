from PIL import Image, ImageDraw, ImageFont
from pathlib import Path
import math
OUT=Path(__file__).parent/'diagrams'; OUT.mkdir(exist_ok=True)
FONT='C:/Windows/Fonts/arial.ttf'
BOLD='C:/Windows/Fonts/arialbd.ttf'
def font(n=31,b=False): return ImageFont.truetype(BOLD if b else FONT,n)
def wrap(d,text,f,maxw):
    result=[]
    for line in text.split('\n'):
        s=''
        for w in line.split():
            if d.textlength(s+' '+w,font=f)>maxw and s: result.append(s);s=w
            else:s=(s+' '+w).strip()
        result.append(s)
    return result
def box(d,xy,text,fill='#eef5fa',size=30):
    x,y,w,h=xy;d.rounded_rectangle((x,y,x+w,y+h),radius=13,fill=fill,outline='#526b7b',width=3)
    lines=wrap(d,text,font(size),w-32); lh=size+9
    yy=y+(h-len(lines)*lh)/2
    for s in lines: d.text((x+w/2,yy),s,font=font(size),fill='#172c3d',anchor='mt');yy+=lh
def arrow(d,a,b,label=None,color='#35576b',dashed=False):
    if dashed:
        dist=math.dist(a,b);n=max(1,int(dist/14))
        for i in range(0,n,2): d.line((a[0]+(b[0]-a[0])*i/n,a[1]+(b[1]-a[1])*i/n,a[0]+(b[0]-a[0])*min(i+1,n)/n,a[1]+(b[1]-a[1])*min(i+1,n)/n),fill=color,width=3)
    else:d.line((*a,*b),fill=color,width=4)
    ang=math.atan2(b[1]-a[1],b[0]-a[0]);d.polygon([b,(b[0]-20*math.cos(ang-.4),b[1]-20*math.sin(ang-.4)),(b[0]-20*math.cos(ang+.4),b[1]-20*math.sin(ang+.4))],fill=color)
    if label:d.text(((a[0]+b[0])/2,(a[1]+b[1])/2-24),label,font=font(25),fill=color,anchor='mm')
def canvas(title,w=1800,h=1250):
    im=Image.new('RGB',(w,h),'white');d=ImageDraw.Draw(im)
    d.text((w/2,42),title,font=font(38,True),anchor='mm',fill='#142c3f')
    return im,d
def sequence(name,title,actors,steps):
    h=230+len(steps)*95;im,d=canvas(title,h=h)
    xs=[150+i*1500/(len(actors)-1) for i in range(len(actors))]
    for x,a in zip(xs,actors):
        box(d,(x-138,90,276,90),a,size=28)
        for y in range(185,h-40,23): d.line((x,y,x,y+12),fill='#9aabb7',width=2)
    for i,(a,b,label) in enumerate(steps):
        y=235+i*95
        arrow(d,(xs[a],y),(xs[b],y),dashed=label.startswith('←'))
        lines=wrap(d,f'{i+1}. '+label.lstrip('← '),font(28),max(280,abs(xs[a]-xs[b])-20))
        for j,line in enumerate(lines):
            xx=(xs[a]+xs[b])/2; yy=y-15-(len(lines)-j-1)*32
            bb=d.textbbox((xx,yy),line,font=font(28),anchor='mb'); d.rectangle((bb[0]-5,bb[1]-3,bb[2]+5,bb[3]+3),fill='white');d.text((xx,yy),line,font=font(28),anchor='mb',fill='#172c3d')
    im.save(OUT/(name+'.png'))
def flow(name,title,rows,foot=''):
    im,d=canvas(title,h=220+len(rows)*210)
    for i,row in enumerate(rows):
        y=100+i*210;n=len(row);w=(1680-(n-1)*90)/n
        for j,t in enumerate(row):
            x=60+j*(w+90);box(d,(x,y,w,155),t,size=32)
            if j<n-1:arrow(d,(x+w,y+78),(x+w+90,y+78))
        if i<len(rows)-1:arrow(d,(900,y+155),(900,y+210))
    if foot:
        for i,line in enumerate(wrap(d,foot,font(27),1680)):d.text((60,110+len(rows)*210+i*34),line,font=font(27),fill='#334d5e')
    im.save(OUT/(name+'.png'))
sequence('translation','Dịch câu Nhật Việt bằng mô hình HY MT local',
 ['Người học','React','Spring Boot','FastAPI','HY MT local'],[
 (0,1,'Nhập câu và bấm Dịch hoặc Ctrl Enter'),(1,2,'POST /api/dictionary/translate'),(2,3,'POST /api/dict/translate-text; không cache'),
 (3,4,'Chọn runtime hợp lệ: CUDA hoặc llama.cpp / PyTorch'),(4,3,'← Nhận lượt suy luận hoặc BUSY'),(3,4,'Tách câu; sinh bản dịch trong hạn chót 150 s'),
 (4,3,'← Bản dịch đầy đủ hoặc lý do thất bại'),(3,2,'← Phân tích Sudachi; tokens, engine=local'),(2,1,'← Áp nghĩa Việt từ điển; state; cached=false'),(1,0,'Hiển thị bản dịch và bảng phân tích câu')])
sequence('class_create','Tạo lớp học và học liệu từ giáo trình',
 ['Giáo viên','CreateClassroomModal','Parser trình duyệt','DeckService','ClassroomService'],[
 (0,1,'Chọn file và thông tin lớp'),(1,2,'parseCurriculumFromFile(file)'),(2,1,'← MINNA_1 / TEXT_PARSED / GENERIC_EXTRACTED'),(1,0,'Cho xem và sửa thẻ từng bài'),
 (0,1,'Chốt danh sách bài và thẻ'),(1,3,'Tạo lần lượt bộ thẻ cho các bài'),(3,1,'← Các deckId đã lưu PostgreSQL'),(1,4,'POST classrooms với lessons và deckIds'),
 (4,1,'← Kiểm Premium; lưu lớp, giáo viên, buổi học'),(1,0,'Đi tới trang chi tiết lớp')])
sequence('class_join','Tham gia và duyệt thành viên lớp riêng tư',
 ['Học viên','React','ClassroomService','PostgreSQL','Giáo viên'],[
 (0,1,'Nhập mã lớp'),(1,2,'POST classrooms/join'),(2,3,'Tìm mã; kiểm thành viên và sĩ số'),(3,2,'← Lớp PRIVATE và chưa tham gia'),(2,3,'Lưu STUDENT / PENDING'),
 (2,1,'← Chờ giáo viên duyệt'),(4,2,'GET pending-members'),(2,4,'← Danh sách yêu cầu của lớp sở hữu'),(4,2,'POST members/{uid}/approve'),(2,3,'Kiểm chủ lớp; cập nhật APPROVED'),(0,2,'GET classrooms/{id}'),(2,0,'← Cho xem nội dung khi đã được duyệt')])
sequence('class_quiz','Phát đề và chấm bài kiểm tra lớp học',
 ['Học viên','React','ClassroomQuizService','PostgreSQL'],[
 (0,1,'Bắt đầu bài kiểm tra'),(1,2,'POST quizzes/{id}/start'),(2,3,'Kiểm thành viên; đọc bộ thẻ và dải thẻ'),(2,3,'Lưu snapshot câu hỏi và đáp án đúng'),(2,1,'← attemptId, câu hỏi không có đáp án đúng'),
 (0,1,'Chọn phương án; chuyển câu; nộp bài'),(1,2,'POST submit: attemptId, answers, timeSpentSeconds'),(2,3,'Đọc snapshot; kiểm người dùng và quiz'),(2,3,'Lưu điểm và chi tiết bài nộp; xóa attempt'),(2,3,'Nếu gắn buổi: hoàn thành và giữ điểm cao nhất'),(2,1,'← Điểm phần trăm và giải thích từng câu'),(1,0,'Màn hình kết quả')])
flow('architecture','Kiến trúc triển khai và ranh giới dữ liệu',[
 ['Trình duyệt\nReact 19 + TypeScript\nCanvas, WebAudio, Web Speech','REST / JSON qua /api\nJWT access + refresh\nVite proxy khi phát triển'],
 ['Spring Boot 3.5\nPhân quyền và nghiệp vụ\nGiao dịch, lịch ôn, lớp học','PostgreSQL\nFlyway V1 đến V42\nDữ liệu người học'],
 ['FastAPI\nX-Internal-Key\nOCR, NLP, từ điển, mô hình','Dữ liệu local\nJMdict, Unihan, KanjiVG\nHY-MT, ViHSD, HLR'],
 ['Gemini và SMTP\nCác tác vụ được cấu hình\nDịch câu không gọi Gemini','Neo4j tùy chọn\nAPI GraphRAG và Admin\nKhông dùng cho trang /graph']])
flow('curriculum','Các nhánh xử lý giáo trình trong frontend',[
 ['Đầu vào\nTên file, loại MIME, dung lượng\nNội dung TXT nếu đọc được'],
 ['Tên chứa tập 1, minna, n5, bản dịch hoặc ngữ pháp','MINNA_1\nTrả 25 bài Minna lưu trong code'],
 ['TXT có từ hai chương có thẻ\nNhận tiêu đề và dấu phân cách','TEXT_PARSED\nreading = term\nmeaning = các phần còn lại'],
 ['Không thỏa hai nhánh trên\nFile lớn hơn 2 MiB hay không','GENERIC_EXTRACTED\nChọn 25 hoặc 12 bài Minna'],
 ['Xem trước và chỉnh sửa\nTạo bộ thẻ qua API','Lưu lớp và liên kết buổi học\nKhông OCR PDF ở parser này']])
flow('membership','Trạng thái tham gia lớp học',[
 ['Chưa tham gia\nGửi mã hợp lệ\nKiểm số thành viên APPROVED'],
 ['PUBLIC\nTự động APPROVED','PRIVATE\nGhi PENDING'],
 ['APPROVED\nXem lớp và học liệu\nLàm quiz, xem bảng tin','PENDING\nChưa xem nội dung\nGiáo viên duyệt hoặc từ chối'],
 ['Chủ lớp được tạo thành\nTEACHER và APPROVED','Từ chối hoặc gỡ thành viên\nThao tác thuộc chủ lớp']])
flow('kanji','Sơ đồ chữ Hán hiện hành tại trang graph',[
 ['Nhập chữ, từ hoặc âm Hán Việt\nTối đa 32 ký tự'],
 ['KnowledgeGraphPage\nword / structure / compounds','KanjiDiagramService\nBackend NLP proxy và cache'],
 ['FastAPI kanji-info/diagram\nDựng node và cạnh từ dữ liệu','kanji_parts.csv + Unihan\nJLPT + JMdict + nghĩa Việt'],
 ['Canvas và bảng chi tiết\nChọn node, đổi tâm, mở thêm tầng','Thêm từ vào bộ thẻ\nNghe cách đọc và xem từ ghép']])
flow('srs','Hai tầng xử lý khi ôn tập flashcard',[
 ['Trong phiên học React\nMới / Ôn / Học lại\nĐổi chiều và xáo thẻ','Chấm again / hard / good / easy\nGửi cardId và reactionMs'],
 ['ReviewService\nKiểm quyền truy cập\nGhi review_logs','SrsService.schedule\nTính ease, intervalDays và dueAt'],
 ['HLR khả dụng\nDự đoán quên thì phanh lịch','HLR thiếu hoặc lỗi\nDùng lịch SM-2 cải tiến'],
 ['Trả lịch server về React\nCập nhật gợi ý ngày ôn','Nút Lại\nĐưa thẻ lại trong phiên\nKhông đồng nghĩa dueAt bằng 0']])
flow('class_erd','Quan hệ dữ liệu lớp học và học liệu',[
 ['users\nid PK','classrooms\nid PK, owner_id FK users'],
 ['classroom_members\nclassroom_id FK, user_id FK\nUNIQUE lớp và người dùng','classroom_lessons\nclassroom_id FK\norder_index, scheduled_date'],
 ['classroom_lesson_decks\nlesson_id FK, deck_id FK\nUNIQUE buổi và bộ thẻ','classroom_lesson_progress\nlesson_id FK, user_id FK\nUNIQUE buổi và người dùng'],
 ['classroom_announcements\nclassroom_id FK, author_id FK','classroom_announcement_comments\nannouncement_id FK, user_id FK']])
flow('quiz_erd','Quan hệ dữ liệu bài kiểm tra lớp học',[
 ['classrooms\nLớp sở hữu bài kiểm tra','classroom_lessons\nBuổi học liên kết tùy chọn'],
 ['classroom_quizzes\nid PK, classroom_id FK, lesson_id FK\ndeck_ids JSONB, card_range, question_count'],
 ['classroom_quiz_attempts\nid UUID PK\nquiz_id, classroom_id, user_id FK\nitems_json giữ đáp án phía server','classroom_quiz_submissions\nid BIGSERIAL PK\nquiz_id, classroom_id, user_id FK\nscore, answers_json, completed_at'],
 ['Nộp bài thành công\nXóa attempt; lưu submission','Có lesson_id\nCập nhật tiến độ buổi học\nGiữ quiz_score cao nhất']])
flow('class_uc','Use case phân hệ lớp học',[
 ['Giáo viên\nUSER có Premium khi tạo lớp','Học viên\nUSER có tư cách thành viên'],
 ['UC061 Tạo lớp\nUC062 Chuẩn bị giáo trình','UC063 Tham gia và duyệt\nUC064 Quản lý buổi học'],
 ['UC065 Tạo và quản lý bài kiểm tra\nUC067 Theo dõi tiến độ','UC066 Làm và nộp quiz\nUC068 Tương tác bảng tin'],
 ['Spring Boot kiểm chủ lớp\nCSDL lưu trạng thái và kết quả','FastAPI không xử lý parser giáo trình\nParser chạy trong trình duyệt']])
def er_class():
    im,d=canvas('Quan hệ khóa ngoại lớp học và học liệu',h=1450)
    nodes={
      'u':(60,120,460,180,'users\nid PK'),
      'c':(670,120,460,180,'classrooms\nid PK\nowner_id FK users'),
      'm':(1280,120,460,180,'classroom_members\nclassroom_id FK\nuser_id FK'),
      'p':(60,570,460,200,'classroom_lesson_progress\nlesson_id FK\nuser_id FK'),
      'l':(670,570,460,200,'classroom_lessons\nid PK\nclassroom_id FK'),
      'ld':(670,1040,460,180,'classroom_lesson_decks\nlesson_id FK\ndeck_id FK'),
      'd':(1280,1040,460,180,'decks\nid PK')}
    arrow(d,(520,210),(670,210),'1 : N')
    arrow(d,(1130,210),(1280,210),'1 : N')
    arrow(d,(900,300),(900,570),'1 : N')
    arrow(d,(290,300),(290,570),'1 : N')
    arrow(d,(670,670),(520,670),'1 : N')
    arrow(d,(900,770),(900,1040),'1 : N')
    arrow(d,(1280,1130),(1130,1130),'1 : N')
    # FK user_id của members được nối qua hành lang riêng, không xuyên thực thể.
    d.line((290,120,290,85,1510,85,1510,120),fill='#35576b',width=3)
    arrow(d,(1510,85),(1510,120))
    for x,y,w,h,t in nodes.values():box(d,(x,y,w,h),t,size=30)
    d.text((70,1310),'Mũi tên từ bảng được tham chiếu tới bảng chứa khóa ngoại; mỗi quan hệ là 1 : N.',font=font(29),fill='#334d5e')
    d.text((70,1360),'UNIQUE: members(lớp, người); lesson_decks(buổi, bộ thẻ); progress(buổi, người).',font=font(29),fill='#334d5e')
    im.save(OUT/'class_erd.png')
def er_quiz():
    im,d=canvas('Quan hệ khóa ngoại bài kiểm tra lớp học',h=1380)
    box(d,(90,120,620,180),'classrooms\nid PK',size=34)
    box(d,(1090,120,620,180),'classroom_lessons\nid PK',size=34)
    box(d,(590,480,620,210),'classroom_quizzes\nid PK\nclassroom_id FK, lesson_id FK nullable',size=32)
    arrow(d,(400,300),(700,480),'1 : N')
    arrow(d,(1400,300),(1100,480),'1 : N')
    box(d,(80,890,740,250),'classroom_quiz_attempts\nid UUID PK, quiz_id FK\nclassroom_id FK, user_id FK\nitems_json, expires_at',size=32)
    box(d,(980,890,740,250),'classroom_quiz_submissions\nid BIGSERIAL PK, quiz_id FK\nclassroom_id FK, user_id FK, lesson_id FK\nscore, answers_json, completed_at',size=31)
    arrow(d,(750,690),(450,890),'1 : N')
    arrow(d,(1050,690),(1350,890),'1 : N')
    for i,t in enumerate(['Các FK classroom_id tham chiếu classrooms; các FK user_id tham chiếu users.',
       'lesson_id trong quizzes/submissions là tùy chọn, tham chiếu classroom_lessons.',
       'Không có FK từ submission sang attempt: nộp bài lưu kết quả rồi xóa attempt.']):
        d.text((75,1200+i*48),t,font=font(29),fill='#334d5e')
    im.save(OUT/'quiz_erd.png')
def architecture():
    im,d=canvas('Kiến trúc và hướng gọi giữa các thành phần',h=1500)
    boxes=[(660,120,480,180,'Trình duyệt React\nCanvas, WebAudio, Web Speech'),(660,520,480,210,'Spring Boot\nJWT, quyền và nghiệp vụ\nBộ thẻ, SRS, quiz, lớp học'),(660,1030,480,220,'FastAPI\nOCR, NLP, từ điển\nHY-MT, ViHSD, HLR'),(50,520,470,210,'PostgreSQL\n50 bảng nghiệp vụ\nFlyway V1 đến V42'),(50,1030,470,180,'SMTP\nEmail theo cấu hình'),(1300,230,450,190,'Neo4j tùy chọn\nAPI graph và GraphRAG'),(1300,670,450,180,'Gemini tùy cấu hình\nOCR dự phòng, nghĩa\nKhông dịch câu HY-MT'),(1300,1090,450,210,'Dữ liệu và model local\nJMdict, Unihan, KanjiVG\nTrọng số HY-MT')]
    arrow(d,(900,300),(900,520),'REST / JWT')
    arrow(d,(660,625),(520,625),'SQL')
    arrow(d,(900,730),(900,1030),'X-Internal-Key')
    arrow(d,(660,700),(520,1060),'Gửi email')
    arrow(d,(1140,1140),(1300,1195),'Đọc dữ liệu')
    arrow(d,(1140,1050),(1300,820),'API')
    d.line((1140,1110,1210,1110,1210,325),fill='#35576b',width=4);arrow(d,(1210,325),(1300,325),'Bolt')
    for x,y,w,h,t in boxes:box(d,(x,y,w,h),t,size=32)
    for i,t in enumerate(['Mũi tên biểu thị hướng gọi, không biểu thị việc các dịch vụ dùng chung một cơ sở dữ liệu.',
       'PostgreSQL do backend quản lý; ai-service đọc dữ liệu ngôn ngữ và nối Neo4j khi cần.',
       'Sơ đồ chữ Hán trên /graph lấy dữ liệu local qua backend, không gọi Neo4j.']):d.text((60,1310+i*47),t,font=font(28),fill='#334d5e')
    im.save(OUT/'architecture.png')
sequence('graph_api','API dựng và đồng bộ đồ thị Neo4j',
 ['Quản trị / tác vụ','Backend graph','PostgreSQL','FastAPI graph','Neo4j'],[
 (0,1,'Yêu cầu dựng hoặc đồng bộ'),(1,2,'Đọc dữ liệu người học theo phạm vi'),(2,1,'← Các trang dữ liệu nghiệp vụ'),(1,3,'Gửi batch cùng khóa nội bộ'),(3,4,'MERGE node và quan hệ theo run'),(4,3,'← Thống kê xử lý'),(3,1,'← Trạng thái dựng / đồng bộ'),(1,0,'← Kết quả hoặc lỗi không khả dụng')])
sequence('graphrag_api','API hỏi đáp GraphRAG còn trong mã nguồn',
 ['Người gọi API','Backend','FastAPI RAG','Neo4j và từ điển','Gemini tùy chọn'],[
 (0,1,'POST graph/ask với câu hỏi'),(1,2,'Xác thực phạm vi và giới hạn lượt'),(2,3,'Nhận diện thực thể; lấy ngữ cảnh'),(3,2,'← Mẩu đồ thị và văn bản liên quan'),(2,4,'Nếu khả dụng: sinh theo ngữ cảnh có nguồn'),(4,2,'← Câu trả lời hoặc lỗi dịch vụ'),(2,1,'← Câu trả lời / mẫu; sources; subgraph'),(1,0,'← Hợp đồng JSON; không có tab UI hiện hành')])
def membership():
    im,d=canvas('Trạng thái thành viên khi tham gia lớp học',h=1300)
    box(d,(500,110,800,150),'Chưa tham gia\nMã hợp lệ và còn chỗ theo số APPROVED')
    box(d,(80,400,700,150),'Lớp PUBLIC\nTự động APPROVED')
    box(d,(1020,400,700,150),'Lớp PRIVATE\nTạo yêu cầu PENDING')
    arrow(d,(680,260),(430,400),'PUBLIC')
    arrow(d,(1120,260),(1370,400),'PRIVATE')
    box(d,(80,800,700,170),'APPROVED\nĐược truy cập học liệu và chức năng lớp')
    box(d,(1020,800,700,170),'Yêu cầu bị từ chối\nKhông được truy cập lớp')
    arrow(d,(430,550),(430,800))
    arrow(d,(1250,550),(650,800),'Chủ lớp duyệt')
    arrow(d,(1470,550),(1470,800),'Chủ lớp từ chối')
    for i,t in enumerate(['Chủ lớp được tạo sẵn thành thành viên TEACHER / APPROVED khi tạo lớp.',
       'Thành viên PENDING chưa được đọc nội dung lớp; chủ lớp có thể gỡ thành viên.',
       'TEACHER / STUDENT là vai trò trong lớp, không phải vai trò hệ thống.']):
        d.text((70,1080+i*50),t,font=font(30),fill='#334d5e')
    im.save(OUT/'membership.png')
def usecases(name,title,labels,left,right):
    im,d=canvas(title,h=1750)
    d.rectangle((350,95,1450,1620),outline='#526b7b',width=3)
    def actor(x,label):
        d.ellipse((x-27,680,x+27,734),outline='#35576b',width=4)
        d.line((x,734,x,830),fill='#35576b',width=4)
        d.line((x-55,770,x+55,770),fill='#35576b',width=4)
        d.line((x,830,x-45,900),fill='#35576b',width=4)
        d.line((x,830,x+45,900),fill='#35576b',width=4)
        for i,t in enumerate(label.split('\n')):d.text((x,930+i*40),t,font=font(29),anchor='mm',fill='#172c3d')
    actor(150,left[0]);actor(1650,right[0])
    ys=[190+i*145 for i in range(len(labels))]
    for idx in left[1]:d.line((205,770,500,ys[idx]),fill='#98aab7',width=2)
    for idx in right[1]:d.line((1595,770,1300,ys[idx]),fill='#98aab7',width=2)
    for y,t in zip(ys,labels):
        d.ellipse((500,y-57,1300,y+57),fill='#eef5fa',outline='#526b7b',width=3)
        ls=wrap(d,t,font(30),720)
        for i,s in enumerate(ls):d.text((900,y-(len(ls)-1)*19+i*38),s,font=font(30),anchor='mm',fill='#172c3d')
    d.text((900,1680),'Đường nối thể hiện tác nhân tham gia; quyền cụ thể xem đặc tả use case.',font=font(27),anchor='mm',fill='#334d5e')
    im.save(OUT/(name+'.png'))
usecases('class_uc','Use case phân hệ lớp học',[
    'UC061 Tạo lớp học','UC062 Chuẩn bị giáo trình và học liệu','UC063 Tham gia và duyệt thành viên','UC064 Quản lý buổi học và học liệu',
    'UC065 Tạo và quản lý bài kiểm tra','UC066 Làm và nộp bài kiểm tra','UC067 Theo dõi kết quả và tiến độ','UC068 Thông báo và bình luận bảng tin'],
    ('Chủ lớp\nUSER Premium',[0,1,2,3,4,5,6,7]),('Học viên\nThành viên',[2,3,5,6,7]))
usecases('learner_uc','Các nhóm chức năng trên giao diện người học',[
    'Tài khoản và hồ sơ','Bóc tách tài liệu và rà soát học liệu','Thư mục, bộ thẻ, chia sẻ và thư viện','Học lật thẻ và lịch ôn SRS','Quiz cá nhân và luyện kỹ năng',
    'Lộ trình học và theo dõi tiến độ','Từ điển, dịch câu và sơ đồ chữ Hán','Tham gia lớp, học theo buổi và làm bài','Bảng tin và kết quả lớp','Tạo lớp, học liệu và bài kiểm tra'],
    ('Người học\nUSER',list(range(9))),('Chủ lớp\nUSER Premium',[7,8,9]))
er_class();er_quiz();architecture();membership()
print('Generated',len(list(OUT.glob('*.png'))),'diagrams')
