// The editor works on draft copies. Only Apply moves the fleet or retargets
// the active autopilot. Berth identifiers survive changes to display names.
(function (root) {
  'use strict';
  const $ = id => document.getElementById(id);
  const storeKey = 'mrs.fleet.layout.v1';
  const svgNS = 'http://www.w3.org/2000/svg';
  const mint = '#78efd4', amber = '#ffca72', sky = '#79c1ff';
  const initialSlots = () => [[-7,4.8],[-7,-4.8]];
  function make(tag, parent, attributes = {}, label = '') {
    const node = parent instanceof SVGElement || tag === 'svg'
      ? document.createElementNS(svgNS, tag) : document.createElement(tag);
    for (const [key,value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (label) node.textContent = label;
    if (parent) parent.append(node);
    return node;
  }
  // Draw a boat locally, bow toward +X, with a distinct coachroof and wash.
  function silhouette(parent, x, y, length, beam, color, bowLeft = false) {
    const g = make('g',parent,{transform:'translate('+x+' '+y+') scale('+(bowLeft ? -length : length)/100+' '+beam/40+')'});
    make('path',g,{d:'M-46 -20 H5 Q31 -20 50 0 Q31 20 5 20 H-46 Q-50 20 -50 15 V-15 Q-50 -20 -46 -20',fill:color});
    make('path',g,{d:'M-43 -16 H-21 V16 H-43 Z M-15 -14 H12 L19 -10 V10 L12 14 H-15 Z',fill:'#153947',opacity:'.8'});
    make('path',g,{d:'M5 -11 L16 -8 V8 L5 11 Z',fill:color});
  }
  function chart(parent,label) {
    return make('svg',parent,{viewBox:'0 0 320 316',class:'planChart',role:'img','aria-label':label});
  }
  function caption(parent,x,y,label,c='#c0d4df',size=12) {
    return make('text',parent,{x,y,fill:c,'font-size':size,'text-anchor':'middle'},label);
  }
  function svgPoint(svg,event) {
    return new DOMPoint(event.clientX,event.clientY).matrixTransform(svg.getScreenCTM().inverse());
  }
  function button(parent,text,click,props) {
    const b = make('button',parent,{type:'button',...props},text);
    b.onclick = click;
    return b;
  }
  root.createLayoutEditor = ({marina,escort,site,specs,inHarbor,inTeam,restage,selectScene}) => {
    const slips=site.berths, check=root.EscortFormation.check;
    let mode, vessels, slots, saved, stateError='', editingDefault=false;
    try { saved = JSON.parse(localStorage.getItem(storeKey)); } catch (_) {}
    if (saved?.berths) marina.arrange(saved.berths);
    if (saved?.slots && !check(saved.slots)) escort.configure('custom',saved.slots);
    function persist() {
      try {
        localStorage.setItem(storeKey,JSON.stringify({
          berths:marina.plan().map(v=>v.berth), slots:escort.selected==='custom' ? escort.custom : null
        }));
        return true;
      } catch (_) { return false; }
    }
    // Explicit preset selection also cancels auto-restoring a custom course.
    for (const b of document.querySelectorAll('#formationMode button')) b.addEventListener('click',persist);

    const editor=make('dialog',document.body,{id:'layoutEditor','aria-labelledby':'layoutHeading'});
    const heading=make('div',editor,{class:'planTitle'});
    make('strong',heading,{id:'layoutHeading'},'船队编排');
    const tabs=make('div',heading,{class:'planTabs',role:'group','aria-label':'编排类型'});
    const tabBerths=button(tabs,'场站泊位',()=>display('berths'));
    const tabWings=button(tabs,'伴航编队',()=>display('wings'));
    button(heading,'×',()=>editor.close(),{class:'planClose','aria-label':'关闭编排'});
    const work=make('div',editor,{class:'planWork'});
    const preview=make('div',work,{class:'planPreview'});
    const fields=make('div',work,{class:'planFields'});
    const note=make('div',editor,{class:'planNote',role:'status'});
    const actions=make('div',editor,{class:'planButtons'});
    button(actions,'恢复默认',()=>{
      stateError='';
      if (mode==='berths') vessels=marina.plan(true);
      else {slots=initialSlots();editingDefault=true;}
      display(mode);
    });
    const view=button(actions,'应用并查看',()=>commit(true));
    const apply=button(actions,'应用',()=>commit(false),{class:'planApply'});
    const launch=button(null,'',()=>open(inTeam() ? 'wings':'berths'),{
      id:'openLayout',title:'编排泊位和伴航队形','aria-label':'编排泊位和伴航队形','aria-haspopup':'dialog'
    });
    const icon=make('svg',launch,{viewBox:'0 0 24 24'});
    make('path',icon,{d:'M12 3 16 11 12 9 8 11 Z M6 12 10 20 6 18 2 20 Z M18 12 22 20 18 18 14 20 Z'});
    make('span',launch,{},'编排');
    $('openPanel').before(launch);
    const openBerths=button(null,'编排泊位',()=>open('berths'),{class:'planEntry'});
    $('berthTools').before(openBerths);
    const openWings=button(null,'自定义编队',()=>open('wings'),{class:'planEntry'});
    $('formationMode').after(openWings);
    // Native dialog focus prevents camera and steering shortcuts while editing.
    for (const event of ['keydown','keyup','pointerdown','wheel']) {
      editor.addEventListener(event,e=>e.stopPropagation());
    }
    editor.addEventListener('click',e=>{
      if (e.target!==editor) return;
      const r=editor.getBoundingClientRect();
      if (e.clientX<r.left || e.clientX>r.right || e.clientY<r.top || e.clientY>r.bottom) editor.close();
    });
    function open(page) {
      vessels=marina.plan();
      slots=escort.selected==='custom' ? escort.custom : initialSlots();
      editingDefault=false;
      display(page);
      editor.showModal();
    }
    function display(page) {
      mode=page;
      const harbor=mode==='berths';
      stateError='';
      preview.replaceChildren();
      fields.replaceChildren();
      tabBerths.setAttribute('aria-pressed',String(harbor));
      tabWings.setAttribute('aria-pressed',String(!harbor));
      apply.textContent=harbor ? '应用泊位' : '应用队形';
      view.hidden=harbor ? inHarbor() : inTeam();
      if (harbor) arrangeBerths();
      else arrangeWings();
    }
    function status(message,error='') {
      stateError=error;
      note.textContent=error || message;
      note.classList.toggle('invalid',!!error);
      apply.disabled=view.disabled=!!error;
    }
    async function commit(enter) {
      if (stateError) return;
      const harbor=mode==='berths';
      if (harbor) {
        if (!marina.arrange(vessels.map(v=>v.berth))) return status('','有艇位重复或超出泊位净尺寸');
      } else {
        if (check(slots)) return status('',check(slots));
        if (editingDefault) {
          $('teamSpacing').value=4.8;
          $('teamSpacing').dispatchEvent(new Event('input'));
          escort.configure('wedge');
        } else {
          escort.configure('custom',slots);
        }
      }
      const stored=persist();
      editor.close();
      if (harbor && inHarbor()) await restage();
      else if (enter) await selectScene(harbor ? 'harbor' : 'team');
      if (!stored) {
        const toast=make('div',document.body,{class:'layoutWarning',role:'status'},'编排已应用。浏览器未允许保存，刷新后会恢复默认。');
        setTimeout(()=>toast.remove(),3800);
      }
    }
    function arrangeBerths() {
      const map=chart(preview,'港池俯视图，船艏朝海。可拖动船艇交换泊位');
      const at=b=>vessels.find(v=>v.berth===b.id);
      const fits=(v,b)=>v.length<b.length && v.beam<b.beam;
      const valid=(a,b)=>fits(at(a),b) && fits(at(b),a);
      const rows=[];
      function swap(a,b) {
        if (!a || !b || a===b) return;
        if (!valid(a,b)) {
          note.textContent='两艇换位后有一艘超出泊位净尺寸，请在同尺寸泊位间调换。';
          note.classList.add('invalid');
          return;
        }
        const v=at(a),w=at(b);
        v.berth=b.id;
        w.berth=a.id;
        display('berths');
      }
      let start;
      map.onpointerdown=e=>{
        const row=e.target.closest('[data-slip]');
        if (!row) return;
        start=slips[+row.dataset.slip];
        map.setPointerCapture(e.pointerId);
        map.classList.add('dragging');
      };
      function under(e) {
        const p=svgPoint(map,e);
        return p.x>=0 && p.x<=320 ? slips.find((_,i)=>Math.abs(p.y-44-45*i)<22.5) : null;
      }
      map.onpointermove=e=>{
        if (!start) return;
        const other=under(e);
        for (const [i,node] of rows.entries()) {
          node.classList.toggle('eligible',slips[i]===other && valid(start,other));
          node.classList.toggle('rejected',slips[i]===other && !valid(start,other));
        }
      };
      map.onpointerup=e=>{
        if (start) swap(start,under(e));
        map.onpointercancel();
      };
      map.onpointercancel=()=>{
        start=null;
        map.classList.remove('dragging');
        for (const node of rows) node.classList.remove('eligible','rejected');
      };
      caption(map,48,15,'← 朝海');
      caption(map,279,15,'岸线');
      make('path',map,{d:'M292 22V292',stroke:'#91afbb','stroke-width':9});
      const top=make('div',fields,{class:'slipLabel'});
      for (const title of ['泊位','载具','单侧余量']) make('span',top,{},title);
      for (const [i,b] of slips.entries()) {
        const vessel=at(b), color=b.code==='L'?amber:mint;
        const y=44+45*i, x=287-b.length*16;
        const row=make('g',map,{'data-slip':i});
        rows.push(row);
        make('rect',row,{x:8,y:y-20,width:280,height:40,rx:4,class:'slotArea'});
        make('path',row,{d:'M'+x+' '+(y-22)+'H292M'+x+' '+(y+22)+'H292',stroke:'#77929f','stroke-width':4});
        caption(row,30,y+5,b.id,color,14);
        silhouette(row,(x+287)/2,y,vessel.length*16,vessel.beam*9,color,true);
        const item=make('label',fields,{class:'slipChoice'});
        make('b',item,{style:'color:'+color},b.id);
        const select=make('select',item,{'aria-label':b.id+' 泊位载具',title:b.id+'  净尺寸 '+b.length+' × '+b.beam+' 米'});
        for (const v of vessels) {
          const o=new Option(v.name,v.key);
          o.disabled=!valid(b,slips.find(which=>which.id===v.berth));
          o.selected=v===vessel;
          select.add(o);
        }
        select.onchange=()=>swap(b,slips.find(d=>at(d).key===select.value));
        make('span',item,{},((b.beam-vessel.beam)/2).toFixed(2)+' m');
      }
      const large=slips.find(b=>b.code==='L'), small=slips.find(b=>b.code==='S');
      caption(map,160,309,'L   '+large.length+' × '+large.beam.toFixed(1)+' m        S   '+small.length+' × '+small.beam+' m');
      status('拖动图中的艇或用下拉框换位。仅可交换尺寸相容的艇，应用时六艘艇会重新靠泊。');
    }
    function arrangeWings() {
      const map=chart(preview,'母船朝上，拖动 175-A 或 175-B 调整伴航位置');
      const x=160, y=111, scale=11.2;
      const key=$('leaderType').value, lead=specs[key].couplerOpts;
      const length=key==='tender' ? lead.length : +$('leadLength').value;
      const beam=length*lead.beam/lead.length;
      const wing=specs.usv175.couplerOpts;
      const inputs=[], markers=[];
      for (let d=-12; d<=12; d+=2) {
        make('path',map,{d:'M'+(x+d*scale)+' 20V302',stroke:d?'#294551':'#4d7583','stroke-width':1});
      }
      for (let d=-8; d<=16; d+=2) {
        make('path',map,{d:'M16 '+(y+d*scale)+'H304',stroke:d?'#294551':'#4d7583','stroke-width':1});
      }
      caption(map,x,15,'↑ 航向',mint);
      const leader=make('g',map,{transform:'translate('+x+' '+y+') rotate(-90)'});
      silhouette(leader,0,0,length*scale,beam*scale,mint);
      caption(map,266,15,'母船 '+length.toFixed(1)+' m',mint);
      make('path',map,{d:'M20 285v4h44.8v-4',stroke:'#a7c1cf','stroke-width':1});
      caption(map,42,303,'4 m');
      make('div',fields,{class:'slotHelp'},'前后以母船中心为零，前方为正，后方为负。侧距从航线向左、右舷量取。');
      function draw() {
        const issue=check(slots);
        markers.forEach(({line,g},i)=>{
          const [ahead,port]=slots[i];
          if (!Number.isFinite(ahead) || !Number.isFinite(port)) return;
          const px=x-port*scale, py=y-ahead*scale;
          g.setAttribute('transform','translate('+px+' '+py+')');
          line.setAttribute('d','M'+x+' '+y+'L'+px+' '+py);
          g.classList.toggle('blocked',!!issue);
        });
        status('可拖动图中伴航艇，或输入偏移量。航行中应用队形，两艇会逐步调整至目标位置。',issue);
      }
      let drag;
      for (const i of [0,1]) {
        const id=i?'175-B':'175-A',color=i?sky:amber;
        const line=make('path',map,{stroke:color,'stroke-width':1,'stroke-dasharray':'4 4',opacity:'.55'});
        const g=make('g',map,{class:'wingMarker','data-wing':i});
        markers.push({line,g});
        make('circle',g,{r:17,stroke:color,'stroke-width':1,fill:color,'fill-opacity':'.13'});
        const ship=make('g',g,{transform:'rotate(-90)'});
        silhouette(ship,0,0,wing.length*scale,Math.max(7,wing.beam*scale),color);
        caption(g,i?41:-41,4,id,color,12);
        g.onpointerdown=e=>{
          drag=i;
          map.setPointerCapture(e.pointerId);
          map.classList.add('dragging');
        };
        const group=make('div',fields,{class:'slotEdit'});
        make('b',group,{style:'color:'+color},id);
        inputs[i]=[];
        for (let k=0;k<2;k++) {
          const label=k?(i?'右偏':'左偏'):'前后';
          const row=make('label',group,{},label+' (m)');
          const field=make('input',row,{type:'number',step:'.1',min:k?0:-15,max:k?6:8,'aria-label':id+' '+label+'（米）'});
          field.value=(k?Math.abs(slots[i][k]):slots[i][k]).toFixed(1);
          field.oninput=()=>{
            editingDefault=false;
            slots[i][k]=field.valueAsNumber*(k&&i?-1:1);
            draw();
          };
          inputs[i].push(field);
        }
      }
      map.onpointermove=e=>{
        if (drag==null) return;
        const p=svgPoint(map,e), sign=drag?-1:1;
        const snap=(val,min,max)=>Math.max(min,Math.min(max,Math.round(val*10)/10));
        const a=snap((y-p.y)/scale,-15,8), b=snap(sign*(x-p.x)/scale,0,6);
        slots[drag]=[a,b*sign];
        inputs[drag][0].value=a.toFixed(1);
        inputs[drag][1].value=b.toFixed(1);
        editingDefault=false;
        draw();
      };
      map.onpointerup=map.onpointercancel=()=>{drag=null;map.classList.remove('dragging');};
      draw();
    }
  };
})(window);
