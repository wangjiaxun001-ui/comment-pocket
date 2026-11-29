const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx=vm.createContext({URL,TextEncoder,Date});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../topic-backup.js'),'utf8'),ctx);
const {create,parse,plan,MAX_BYTES}=ctx.TopicBackup;
const plain=v=>JSON.parse(JSON.stringify(v));
const baseCard=(key='a')=>({key,fields:{title:'裤脚怎么选 👖',idea:'先看比例\n\n再看场景',shot:'侧面近景',ask:'你喜欢哪种',noteTitle:'笔记',note:'同机位比较',noteUrl:'https://example.com/note'},evidence:[{id:'r1',text:'小个子适合吗',likes:0,who:'观众',url:'https://example.com/video',work:'作品',replies:[{id:'r2',parent:'r1',author:true,text:'先看鞋型',likes:2}]}],date:'2026/11/29',sample:false,status:'filmed',archived:true,pinned:true,origin:'manual'});
const clip={id:'7701656133378788644',s:12.345,e:78.75,t:'裤脚落在鞋面上\n保留原换行',note:'参考点\n第二行',title:'鞋裤关系'};
const make=()=>create([baseCard(),{key:'b',fields:{title:'旧版卡片'}}],key=>key==='a'?[clip]:[]);

test('backup round-trip preserves text, archive, status, source replies and exact clip associations',()=>{
 const data=make(),restored=parse(JSON.stringify(data));
 assert.equal(data.format,'bandiaopai-topic-library');assert.equal(data.version,1);assert.ok(Date.parse(data.createdAt));
 assert.deepEqual(plain(restored),plain(data));
 const a=restored.cards[0];assert.equal(a.fields.idea,'先看比例\n\n再看场景');assert.equal(a.fields.title,'裤脚怎么选 👖');
 assert.equal(a.archived,true);assert.equal(a.pinned,true);assert.equal(a.status,'filmed');assert.equal(a.origin,'manual');
 assert.equal(a.evidence[0].replies[0].text,'先看鞋型');assert.equal(a.evidence[0].replies[0].author,true);
 assert.equal(a.evidence[0].likes,0);assert.equal(restored.clips[0].cardKey,'a');assert.deepEqual(plain(restored.clips[0].clip),clip);
 const old=restored.cards[1];assert.equal(old.status,'planned');assert.equal(old.archived,false);assert.equal(old.pinned,false);assert.equal(old.fields.idea,'');assert.deepEqual(plain(old.evidence),[]);
 assert.deepEqual(plain(parse('\uFEFF'+JSON.stringify(data))),plain(data));
});

test('restoring adds absent cards only and repeated restores do not change current cards or their clips',()=>{
 const local=baseCard('a');local.fields.idea='本机的较新内容';local.archived=false;
 const existing=[local],original=JSON.stringify(existing),data=make(),first=plan(existing,data);
 assert.equal(first.added,1);assert.equal(first.skipped,1);assert.equal(first.cards[1],local);
 assert.equal(first.cards[1].fields.idea,'本机的较新内容');assert.equal(first.cards[1].archived,false);
 assert.deepEqual(plain(first.newCards.map(c=>c.key)),['b']);assert.deepEqual(plain(first.clips),[]);
 const second=plan(first.cards,data);assert.equal(second.added,0);assert.equal(second.skipped,2);assert.deepEqual(plain(second.clips),[]);
 assert.equal(JSON.stringify(existing),original);assert.equal(second.cards[1],local);
 const empty=plan([],data);assert.equal(empty.added,2);assert.deepEqual(plain(empty.clips),plain(data.clips));
 assert.equal(plan([],create([])).added,0);
});

test('invalid JSON, format, future version, duplicate cards and dangling or duplicate clips reject the complete backup',()=>{
 assert.throws(()=>parse('{"cards":'),/损坏/);
 assert.throws(()=>parse('[]'),/格式/);
 assert.throws(()=>parse(JSON.stringify({...make(),format:'other'})),/半吊牌/);
 assert.throws(()=>parse(JSON.stringify({...make(),version:2})),/版本/);
 assert.throws(()=>parse(JSON.stringify({...make(),createdAt:'invalid'})),/时间/);
 const duplicate=make();duplicate.cards.push(duplicate.cards[0]);assert.throws(()=>parse(JSON.stringify(duplicate)),/重复的选题/);
 const orphan=make();orphan.clips[0].cardKey='missing';assert.throws(()=>parse(JSON.stringify(orphan)),/所属选题/);
 const clips=make();clips.clips.push({...clips.clips[0]});assert.throws(()=>parse(JSON.stringify(clips)),/重复的参考口播/);
 const nested=make();nested.cards[0].evidence[0].replies[0].replies=[{text:'过多层'}];assert.throws(()=>parse(JSON.stringify(nested)),/层级/);
});

test('unsafe URLs and unknown object fields are omitted; local sources do not block older cards',()=>{
 const source=baseCard();source.fields.noteUrl='javascript:alert(1)';source.evidence[0].url='local:uuid';
 source.evidence[0].replies[0].url='file:///private';source.apiKey='private';source.fields.password='private';
 const json=JSON.stringify(source).replace('"key":"a"','"key":"a","__proto__":{"polluted":true},"constructor":{"prototype":{"polluted":true}}');
 const data=create([JSON.parse(json)]),a=data.cards[0];
 assert.equal(a.fields.noteUrl,'');assert.equal(a.evidence[0].url,'');assert.equal(a.evidence[0].replies[0].url,'');
 assert.equal(a.apiKey,undefined);assert.equal(a.fields.password,undefined);assert.equal(Object.hasOwn(a,'__proto__'),false);assert.equal(Object.hasOwn(a,'constructor'),false);assert.equal(a.polluted,undefined);
 assert.equal(Object.prototype.polluted,undefined);
});

test('blank titles, malformed values, invalid clip times and bounded sizes fail with actionable messages',()=>{
 const title=baseCard();title.fields.title=' \n';assert.throws(()=>create([title]),/填写标题/);
 const field=baseCard();field.fields.idea={bad:true};assert.throws(()=>create([field]),/文字/);
 const status=baseCard();status.status='published';assert.throws(()=>create([status]),/拍摄状态/);
 const key=baseCard();delete key.key;assert.throws(()=>create([key]),/编号/);
 for(const changes of [{s:-1},{e:12},{e:86401},{id:'1'},{t:''},{s:NaN}])assert.throws(()=>create([baseCard()],()=>[{...clip,...changes}]),/口播/);
 const long=baseCard();long.fields.idea='文'.repeat(200001);assert.throws(()=>create([long]),/过长/);
 assert.throws(()=>parse(' '.repeat(MAX_BYTES+1)),/5 MB/);
 const huge=Array.from({length:10},(_,i)=>({key:String(i),fields:{title:'题',idea:'文'.repeat(200000)}}));assert.throws(()=>create(huge),/5 MB/);
 assert.throws(()=>create(Array.from({length:5001},(_,i)=>({key:String(i),fields:{title:'题'}}))),/数量/);
 const duplicate=make();duplicate.clips.push({cardKey:'a',clip:{...clip,s:12.3451}});assert.throws(()=>parse(JSON.stringify(duplicate)),/重复的参考口播/);
});
