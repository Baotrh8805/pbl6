const root='D:/University/PBL6/pbl6/docs/srs_revision/';
const s=JSON.parse(fs.readFileSync(root+'demo_state.json'));
const form=new FormData();
form.set('text','第1課 学校\n学生（がくせい）: sinh viên\n先生（せんせい）: giáo viên\n学校（がっこう）: trường học\n本（ほん）: sách\n第2課 毎日の生活\n食べる（たべる）: ăn\n飲む（のむ）: uống\n読む（よむ）: đọc\n書く（かく）: viết');
form.set('options',JSON.stringify({meaningLang:'en',extractMode:'list',levelFilter:'all',includeFurigana:true,includeHanViet:true,includeGrammar:true}));
const r=await fetch('http://localhost:8082/api/extractions',{method:'POST',headers:{Authorization:'Bearer '+s.accounts.teacher.accessToken},body:form});
const j=await r.json();console.log('extraction',r.status,j.id,j.status);
s.extraction=j;fs.writeFileSync(root+'demo_state.json',JSON.stringify(s,null,2));
