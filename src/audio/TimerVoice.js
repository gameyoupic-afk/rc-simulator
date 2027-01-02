import {timerClips} from './TimerVoiceData.js';
// Recorded English calls. A browser's own speech differs from one computer to
// the next and may have no English voice at all.
export class TimerVoice {
  constructor(audio,url='./assets/voice/timer.mp3'){this.audio=audio;this.url=url;}
  load(){
    const c=this.audio.ctx;
    if(!c)return Promise.resolve(null);
    return this.loading??=fetch(this.url).then(r=>{if(!r.ok)throw Error('HTTP '+r.status);return r.arrayBuffer();})
      .then(data=>c.decodeAudioData(data)).then(buffer=>this.buffer=buffer)
      .catch(error=>{console.warn('타이머 음성 로딩 실패',error);this.loading=null;return null;});
  }
  say(name){
    const {audio}=this,c=audio.ctx;
    if(!c||!audio.enabled||!this.buffer||!timerClips[name])return false;
    this.stop();
    const [start,length]=timerClips[name],source=c.createBufferSource(),gain=c.createGain();
    source.buffer=this.buffer;gain.gain.value=audio.voice;
    source.connect(gain).connect(c.destination);source.start(0,start,length);
    source.onended=()=>{source.disconnect();gain.disconnect();if(this.source===source)this.source=null;};
    this.source=source;this.last=name;
    if(audio.voice)audio.duck(length);
    return true;
  }
  stop(){if(this.source){try{this.source.stop();}catch{ /* already over */ }this.source=null;}}
}
