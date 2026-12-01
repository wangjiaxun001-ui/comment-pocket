const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const ctx=vm.createContext({Date});
vm.runInContext(fs.readFileSync(path.join(__dirname,'../topic-drafts.js'),'utf8'),ctx);
const {create,sameFields}=ctx.TopicDrafts;
const plain=value=>JSON.parse(JSON.stringify(value));
function memory(){
 const data=new Map([['bandiaopai-pocket-v1','{"cards":[{"key":"original"}]}'],['pocket-spoken-v1:original','reference']]);
 return {data,getItem:key=>data.get(key)??null,setItem:(key,value)=>data.set(key,value),removeItem:key=>data.delete(key)};
}
const fields={title:'牛仔裤怎么搭 👖',idea:' 第一段\n\n第二段 ',shot:'',ask:'  ',note:'我的笔记',noteTitle:'拍法',noteUrl:'https://example.com/note'};
const base={title:'原来的标题',idea:'原来的思路'};

test('a fresh instance restores card and new-form drafts exactly without changing the library',()=>{
 const storage=memory(),library=storage.getItem('bandiaopai-pocket-v1'),first=create(storage);
 first.write('card:a',fields,base);first.writeNew({title:'新选题',idea:'\n第二行\n',shot:''});
 const restored=create(storage),card=restored.read('card:a'),fresh=restored.readNew();
 assert.deepEqual(plain(card.fields),fields);assert.equal(card.base.title,'原来的标题');assert.equal(card.base.shot,'');
 assert.ok(Number.isSafeInteger(card.updatedAt)&&card.updatedAt>0);
 assert.equal(fresh.title,'新选题');assert.equal(fresh.idea,'\n第二行\n');assert.equal(fresh.shot,'');
 assert.equal(storage.getItem('bandiaopai-pocket-v1'),library);assert.equal(storage.getItem('pocket-spoken-v1:original'),'reference');
});

test('drafts for different IDs and the new form are independent; removing one does not touch another',()=>{
 const storage=memory(),drafts=create(storage);
 drafts.write('a',fields,base);drafts.write('a:card:"b"',{title:'乙'},{});drafts.write('new',{title:'丙'},{});drafts.writeNew({title:'新表单'});
 drafts.remove('a');assert.equal(drafts.read('a'),null);
 assert.equal(drafts.read('a:card:"b"').fields.title,'乙');assert.equal(drafts.read('new').fields.title,'丙');assert.equal(drafts.readNew().title,'新表单');
 drafts.removeNew();assert.equal(drafts.readNew(),null);assert.equal(drafts.read('new').fields.title,'丙');
 assert.equal(storage.getItem('pocket-spoken-v1:original'),'reference');assert.match(storage.getItem('bandiaopai-pocket-v1'),/original/);
});

test('empty strings and whitespace survive, all-empty new form removes only its own draft',()=>{
 const storage=memory(),drafts=create(storage);
 drafts.write('a',{title:'',idea:'\n',shot:'  '},base);
 assert.equal(drafts.read('a').fields.title,'');assert.equal(drafts.read('a').fields.idea,'\n');assert.equal(drafts.read('a').fields.shot,'  ');
 drafts.writeNew({title:'  ',idea:'\n'});assert.equal(drafts.readNew().title,'  ');assert.equal(drafts.readNew().idea,'\n');
 drafts.writeNew({title:'',idea:'',shot:''});assert.equal(drafts.readNew(),null);assert.equal(drafts.read('a').fields.idea,'\n');
 assert.equal(sameFields({title:'a'},{title:'a',idea:'',shot:''}),true);
 assert.equal(sameFields({title:' a'},{title:'a'}),false);assert.equal(sameFields({idea:'\n'},{idea:''}),false);
});

test('quota or access errors are explicit and never appear to have saved or removed a draft',()=>{
 const storage=memory(),drafts=create(storage);drafts.write('a',fields,base);drafts.writeNew({title:'原表单'});
 const original=JSON.stringify([...storage.data]);
 storage.setItem=()=>{throw Error('QuotaExceededError')};
 assert.throws(()=>drafts.write('a',{title:'新文字'},base),/未能暂存/);assert.throws(()=>drafts.writeNew({title:'新表单'}),/未能暂存/);
 assert.equal(JSON.stringify([...storage.data]),original);assert.equal(drafts.read('a').fields.title,fields.title);
 storage.removeItem=()=>{throw Error('denied')};assert.throws(()=>drafts.remove('a'),/未能清除/);assert.throws(()=>drafts.removeNew(),/未能清除/);assert.throws(()=>drafts.writeNew({}),/未能清除/);
 assert.equal(JSON.stringify([...storage.data]),original);
 storage.getItem=()=>{throw Error('denied')};assert.throws(()=>drafts.read('a'),/无法读取/);assert.throws(()=>drafts.readNew(),/无法读取/);
});

test('damaged, foreign or incomplete records are ignored without deleting any stored content',()=>{
 const storage=memory(),drafts=create(storage);drafts.write('a',fields,base);
 const key=[...storage.data.keys()].find(k=>k.includes('topic-draft')),valid=JSON.parse(storage.data.get(key));
 const corrupts=['{broken',JSON.stringify([]),JSON.stringify({...valid,version:2}),JSON.stringify({...valid,kind:'new'}),JSON.stringify({...valid,key:'b'}),JSON.stringify({...valid,updatedAt:'yesterday'}),JSON.stringify({...valid,fields:{title:'不完整'}}),JSON.stringify({...valid,fields:{...valid.fields,idea:{text:'错类型'}}}),JSON.stringify({...valid,fields:{...valid.fields,extra:'未知字段'}}),JSON.stringify({...valid,base:null})];
 for(const raw of corrupts){storage.data.set(key,raw);assert.equal(drafts.read('a'),null);assert.equal(storage.data.get(key),raw)}
 drafts.writeNew({title:'新表单'});const newKey=[...storage.data.keys()].find(k=>k.endsWith(':new'));
 storage.data.set(newKey,JSON.stringify({...JSON.parse(storage.data.get(newKey)),format:'other'}));assert.equal(drafts.readNew(),null);
 assert.match(storage.getItem('bandiaopai-pocket-v1'),/original/);
});

test('only known text fields are stored; conflicting or identical originals never delete a card draft',()=>{
 const storage=memory(),drafts=create(storage),source={...fields,password:'secret',status:'filmed'};
 drafts.write('a',source,{...base,archived:true});const read=drafts.read('a');
 assert.equal(Object.hasOwn(read.fields,'password'),false);assert.equal(Object.hasOwn(read.fields,'status'),false);assert.equal(Object.hasOwn(read.base,'archived'),false);
 assert.equal(source.password,'secret');read.fields.title='mutated return';assert.equal(drafts.read('a').fields.title,fields.title);
 drafts.write('a',{title:'一样'},{title:'一样'});assert.equal(drafts.read('a').fields.title,'一样');
 drafts.write('a',{title:'我的草稿'},{title:'另一个版本'});assert.equal(drafts.read('a').base.title,'另一个版本');
 assert.throws(()=>drafts.write('a',{title:123},base),/无法识别/);assert.equal(drafts.read('a').fields.title,'我的草稿');
 assert.throws(()=>drafts.write('',fields,base),/缺少编号/);assert.throws(()=>create(null),/无法暂存/);
});
