// Reads are constrained by RLS and user_id. Writes also require an exact
// revision so a stale simulator window cannot silently replace a newer save.
// Nothing is written unless the pilot asks for it: changes act at once, and are
// compared with the last save to tell whether there is something to keep.
export class Profile {
  constructor(client,userId,store,report){
    this.client=client;
    this.userId=userId;
    this.store=store;
    this.report=report;
    this.revision=0;
    this.saved=null;
  }
  // `draft` holds unsaved changes carried over a reload that the game itself
  // caused. They count only on top of the save they were made from.
  async load(guest,draft){
    const {data,error}=await this.client.from('pilot_settings').select('revision,settings')
      .eq('user_id',this.userId).maybeSingle();
    if(error)throw error;
    if(data&&(!Number.isInteger(data.revision)||data.revision<1||!data.settings))throw Error('bad profile');
    this.store.connect(data?.settings,guest);
    this.revision=data?.revision??0;
    this.conflict=false;
    this.saved=data?this.store.fingerprint():null;
    this.carried=false;
    if(draft?.user===this.userId&&draft.revision===this.revision){
      try{this.store.connect(draft.settings);this.carried=true;}catch{ /* The save itself is fine. */ }
    }
  }
  get dirty(){return this.store.fingerprint()!==this.saved;}
  draft(){return {user:this.userId,revision:this.revision,settings:this.store.snapshot()};}
  // Call once the game has taken over the settings. Values it rewrites in its
  // current format meanwhile are not changes made by the pilot.
  start(){
    if(this.revision&&!this.carried)this.saved=this.store.fingerprint();
    this.watch();
  }
  watch(){
    this.store.onChange=()=>this.tell();
    this.tell();
  }
  tell(){
    if(!this.closed&&!this.writing)this.report(this.conflict?'conflict':!this.revision?'first':this.dirty?'dirty':'saved');
  }
  save(){
    if(this.conflict||this.closed)return Promise.resolve(false);
    if(this.writing)return this.writing;
    this.writing=this.write().then(result=>{
      this.writing=null;
      // Changes made while saving stay unsaved and are shown as such.
      if(result==='saved')this.tell();else if(!this.closed)this.report(result);
      return result==='saved';
    });
    return this.writing;
  }
  async write(){
    try{
      this.report('saving');
      const settings=this.store.snapshot(),mark=this.store.fingerprint();
      const table=this.client.from('pilot_settings');
      const query=this.revision
        ?table.update({settings}).eq('user_id',this.userId).eq('revision',this.revision)
        :table.insert({user_id:this.userId,settings});
      const {data,error}=await query.select('revision').maybeSingle();
      if(error?.code==='23505'||(!error&&!data)){
        this.conflict=true;
        return 'conflict';
      }
      if(error||data.revision!==this.revision+1)throw Error('save failed');
      this.revision=data.revision;
      this.saved=mark;
      return 'saved';
    }catch{return 'error';}
  }
  close(){
    this.closed=true;
    this.store.onChange=null;
  }
}
