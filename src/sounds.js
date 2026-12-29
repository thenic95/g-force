import {V,clamp} from './engine.js';
import {tiePitch} from './spacing.js';

// Mechanical sound is driven by the two axles and physical splice spacing.
// It follows the simulation clock, including after a jump on the timeline.
export function spliceEvents(start,end,length){
  const step=tiePitch(length),period=step*8,events=[];
  if(start==null||end<=start||end-start>period)return events;
  for(const axle of [.89,-.89]){
    const first=3*step-.273-axle;
    const at=first+period*(1+Math.floor((start-first)/period));
    if(at<=end)events.push({at,axle})
  }
  return events.sort((a,b)=>a.at-b.at)
}

const falls=V(90,8,-84);
export function acoustics(position,q){
  const source=falls.clone().sub(position),dist=source.length();
  const pan=V(1,0,0).applyQuaternion(q).dot(source.normalize());
  return {pan:pan*.91,water:1/(1+(dist/44)**2)}
}
const set=(param,value,time,slew=.045)=>param.setTargetAtTime(value,time,slew);
export class RideSound {
  enabled=true
  init(){
    if(!this.enabled)return;
    try{
      if(!this.ctx)this.setup(new AudioContext());
      this.ctx.resume().catch(()=>{})
    }catch{this.enabled=false;this.ctx?.close();this.ctx=null}
  }
  setup(c){
    this.ctx=c;
    const limiter=c.createDynamicsCompressor();
    limiter.threshold.value=-12;limiter.ratio.value=5;limiter.knee.value=9;limiter.connect(c.destination);
    const bus=this.bus=c.createGain();bus.gain.value=0;bus.connect(limiter);
    const reflection=c.createDelay(.4),air=c.createBiquadFilter(),send=this.send=c.createGain();
    send.gain.value=.12;air.frequency.value=2700;reflection.delayTime.value=.093;
    send.connect(reflection);reflection.connect(air);air.connect(bus);
    const noise=c.createBuffer(1,4*c.sampleRate,c.sampleRate);
    const data=noise.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    const layer=(filter,hz,q,pan,offset)=>{
      const source=c.createBufferSource(),eq=c.createBiquadFilter(),gain=c.createGain(),p=c.createStereoPanner();
      source.buffer=noise;source.loop=true;
      eq.type=filter;eq.frequency.value=hz;eq.Q.value=q;
      gain.gain.value=0;p.pan.value=pan;
      source.connect(eq);eq.connect(gain);gain.connect(p);p.connect(bus);source.start(0,offset);
      return {gain:gain.gain,hz:eq.frequency,pan:p.pan}
    };
    this.left=layer('lowpass',360,.5,-.88,0);
    this.right=layer('lowpass',370,.5,.88,1.63);
    this.rail=layer('bandpass',117,2.4,0,.987);
    this.air=layer('bandpass',1620,.86,0,2.31);
    this.brake=layer('bandpass',3200,2,0,1.27);
    this.water=layer('lowpass',3600,.32,0,3.04);
    // A short impact has a noisy contact followed by a damped steel ring.
    const impact=(h,decay)=>{
      const buffer=c.createBuffer(1,Math.floor(.17*c.sampleRate),c.sampleRate),a=buffer.getChannelData(0);
      for(let i=0;i<a.length;i++){
        const t=i/c.sampleRate;
        a[i]=Math.min(1,t*1200)*((Math.random()-.5)*Math.exp(-t*205)+
          .36*Math.exp(-t*decay)*Math.sin(6.283*h*t)+.18*Math.exp(-t*decay*2)*Math.sin(14.86*h*t))
      }
      return buffer
    };
    this.joint=impact(107,33);this.pawl=impact(536,59);this.catch=impact(197,23)
  }
  hit(buffer,level,pan,when){
    const c=this.ctx,s=c.createBufferSource(),g=c.createGain(),p=c.createStereoPanner();
    s.buffer=buffer;g.gain.value=level;p.pan.value=pan;
    s.connect(g);g.connect(p);p.connect(this.bus);p.connect(this.send);s.start(when);
    s.onended=()=>{s.disconnect();g.disconnect();p.disconnect()}
  }
  update(speed=0,g=0,d=0,scene){
    if(!this.ctx||!this.bus)return;
    const now=this.ctx.currentTime;
    if(!scene||!this.enabled){
      set(this.bus.gain,0,now,.018);this.d=null;this.phase=0;return
    }
    const {position,q,canopy,rail,lateral=0,phase,length}=scene;
    const {water,pan}=acoustics(position,q);
    const v=clamp(speed/36,0,1.35),bank=clamp(lateral*.18,-.55,.55);
    const fly=phase<1?Math.sin(phase*Math.PI)**2:0;
    set(this.bus.gain,clamp(phase*3.25,0,.82),now,.035);
    set(this.send.gain,.10+canopy*.42,now);
    set(this.water.gain,.43*water,now,.09);set(this.water.pan,pan,now);
    for(const dir of [-1,1]){
      const channel=dir<0?this.left:this.right;
      const gust=1+.09*Math.sin(.124*d+dir*1.6)+.046*Math.sin(.693*d);
      set(channel.hz,260+v*1536+fly*1435,now,.09);
      set(channel.gain,(fly*.22+.41*v*v)*gust*(.93+dir*bank*.54),now,.075)
    }
    set(this.rail.hz,59+v*97,now);
    set(this.rail.pan,bank,now);
    set(this.rail.gain,phase<1?0:Math.min(1.34,v**.57*(.83+.176*Math.abs(g))),now);
    set(this.air.gain,.09*fly+.085*v,now);
    set(this.air.hz,1200+900*v+600*fly,now);
    set(this.brake.gain,rail==='brake'?v*.29:rail==='launch'?v*.19:0,now);
    if(phase>=.815&&this.phase<.815)this.hit(this.catch,.31,.06,now);
    if(phase===1){
      for(const event of spliceEvents(this.d,d,length)){
        this.hit(this.joint,(event.axle>0?.29:.19)*(.43+v),bank,now)
      }
      if(rail==='lift'&&this.d!=null&&d>this.d&&Math.floor(d/.53)!==Math.floor(this.d/.53)){
        this.hit(this.pawl,.119,.1,now)
      }
      this.d=d
    }
    this.phase=phase
  }
}
