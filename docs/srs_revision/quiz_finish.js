const root='D:/University/PBL6/pbl6/docs/srs_revision/';
const s=JSON.parse(fs.readFileSync(root+'demo_state.json'));
for(let i=0;i<5;i++){
 const body=await page.locator('body').innerText();
 const card=s.deck.cards.find(c=>body.split('\n').includes(c.term));
 if(!card) throw Error('Không nhận diện được câu hỏi hiện tại');
 await page.getByRole('button').filter({hasText:card.meaning}).click();
 if(i<4)await page.getByRole('button',{name:/Câu tiếp theo/}).click();
}
await page.getByRole('button',{name:/Nộp bài/}).click();
await page.waitForTimeout(1000);
console.log(await page.locator('body').innerText());
await page.screenshot({path:root+'screenshots/19_quiz_submit.png'});
