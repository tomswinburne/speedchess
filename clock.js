'use strict';
const $=s=>document.querySelector(s);
const faces=[$('#first'),$('#second')], times=faces.map(f=>f.querySelector('.time'));
const control=$('#control'), audio=$('#audio'), choices=$('#choices'), confirmReset=$('#confirm');
const presets=[[1,0],[1,1],[2,1],[3,0],[3,2],[5,0],[5,3],[5,5],[6,0],[10,0],[10,5],[15,10]];
function read(key){try{return localStorage.getItem('tempo-'+key)}catch{return null}}
function save(key,value){try{localStorage.setItem('tempo-'+key,value)}catch{}}
const custom=$('#custom'), minutes=$('#minutes'), seconds=$('#seconds'), extra=$('#extra');
function validTime([m,s,inc]){
  return [m,s,inc].every(n=>Number.isInteger(n)&&n>=0&&n<=99)&&s<60&&m+s>0;
}
const stored=(read('time')||'').split(',').map(Number);
let [mins,secs,increment]=validTime(stored)?stored:[6,0,0];
let sound=read('sound')!=='off';
function timeLabel(){
  const base=secs?mins+':'+String(secs).padStart(2,'0'):String(mins);
  return base+' + '+increment;
}
let remaining,active,phase,deadline,frame,context,lock,requesting=false;
async function awake(){
  if(!navigator.wakeLock)return;
  if(phase!=='running'||document.hidden){if(lock)lock.release().catch(()=>{});lock=null;return}
  if(lock||requesting)return;
  requesting=true;
  try{
    const token=await navigator.wakeLock.request('screen');
    lock=token;
    token.addEventListener('release',()=>{if(lock===token)lock=null});
    if(phase!=='running'||document.hidden)awake();
  }catch{}finally{requesting=false}
}
function clickSound(end=false){
  if(!sound)return;
  try{
    if(!context)context=new (window.AudioContext||window.webkitAudioContext)();
    if(context.state==='suspended')context.resume().catch(()=>{});
    const o=context.createOscillator(),gain=context.createGain(),t=context.currentTime,d=end?.48:.045;
    o.frequency.setValueAtTime(end?430:980,t);
    o.frequency.exponentialRampToValueAtTime(end?190:320,t+d);
    gain.gain.setValueAtTime(.14,t);
    gain.gain.exponentialRampToValueAtTime(.0001,t+d);
    o.connect(gain);gain.connect(context.destination);o.start(t);o.stop(t+d);
  }catch{}
}
function showTime(i,ms){
  const secs=Math.ceil(ms/1000),low=ms<10000&&ms>0;
  const str=low?(Math.ceil(ms/100)/10).toFixed(1):Math.floor(secs/60)+':'+String(secs%60).padStart(2,'0');
  if(times[i].textContent!==str)times[i].textContent=str;
  times[i].classList.toggle('long',str.length>=5);
  times[i].classList.toggle('wide',str.length>=6);
  faces[i].classList.toggle('low',low&&phase==='running'&&i===active);
}
function display(){
  const running=phase==='running',paused=phase==='paused',ready=phase==='ready';
  faces.forEach((face,i)=>{
    const turn=i===active;
    const style=ready?'ready':running?(turn?'active':'dim'):paused?(turn?'paused':'dim'):(turn?'flagged':'finished');
    const label=ready?'Tap to start':running?(turn?'Tap to switch':'Waiting'):paused?'Paused':(turn?'Time’s up':'Time remaining');
    face.className='face '+style;
    face.querySelector('.hint span').textContent=label;
    face.setAttribute('aria-disabled',String(!ready&&!(turn&&running)));
    showTime(i,remaining[i]);
  });
  const title=running?'Pause':paused?'Resume':timeLabel();
  control.classList.toggle('live',running||paused);
  control.querySelector('span').textContent=title;
  control.querySelector('use').setAttribute('href',running?'#pause':paused?'#play':'#timer');
  control.setAttribute('aria-label',running||paused?title:'Change time control, '+title);
  awake();
}
function reset(){
  cancelAnimationFrame(frame);
  remaining=Array(2).fill((mins*60+secs)*1000);
  phase='ready';active=-1;display();
}
function expired(now){
  if(now<deadline)return false;
  remaining[active]=0;phase='over';cancelAnimationFrame(frame);display();clickSound(true);return true;
}
function tick(){
  if(phase!=='running')return;
  const now=performance.now();
  if(expired(now))return;
  showTime(active,deadline-now);
  frame=requestAnimationFrame(tick);
}
function run(i,now){
  active=i;deadline=now+remaining[i];phase='running';
  cancelAnimationFrame(frame);display();tick();
}
function hit(i){
  const now=performance.now();
  if(phase==='running'){
    if(i!==active||expired(now))return;
    remaining[i]=deadline-now+increment*1000;
  }else if(phase!=='ready')return;
  run(1-i,now);
  clickSound();
}
function pause(){
  const now=performance.now();
  if(expired(now))return;
  remaining[active]=deadline-now;phase='paused';
  cancelAnimationFrame(frame);display();
}
faces.forEach((face,i)=>{
  face.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    e.preventDefault();hit(i);
  });
  face.addEventListener('contextmenu',e=>e.preventDefault());
  face.addEventListener('click',e=>{if(e.detail===0)hit(i)});
});
control.onclick=()=>{
  if(phase==='running')pause();
  else if(phase==='paused')run(active,performance.now());
  else {
    minutes.value=mins;seconds.value=secs;extra.value=increment;
    minutes.setCustomValidity('');
    Array.from($('#options').children).forEach((b,i)=>{
      const [m,inc]=presets[i];
      b.setAttribute('aria-pressed',String(m===mins&&inc===increment&&secs===0));
    });
    choices.showModal();choices.scrollTop=0;
  }
};
$('#restart').onclick=()=>{
  if(phase==='running')pause();
  if(phase==='paused')confirmReset.showModal();
  else reset();
};
$('#cancel').onclick=()=>confirmReset.close();
$('#yes').onclick=()=>{confirmReset.close();reset()};
$('.close').onclick=()=>choices.close();
for(const dialog of [choices,confirmReset])dialog.onclick=e=>{
  if(e.target!==dialog)return;
  const box=dialog.getBoundingClientRect();
  if(e.clientX<box.left||e.clientX>box.right||e.clientY<box.top||e.clientY>box.bottom)dialog.close();
};
function setTime(values){
  [mins,secs,increment]=values;
  save('time',values.join(','));
  choices.close();reset();
}
presets.forEach(([m,inc])=>{
  const button=document.createElement('button');
  button.textContent=m+' + '+inc;
  button.onclick=()=>setTime([m,0,inc]);
  $('#options').append(button);
});
custom.oninput=()=>minutes.setCustomValidity('');
custom.onsubmit=e=>{
  e.preventDefault();
  const values=[minutes.valueAsNumber,seconds.valueAsNumber,extra.valueAsNumber];
  if(validTime(values))setTime(values);
  else {
    minutes.setCustomValidity('Choose at least one second per player.');
    minutes.reportValidity();
  }
};
function audioIcon(){
  audio.title=sound?'Mute sounds':'Enable sounds';
  audio.setAttribute('aria-label',audio.title);
  audio.querySelector('use').setAttribute('href',sound?'#speaker':'#mute');
}
audio.onclick=()=>{sound=!sound;save('sound',sound?'on':'off');audioIcon();clickSound()};
document.addEventListener('visibilitychange',()=>{
  if(!document.hidden&&phase==='running'){cancelAnimationFrame(frame);tick();awake()}
});
audioIcon();reset();
