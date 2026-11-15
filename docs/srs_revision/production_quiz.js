const root='D:/University/PBL6/pbl6/docs/srs_revision/';
const s=JSON.parse(fs.readFileSync(root+'demo_state.json'));
const auth=await api('/auth/login',{email:s.accounts.student.email,password:'DemoNihon2026!'});
await page.goto('http://127.0.0.1:5173/login');
await page.evaluate(a=>{localStorage.setItem('accessToken',a.accessToken);localStorage.setItem('refreshToken',a.refreshToken)},auth);
await page.goto('http://127.0.0.1:5173/classrooms/'+s.classroom.id+'/quizzes/'+s.quiz.id);
await page.getByRole('button',{name:/Câu tiếp theo/}).waitFor();
await page.screenshot({path:root+'screenshots/18_classroom_quiz.png'});
for(let i=0;i<5;i++){
 const body=await page.locator('body').innerText();
 const card=s.deck.cards.find(c=>body.split('\n').includes(c.term));
 if(!card)throw Error('Không đọc được thẻ');
 await page.getByRole('button').filter({hasText:card.meaning}).click();
 if(i<4)await page.getByRole('button',{name:/Câu tiếp theo/}).click();
}
await page.getByRole('button',{name:/Hoàn thành & Nộp bài/}).click();
await page.getByRole('button',{name:'Nộp bài ngay',exact:true}).click();
await page.waitForTimeout(1600);
const text=await page.locator('body').innerText();console.log(text);
fs.writeFileSync(root+'screenshots/19_quiz_result.txt',text);
await page.screenshot({path:root+'screenshots/19_quiz_result.png'});
