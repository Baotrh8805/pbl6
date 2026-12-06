const root='D:/University/PBL6/pbl6/docs/srs_revision/';
await page.screenshot({path:root+'screenshots/25_translation.png'});
fs.writeFileSync(root+'screenshots/25_translation.txt',await page.locator('body').innerText());
console.log('Saved live translation view.');
