// Restore is append-only. Commit the card library last so a failed write never
// leaves a visible half-imported card, and undo every clip written on failure.
function commitTopicRestore(storage, modelKey, fallbackModel, backup) {
 const stored=storage.getItem(modelKey);
 let current;
 try{current=stored===null?fallbackModel:JSON.parse(stored)}catch{throw Error('当前选题库无法读取，请先保留页面内容后再重试。')}
 if(!current||!Array.isArray(current.cards))throw Error('当前选题库格式不完整，未导入任何内容。');
 current={...current};
 for(const key of ['batches','notes','works']){
  if(current[key]===undefined)current[key]=[];
  else if(!Array.isArray(current[key]))throw Error('当前选题库格式不完整，未导入任何内容。');
 }
 const plan=TopicBackup.plan(current.cards,backup);
 if(!plan.added)return {...plan,model:current};
 const next={...current,cards:plan.cards};
 const changes=plan.clips.map(({cardKey,clip})=>{
  const key=clipKey(cardKey,clip);
  return {key,previous:storage.getItem(key),value:JSON.stringify(clip)};
 });
 const written=[];
 try{
  for(const change of changes){storage.setItem(change.key,change.value);written.push(change)}
  if(storage.getItem(modelKey)!==stored)throw Error('library-changed');
  storage.setItem(modelKey,JSON.stringify(next));
 }catch(error){
  // Release new values first; restoring old values then fits the original quota.
  const rollback=written.filter(change=>storage.getItem(change.key)===change.value);
  for(const change of rollback)if(storage.getItem(change.key)===change.value)storage.removeItem(change.key);
  for(const change of rollback)if(change.previous!==null&&storage.getItem(change.key)===null)storage.setItem(change.key,change.previous);
  if(error.message==='library-changed')throw Error('另一页刚更新了选题，本次导入已取消。请再点一次补充，按最新内容合并。');
  throw Error('导入未能保存，原有选题保持不变。请检查浏览器存储空间后重试。');
 }
 return {...plan,model:next};
}
