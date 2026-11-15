const root='D:/University/PBL6/pbl6/docs/srs_revision/';
const s=JSON.parse(fs.readFileSync(root+'demo_state.json'));
const a=await api('/auth/login',{email:s.accounts.teacher.email,password:'DemoNihon2026!'});
await page.evaluate(a=>{localStorage.setItem('accessToken',a.accessToken);localStorage.setItem('refreshToken',a.refreshToken)},a);
const form=new FormData();form.set('text','第1課 学校\n学生（がくせい）: sinh viên\n先生（せんせい）: giáo viên\n学校（がっこう）: trường học\n本（ほん）: sách\n第2課 毎日の生活\n食べる（たべる）: ăn\n飲む（のむ）: uống\n読む（よむ）: đọc\n書く（かく）: viết');
form.set('title','Lộ trình N5 — Hai nhóm từ cơ bản');form.set('days','7');form.set('dailyCap','10');form.set('studyDays','1111111');form.set('startDate','2026-11-09');form.set('options',JSON.stringify({meaningLang:'en',levelFilter:'all',extractMode:'list',includeFurigana:true,includeHanViet:true,splitChapters:true}));
let r=await fetch('http://localhost:8082/api/learning-paths',{method:'POST',headers:{Authorization:'Bearer '+a.accessToken},body:form});let result=await r.json();if(!r.ok)throw Error(JSON.stringify(result));
console.log('Path',result.id,result.status);
for(let i=0;i<30;i++){result=await api('/learning-paths/'+result.id,null,a.accessToken);if(result.status==='DRAFT'||result.status==='FAILED')break;await new Promise(r=>setTimeout(r,1000));}
await page.goto('http://127.0.0.1:5173/roadmap/'+result.id);await page.waitForTimeout(1200);
await page.screenshot({path:root+'screenshots/26_roadmap_draft.png'});
console.log('Draft',result.status);
result=await api('/learning-paths/'+result.id+'/activate',{startDate:'2026-11-09',totalDays:7,dailyCap:10,studyDays:'1111111'},a.accessToken);
await page.reload();await page.waitForTimeout(1200);
await page.screenshot({path:root+'screenshots/27_roadmap_active.png'});
fs.writeFileSync(root+'roadmap_result.json',JSON.stringify(result,null,2));
fs.writeFileSync(root+'screenshots/27_roadmap_active.txt',await page.locator('body').innerText());
console.log('Activated',result.status);
