const root='D:/University/PBL6/pbl6/docs/srs_revision/';
const s=JSON.parse(fs.readFileSync(root+'demo_state.json'));
const shots=[['03_decks','/decks'],['04_deck','/decks/'+s.deck.id],['05_editor','/decks/'+s.deck.id+'/edit'],['06_study','/decks/'+s.deck.id+'/study'],['07_classrooms','/classrooms'],['08_classroom','/classrooms/'+s.classroom.id],['09_library','/library'],['10_dictionary','/dictionary?q='+encodeURIComponent('学生')],['11_graph','/graph?q='+encodeURIComponent('時')],['12_roadmap','/roadmap'],['13_extractions','/extractions']];
for(const [name,url] of shots){
 await page.goto('http://127.0.0.1:5173'+url);
 await page.waitForTimeout(url.includes('dictionary')||url.includes('graph')?5000:1400);
 await page.screenshot({path:root+'screenshots/'+name+'.png'});
 fs.writeFileSync(root+'screenshots/'+name+'.txt',await page.locator('body').innerText());
 console.log(name, (await page.locator('body').innerText()).slice(-450));
}
