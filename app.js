const $ = id => document.getElementById(id);
const esc = value => String(value ?? '').replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const isWeb = url => /^https?:\/\//i.test(url||'');
const anchor = (url,label) => isWeb(url) ? '<a class="ref" target="_blank" rel="noreferrer" href="'+esc(url)+'">'+esc(label)+'</a>' : esc(label);
const pointer = 'bandiaopai-pocket-v1';
let model;
try {model=JSON.parse(localStorage.getItem(pointer)||'{}')} catch {model={}}
for(const k of ['batches','cards','notes','works'])if(!Array.isArray(model[k]))model[k]=[];
let mode=model.batches.length?'mine':'sample',sort='hot',category='',active='',groups=[],tab='single',editingCard=null;
const drafts=new Map(),cardDrafts=new Map();
const draftStore=TopicDrafts.create(localStorage),draftBases=new Map(),draftNotices=new Map(),conflictDrafts=new Map();
function restoreCardDraft(c){
 if(cardDrafts.has(c.key))return;
 try{
  const saved=draftStore.read(c.key);
  if(!saved||TopicDrafts.sameFields(saved.fields,c.fields))return;
  if(!TopicDrafts.sameFields(saved.base,c.fields)){
   conflictDrafts.set(c.key,saved);
   draftNotices.set(c.key,'找到一份旧草稿，已保存内容后来有过修改。可查看草稿后再决定是否保存。');return;
  }
  cardDrafts.set(c.key,saved.fields);draftBases.set(c.key,saved.base);
  draftNotices.set(c.key,'已恢复上次草稿，点「保存修改」更新选题。');
 }catch{draftNotices.set(c.key,'上次草稿暂时无法读取，请检查浏览器存储。')}
}
for(const card of model.cards)restoreCardDraft(card);
function finishCardDraft(key){
 cardDrafts.delete(key);draftBases.delete(key);draftNotices.delete(key);conflictDrafts.delete(key);drafts.delete(key);
 try{
  const saved=draftStore.read(key),committed=model.cards.find(c=>c.key===key)?.fields;
  if(saved&&committed&&TopicDrafts.sameFields(saved.fields,committed))draftStore.remove(key);
 }catch{tell('选题已保存，旧草稿暂未清理。')}
}
function keepCardDraft(c,f,card){
 cardDrafts.set(c.key,f);
 conflictDrafts.delete(c.key);
 if(!draftBases.has(c.key))draftBases.set(c.key,{...c.fields});
 try{
  draftStore.write(c.key,f,draftBases.get(c.key));
  draftNotices.set(c.key,'草稿已自动暂存，刷新后可继续；点「保存修改」更新选题。');
 }catch(error){draftNotices.set(c.key,error.message||'草稿暂存失败，请先复制保留当前文字。')}
 card.querySelector('[data-draft-status]').textContent=draftNotices.get(c.key);
 // Do not rebuild the editor during typing: keep Chinese input and the caret intact.
}
function saveEditedCard(c,fields,extra={}){
 try{
  const stored=localStorage.getItem(pointer),latest=stored?JSON.parse(stored):model;
  if(!Array.isArray(latest.cards))throw Error('选题库暂时无法读取，请先复制当前文字。');
  const current=latest.cards.find(item=>item.key===c.key);
  if(!current)throw Error('这张选题已不在库里，请先复制当前文字。');
  const base=draftBases.get(c.key)||c.fields;
  if(!TopicDrafts.sameFields(base,current.fields)&&!TopicDrafts.sameFields(fields,current.fields)){
   if(!window.confirm('这张选题在另一页保存过新内容。要用当前草稿更新它吗？点「取消」会保留当前草稿和已保存内容。'))return false;
  }
  model={...latest};for(const key of ['batches','notes','works'])model[key]??=[];
  return saveCard({...current,fields:{...fields},...extra});
 }catch(error){tell(error.message||'保存失败，请先复制保留当前文字。');return false}
}
const allNotes=()=>[...libraryNotes,...model.notes];
const persist=()=>{try{localStorage.setItem(pointer,JSON.stringify(model));return true}catch{tell('当前浏览器未能保存，请先复制你的选题卡');return false}};
let toastTimer;
function tell(t){$('toast').textContent=t;$('toast').hidden=false;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').hidden=true,2800)}
function changeView(v){tab=v;for(const k of ['single','work','notes','saved','creators'])$(k).hidden=k!==v;document.querySelectorAll('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===v));if(v==='creators')drawWorks();if(v==='notes')drawNotes();if(v==='saved')drawCards()}
function shootingGuide(g){
 const guides=[
  ['使用反馈','将使用前后的同一处放进同一画面，近拍变化最大的细节。','用了多久，第一次发现变化是在什么情况下？'],
  ['两样比较','把评论提到的两样东西并排，先对齐同一个细节，再揭晓差异。','你选择其中一个时，最在意哪一点？'],
  ['投稿点评','先展示投稿者希望得到反馈的部分，标出一处具体差别。','你希望改善的具体效果是什么？'],
  ['观众追问','先复述观众想看的动作，用一个连续镜头把过程演示完整。','哪一步在原视频里还没看清？'],
  ['具体求助','把观众提到的条件写在画面上，再展示一种符合条件的选择。','哪些条件一定要满足，哪些可以调整？']
 ];
 const found=guides.find(x=>g.labels.has(x[0]));
 return found?{shot:found[1],ask:found[2]}:{shot:'',ask:''}
}
function initialDraft(g){
 const hit=suggestedNotes(g,allNotes())[0];
 const guide=shootingGuide(g);
 return {title:g.title,shot:g.rule?.shot||guide.shot,ask:g.rule?.ask||guide.ask,note:hit?.n.text||'',noteTitle:hit?.n.title||'',noteUrl:hit?.n.url||''}
}
const groupKey=g=>mode+'::'+g.key;
function draft(g){
 const k=groupKey(g);
 if(!drafts.has(k))drafts.set(k,{...(model.cards.find(c=>c.key===k)?.fields||initialDraft(g))});
 return drafts.get(k)
}
function render(selectFirst=false){
 $('dataset').value=mode;$('savedCount').textContent=model.cards.length;$('noteCount').textContent=allNotes().length;
 const batches=mode==='sample'?samples:model.batches;
 groups=analyze(batches);
 const labels=[...new Set(groups.flatMap(g=>[...g.labels]))];if(!labels.includes(category))category='';
 $('category').innerHTML='<option value="">全部讨论类型</option>'+labels.map(x=>'<option>'+esc(x)+'</option>').join('');$('category').value=category;
 const topLikes=g=>Math.max(-1,...g.rows.filter(r=>!$('answeredTopics').checked||r.replies.some(t=>t.author)).map(r=>r.likes??-1));
 const visible=groups.filter(g=>(!category||g.labels.has(category))&&(!$('answeredTopics').checked||g.authorReply))
   .sort((a,b)=> (sort==='liked'?(topLikes(b)-topLikes(a)):0)||compareGroups(a,b,sort));
 if(selectFirst||!visible.some(g=>g.key===active))active=visible[0]?.key;
 const roots=batches.flatMap(b=>b.rows).filter(r=>!r.parent).length;
 const replies=batches.reduce((n,b)=>n+b.rows.length,0)-roots;
 $('coverage').textContent=(mode==='sample'?'样本摘录':'本机已收录')+' · '+batches.length+' 条作品 / '+roots+' 条主评 / '+replies+' 条回复';
 $('groupCount').textContent=visible.length+' 个';
 document.querySelectorAll('[data-sort]').forEach(b=>b.setAttribute('aria-pressed',b.dataset.sort===sort));
 $('topics').replaceChildren();
 for(const g of visible){
  const btn=document.createElement('button');btn.className='topic'+(active===g.key?' selected':'');
  btn.innerHTML='<span class="tag">'+esc([...g.labels][0])+'</span><b>'+esc(g.title)+'</b><small>'+esc(metrics(g))+'</small>';
  btn.onclick=()=>{active=g.key;render()};$('topics').append(btn)
 }
 const current=visible.find(g=>g.key===active);
 if(current)drawDetail(current);
 else $('detail').innerHTML='<h2>还没有候选话题</h2><p class="empty">点「加入评论」粘贴真实留言，或切换到试用样本。</p>';
}
function metrics(g){return (g.people?g.people+' 位可识别观众 · ':'')+g.roots+' 条主评 · '+g.replyCount+' 条回复'}
function evidenceRow(r){
 const replies=r.replies.map(t=>'<div class="reply"><b>'+ (t.author?'作者回复':'楼中楼')+'</b>　'+esc(t.text)+'</div>').join('');
 return '<div class="quote">'+esc(r.text)+(Number.isFinite(r.likes)?' <small>· '+workNumber(r.likes)+' 赞</small>':'')+replies+'<div class="meta">'+anchor(r.url,r.work)+'</div></div>'
}
function editor(f){
 return '<div class="edit"><label>我的选题<input data-field="title" value="'+esc(f.title)+'"></label><label>我的写作思路<textarea rows="3" data-field="idea" placeholder="这条想讲什么？准备借鉴哪一点？">'+esc(f.idea||'')+'</textarea></label><label>第一镜怎么拍<textarea rows="2" data-field="shot" placeholder="写下人物、物件和动作">'+esc(f.shot)+'</textarea></label><label>还想追问什么<input data-field="ask" value="'+esc(f.ask)+'" placeholder="给观众或采访对象留一个问题"></label></div>';
}
function bindFields(box,f,changed=()=>{}){box.querySelectorAll('[data-field]').forEach(e=>e.oninput=()=>{f[e.dataset.field]=e.value;changed()})}
function drawDetail(g){
 const f=draft(g),hits=suggestedNotes(g,allNotes());
 const shown=g.rows.filter(r=>!$('answeredTopics').checked||r.replies.some(t=>t.author));
 if(sort==='liked')shown.sort((a,b)=>(b.likes??-1)-(a.likes??-1));
 const proof=shown.map(evidenceRow);
 const route='按原话和拍法提示编辑，保存后可继续改稿';
 $('detail').innerHTML='<span class="tag">'+esc([...g.labels].join(' · '))+'</span><h2>'+esc(g.title)+'</h2><div class="meta">'+esc(metrics(g))+' · '+g.sourceUrls.size+' 条作品</div>'+
 '<button class="jump" id="jump">编辑第一镜 ↓</button><div class="block"><h3>观众原话</h3>'+proof.slice(0,2).join('')+(proof.length>2?'<details><summary>再看 '+(proof.length-2)+' 条原话</summary>'+proof.slice(2).join('')+'</details>':'')+
 '<div class="small">'+(g.authorReply?'已收录作者回复':g.replyCount?'已收录观众回复，样本中未见作者回复':'当前样本未收录回复')+'</div></div>'+
 '<div class="block"><h3>关联拍法笔记</h3><div id="chosenNote" class="notehit"></div><details><summary>更换或取消关联</summary><select id="chooseNote" aria-label="选择拍法笔记"></select></details></div>'+
 '<div class="block"><h3>我的选题卡</h3><p class="small">'+route+'</p>'+editor(f)+'<div class="actions"><button id="copy">复制卡片</button><button class="primary" id="save">存入选题夹</button></div></div>';
 function showNote(){const matched=hits.find(h=>h.n.text===f.note);$('chosenNote').innerHTML=f.note?'<b>'+esc(f.noteTitle)+'</b><p>'+esc(f.note)+'</p><span class="small">'+esc(matched?'匹配依据 · '+matched.reason:'手动关联')+'　'+anchor(f.noteUrl,'查看作品')+'</span>':'暂无关联笔记，可从库中手动选择。'}
 const select=$('chooseNote');select.add(new Option('不关联笔记',''));
 const ranked=[...hits.map(h=>h.i),...allNotes().map((_,i)=>i).filter(i=>!hits.some(h=>h.i===i))];
 for(const i of ranked){const n=allNotes()[i];select.add(new Option((hits.some(h=>h.i===i)?'推荐 · ':'')+n.author+' · '+short(n.title,28),String(i)))}
 const idx=allNotes().findIndex(n=>n.text===f.note);select.value=idx<0?'':String(idx);
 select.onchange=()=>{const n=select.value!==''?allNotes()[Number(select.value)]:null;Object.assign(f,{note:n?.text||'',noteTitle:n?.title||'',noteUrl:n?.url||''});showNote()};
 showNote();bindFields($('detail'),f);$('jump').onclick=()=>$('detail').querySelector('[data-field=shot]').focus();
 const makeCard=()=>({key:groupKey(g),fields:{...f},archived:false,sample:mode==='sample',evidence:g.rows.map(r=>({...r})),date:new Date().toLocaleDateString('zh-CN')});
 $('save').onclick=()=>saveCard(makeCard());$('copy').onclick=()=>copyCard(makeCard());
}
function saveCard(c){
 if(!c.fields.title.trim())return tell('请先写一个选题标题');
 const previous=model.cards;
 const i=previous.findIndex(x=>x.key===c.key);
 model.cards=i>=0?previous.map((item,index)=>index===i?{...item,...c}:item):[c,...previous];
 if(!persist()){model.cards=previous;return false}
 tell(i>=0?'已更新选题卡':'已存入选题夹');$('savedCount').textContent=model.cards.length;return true;
}
function restoreNewCardDraft(){
 try{
  const saved=draftStore.readNew();if(!saved)return;
  $('newCardTitle').value=saved.title||'';$('newCardIdea').value=saved.idea||'';$('newCardShot').value=saved.shot||'';
  $('newCardDraftStatus').textContent='已恢复上次没写完的选题，可以接着写。';
 }catch{$('newCardDraftStatus').textContent='草稿暂时无法读取，请检查浏览器存储。'}
}
restoreNewCardDraft();
$('newCard').onclick=()=>{$('newCardDialog').showModal();$('newCardTitle').focus()};
$('newCardForm').addEventListener('input',()=>{
 try{
  draftStore.writeNew({title:$('newCardTitle').value,idea:$('newCardIdea').value,shot:$('newCardShot').value});
  $('newCardDraftStatus').textContent='草稿已自动暂存，关闭后重新打开可继续。';
 }catch(error){$('newCardDraftStatus').textContent=error.message||'草稿暂存失败，请先复制保留当前文字。'}
});
$('newCardForm').onsubmit=e=>{
 e.preventDefault();
 const submitted={title:$('newCardTitle').value,idea:$('newCardIdea').value,shot:$('newCardShot').value};
 const card={key:'idea:'+crypto.randomUUID(),origin:'manual',fields:{title:$('newCardTitle').value.trim(),idea:$('newCardIdea').value.trim(),shot:$('newCardShot').value.trim(),ask:'',note:'',noteTitle:'',noteUrl:''},evidence:[],sample:false,status:'planned',date:new Date().toLocaleDateString('zh-CN')};
 if(!saveCard(card))return;
 try{const saved=draftStore.readNew();if(saved&&TopicDrafts.sameFields(saved,submitted))draftStore.removeNew()}catch{tell('选题已保存，旧草稿暂未清理。')}
 $('newCardDraftStatus').textContent='写到一半也会暂存，关闭后可继续。';
 $('newCardDialog').close();e.target.reset();openSavedCard(card.key);
};
function openSavedCard(key){
 const current=model.cards.find(c=>c.key===key);
 $('cardShelf').value=current?.archived?'archived':'active';
 $('cardSearch').value='';$('cardFilter').value='';$('pinnedOnly').checked=false;
 changeView('saved');
 [...$('cards').children].find(el=>el.dataset.cardKey===key)?.scrollIntoView({block:'center'});
}
async function copyCard(c){
 try{await navigator.clipboard.writeText(formatTopicCard(c,cardClips(c.key)));tell('选题卡已复制')}catch{tell('浏览器未允许复制，请选中文字复制')}
}
function visibleTopicCards(){
 const byKey=new Map(model.cards.map(c=>[c.key,c]));
 return [...$('cards').querySelectorAll('.savedcard')].filter(el=>!el.hidden).map(el=>{
  const c=byKey.get(el.dataset.cardKey);
  return c?{...c,fields:cardDrafts.get(c.key)||c.fields}:null;
 }).filter(Boolean);
}
$('copyVisibleCards').onclick=async()=>{
 const cards=visibleTopicCards();if(!cards.length)return tell('当前没有可复制的选题');
 try{await navigator.clipboard.writeText(formatTopicCards(cards,cardClips));tell('已复制当前 '+cards.length+' 张选题卡')}catch{tell('复制失败，可使用旁边的「下载 TXT」')}
};
$('downloadVisibleCards').onclick=()=>{
 const cards=visibleTopicCards();if(!cards.length)return tell('当前没有可下载的选题');
 const text=formatTopicCards(cards,cardClips)+'\n';
 const url=URL.createObjectURL(new Blob(['\uFEFF',text],{type:'text/plain;charset=utf-8'}));
 const a=document.createElement('a'),date=new Date();
 a.href=url;a.download='半吊牌选题-'+date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')+'-'+cards.length+'张.txt';
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
 tell('已生成 '+cards.length+' 张选题卡的 TXT');
};
function filterSavedCards(){
 const queries=$('cardSearch').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
 const status=$('cardFilter').value;
 const archived=$('cardShelf').value==='archived';
 const total=model.cards.filter(c=>!!c.archived===archived).length;
 $('cardShelf').options[0].textContent='使用中（'+model.cards.filter(c=>!c.archived).length+'）';
 $('cardShelf').options[1].textContent='已归档（'+model.cards.filter(c=>c.archived).length+'）';
 let visible=0;
 for(const card of $('cards').querySelectorAll('.savedcard')){
  const matchesStatus=!status || status===card.querySelector('[data-status]').value;
  const text=card.dataset.searchText+'\n'+[...card.querySelectorAll('.spoken p > span, .spoken .referenceLabel, .spoken small')].map(quote=>quote.textContent.toLowerCase()).join('\n');
  const matchesText=queries.every(query=>text.includes(query));
  const matchesPin=!$('pinnedOnly').checked||card.dataset.pinned==='true';
  const matchesShelf=(card.dataset.archived==='true')===archived;
  card.hidden=!(matchesStatus && matchesText && matchesPin && matchesShelf);
  if(!card.hidden)visible++;
 }
 $('cardMatches').textContent=(archived?'已归档':'使用中')+' · '+(queries.length || status || $('pinnedOnly').checked ? '显示 '+visible+' / '+total+' 张' : '共 '+total+' 张');
 $('noCardMatches').hidden=!model.cards.length || visible>0;
 $('noCardMatches').textContent=total?'没有符合条件的选题，可以清除筛选后再找。':archived?'还没有归档的选题。暂时不拍的卡片可以归档，需要时再恢复。':'使用中的选题已收好，可以新建选题，或从「已归档」里恢复。';
 $('copyVisibleCards').disabled=$('downloadVisibleCards').disabled=!visible;
 $('copyVisibleCards').textContent='复制当前 '+visible+' 张';
 const dirty=visibleTopicCards().some(c=>cardDrafts.has(c.key));
 $('exportHint').textContent=dirty?'复制和下载包含当前未保存的修改；回到卡片点「保存修改」可保存在选题库。':'复制或下载当前筛选结果，包含写作思路、参考口播和出处。';
}
$('cardSearch').oninput=filterSavedCards;
$('cardFilter').onchange=filterSavedCards;
$('pinnedOnly').onchange=filterSavedCards;
$('cardShelf').onchange=filterSavedCards;
$('clearCardFilters').onclick=()=>{$('cardSearch').value='';$('cardFilter').value='';$('pinnedOnly').checked=false;filterSavedCards()};
function drawCards(){
 const box=$('cards');box.replaceChildren();
 if(!model.cards.length){box.innerHTML='<p class="empty">有想法就点「＋ 新建选题」，也可以从评论或视频里存入选题卡。</p>';filterSavedCards();return}
 for(const c of [...model.cards].sort((a,b)=>Number(!!b.pinned)-Number(!!a.pinned))){
  const card=document.createElement('div');card.className='savedcard';
  restoreCardDraft(c);
  if(editingCard===c.key&&!cardDrafts.has(c.key)){cardDrafts.set(c.key,{...c.fields});draftBases.set(c.key,{...c.fields})}
  const f=cardDrafts.get(c.key)||{...c.fields};
  card.dataset.pinned=String(!!c.pinned);
  card.dataset.archived=String(!!c.archived);
  const words=[...Object.values(f)];
  for(const row of c.evidence || []){
   words.push(row.text,row.work,row.url,...(row.replies || []).map(reply=>reply.text));
  }
  card.dataset.searchText=words.join('\n').toLowerCase();
  card.innerHTML='<span class="small">'+(c.origin==='manual'?'我的灵感':c.sample?'样本选题':'我的评论')+' · '+esc(c.date)+'</span><h3>'+esc(f.title)+'</h3><p class="small draft-status" data-draft-status role="status">'+esc(draftNotices.get(c.key)||(cardDrafts.has(c.key)?'修改后会自动暂存草稿；点「保存修改」更新选题。':''))+'</p>'+
   (editingCard===c.key?editor(f)+'<details><summary>查看来源与笔记</summary>'+(c.evidence||[]).map(evidenceRow).join('')+esc(f.note||'')+'</details>':(f.idea?'<p class="card-idea"><b>写作思路</b><br>'+esc(f.idea)+'</p>':'')+'<p class="card-shot">'+esc(f.shot||'待补充第一镜')+'</p>')+
   '<div class="actions">'+(conflictDrafts.has(c.key)?'<button data-view-draft>查看旧草稿</button>':'')+'<button data-pin aria-pressed="'+!!c.pinned+'">'+(c.pinned?'已置顶':'置顶')+'</button><select data-status aria-label="拍摄状态"><option value="planned">待拍</option><option value="filmed">已拍</option></select><button data-edit>'+(editingCard===c.key?'保存修改':'编辑')+'</button><button data-copy>复制</button><button data-archive>'+(c.archived?'恢复选题':'归档')+'</button></div>';
  const viewDraft=card.querySelector('[data-view-draft]');
  if(viewDraft)viewDraft.onclick=()=>{
   const saved=conflictDrafts.get(c.key);if(!saved)return;
   if(cardDrafts.has(c.key)&&!TopicDrafts.sameFields(cardDrafts.get(c.key),c.fields))return tell('请先保存当前编辑，再查看旧草稿。');
   cardDrafts.set(c.key,{...saved.fields});draftBases.set(c.key,saved.base);conflictDrafts.delete(c.key);
   draftNotices.set(c.key,'正在查看旧草稿，核对后点「保存修改」更新选题。');editingCard=c.key;drawCards();
  };
  const status=card.querySelector('[data-status]');
  status.value=c.status==='filmed'?'filmed':'planned';
  status.onchange=()=>{
   const current=model.cards.find(item=>item.key===c.key);
   if(!saveCard({...current,status:status.value})){status.value=current.status==='filmed'?'filmed':'planned';return}
   filterSavedCards();
  };
  card.querySelector('[data-pin]').onclick=()=>{
   const current=model.cards.find(item=>item.key===c.key);
   if(saveCard({...current,pinned:!current.pinned})){drawCards();tell(current.pinned?'已取消置顶':'已置顶')}
  };
  card.querySelector('[data-archive]').onclick=()=>{
   const current=model.cards.find(item=>item.key===c.key);
   // Save an in-progress edit together with the archive action; never drop its text.
   const fields=cardDrafts.get(c.key)||current.fields;
   if(!saveEditedCard(c,fields,{archived:!current.archived}))return;
   if(!conflictDrafts.has(c.key))finishCardDraft(c.key);if(editingCard===c.key)editingCard=null;
   drawCards();tell(current.archived?'已恢复到使用中':'已归档，可在「已归档」中恢复');
  };
  bindFields(card,f,()=>keepCardDraft(c,f,card));card.querySelector('[data-edit]').onclick=()=>{if(editingCard===c.key){if(!f.title.trim())return tell('请先写一个选题标题');if(!saveEditedCard(c,f))return;finishCardDraft(c.key);editingCard=null}else editingCard=c.key;drawCards()};
  card.querySelector('[data-copy]').onclick=()=>copyCard({...c,fields:f});card.dataset.cardKey=c.key;showSpokenClips(card,c);box.append(card)
 }
 filterSavedCards();
}
function drawNotes(){
 const q=$('search').value.trim().toLowerCase();const items=allNotes().filter(n=>(n.title+n.author+n.text).toLowerCase().includes(q));
 $('noteList').innerHTML=items.map(n=>'<div class="notecard"><div class="small">'+esc(n.author)+'</div><h3>'+esc(short(n.title,55))+'</h3><p>'+esc(n.text)+'</p>'+anchor(n.url,'查看参考作品')+'</div>').join('')||'<p class="empty">没有找到匹配的笔记。</p>';
}
window.addEventListener('storage',event=>{
 if(event.key!==pointer||!event.newValue)return;
 try{const updated=JSON.parse(event.newValue);if(['cards','batches','notes'].every(k=>Array.isArray(updated[k]))){
  model=updated;model.works??=[];
  if(tab==='saved'&&editingCard){
   $('savedCount').textContent=model.cards.length;
   const current=model.cards.find(c=>c.key===editingCard),base=draftBases.get(editingCard);
   if(!current||base&&!TopicDrafts.sameFields(base,current.fields)){
    const message='另一页更新了这张选题，当前输入已保留；保存时会让你核对。';
    draftNotices.set(editingCard,message);
    [...$('cards').children].find(el=>el.dataset.cardKey===editingCard)?.querySelector('[data-draft-status]')?.replaceChildren(document.createTextNode(message));
   }
   return;
  }
  render();changeView(tab);
 }}catch{}
});
function mergeBatch(b){
 const prev=model.batches.find(x=>x.url===b.url);
 if(prev){
  const rows=new Map(prev.rows.map(r=>[r.id,r]));for(const r of b.rows)rows.set(r.id,{...rows.get(r.id),...r});prev.rows=[...rows.values()]
 }else model.batches.push(b);
}
function addBatch(b){
 mergeBatch(b);persist();mode='mine';category='';changeView('work');render(true);
}
document.querySelectorAll('[data-view]').forEach(b=>b.onclick=()=>{if(b.dataset.view==='work')render();changeView(b.dataset.view)});
document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{sort=b.dataset.sort;render(true)});
$('answeredTopics').onchange=()=>render(true);
$('dataset').onchange=e=>{mode=e.target.value;category='';render(true)};
$('category').onchange=e=>{category=e.target.value;render(true)};
$('add').onclick=()=>$('inputDialog').showModal();$('addNote').onclick=()=>$('noteDialog').showModal();
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
$('inputForm').onsubmit=e=>{
 e.preventDefault();const rows=[];let parent='';
 for(const line of $('inputRows').value.split(/\n/).map(s=>s.trim()).filter(Boolean)){
  const match=line.match(/^(作者回复|回复)[：:]\s*(.*)/);
  if(match&&(!parent||!match[2]))return tell('请将完整回复写在对应的主评论下面');
  const text=match?match[2]:line;
  const id=JSON.stringify([match?parent:'',text]);
  rows.push({id,text,parent:match?parent:'',author:match?.[1]==='作者回复'});if(!match)parent=id
 }
 if(!rows.length)return tell('请至少粘贴一条评论');
 const url=$('inputUrl').value.trim();
 if(url&&!isWeb(url))return tell('请输入以 https 或 http 开头的作品链接');
 addBatch({name:$('inputName').value.trim(),url:url||'local:'+crypto.randomUUID(),rows:[...new Map(rows.map(r=>[r.id,r])).values()]});
 $('inputDialog').close();e.target.reset();tell('已加入并分析')
};
$('noteForm').onsubmit=e=>{e.preventDefault();model.notes.unshift({title:$('noteTitle').value.trim(),text:$('noteBody').value.trim(),author:'我的笔记',url:''});persist();$('noteDialog').close();e.target.reset();render();drawNotes()};
$('search').oninput=drawNotes;
async function boot(){
 render();initCreatorUI();initSingle();const key=location.hash.slice(1);if(/^quote-[a-f0-9-]{36}$/.test(key)&&globalThis.chrome?.storage?.session){await chooseSpokenClip(key);return}if(key==='saved'||key==='creators')changeView(key);
 if(!key.startsWith('capture-')||!globalThis.chrome?.storage?.session)return;
 const data=(await chrome.storage.session.get(key))[key];if(!data)return;
 if(data.batch)addBatch(data.batch);
 if(data.creators||data.works)changeView('creators');
 if(data.works)scanCreator(null,5,data.works);
 if(data.error){$('notice').hidden=false;$('notice').textContent=data.error}
 await chrome.storage.session.remove(key);history.replaceState(null,'',location.pathname);
}
boot();
