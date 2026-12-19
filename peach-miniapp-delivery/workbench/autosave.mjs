// Serialize writes with the server's draft ID. No browser storage shared by projects.
export function autosave(save,notify,error) {
  let dirty=false, running
  async function persist(){
    while(dirty){
      dirty=false
      try { await save() }
      catch(e){
        dirty=true
        notify('草稿未保存，请暂留本页。')
        error(e.message)
        return false
      }
    }
    notify('草稿已保存在本机')
    return true
  }
  function flush(){
    if(running) return running
    if(!dirty) return Promise.resolve(true)
    running=persist().finally(()=>{running=null})
    return running
  }
  function edit(){
    dirty=true
    notify('正在保存草稿…')
    void flush()
  }
  const pending=()=>!!running || dirty
  window.addEventListener('beforeunload',event=>{
    if(pending()){event.preventDefault();event.returnValue=true}
  })
  return {edit,flush,pending}
}
