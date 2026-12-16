const fields=[
  ['length','Длина дома, м',10],
  ['width','Ширина дома, м',12],
  ['height','Высота стен, м',3],
  ['thickness','Толщина, мм',300],
  ['openings','Проёмы, м²',18],
  ['reserve','Запас блоков, %',5]
];

export function wallMetrics(walls){
  // Keep the unrounded volume for procurement. Even a small remainder adds a bag of glue.
  const [length,width,height,thickness,openings,reserve]=fields.map(([key,label])=>{
    const raw=String(walls[key]??'').trim().replace(',','.');
    if(!/^\d{1,7}(\.\d{1,2})?$/.test(raw)||Number(raw)>1e6)
      throw Error('Проверьте поле «'+label+'». Допустимо до двух знаков после запятой.');
    if(key!=='openings'&&key!=='reserve'&&Number(raw)===0)
      throw Error('Значение поля «'+label+'» должно быть больше нуля.');
    return BigInt(Math.round(Number(raw)*100));
  });
  if(reserve>10000n)throw Error('Укажите запас блоков от 0 до 100%.');
  const cm=2n*(length+width);
  const cm2=cm*height-openings*100n;
  if(cm2<=0n)throw Error('Площадь проёмов должна быть меньше площади всех стен.');
  const mm3=cm2*thickness; // cm² × hundredths of a millimetre
  const volume=Number((mm3+5000000n)/10000000n)/100;
  const blocks=Number((mm3*(10000n+reserve)+50000000000n)/100000000000n)/100;
  const glue=Number((mm3+999999999n)/1000000000n);
  if(!volume||blocks>1e6||glue>1e6)throw Error('Проверьте размеры стен и толщину блока.');
  return {perimeter:Number(cm)/100,area:Number(cm2)/10000,volume,blocks,glue};
}

export function wallItems(walls){
  const {volume,blocks,glue}=wallMetrics(walls);
  return [
    ['blocks','Газобетон с запасом','м³',blocks,5800,'Материалы'],
    ['glue','Клей для кладки','меш.',glue,420,'Материалы'],
    ['mix','Смесь для первого ряда','меш.',8,370,'Материалы'],
    ['masonry','Кладка блоков','м³',volume,2400,'Работы'],
    ['mark','Разметка стен','усл.',1,4000,'Работы'],
    ['delivery','Доставка блоков','рейс',2,8500,'Доставка и разгрузка'],
    ['unload','Разгрузка','час',3,2300,'Доставка и разгрузка']
  ].map(([formula,name,unit,qty,rate,category])=>({
    formula,name,unit,qty,rate,category,discount:0,stage:'Кладка стен'
  }));
}

export function mountWalls(container,initial,onApply){
  container.innerHTML=`<details class="est-walls">
    <summary>Расчёт кладки стен</summary>
    <div class="wall-body">
      <small>Наружные стены прямоугольного дома. Укажите общую площадь окон и дверей.</small>
      <div class="wall-grid">${fields.map(([key,label])=>`<label>${label}
        <input data-wall="${key}" inputmode="decimal" maxlength="10" autocomplete="off"></label>`).join('')}
      </div>
      <div class="wall-grid wall-totals" aria-live="polite">
        <span>Без проёмов<b></b></span><span>Кладка<b></b></span>
        <span>Блоки с запасом<b></b></span><span>Клей<b></b></span>
      </div>
      <p class="wall-error" aria-live="polite"></p>
      <small>На 1 м³ кладки — 1 мешок клея, округляем вверх. Для примера взяли 8 мешков смеси, 2 рейса и 3 часа разгрузки. Уточните эти объёмы и цены в смете.</small>
      <button type="button" class="secondary wide" data-wall-apply>Применить расчёт</button>
    </div>
  </details>`;
  const panel=container.querySelector('details');
  const inputs=[...panel.querySelectorAll('input')];
  const result=panel.querySelector('.wall-totals');
  const cells=result.querySelectorAll('b');
  const warning=panel.querySelector('.wall-error');
  const button=panel.querySelector('button');
  inputs.forEach((input,i)=>{
    input.value=String(initial?.[input.dataset.wall]??fields[i][2]).replace('.',',');
  });
  function update(){
    try{
      const data=Object.fromEntries(inputs.map(input=>[input.dataset.wall,input.value]));
      const {area,volume,blocks,glue}=wallMetrics(data);
      const fmt=n=>n.toLocaleString('ru-RU',{maximumFractionDigits:4});
      cells[0].textContent=fmt(area)+' м²';
      cells[1].textContent=fmt(volume)+' м³';
      cells[2].textContent=fmt(blocks)+' м³';
      cells[3].textContent=fmt(glue)+' меш.';
      warning.textContent='';
      result.hidden=false;
      button.disabled=false;
      return Object.fromEntries(Object.entries(data).map(([k,v])=>[k,Number(v.replace(',','.'))]));
    }catch(error){
      warning.textContent=error.message;
      result.hidden=true;
      button.disabled=true;
    }
  }
  panel.oninput=e=>{e.stopPropagation();update();};
  panel.onkeydown=e=>{
    if(e.key==='Enter'&&e.target.matches('input')){
      e.preventDefault();
      (inputs[inputs.indexOf(e.target)+1]||button).focus();
    }
  };
  button.onclick=()=>{
    const walls=update();
    if(!walls)return;
    try{
      if(onApply(walls,wallItems(walls))!==false)panel.open=false;
    }catch(error){warning.textContent=error.message;}
  };
  update();
}
