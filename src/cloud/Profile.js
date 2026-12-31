// Reads are constrained by RLS and user_id. Writes also require an exact
// revision so a stale simulator window cannot silently replace a newer save.
export class Profile {
  constructor(client,userId,store,report){
    this.client=client;
    this.userId=userId;
    this.store=store;
    this.report=report;
    this.revision=0;
    this.pending=0;
  }
  async load(guest){
    const {data,error}=await this.client.from('pilot_settings').select('revision,settings')
      .eq('user_id',this.userId).maybeSingle();
    if(error)throw error;
    if(data&&(!Number.isInteger(data.revision)||data.revision<1||!data.settings))throw Error('bad profile');
    this.store.connect(data?.settings,guest);
    this.revision=data?.revision??0;
  }
  start(){
    this.report(this.revision?'restored':'first');
    this.store.onChange=()=>{
      this.pending++;
      if(!this.revision||this.conflict||this.closed)return;
      this.report('dirty');
      clearTimeout(this.timer);
      this.timer=setTimeout(()=>this.save(),1800);
    };
  }
  save(){
    clearTimeout(this.timer);
    if(this.conflict||this.closed)return Promise.resolve(false);
    if(this.writing)return this.writing;
    this.writing=this.write().finally(()=>{this.writing=null;});
    return this.writing;
  }
  async write(){
    try{
      do{
        this.report('saving');
        const mark=this.pending;
        const settings=this.store.snapshot();
        const table=this.client.from('pilot_settings');
        const query=this.revision
          ?table.update({settings}).eq('user_id',this.userId).eq('revision',this.revision)
          :table.insert({user_id:this.userId,settings});
        const {data,error}=await query.select('revision').maybeSingle();
        if(this.closed)return false;
        if(error?.code==='23505'||(!error&&!data)){
          this.conflict=true;
          this.report('conflict');
          return false;
        }
        if(error||data.revision!==this.revision+1)throw Error('save failed');
        this.revision=data.revision;
        this.pending-=mark;
        clearTimeout(this.timer);
      }while(this.pending);
      this.report('saved');
      return true;
    }catch{
      if(!this.closed)this.report('error');
      return false;
    }
  }
  close(){
    clearTimeout(this.timer);
    this.closed=true;
    this.store.onChange=null;
  }
}
