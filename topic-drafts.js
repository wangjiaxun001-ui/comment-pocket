// Per-card editing drafts. The saved topic library and reference clips are never touched.
(function () {
 'use strict';
 const FIELDS=Object.freeze(['title','idea','shot','ask','note','noteTitle','noteUrl']);
 const PREFIX='bandiaopai-topic-draft-v1:',FORMAT='bandiaopai-topic-draft',VERSION=1;
 const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key);
 const object=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 function fieldValue(source,key){return object(source)&&own(source,key)?source[key]:undefined}
 function sameFields(a,b){return FIELDS.every(key=>(fieldValue(a,key)??'')===(fieldValue(b,key)??''))}
 function normalize(fields){
  if(!object(fields))throw Error('草稿内容无法暂存，请先复制文字保留。');
  const result={};
  for(const key of FIELDS){
   const value=fieldValue(fields,key);
   if(value!==undefined&&typeof value!=='string')throw Error('草稿中有无法识别的内容，请先复制文字保留。');
   result[key]=value===undefined?'':value;
  }
  return result;
 }
 function validFields(fields){
  return object(fields)&&Object.keys(fields).length===FIELDS.length&&FIELDS.every(key=>own(fields,key)&&typeof fields[key]==='string');
 }
 function validRecord(value,kind,key){
  if(!object(value)||value.format!==FORMAT||value.version!==VERSION||value.kind!==kind||
   !Number.isSafeInteger(value.updatedAt)||value.updatedAt<0||!validFields(value.fields))return false;
  if(kind==='card'&&(value.key!==key||!validFields(value.base)))return false;
  return true;
 }
 function cardKey(key){
  if(typeof key!=='string'||!key.length)throw Error('这张选题缺少编号，暂时无法保存草稿。');
  // JSON encoding makes even unusual existing topic IDs distinct and reversible.
  return PREFIX+'card:'+JSON.stringify(key);
 }
 function create(storage){
  if(!storage||!['getItem','setItem','removeItem'].every(key=>typeof storage[key]==='function'))throw Error('当前浏览器无法暂存草稿，请先复制文字保留。');
  function readRecord(storageKey,kind,key){
   let raw;
   try{raw=storage.getItem(storageKey)}catch{throw Error('暂时无法读取草稿，请先保留当前文字再重试。')}
   if(typeof raw!=='string')return null;
   try{
    const value=JSON.parse(raw);
    return validRecord(value,kind,key)?value:null;
   }catch{return null}
  }
  function store(storageKey,record){
   try{storage.setItem(storageKey,JSON.stringify(record))}catch{throw Error('草稿未能暂存，请先复制文字保留后再重试。')}
  }
  function removeAt(storageKey){
   try{storage.removeItem(storageKey)}catch{throw Error('草稿未能清除，请重试。')}
  }
  return Object.freeze({
   read(key){
    const record=readRecord(cardKey(key),'card',key);
    return record?{fields:record.fields,base:record.base,updatedAt:record.updatedAt}:null;
   },
   write(key,fields,base){
    const storageKey=cardKey(key),normalized=normalize(fields),original=normalize(base);
    store(storageKey,{format:FORMAT,version:VERSION,kind:'card',key,fields:normalized,base:original,updatedAt:Date.now()});
   },
   remove(key){removeAt(cardKey(key))},
   readNew(){const record=readRecord(PREFIX+'new','new');return record?record.fields:null},
   writeNew(fields){
    const normalized=normalize(fields);
    if(FIELDS.every(key=>normalized[key]==='')){removeAt(PREFIX+'new');return}
    store(PREFIX+'new',{format:FORMAT,version:VERSION,kind:'new',fields:normalized,updatedAt:Date.now()});
   },
   removeNew(){removeAt(PREFIX+'new')}
  });
 }
 globalThis.TopicDrafts=Object.freeze({create,sameFields});
})();
