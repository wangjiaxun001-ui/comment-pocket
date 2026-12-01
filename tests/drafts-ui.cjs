// Isolated Chromium with synthetic cards; no personal browser profile or data.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
(async()=>{
 const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'});
 try{
  const context=await browser.newContext({viewport:{width:1180,height:960}}),errors=[];
  context.on('page',p=>p.on('pageerror',e=>errors.push(e.message)));
  await context.route('http://localhost/**',route=>{
   const name=path.basename(new URL(route.request().url()).pathname),file=path.join(__dirname,'..',name);
   return fs.existsSync(file)?route.fulfill({contentType:name.endsWith('.js')?'text/javascript':name.endsWith('.css')?'text/css':'text/html',body:fs.readFileSync(file)}):route.fulfill({status:404,body:''});
  });
  await context.addInitScript(()=>{
   if(location.origin!=='http://localhost')return;
   if(!localStorage.getItem('bandiaopai-pocket-v1'))localStorage.setItem('bandiaopai-pocket-v1',JSON.stringify({cards:[
    {key:'a',fields:{title:'怎么选一条适合的牛仔裤',idea:'原来保存的思路',shot:'先拍全身'},evidence:[],date:'2026/12/1'},
    {key:'b',fields:{title:'冬天外套怎么叠穿',idea:'原来外套的思路',shot:'展示领口'},evidence:[],date:'2026/12/1'}
   ],notes:[],batches:[],works:[]}));
   Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.copied=text}}});
  });
  let page=await context.newPage();await page.goto('http://localhost/index.html#saved');
  const card=key=>page.locator(`[data-card-key="${key}"]`),edit=key=>card(key).locator('[data-edit]');
  await edit('a').click();await card('a').locator('[data-field=idea]').fill('还没写完的草稿\n先讲版型，再讲裤长');
  assert.match(await card('a').locator('[data-draft-status]').innerText(),/已自动暂存/);
  assert.equal(await page.evaluate(()=>model.cards[0].fields.idea),'原来保存的思路');
  // No render on input: cursor position and composition text stay in the editor.
  await card('a').locator('[data-field=idea]').evaluate(el=>{el.setSelectionRange(4,4);el.dispatchEvent(new CompositionEvent('compositionstart'));el.dispatchEvent(new InputEvent('input',{bubbles:true,isComposing:true,data:'中'}));el.dispatchEvent(new CompositionEvent('compositionend'))});
  assert.equal(await card('a').locator('[data-field=idea]').evaluate(el=>el.selectionStart),4);
  await edit('b').click();await card('b').locator('[data-field=idea]').fill('另一张卡的草稿');
  await page.reload();await page.locator('[data-view=saved]').click();
  assert.match(await card('a').innerText(),/还没写完的草稿/);assert.match(await card('b').innerText(),/另一张卡的草稿/);
  assert.match(await card('a').locator('[data-draft-status]').innerText(),/已恢复/);
  await card('a').locator('[data-copy]').click();assert.match(await page.evaluate(()=>copied),/先讲版型，再讲裤长/);
  // Closing and opening a page in the same browser retains both drafts.
  await page.close();page=await context.newPage();await page.goto('http://localhost/index.html#saved');
  assert.match(await card('a').innerText(),/还没写完的草稿/);
  await edit('a').click();await edit('a').click();
  assert.equal(await page.evaluate(()=>draftStore.read('a')),null);assert.ok(await page.evaluate(()=>draftStore.read('b')));
  await page.reload();assert.match(await card('a').innerText(),/还没写完的草稿/);
  assert.equal(await card('a').locator('[data-draft-status]').innerText(),'');
  // Deleting all text is still a draft, not a reason to recover obsolete text.
  await edit('b').click();await card('b').locator('[data-field=idea]').fill('');
  await page.reload();await edit('b').click();assert.equal(await card('b').locator('[data-field=idea]').inputValue(),'');
  await card('b').locator('[data-archive]').click();assert.equal(await page.evaluate(()=>draftStore.read('b')),null);
  await page.locator('#cardShelf').selectOption('archived');await card('b').locator('[data-archive]').click();await page.locator('#cardShelf').selectOption('active');
  // Failed auto-save is reported honestly; current input remains copyable and the last draft survives.
  await edit('a').click();await card('a').locator('[data-field=idea]').fill('最后成功暂存的版本');
  await page.evaluate(()=>{window.realSet=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw Error('full')}});
  await card('a').locator('[data-field=idea]').fill('空间不足时仍保留在编辑框');
  assert.doesNotMatch(await card('a').locator('[data-draft-status]').innerText(),/已自动暂存/);
  assert.equal(await card('a').locator('[data-field=idea]').inputValue(),'空间不足时仍保留在编辑框');
  await card('a').locator('[data-copy]').click();assert.match(await page.evaluate(()=>copied),/空间不足时/);
  await page.evaluate(()=>{Storage.prototype.setItem=window.realSet});await page.reload();assert.match(await card('a').innerText(),/最后成功暂存/);
  // A later saved version is shown first; the old draft must be explicitly opened.
  await page.evaluate(()=>{const key='bandiaopai-pocket-v1',lib=JSON.parse(localStorage.getItem(key));lib.cards[0].fields.idea='另一个页面后来保存的内容';localStorage.setItem(key,JSON.stringify(lib))});
  await page.reload();assert.match(await card('a').locator('.card-idea').innerText(),/另一个页面后来保存/);
  assert.equal(await card('a').locator('[data-view-draft]').isVisible(),true);
  await card('a').locator('[data-view-draft]').click();assert.equal(await card('a').locator('[data-field=idea]').inputValue(),'最后成功暂存的版本');
  assert.equal(await page.evaluate(()=>model.cards[0].fields.idea),'另一个页面后来保存的内容');
  page.once('dialog',dialog=>dialog.accept());await edit('a').click();assert.equal(await page.evaluate(()=>draftStore.read('a')),null);
  // An update arriving while editing must also be checked at Save, before storage events.
  await edit('a').click();await card('a').locator('[data-field=idea]').fill('本页还在写的文字');
  await page.evaluate(()=>{const key='bandiaopai-pocket-v1',lib=JSON.parse(localStorage.getItem(key));lib.cards[0].fields.idea='另一页刚保存的新稿';localStorage.setItem(key,JSON.stringify(lib))});
  await card('a').locator('[data-field=idea]').focus();
  await page.evaluate(()=>window.dispatchEvent(new StorageEvent('storage',{key:'bandiaopai-pocket-v1',newValue:localStorage.getItem('bandiaopai-pocket-v1')})));
  assert.equal(await card('a').locator('[data-field=idea]').evaluate(el=>document.activeElement===el),true);
  let conflictShown=false;page.once('dialog',dialog=>{conflictShown=true;return dialog.dismiss()});
  await edit('a').click();assert.equal(conflictShown,true);
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bandiaopai-pocket-v1')).cards[0].fields.idea),'另一页刚保存的新稿');
  assert.equal(await card('a').locator('[data-field=idea]').inputValue(),'本页还在写的文字');
  page.once('dialog',dialog=>dialog.accept());await edit('a').click();
  // Saving this page must not clear a different draft just written by another page.
  await edit('b').click();await card('b').locator('[data-field=idea]').fill('本页准备保存的外套思路');
  await page.evaluate(()=>{const c=model.cards.find(c=>c.key==='b');draftStore.write('b',{...c.fields,idea:'另一页较新的外套草稿'},c.fields)});
  await edit('b').click();assert.equal(await page.evaluate(()=>draftStore.read('b').fields.idea),'另一页较新的外套草稿');
  assert.equal(await page.evaluate(()=>model.cards.find(c=>c.key==='b').fields.idea),'本页准备保存的外套思路');
  // New idea form is independent, survives a close/reload, and clears after successful creation.
  await page.locator('#newCard').click();await page.locator('#newCardTitle').fill('品牌故事的开头');
  await page.locator('#newCardIdea').fill('写到一半\n先从一个人物讲起');
  await page.getByRole('button',{name:'关闭新建选题',exact:true}).click();await page.reload();await page.locator('#newCard').click();
  assert.equal(await page.locator('#newCardTitle').inputValue(),'品牌故事的开头');assert.match(await page.locator('#newCardDraftStatus').innerText(),/恢复/);
  await page.locator('#newCardForm button.primary').click();assert.equal(await page.evaluate(()=>draftStore.readNew()),null);
  await page.reload();await page.locator('#newCard').click();assert.equal(await page.locator('#newCardTitle').inputValue(),'');
  await page.getByRole('button',{name:'关闭新建选题',exact:true}).click();assert.equal(await page.evaluate(()=>model.cards.length),3);
  // The new-card form also clears only the draft actually submitted here.
  await page.locator('#newCard').click();await page.locator('#newCardTitle').fill('本页的新选题');
  await page.evaluate(()=>draftStore.writeNew({title:'另一页正在写的选题',idea:'保留这个草稿'}));
  await page.locator('#newCardForm button.primary').click();
  assert.equal(await page.evaluate(()=>draftStore.readNew().title),'另一页正在写的选题');
  assert.deepEqual(errors,[]);
  if(process.env.SCREENSHOT)await page.screenshot({path:process.env.SCREENSHOT,fullPage:true});
  await page.setViewportSize({width:390,height:844});assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  console.log('PASS draft reload/reopen, two-card isolation, cursor, empty edits, save/archive cleanup, quota feedback, newer saved version and new idea form');
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
