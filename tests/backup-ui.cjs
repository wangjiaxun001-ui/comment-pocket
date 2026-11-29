// Independent browser and synthetic cards; never reads the user's profile.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const page=await browser.newPage({viewport:{width:1180,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('http://localhost/**',route=>{
   const name=path.basename(new URL(route.request().url()).pathname),file=path.join(__dirname,'..',name);
   return fs.existsSync(file)?route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
  });
  await page.addInitScript(()=>{
   if(!sessionStorage.getItem('seeded')){
    localStorage.setItem('bandiaopai-pocket-v1',JSON.stringify({cards:[
     {key:'a',fields:{title:'牛仔裤的裤脚怎么搭',idea:'先解释比例\n再演示鞋型',shot:'侧面近景',note:'卡片笔记',noteTitle:'鞋裤关系'},evidence:[{text:'小个子能穿吗',replies:[{text:'可以试试高腰',author:true}],work:'搭配示例',url:'https://www.douyin.com/video/7701656133378788644'}],pinned:true,status:'planned',date:'2026/11/29'},
     {key:'b',fields:{title:'留到冬天的外套选题',idea:'记住袖口细节'},evidence:[],archived:true,status:'filmed',date:'2026/11/29'}
    ],batches:[{name:'保留原评论库',url:'local:example',rows:[]}],notes:[{title:'保留独立笔记',author:'我',text:'保留这条',url:''}],works:[]}));
    for(const card of ['a','b'])localStorage.setItem('pocket-spoken-v1:'+JSON.stringify([card,'7701656133378788644',12000,18000]),JSON.stringify({id:'7701656133378788644',s:12,e:18,t:'参考口播 '+card,title:'示例作品',note:'参考点 '+card}));
    sessionStorage.setItem('seeded','yes');
   }
  });
  await page.goto('http://localhost/index.html#saved');
  const card=key=>page.locator(`[data-card-key="${key}"]`);
  await card('a').locator('[data-edit]').click();await card('a').locator('[data-field=idea]').fill('刚改好的思路\n中文换行保留');
  await page.locator('#topicBackups summary').click();
  // Whole-library backup includes archived cards even when the list is filtered.
  await page.locator('#cardSearch').fill('牛仔裤');
  const dl=page.waitForEvent('download');await page.locator('#backupTopics').click();
  const download=await dl;assert.match(download.suggestedFilename(),/\.json$/);
  const chunks=[];for await(const chunk of await download.createReadStream())chunks.push(chunk);
  const bytes=Buffer.concat(chunks),backup=JSON.parse(bytes.toString('utf8'));
  assert.equal(backup.cards.length,2);assert.equal(backup.clips.length,2);
  assert.equal(backup.cards.find(c=>c.key==='a').fields.idea,'刚改好的思路\n中文换行保留');
  assert.equal(backup.cards.find(c=>c.key==='b').archived,true);
  // Clear only test cards; the original independent comments and notes must survive restore.
  await page.evaluate(()=>{
   const key='bandiaopai-pocket-v1',lib=JSON.parse(localStorage.getItem(key));lib.cards=[];localStorage.setItem(key,JSON.stringify(lib));
   for(const k of Object.keys(localStorage))if(k.startsWith('pocket-spoken-v1:'))localStorage.removeItem(k);
  });await page.reload();await page.locator('[data-view=saved]').click();
  await page.locator('#topicBackups summary').click();
  const upload=async buffer=>{const chooser=page.waitForEvent('filechooser');await page.locator('#chooseTopicBackup').click();await (await chooser).setFiles({name:'选题备份.json',mimeType:'application/json',buffer})};
  await upload(bytes);await page.locator('#restoreTopicDialog').waitFor({state:'visible'});
  assert.match(await page.locator('#backupPreview').innerText(),/补充 2 张选题和 2 段/);
  await page.getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await page.evaluate(()=>model.cards.length),0);
  await upload(bytes);await page.locator('#restoreTopicDialog').waitFor({state:'visible'});
  // Force failure at the final library write, after clip writes have succeeded.
  await page.evaluate(()=>{window.realSet=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k==='bandiaopai-pocket-v1')throw Error('quota');return realSet.call(this,k,v)}});
  await page.locator('#confirmTopicRestore').click();assert.match(await page.locator('#restoreError').innerText(),/原有选题保持不变/);
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).filter(k=>k.startsWith('pocket-spoken-v1:')).length),0);
  assert.equal(await page.evaluate(()=>model.cards.length),0);
  await page.evaluate(()=>{Storage.prototype.setItem=window.realSet});
  await page.locator('#confirmTopicRestore').click();await page.locator('#restoreTopicDialog').waitFor({state:'hidden'});
  assert.equal(await page.locator('.savedcard:visible').count(),1);assert.match(await card('a').innerText(),/刚改好的思路/);
  assert.match(await card('a').innerText(),/参考口播 a/);assert.equal(await card('a').locator('[data-pin]').getAttribute('aria-pressed'),'true');
  await page.locator('#cardShelf').selectOption('archived');assert.equal(await card('b').isVisible(),true);
  assert.equal(await card('b').locator('[data-status]').inputValue(),'filmed');assert.match(await card('b').innerText(),/参考口播 b/);
  assert.equal(await page.evaluate(()=>model.notes[0].title),'保留独立笔记');assert.equal(await page.evaluate(()=>model.batches[0].name),'保留原评论库');
  // Reimport is a no-op, including when existing cards have since been edited.
  await page.evaluate(()=>{model.cards[0].fields.idea='本地后来修改';persist()});
  await upload(bytes);await page.locator('#restoreTopicDialog').waitFor({state:'visible'});
  assert.equal(await page.locator('#confirmTopicRestore').isDisabled(),true);
  await page.getByRole('button',{name:'取消',exact:true}).click();
  assert.equal(await page.evaluate(()=>model.cards[0].fields.idea),'本地后来修改');
  const before=await page.evaluate(()=>JSON.stringify(localStorage));
  await upload(Buffer.from('{broken'));await page.waitForFunction(()=>!document.querySelector('#backupStatus').textContent.includes('正在'));
  assert.equal(await page.locator('#restoreTopicDialog').isVisible(),false);
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),before);
  const future={...backup,version:999};await upload(Buffer.from(JSON.stringify(future)));await page.waitForFunction(()=>!document.querySelector('#backupStatus').textContent.includes('正在'));
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),before);
  await upload(Buffer.alloc(5*1024*1024+1));await page.waitForFunction(()=>document.querySelector('#backupStatus').textContent.includes('超过'));
  assert.equal(await page.evaluate(()=>JSON.stringify(localStorage)),before);
  await page.reload();await page.locator('[data-view=saved]').click();
  assert.match(await card('a').innerText(),/本地后来修改/);assert.match(await card('a').innerText(),/参考口播 a/);
  await page.locator('#topicBackups summary').click();
  if(process.env.SCREENSHOT)await page.screenshot({path:process.env.SCREENSHOT,fullPage:true});
  await page.setViewportSize({width:390,height:844});
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.deepEqual(errors,[]);
  console.log('PASS backup/download/restore, archived cards, drafts, references, cancellation, duplicate import, quota rollback, invalid files and mobile layout');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
