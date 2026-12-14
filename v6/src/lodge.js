/* Shared home. One latest event per decoration, and one target per calendar month. */
(function(TL){
  'use strict';
  const items=[['roof','陶红屋顶',0],['flowers','野花小径',15],['lights','露台灯串',60],['swing','双人秋千',180],['boat','湖边小船',360],['stars','星光满天',600]];
  const month=t=>new Date(t+28800000).toISOString().slice(0,7);
  function model(events,view,now){
    const period=month(now),decor={},total=view.minutes;
    let goal=600;
    for(const e of events.filter(e=>e.kind==='decor'||e.kind==='goal').sort((a,b)=>a.time-b.time||a.id.localeCompare(b.id))){
      if(e.kind==='goal'&&e.month===period&&Number.isInteger(e.minutes)&&e.minutes>=1&&e.minutes<=44640)goal=e.minutes;
      if(e.kind==='decor'&&items.some(([k])=>k===e.item))decor[e.item]=!!e.on;
    }
    const minutes=view.trees.filter(t=>month(t.start)===period).reduce((n,t)=>n+t.minutes,0);
    return {period,total,goal,minutes,items:items.map(([key,label,cost])=>({key,label,cost,available:total>=cost,on:total>=cost&&(decor[key]??true)}))};
  }
  const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  function landscape(){
    const pines=(n,y,size,fill,offset)=>many(n,i=>'<use href="#fir" transform="translate('+(i*740/n-10+offset)+' '+(y+Math.sin(i*7)*7)+') scale('+(size*(.65+.35*Math.sin(3*i+1)))+')" fill="'+fill+'"/>');
    return `<svg viewBox="0 0 720 340" role="img" aria-label="松林与湖泊之间的双人小屋" xmlns="http://www.w3.org/2000/svg">
    <defs>
      <linearGradient id="dusk" x2="0" y2="1"><stop stop-color="#19334b"/><stop offset=".36" stop-color="#547486"/><stop offset=".66" stop-color="#ffc494"/><stop offset="1" stop-color="#e3a676"/></linearGradient>
      <linearGradient id="lake" x2="0" y2="1"><stop stop-color="#9bb7b4"/><stop offset="1" stop-color="#376668"/></linearGradient>
      <radialGradient id="light"><stop stop-color="#fff5bc" stop-opacity=".75"/><stop offset="1" stop-color="#ffc66a" stop-opacity="0"/></radialGradient>
      <path id="fir" d="M0 -110L-12 -77 -7 -79 -19 -54 -12 -57 -27 -28 -17 -33 -34 -5 -3 -10 -3 0 3 0 3 -10 34 -5 17 -33 27 -28 12 -57 19 -54 7 -79 12 -77Z"/>
    </defs>
    <rect width="720" height="340" fill="url(#dusk)"/>
    <g fill="#fff4c6">${many(26,i=>'<circle cx="'+(i*73%714)+'" cy="'+(i*i*37%112)+'" r="'+(i%3*.4+.6)+'"/>')}</g>
    <g data-decor="stars" fill="#ffe6ab">${many(12,i=>'<path transform="translate('+(i*133%700)+' '+(10+i*57%96)+')" d="M0 -6L1 -1 5 0 1 1 0 6 -1 1 -5 0 -1 -1Z"/>')}</g>
    <circle cx="527" cy="76" r="61" fill="url(#light)"/><circle cx="527" cy="76" r="23" fill="#fff2c7"/>
    <path fill="#617a86" d="M0 137L98 82 149 116 226 100 313 164 425 107 494 144 583 95 720 169V230H0Z"/>
    <path fill="#455e6a" d="M0 85L154 158 213 140 299 170 391 134 494 178 640 112 720 135V229H0Z"/>
    <path fill="#2e5056" d="M0 163Q141 123 329 188Q510 203 720 145V230H0Z"/>
    ${pines(84,200,.42,'#2e5056',3)}
    <path fill="url(#lake)" d="M0 202H720V340H0Z"/>
    <g stroke="#ffdfa4" opacity=".72">${many(23,i=>'<path d="M'+(490+Math.sin(i*5)*19)+' '+(205+i*4)+'h'+(50+Math.sin(i)*26)+'"/>')}</g>
    <path fill="#224849" d="M0 184Q160 219 263 213Q434 203 482 238L0 270Z"/>
    ${pines(11,226,.91,'#214447',0).split('/>').slice(0,5).join('/>')+'/> '}
    <path fill="#476853" d="M0 223Q242 183 437 242L542 288 720 320V340H0Z"/>
    <path fill="#264f46" d="M0 245Q200 220 373 265T720 283V340H0Z"/>
    <path d="M245 237Q338 249 301 283T440 340H273Q206 311 265 280T221 238" fill="#b59a72"/>
    <g data-decor="boat" transform="translate(549 236)"><path d="M-39 0L39 -3 23 10H-25Z" fill="#713f31"/><path d="M-39 0L39 -3" stroke="#ffd598" stroke-width="4"/><path d="M-6 -10L16 17" stroke="#c79865" stroke-width="4"/></g>
    <g transform="translate(178 116)">
      <path fill="#83513d" d="M0 62L55 3 114 61V124H0Z"/>
      <path fill="#533c34" d="M112 59H240V119L112 124Z"/>
      ${many(8,i=>'<path d="M116 '+(68+i*7)+'l122 -3" stroke="#382f28" stroke-width="2"/>')}
      <path fill="#533d37" d="M177 6V-21H197V29Z"/><path stroke="#d5c1a0" stroke-width="5" d="M174 -20H200"/>
      <path fill="var(--tile,#b96041)" d="M55 -9L186 -4 251 61 112 67Z"/>
      ${many(8,i=>'<path d="M'+(66+i*16)+' -3l58 65" stroke="#432f30" opacity=".32" stroke-width="3"/>')}
      <path fill="none" stroke="#352f30" stroke-width="10" d="M-12 68L55 -7 114 67 251 61"/>
      <path fill="none" stroke="#d8a372" stroke-width="4" d="M-13 62L55 -13 116 61"/>
      <path fill="#372d29" d="M34 123V69H75V123Z"/><path fill="#ffc976" d="M40 74H69V103H40Z"/>
      <circle cx="54" cy="39" r="14" fill="#ffd67e" stroke="#553828" stroke-width="5"/>
      ${many(2,i=>'<g transform="translate('+(136+53*i)+' 73)"><rect width="33" height="32" fill="#ffdc83" stroke="#241f20" stroke-width="5"/><path d="M16 0v32M0 16h33" stroke="#784631" stroke-width="3"/><circle cx="16" cy="16" r="33" fill="url(#light)" opacity=".5"/></g>')}
      <path stroke="#261f1d" stroke-width="6" d="M-8 124H115L244 119"/><path stroke="#d29459" stroke-width="5" d="M24 130H84M17 137H91"/>
      <g data-decor="lights"><path d="M108 63Q175 91 248 58" fill="none" stroke="#271d19" stroke-width="2"/>${many(11,i=>'<circle cx="'+(110+i*13.5)+'" cy="'+(65+Math.sin(i*.314)*12-i*.45)+'" r="3" fill="#fff2a8"/>')}</g>
    </g>
    <use href="#fir" transform="translate(131 252) scale(1.5)" fill="#133e39"/>
    <use href="#fir" transform="translate(54 284) scale(2.35)" fill="#112f31"/>
    <use href="#fir" transform="translate(705 300) scale(2.5)" fill="#143735"/>
    <use href="#fir" transform="translate(629 296) scale(1.55)" fill="#1a4139"/>
    <path fill="#142f30" d="M0 278Q127 245 247 340H0ZM409 340Q595 267 720 275V340Z"/>
    <g data-decor="swing" stroke="#b98a5d" fill="none"><path stroke-width="6" d="M418 305L443 217H525L551 303M443 217L467 303M525 217L502 300"/><path stroke="#f9dbab" stroke-width="2" d="M453 217V276H512V217"/><path d="M447 275H518" stroke-width="9"/></g>
    <g data-decor="flowers">${many(45,i=>'<circle cx="'+(i%2===0?35+i*4:380+i*6)+'" cy="'+(264+i*23%68)+'" r="'+(1+i%3)+'" fill="'+['#ffc0a7','#ffeea2','#e59076'][i%3]+'"/>')}</g>
    </svg>`;
  }
  TL.lodge={model,landscape,month};
})(window.TL);
