import {categories,calculate,decimal,cost,money,maxLines,sections} from './estimate-data.js?v=20261216-walls';
import {mountWalls,wallItems} from './estimate-walls.js?v=20261216-walls';
import {enhanceSelects} from './workspace-crm/modern-select.js?v=20261206-team-link-2';

const rateLine=s=>({name:s.name,unit:s.unit||'работа',qty:1,rate:s.price||'',discount:0});
const num=n=>String(n).replace('.',',');
// Let a new demo user try merging before they have saved their own rates.
export function sampleTemplates(){
  const walls={length:10,width:12,height:3,thickness:300,openings:18,reserve:5};
  const job=(name,unit,qty,rate)=>({name,unit,qty,rate,discount:0,category:'Работы'});
  return [
    {name:'Фундамент',items:[job('Разметка участка','усл.',1,5000)]},
    {name:'Кладка стен',items:wallItems(walls),walls},
    {name:'Кровля',items:[job('Монтаж кровли','м²',150,900)]}
  ].map(t=>({...t,items:calculate(t.items).items,sample:true}));
}
export function templateFields(templates,services,selected,esc,quote){
  return `<section class="est-block est-presets">
    ${templates[0]?.sample?'<small>Демо · три примера с условными ценами. Сохраните свой шаблон, чтобы заменить примеры.</small>':''}
    <label>Заполнить из шаблона<select name="preset"><option value="">Выберите шаблон</option>
      ${templates.map((t,i)=>`<option value="${i}" ${t===selected?'selected':''}>${esc(t.name)}</option>`).join('')}
      ${services.length?'<option value="rates">Прайс из резюме</option>':''}</select></label>
    ${templates.length?`<details class="est-combine">
      <summary>Объединить шаблоны</summary>
      <small>Выберите, какие разделы добавить. Цены в исходных шаблонах сохранятся.</small>
      ${templates.map((t,i)=>`<label class="est-choice">
        <input type="checkbox" value="${i}" data-merge>
        <span>${esc(t.name)}<small>${t.items.length} поз. · ${money(t.items.reduce((s,l)=>s+l.cost,0))}</small></span></label>`).join('')}
      <p data-merge-info></p><button class="secondary wide" type="button" data-combine>Добавить выбранные</button>
    </details>`:'<small>Сохранённые шаблоны можно объединить в одну смету.</small>'}
    ${quote?'<small>Изменения цен и скидки действуют только для этого заказа.</small>':`<label>Название шаблона<input name="template" maxlength="60" required placeholder="Например, дом под крышу" value="${esc(selected?.name||'')}"></label>`}
  </section>
  <div data-walls></div>
  <div class="est-pair"><h2>Позиции сметы</h2><b data-items></b></div>
  <section class="est-total" aria-live="polite"></section>
  <div class="est-lines"></div>
  <button class="secondary wide" type="button" data-extra>＋ Добавить позицию</button>`;
}

export function mountEditor(form,{templates,services,request,selected,quote,q,esc,lines}){
  const box=form.querySelector('.est-lines'),preset=form.elements.preset;
  const wallBox=form.querySelector('[data-walls]');
  const extra=form.querySelector('[data-extra]');
  const combine=form.querySelector('.est-combine');
  const choices=[...form.querySelectorAll('[data-merge]')];
  const rows=()=>[...box.children];
  const chosen=el=>el.querySelector('[name=take]').checked;
  const input=(el,k)=>el.querySelector('[name='+k+']');
  const currentName=()=>form.elements.template?.value.trim();
  let walls=q?.walls||selected?.walls,changed=!!q,previous=preset.value;
  let untouched=!q&&!selected&&!lines;
  function values(el){
    const value=k=>input(el,k).value.trim();
    return {name:value('work'),unit:value('unit'),qty:decimal(value('qty')),rate:decimal(value('rate')),
      discount:decimal(value('discount')||0),category:value('category'),stage:value('stage'),formula:el.dataset.formula};
  }
  function updateRow(el){
    const active=chosen(el);
    const line=values(el),amount=cost(line);
    el.querySelector('fieldset').disabled=!active;
    el.querySelector('[data-caption]').textContent=line.name||'Новая позиция';
    el.querySelector('[data-rate]').textContent=[line.stage,line.category].filter(Boolean).join(' · ');
    el.querySelector('[data-line]').textContent=Number.isFinite(amount)?
      num(line.qty)+' '+line.unit+' × '+money(line.rate)+(line.discount?' −'+num(line.discount)+'%':''):'Укажите объём и цену';
    el.querySelector('output').textContent=active&&Number.isFinite(amount)?money(amount):active?'—':'Исключено';
    el.classList.toggle('est-excluded',!active);
    if(!active)el.querySelector('details').open=false;
    el.line={...line,cost:amount};
  }
  function update(){
    const items=rows().filter(chosen).map(el=>el.line);
    const total=items.reduce((s,i)=>s+Math.round(i.cost*100),0)/100;
    const saved=items.reduce((s,i)=>s+cost({...i,discount:0})-i.cost,0);
    form.querySelector('[data-items]').textContent=items.length+' из '+box.children.length;
    form.querySelector('.est-total').innerHTML=sections(items).map(s=>`<div><span>${s.category}</span><b>${Number.isFinite(s.total)?money(s.total):'—'}</b></div>`).join('')+
      (saved>0.004?'<div>Скидка учтена <b>− '+money(saved)+'</b></div>':'')+
      '<div>Итого <strong>'+(Number.isFinite(total)?money(total):'—')+'</strong></div>';
    extra.disabled=box.children.length>=maxLines;
  }
  function add(item={},take=true,open=true){
    const el=document.createElement('section');
    el.className='est-block est-row';
    el.dataset.formula=item.formula||'';
    const field=(k,text,value,len=15)=>`<label>${text}<input name="${k}" maxlength="${len}" ${k==='unit'?'':'inputmode="decimal"'} value="${esc(value??'')}" required></label>`;
    el.innerHTML=`<input type="checkbox" name="take" aria-label="Включить позицию" ${take?'checked':''}>
      <details ${open&&take?'open':''}><summary>
        <small data-rate></small><b data-caption></b>
        <span class="est-pair"><small data-line></small><output></output></span>
      </summary>
      <fieldset>
        <label class="est-full">Позиция<input name="work" required maxlength="120" value="${esc(item.name||'')}" placeholder="Название"></label>
        <label class="est-full">Раздел<select name="category" data-native-select>${categories.map(c=>`<option ${c===(item.category||'Работы')?'selected':''}>${c}</option>`).join('')}</select></label>
        <label class="est-full">Этап<input name="stage" maxlength="60" placeholder="Например, фундамент" value="${esc(item.stage||'')}"></label>
        ${field('qty','Объём',item.qty??1)}${field('unit','Ед. изм.',item.unit||'м²',50)}
        ${field('rate','Цена за ед., ₽',item.rate)}${field('discount','Скидка, %',item.discount||0)}
      </fieldset>
      <button type="button" data-remove>Удалить позицию</button></details>`;
    el.querySelector('[data-remove]').onclick=()=>{el.remove();changed=true;untouched=false;update();};
    el.addEventListener('invalid',()=>{el.querySelector('details').open=true;},true);
    el.oninput=()=>{changed=true;untouched=false;updateRow(el);update();};
    box.append(el);
    updateRow(el);
    return el;
  }
  function load(items,initial=false){
    box.replaceChildren();
    const matches=initial&&quote&&!q&&!lines&&items.some(i=>request.split('\n').includes(i.name));
    for(const i of items)add(i,!matches||request.split('\n').includes(i.name),items.length<=2);
    if(!items.length)add();
    if(!quote)form.querySelector('[data-delete]').hidden=!templates[preset.value]||templates[preset.value].sample;
    update();
    setupWalls();
  }
  function resetPreset(){
    previous=preset.value='';
    preset.dispatchEvent(new Event('input'));
    if(!quote)form.querySelector('[data-delete]').hidden=true;
  }
  function setupWalls(){
    mountWalls(wallBox,walls,(dims,items)=>{
      const existing=new Map(rows().filter(e=>e.dataset.formula).map(e=>[e.dataset.formula,e]));
      const missing=items.filter(i=>!existing.has(i.formula));
      if(!untouched&&box.children.length+missing.length>maxLines)throw Error('В смете может быть до '+maxLines+' позиций.');
      if(untouched)box.replaceChildren();
      for(const item of items){
        const el=existing.get(item.formula);
        if(!el)add(item,true,false);
        else if(['blocks','glue','masonry'].includes(item.formula)){
          input(el,'qty').value=num(item.qty);
          updateRow(el);
        }
      }
      walls=dims;
      if(combine)combine.open=false;
      if(!quote&&!currentName()&&rows().every(el=>el.dataset.formula))form.elements.template.value='Кладка стен';
      changed=true;untouched=false;
      update();
    });
  }
  load(q?.items||lines||selected?.items||services.map(rateLine),true);
  extra.onclick=()=>{
    changed=true;untouched=false;
    const el=add();
    update();
    input(el,'work').focus();
  };
  preset.onchange=()=>{
    if(!preset.value){resetPreset();return;}
    if(changed&&!confirm('Заменить текущие позиции? Чтобы сохранить их, нажмите «Отмена» и выберите «Объединить шаблоны».')){
      preset.value=previous;
      preset.dispatchEvent(new Event('input'));
      return;
    }
    if(combine)combine.open=false;
    const t=templates[preset.value];
    previous=preset.value;
    if(!quote)form.elements.template.value=t?.name||'';
    changed=false;untouched=false;
    walls=t?.walls;
    load(t?.items||services.map(rateLine));
  };
  enhanceSelects(preset);
  if(combine){
    const info=combine.querySelector('[data-merge-info]');
    const button=combine.querySelector('[data-combine]');
    function refresh(){
      const used=new Set(rows().map(el=>el.dataset.source));
      const hasWalls=rows().some(el=>el.dataset.formula);
      for(const c of choices){
        const t=templates[c.value];
        c.disabled=c.value===preset.value||used.has(t.name)||!!(hasWalls&&t.walls);
        c.checked=false;
      }
      info.textContent=untouched?(services.length?'Выбранные шаблоны заменят начальный прайс из резюме.':'Выберите один или несколько шаблонов.'):'Текущие позиции останутся в смете.';
    }
    combine.ontoggle=()=>{if(combine.open)refresh();};
    button.onclick=()=>{
      const picked=choices.filter(c=>c.checked&&!c.disabled).map(c=>templates[c.value]);
      if(!picked.length){info.textContent='Выберите хотя бы один шаблон.';return;}
      if(picked.filter(t=>t.walls).length>1){info.textContent='Выберите один расчёт стен для этого дома.';return;}
      const next=picked.flatMap(t=>t.items.map(i=>({...i,stage:i.stage||t.name})));
      if(next.length+(untouched?0:box.children.length)>maxLines){info.textContent='Допустимо до '+maxLines+' позиций.';return;}
      const identity=i=>JSON.stringify([i.name,i.unit,i.stage||'']);
      const keys=new Set(untouched?[]:rows().filter(chosen).map(el=>identity(el.line)));
      const duplicate=next.some(i=>{
        const key=identity(i);
        if(keys.has(key))return true;
        keys.add(key);
        return false;
      });
      if(duplicate&&!confirm('В смете есть одинаковые позиции одного этапа. Добавить их повторно?'))return;
      if(untouched)box.replaceChildren();
      const first=templates[preset.value];
      if(first)for(const el of rows()){
        el.dataset.source=first.name;
        if(el.line.stage)continue;
        input(el,'stage').value=first.name;
        updateRow(el);
      }
      if(!quote&&first&&currentName()===first.name)form.elements.template.value='';
      let index=0;
      for(const t of picked)for(const item of t.items)add(next[index++],true,false).dataset.source=t.name;
      walls=picked.find(t=>t.walls)?.walls||walls;
      untouched=false;changed=true;
      resetPreset();
      combine.open=false;
      setupWalls();
      update();
    };
  }
  return ()=>{
    const enabled=rows().filter(chosen);
    const invalid=enabled.find(el=>!el.line.name||!el.line.unit||!Number.isFinite(el.line.cost));
    if(invalid){
      invalid.querySelector('details').open=true;
      invalid.scrollIntoView({block:'center'});
      throw Error('Проверьте название, единицу, объём, цену и скидку в позиции '+(rows().indexOf(invalid)+1)+'.');
    }
    const included=enabled.map(values);
    return {...calculate(included),walls:included.some(i=>i.formula)?walls:undefined};
  };
}
