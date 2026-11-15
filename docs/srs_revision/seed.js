const root='D:/University/PBL6/pbl6/docs/srs_revision/';
fs.mkdirSync(root+'screenshots',{recursive:true});
await page.goto('http://127.0.0.1:5173/login');
await page.waitForTimeout(1200);
await page.locator('form').screenshot({path:root+'screenshots/01_login.png'});
const password='DemoNihon2026!';
let accounts={};
for(const [key,fullName] of [['teacher','Giáo viên minh họa'],['student','Học viên minh họa']]){
 const email=key+'-srs-1109@example.test';
 try{await api('/auth/register',{email,password,fullName})}catch(e){if(!e.message.includes('đã'))throw e;}
 accounts[key]=await api('/auth/login',{email,password});
 accounts[key].email=email;
}
let admin=await api('/auth/login',{email:'superadmin@nihongen.local',password:'superadmin'});
admin=await api('/auth/password',{currentPassword:'superadmin',newPassword:password},admin.accessToken,'PUT');
accounts.admin=admin;
const me=await api('/auth/me',null,accounts.teacher.accessToken);
await api('/admin/users/'+me.id,{premium:true},admin.accessToken,'PATCH');
let folder=await api('/folders',{title:'Tiếng Nhật N5',level:'N5'},accounts.teacher.accessToken);
const vocab=[['学生','がくせい','Học sinh, sinh viên','HỌC SINH'],['先生','せんせい','Thầy cô giáo','TIÊN SINH'],['学校','がっこう','Trường học','HỌC HIỆU'],['日本','にほん','Nhật Bản','NHẬT BẢN'],['本','ほん','Sách','BẢN'],['図書館','としょかん','Thư viện','ĐỒ THƯ QUÁN'],['勉強','べんきょう','Học tập','MIỄN CƯỠNG'],['友達','ともだち','Bạn bè','HỮU ĐẠT']];
let deck=await api('/decks',{title:'Bài 1 — Trường học và học tập',description:'Bộ dữ liệu minh họa cho báo cáo PBL6',level:'N5',folderId:folder.id,cards:vocab.map(([term,reading,meaning,hanViet])=>({term,reading,meaning,hanViet}))},accounts.teacher.accessToken);
let classroom=await api('/classrooms',{name:'Tiếng Nhật N5 — Lớp minh họa',description:'Học từ vựng, ôn tập và kiểm tra theo từng buổi học.',jlptLevel:'N5',privacy:'PRIVATE',maxStudents:30,lessons:[{orderIndex:1,title:'Buổi 1 — Trường học và học tập',scheduledDate:'2026-11-09',deckIds:[deck.id]},{orderIndex:2,title:'Buổi 2 — Ôn tập từ vựng',scheduledDate:'2026-11-11',deckIds:[deck.id]}]},accounts.teacher.accessToken);
await api('/classrooms/join',{code:classroom.code},accounts.student.accessToken);
let student=await api('/auth/me',null,accounts.student.accessToken);
await api('/classrooms/'+classroom.id+'/members/'+student.id+'/approve',{},accounts.teacher.accessToken);
let quiz=await api('/classrooms/'+classroom.id+'/quizzes',{title:'Kiểm tra từ vựng buổi 1',lessonId:classroom.lessons[0].id,durationMinutes:15,questionCount:5,deckIds:[deck.id]},accounts.teacher.accessToken);
// Dữ liệu thông báo chỉ được tạo trong PostgreSQL thử nghiệm cô lập.
await api('/classrooms/'+classroom.id+'/announcements',{title:'Hướng dẫn học buổi 1',content:'Học 8 từ vựng về trường học, ôn bằng flashcard và hoàn thành bài kiểm tra buổi 1.',isPinned:true},accounts.teacher.accessToken);
fs.writeFileSync(root+'demo_state.json',JSON.stringify({accounts,folder,deck,classroom,quiz},null,2));
await page.evaluate(a=>{localStorage.setItem('accessToken',a.accessToken);localStorage.setItem('refreshToken',a.refreshToken);localStorage.setItem('userEmail',a.email)},accounts.teacher);
await page.goto('http://127.0.0.1:5173/');
await page.waitForTimeout(2000);
console.log(await page.locator('body').innerText());
await page.screenshot({path:root+'screenshots/02_dashboard.png'});
