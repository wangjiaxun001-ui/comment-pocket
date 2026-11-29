// Saved topic cards and their reference clips only. No browser storage writes here.
(function () {
 'use strict';
 const FORMAT='bandiaopai-topic-library',VERSION=1,MAX_BYTES=5*1024*1024;
 const fail=message=>{throw new Error(message)};
 const own=(value,key)=>Object.prototype.hasOwnProperty.call(value,key)?value[key]:undefined;
 const isObject=value=>value!==null&&typeof value==='object'&&!Array.isArray(value);
 function object(value,label){if(!isObject(value))fail(label+'格式不正确，请重新选择完整备份文件。');return value}
 function array(value,label,limit,fallback=false){
  if(value===undefined&&fallback)return [];
  if(!Array.isArray(value))fail(label+'格式不正确，请重新选择完整备份文件。');
  if(value.length>limit)fail(label+'数量过多，请分批整理后再备份。');
  return value;
 }
 function string(value,label,max=200000,fallback=''){
  if(value===undefined)return fallback;
  if(typeof value!=='string')fail(label+'应为文字，请检查备份文件。');
  if(value.length>max)fail(label+'过长，请缩短后再备份。');
  return value;
 }
 function flag(value,label,fallback=false){
  if(value===undefined)return fallback;
  if(typeof value!=='boolean')fail(label+'格式不正确，请检查备份文件。');
  return value;
 }
 function webUrl(value,label){
  const raw=string(value,label,8192).trim();
  if(!/^https?:\/\//i.test(raw))return '';
  try{const url=new URL(raw);return url.hostname&&(url.protocol==='https:'||url.protocol==='http:')?raw:''}catch{return ''}
 }
 function checkSize(text){
  if(new TextEncoder().encode(text).byteLength>MAX_BYTES)fail('备份文件超过 5 MB，请减少选题内容后再试。');
 }
 function row(value,label,reply=false){
  const source=object(value,label),result={text:string(own(source,'text'),label+'原话')};
  for(const key of ['id','parent','who','work']){
   const value=own(source,key);if(value!==undefined)result[key]=string(value,label+'资料',20000);
  }
  result.url=webUrl(own(source,'url'),label+'来源链接');
  const author=own(source,'author');if(author!==undefined)result.author=flag(author,label+'回复身份');
  const likes=own(source,'likes');
  if(likes!==undefined&&likes!==null){
   if(!Number.isSafeInteger(likes)||likes<0)fail(label+'点赞数不正确，请检查备份文件。');
   result.likes=likes;
  }
  const replies=array(own(source,'replies'),label+'回复',1000,true);
  if(reply&&replies.length)fail('备份里的回复层级不正确，请重新导出备份。');
  result.replies=replies.map((item,i)=>row(item,label+'第 '+(i+1)+' 条回复',true));
  return result;
 }
 function card(value,index){
  const label='第 '+(index+1)+' 张选题',source=object(value,label);
  const key=string(own(source,'key'),label+'编号',65536);
  if(!key.trim())fail(label+'缺少编号，请重新导出备份。');
  const fieldsSource=object(own(source,'fields'),label+'内容'),fields={};
  for(const name of ['title','idea','shot','ask','note','noteTitle'])fields[name]=string(own(fieldsSource,name),label+(name==='title'?'标题':'内容'),name==='title'?10000:200000);
  if(!fields.title.trim())fail(label+'还没有标题，请先填写标题再备份。');
  fields.noteUrl=webUrl(own(fieldsSource,'noteUrl'),label+'笔记链接');
  const status=own(source,'status');
  if(status!==undefined&&!['planned','filmed'].includes(status))fail(label+'拍摄状态不正确，请检查备份文件。');
  const result={key,fields,evidence:array(own(source,'evidence'),label+'原话',5000,true).map((item,i)=>row(item,label+'第 '+(i+1)+' 条')),
   date:string(own(source,'date'),label+'日期',100),sample:flag(own(source,'sample'),label+'样本状态'),
   archived:flag(own(source,'archived'),label+'归档状态'),pinned:flag(own(source,'pinned'),label+'置顶状态'),status:status||'planned'};
  const origin=own(source,'origin');
  if(origin!==undefined){if(origin!=='manual')fail(label+'来源类型不正确，请检查备份文件。');result.origin='manual'}
  return result;
 }
 function clip(value,label){
  const source=object(value,label),id=string(own(source,'id'),label+'作品编号',22),t=string(own(source,'t'),label+'原话',5000);
  if(!/^\d{10,22}$/.test(id)||!t.trim())fail(label+'缺少有效作品编号或原话，请重新导出备份。');
  const s=own(source,'s'),e=own(source,'e');
  if(!Number.isFinite(s)||!Number.isFinite(e)||s<0||e<=s||e>86400)fail(label+'时间不正确，请重新导出备份。');
  const result={id,s,e,t,title:string(own(source,'title'),label+'作品名',240,'抖音作品')};
  const note=own(source,'note');if(note!==undefined)result.note=string(note,label+'参考点');
  return result;
 }
 function normalize(value){
  const source=object(value,'备份');
  if(own(source,'format')!==FORMAT)fail('请选择半吊牌选题库导出的备份文件。');
  if(own(source,'version')!==VERSION)fail('这个备份版本暂不支持，请先更新选题夹。');
  const createdAt=string(own(source,'createdAt'),'备份时间',100);
  if(!createdAt||!Number.isFinite(Date.parse(createdAt)))fail('备份时间不完整，请重新导出备份。');
  const cards=array(own(source,'cards'),'选题',5000).map(card),keys=new Set();
  for(const item of cards){if(keys.has(item.key))fail('备份中有重复的选题编号，请重新导出备份。');keys.add(item.key)}
  const clipKeys=new Set();
  const clips=array(own(source,'clips'),'参考口播',20000).map((entry,index)=>{
   const label='第 '+(index+1)+' 段参考口播',source=object(entry,label);
   const cardKey=string(own(source,'cardKey'),label+'选题编号',65536);
   if(!keys.has(cardKey))fail(label+'找不到所属选题，请重新导出完整备份。');
   const item=clip(own(source,'clip'),label),key=JSON.stringify([cardKey,item.id,Math.round(item.s*1000),Math.round(item.e*1000)]);
   if(clipKeys.has(key))fail('备份中有重复的参考口播，请重新导出备份。');
   clipKeys.add(key);return {cardKey,clip:item};
  });
  return {format:FORMAT,version:VERSION,createdAt,cards,clips};
 }
 function create(cards,getClips=()=>[]){
  const list=array(cards,'选题',5000),clips=[];
  for(const [index,item] of list.entries()){
   object(item,'第 '+(index+1)+' 张选题');
   const key=string(own(item,'key'),'选题编号',65536);
   const refs=typeof getClips==='function'?getClips(key):[];
   for(const value of array(refs,'参考口播',20000))clips.push({cardKey:key,clip:value});
  }
  const result=normalize({format:FORMAT,version:VERSION,createdAt:new Date().toISOString(),cards:list,clips});
  checkSize(JSON.stringify(result));return result;
 }
 function parse(text){
  if(typeof text!=='string')fail('无法读取备份文件，请重新选择。');
  checkSize(text);let value;
  try{value=JSON.parse(text.replace(/^\uFEFF/,''))}catch{fail('备份文件不完整或已损坏，请重新选择。')}
  return normalize(value);
 }
 function plan(currentCards,backup){
  const current=array(currentCards,'当前选题',5000),data=normalize(backup);
  checkSize(JSON.stringify(data));
  const keys=new Set(current.map((item,index)=>{
   object(item,'当前第 '+(index+1)+' 张选题');
   const key=string(own(item,'key'),'当前选题编号',65536);
   if(!key.trim())fail('当前选题有缺失编号，请先保留现有内容。');
   return key;
  }));
  const newCards=data.cards.filter(item=>!keys.has(item.key)),newKeys=new Set(newCards.map(item=>item.key));
  if(current.length+newCards.length>5000)fail('恢复后选题超过 5000 张，请先整理当前选题库。');
  return {cards:[...newCards,...current],newCards,clips:data.clips.filter(entry=>newKeys.has(entry.cardKey)),added:newCards.length,skipped:data.cards.length-newCards.length};
 }
 globalThis.TopicBackup=Object.freeze({create,parse,plan,MAX_BYTES});
})();
