// Continuous hydrophone perspective. No timer or audio work until the user opts in.
(function(root){
  root.createHydrophone=function(ac,bus){
    const mix=ac.createGain(),drift=ac.createBuffer(1,Math.round(ac.sampleRate*5.7),ac.sampleRate);
    mix.gain.value=0;mix.connect(bus);
    const data=drift.getChannelData(0);
    for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1;
    function layer(hz,q,rate,pan){
      const n=ac.createBufferSource(),bp=ac.createBiquadFilter(),level=ac.createGain(),st=ac.createStereoPanner();
      n.buffer=drift;n.loop=true;n.playbackRate.value=rate;
      bp.type='bandpass';bp.frequency.value=hz;bp.Q.value=q;level.gain.value=0;st.pan.value=pan;
      const lp=ac.createBiquadFilter();
      lp.type='lowpass';lp.Q.value=.62;lp.frequency.value=hz<100?340:1120;
      n.connect(bp).connect(lp).connect(level).connect(st).connect(mix);n.start(0,Math.random()*5);
      return (v,f)=>{level.gain.setTargetAtTime(v*(hz<60?.51:.32),ac.currentTime,.28);bp.frequency.setTargetAtTime(f,ac.currentTime,.38);};
    }
    const bottom=layer(74,.91,.83,.05),left=layer(380,1.1,1.23,-.72),right=layer(420,.98,.98,.7),mass=layer(43,2.1,.65,0);
    let bubbles=0,far=4,prev=-10;
    function ripple(t,f,len,pan,peak,end){
      const osc=ac.createOscillator(),gain=ac.createGain(),st=ac.createStereoPanner();
      st.pan.value=pan;osc.type='sine';
      osc.frequency.setValueAtTime(f,t);osc.frequency.exponentialRampToValueAtTime(f*end,t+len);
      gain.gain.setValueAtTime(.00001,t);gain.gain.exponentialRampToValueAtTime(peak,t+len*.14);
      gain.gain.exponentialRampToValueAtTime(.00001,t+len);
      osc.connect(gain).connect(st).connect(mix);osc.start(t);osc.stop(t+len+.02);
      osc.onended=()=>{osc.disconnect();gain.disconnect();st.disconnect();};
    }
    return function(depth,speed=0,range=100,live=true){
      const t=ac.currentTime;if(t-prev<.075&&live)return;prev=t;
      const wet=Math.min(1,Math.max(0,depth*1.6)),v=Math.min(1,Math.abs(speed)/3),pass=Math.exp(-.017*range*range);
      mix.gain.setTargetAtTime(live?wet:0,t,.18);
      if(!live||!wet)return;
      bottom(.78+.11*Math.sin(t*.61),85-1.2*Math.min(22,depth));
      left(.069+.078*v+.022*Math.sin(t*.74),365+95*v+56*Math.sin(t*.46));
      right(.057+.066*v+.027*Math.sin(t*1.09),475+67*v+35*Math.sin(t*.67));
      mass(.98*pass,48+16*pass);
      if(t>bubbles){
        const pan=(Math.random()-.5)*1.45;
        for(let i=0;i<2+Math.random()*5;i++){
          ripple(t+i*.08+Math.random()*.075,245+Math.random()*810,.066+Math.random()*.13,pan,.007+Math.random()*.016,1.38);
        }
        bubbles=t+1.8+Math.random()*5.2-v;
      }
      if(t>far){
        ripple(t,135+Math.random()*40,2.7,Math.sin(t),.011,.67);far=t+12+Math.random()*15;
      }
    };
  };
})(window);
