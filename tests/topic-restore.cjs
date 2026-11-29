const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const context=vm.createContext({URL,TextEncoder,Date});
for(const file of ['clip-data.js','topic-backup.js','topic-restore.js'])vm.runInContext(fs.readFileSync(path.join(__dirname,'..',file),'utf8'),context);
const card=key=>({key,fields:{title:key},evidence:[]});
const clip={id:'7701656133378788644',s:1,e:2,t:'原话',title:'作品'};
const backup=context.TopicBackup.create([card('new')],()=>[clip]);
function fixture(){
 const original=JSON.stringify({cards:[card('old')],notes:[{title:'独立笔记'}],batches:[]}); // old library without works
 const map=new Map([['library',original]]);
 return {original,map,storage:{getItem:k=>map.get(k)??null,setItem:(k,v)=>map.set(k,v),removeItem:k=>map.delete(k)}};
}
test('restore keeps old data, accepts legacy missing works, and repeated import writes nothing',()=>{
 const h=fixture(),out=context.commitTopicRestore(h.storage,'library',{},backup);
 assert.equal(out.added,1);assert.equal(out.model.cards.length,2);assert.equal(out.model.notes[0].title,'独立笔记');
 const saved=[...h.map];const repeat=context.commitTopicRestore(h.storage,'library',{},backup);
 assert.equal(repeat.added,0);assert.deepEqual([...h.map],saved);
});
test('failed final save restores overwritten orphan clips and leaves the library byte-for-byte intact',()=>{
 const h=fixture(),key=context.clipKey('new',clip),old='old orphan text';h.map.set(key,old);
 h.storage.setItem=(k,v)=>{if(k==='library')throw Error('quota');h.map.set(k,v)};
 assert.throws(()=>context.commitTopicRestore(h.storage,'library',{},backup),/原有选题保持不变/);
 assert.equal(h.map.get('library'),h.original);assert.equal(h.map.get(key),old);assert.equal(h.map.size,2);
});
test('an intervening page save cancels import and rollback preserves clips changed by that page',()=>{
 const h=fixture(),key=context.clipKey('new',clip),other=JSON.stringify({cards:[card('other'),card('old')],notes:[],batches:[],works:[]});
 h.storage.setItem=(k,v)=>{h.map.set(k,v);if(k===key){h.map.set('library',other);h.map.set(key,'other-page-clip')}};
 assert.throws(()=>context.commitTopicRestore(h.storage,'library',{},backup),/另一页/);
 assert.equal(h.map.get('library'),other);assert.equal(h.map.get(key),'other-page-clip');
});
