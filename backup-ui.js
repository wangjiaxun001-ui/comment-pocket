let pendingTopicBackup=null,backupRead=0;
function backupMessage(text){$('backupStatus').textContent=text}
$('backupTopics').onclick=()=>{
 try{
  const cards=model.cards.map(c=>({...c,fields:cardDrafts.get(c.key)||c.fields}));
  const backup=TopicBackup.create(cards,cardClips);
  const url=URL.createObjectURL(new Blob([JSON.stringify(backup)],{type:'application/json;charset=utf-8'}));
  const a=document.createElement('a'),date=new Date();
  a.href=url;a.download='半吊牌选题备份-'+date.getFullYear()+'-'+String(date.getMonth()+1).padStart(2,'0')+'-'+String(date.getDate()).padStart(2,'0')+'.json';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
  backupMessage('已生成备份：'+backup.cards.length+' 张选题、'+backup.clips.length+' 段参考口播。请保管好下载的文件。');
 }catch(error){backupMessage(error.message||'备份未成功，请重试。')}
};
$('chooseTopicBackup').onclick=()=>{$('topicBackupFile').value='';$('topicBackupFile').click()};
$('topicBackupFile').onchange=async()=>{
 const file=$('topicBackupFile').files[0],read=++backupRead;
 pendingTopicBackup=null;if(!file)return;
 backupMessage('正在检查备份文件…');
 try{
  if(file.size>TopicBackup.MAX_BYTES)throw Error('备份文件超过 5 MB，请选择较小的选题备份。');
  const backup=TopicBackup.parse(await file.text());if(read!==backupRead)return;
  const preview=TopicBackup.plan(model.cards,backup);
  pendingTopicBackup=backup;
  $('backupPreview').textContent='文件中共有 '+backup.cards.length+' 张选题。将补充 '+preview.added+' 张选题和 '+preview.clips.length+' 段参考口播，跳过已有的 '+preview.skipped+' 张。';
  $('confirmTopicRestore').disabled=!preview.added;
  $('restoreError').textContent=preview.added?'':'这些选题已经在库里，无需重复导入。';
  backupMessage('文件检查完成。');$('restoreTopicDialog').showModal();
 }catch(error){if(read===backupRead)backupMessage(error.message||'无法读取这份备份文件。')}
};
$('restoreTopicDialog').addEventListener('close',()=>{pendingTopicBackup=null;backupRead++});
$('confirmTopicRestore').onclick=()=>{
 if(!pendingTopicBackup)return;
 try{
  // Re-read current storage at confirmation, in case another page saved a card.
  const result=commitTopicRestore(localStorage,pointer,model,pendingTopicBackup);
  model=result.model;
  $('restoreTopicDialog').close();render();changeView('saved');
  $('cardSearch').value='';$('cardFilter').value='';$('pinnedOnly').checked=false;
  $('cardShelf').value=result.newCards.length&&result.newCards.every(c=>c.archived)?'archived':'active';
  filterSavedCards();
  backupMessage('已补充 '+result.added+' 张选题和 '+result.clips.length+' 段参考口播；已有的 '+result.skipped+' 张选题保持原样。');
 }catch(error){$('restoreError').textContent=error.message||'导入失败，请重试。'}
};
