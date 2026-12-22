// Loaded on demand. Only the library and the two fonts are fetched, never the quote.
import './vendor/jspdf-4.2.1.umd.min.js';
import {sections} from './estimate-data.js?v=20261216-walls';
import {wallMetrics} from './estimate-walls.js?v=20261216-walls';

async function loadFont(weight){
  // Static weights of the same Golos Text variable font as on the site (OFL).
  const response=await fetch(new URL('./fonts/golos-'+weight+'.ttf',import.meta.url));
  if(!response.ok)throw Error('Не удалось загрузить шрифт для PDF. Повторите попытку.');
  const bytes=new Uint8Array(await response.arrayBuffer());
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(raw);
}

const num=value=>Number(value).toLocaleString('ru-RU',{maximumFractionDigits:2}).replaceAll('\u00a0',' ');
const rub=value=>num(value)+' ₽';
const diff=value=>Math.abs(value)<0.005?'0':(value>0?'+':'')+num(value);
const inline=value=>String(value??'').replace(/\s+/g,' ').trim();
const date=value=>value?.split('T')[0].split('-').reverse().join('.')||'';
const colors=['#143D37','#25394A','#46372C'];
const accents=['#143D37','#25394A','#874D2C'];
const muted='#516765',line='#C9D6D3',white='#FFFFFF';
const left=42,right=553,width=right-left,end=745;

function drawBlocks(doc){
  // Isometric masonry in the header. All text and artwork stay vector in print.
  const face=(x,y,edges,color)=>{
    doc.setFillColor(color).setDrawColor(colors[0]).setLineWidth(1.2);
    doc.lines(edges,x,y,[1,1],'FD',true);
  };
  for(let row=2;row>=0;row--){
    let x=397,y=218+row*18;
    for(const w of row===1?[18,36,36,18]:[36,36,36]){
      const dy=w/4;
      face(x,y,[[w,dy],[0,18],[-w,-dy]],'#C0E7D8');
      face(x+w,y+dy,[[19,-10],[0,18],[-19,10]],'#7EB69E');
      face(x,y,[[19,-10],[w,dy],[-19,10]],'#FFF9EA');
      x+=w;y+=dy;
    }
  }
}

function render(doc,q){
  const items=q.items.map((item,index)=>({...item,category:item.category||'Работы',actual:q.actuals?.[index]}));
  const groups=sections(items);
  const commonStage=items.every(item=>item.stage===items[0].stage)&&items[0].stage;
  const actual=items.filter(i=>i.actual?.amount!=null);
  const spent=actual.reduce((sum,i)=>sum+Math.round(i.actual.amount*100),0)/100;
  const complete=actual.length===items.length;
  const w=q.walls;
  const {area,perimeter,volume}=w?wallMetrics(w):{};
  const gross=w?perimeter*w.height:0;
  const wallsOnly=area>0&&items.every(item=>item.formula);
  const status={draft:'Черновик',review:'На согласовании',changes:'На доработке',approved:'Согласовано'}[q.state]||'Черновик';
  const reference=[q.demo&&'Демо',status,q.revision&&'Версия '+q.revision,q.number&&'Договор № '+String(q.number).slice(0,8).toUpperCase()].filter(Boolean).join('   ·   ');
  const description=[w&&('Дом '+num(w.length)+' × '+num(w.width)+' м'),w&&('Стены '+num(w.thickness)+' мм'),q.address].filter(Boolean).join('   ·   ');
  let color,y;
  const rect=(x,top,dx,dy,fill)=>doc.setFillColor(fill).rect(x,top,dx,dy,'F');
  const rule=(top,stroke=line)=>doc.setLineWidth(.65).setDrawColor(stroke).line(left,top,right,top);
  const font=(size,bold)=>doc.setFont('Golos',bold?'bold':'normal').setFontSize(size);
  const wrap=(value,max,size=11,bold=false)=>font(size,bold).splitTextToSize(String(value),max);
  function text(value,x,top,size=11,bold=false,ink=color,max=width,align='left'){
    value=String(value);
    font(size,bold);
    const measured=doc.getTextWidth(value);
    if(measured>max)doc.setFontSize(size*max/measured);
    doc.setTextColor(ink).text(value,x,top,{align});
  }
  function short(value,max,size=11,bold=false){
    const lines=wrap(inline(value),max-12,size,bold);
    return lines.length>1?lines[0]+'…':lines[0];
  }
  function page(section,title,subtitle){
    if(section>0)doc.addPage();
    color=colors[section];
    rect(left,42,width,3,color);
    text('Строй Болх',left,75,17,true);
    const label=['ДЛЯ ЗАКАЗЧИКА','РАСЧЁТ','КОНТРОЛЬ'][section];
    text(String(doc.getNumberOfPages()).padStart(2,'0')+'     /     '+label,right,72,10,true,color,250,'right');
    text(title,left,136,30,true);
    text(short(subtitle||reference,width,12),left,163,12,false,muted);
    rule(778,color);
    text(reference,left,769,10,false,muted);
    text('Заказчик __________________',left,797,10);
    text('Исполнитель __________________',244,797,10);
    text('Дата _____________',right,797,10,false,color,116,'right');
    y=185;
  }
  function band(rows,tone='#EFF5F2'){
    rect(left,y,width,65,tone);
    rows.forEach(([key,value],i)=>{
      const dx=width/rows.length;
      text(key,left+i*dx+12,y+24,10,false,muted,dx-16);
      text(value,left+i*dx+12,y+47,15,true,color,dx-16);
    });
    y+=80;
  }
  function notes(heading,body){
    const lines=wrap(body.replace(/\n{3,}/g,'\n\n'),width,11);
    if(y+40+(Math.min(3,lines.length)-1)*15>end)page(1,'Примечания',q.title);
    text(heading,left,y+19,15,true);
    y+=40;
    for(const row of lines){
      if(y>end)page(1,'Примечания',q.title);
      text(row,left,y,11,false,muted);
      y+=15;
    }
  }
  const metrics=w?[
    ['Длина стен',num(perimeter)+' м'],['Высота',num(w.height)+' м'],
    ['Без проёмов',num(area)+' м²'],['Объём кладки',num(volume)+' м³']
  ]:null;
  const heading=wallsOnly&&q.title==='Кладка стен'?'Смета на кладку стен':/^смета/i.test(q.title)?q.title:'Смета · '+q.title;
  page(0,short(heading,width,22,true),description);
  doc.setFillColor(color).roundedRect(left,185,width,150,9,9,'F');
  text('Всего по смете',57,224,14,false,white);
  text(rub(q.total),57,270,35,true,white,310);
  text(wallsOnly?rub(q.total/area)+' за м² стены':reference,57,304,12,false,white,313);
  drawBlocks(doc);
  y=349;
  band(metrics||[['Позиций',items.length],['Разделов',groups.length],['Завершить до',date(q.due)||'Не задано']]);
  text('Из чего складывается цена',left,y+16,17,true);
  y+=26;
  for(const group of groups){
    text(group.category,left,y+19,15,true);
    text(rub(group.total),right,y+25,14,true,color,134,'right');
    text(short(group.lines.map(row=>row.name).join(', '),364,10),left,y+35,10,false,muted,364);
    y+=groups.length>4?44:46;rule(y);
  }
  if(w)notes('Как рассчитана площадь','Из '+num(gross)+' м² стен вычли '+num(w.openings)+' м² проёмов. Запас блоков при расчёте — '+num(w.reserve)+' %.');

  const details=[q.address,commonStage&&commonStage!==q.title&&'Этап · '+commonStage,
    q.customer&&'Заказчик · '+q.customer,q.worker&&'Исполнитель · '+q.worker,
    q.due&&'Завершить до '+date(q.due)].filter(Boolean);
  const body=details.join(' · ')+(q.terms?'\nОплата и приёмка · '+q.terms:'');
  const summaryTerms=body&&y+40+wrap(body,width).length*15<=end;
  if(summaryTerms)notes('Условия сметы',body);
  for(const section of [1,2]){
    const control=section===2;
    const accent=accents[section];
    const title=control?'План и факт':'Подробная смета';
    const edges=control?[left,246,334,420,497,right]:[left,250,311,374,462,right];
    const heads=control?['Позиция','План, ₽','Факт, ₽','Разница, ₽','Дата']:['Позиция','Ед.','Кол-во','Цена, ₽','Сумма, ₽'];
    function cells(values,top,size,bold,ink){
      values.forEach((value,i)=>{
        const align=i?'right':'left';
        text(value,i?edges[i+1]-6:left+6,top,size,bold,ink,edges[i+1]-edges[i]-12,align);
      });
    }
    function start(first){
      page(section,title,q.title);
      if(first&&control){
        band([['План',rub(q.total)],['Факт · '+actual.length+' из '+items.length,actual.length?rub(spent):'____________ ₽'],
          ['Разница',complete?diff(spent-q.total)+' ₽':'____________ ₽']],'#FAF4EB');
      }else if(first&&metrics){
        const second=[['Стены',num(perimeter)+' м × '+num(w.height)+' м'],['Проёмы',num(w.openings)+' м²'],...metrics.slice(2)];
        band(second);
      }
      rect(left,y,width,30,accent);
      cells(heads,y+19,10,true,white);
      y+=30;
    }
    start(true);
    for(const group of groups){
      let continued=false;
      for(const [idx,item] of group.lines.entries()){
        const detail=[!commonStage&&item.stage,!control&&item.discount?'Скидка '+num(item.discount)+' %':''].filter(Boolean).join(' · ');
        const lines=wrap(inline(item.name),edges[1]-left-14);
        const info=detail?wrap(inline(detail),edges[1]-left-14,9):[];
        const units=wrap(inline(item.unit),edges[2]-edges[1]-14,10);
        const h=Math.max(control?42:30,lines.length*14+info.length*12+9,control?0:units.length*13+12);
        if(y+h+(idx===0&&!control?30:0)+(control?67:34)>end){start(false);continued=true;}
        if(!control&&(!idx||continued)){
          rect(left,y,width,30,'#ECF1F3');
          text(group.category+(idx?' · продолжение':''),left+6,y+19,11,true);
          if(!idx)text(num(group.total),right-6,y+19,11,true,color,110,'right');
          y+=30;continued=false;
        }
        const top=y+15;
        lines.forEach((s,j)=>text(s,left+6,top+j*14,11));
        info.forEach((s,j)=>text(s,left+6,top+lines.length*14+j*12,9,false,muted));
        if(control){
          const fact=item.actual?.amount;
          cells(['',num(item.cost),fact==null?'':num(fact),fact==null?'':diff(fact-item.cost),date(item.actual?.date)],y+h/2+4,10,false,color);
          for(const x of edges)doc.setDrawColor(line).setLineWidth(.5).line(x,y,x,y+h);
        }else{
          units.forEach((s,j)=>text(s,edges[2]-6,top+j*13,10,false,color,49,'right'));
          cells(['','',num(item.qty),num(item.rate),num(item.cost)],top,11,false,color);
        }
        y+=h;rule(y);
      }
    }
    rect(left,y,width,32,control?'#FAF4EB':color);
    if(control)cells(['Итого',num(q.total),actual.length?num(spent):'',complete?diff(spent-q.total):'',''],y+20,11,true,color);
    else{
      text('Итого',left+6,y+20,12,true,white);
      text(rub(q.total),right-6,y+20,12,true,white,200,'right');
    }
    y+=control?49:38;
    if(control){
      text('Разница = факт − план. Плюс означает перерасход, минус — экономию.',left,y,11,false,muted);
      if(!complete)text('Общая разница появится после заполнения всех фактических расходов.',left,y+16,11,false,muted);
    }else{
      if(body&&!summaryTerms)notes('Условия сметы',body);
      else if(wallsOnly&&y+75<=end)notes('Расчёт материалов','Объём кладки рассчитан без запаса. Клей — один мешок на м³ с округлением вверх. В таблице указаны объёмы и расценки с учётом ручных корректировок.');
    }
  }
}

export async function downloadEstimate(q){
  const doc=new globalThis.jspdf.jsPDF({unit:'pt',format:'a4',compress:true,putOnlyUsedFonts:true});
  const fonts=await Promise.all([loadFont(400),loadFont(700)]);
  fonts.forEach((data,i)=>{
    const filename=i?'GolosBold.ttf':'GolosRegular.ttf';
    doc.addFileToVFS(filename,data);
    doc.addFont(filename,'Golos',i?'bold':'normal');
  });
  doc.setProperties({title:'Смета · '+q.title,author:'Строй Болх'});
  render(doc,q);
  const url=URL.createObjectURL(doc.output('blob'));
  const anchor=document.createElement('a');
  anchor.href=url;
  anchor.download='Строй Болх — '+q.title.replace(/[^а-яёa-z0-9×._-]+/gi,' ').trim().slice(0,80)+'.pdf';
  document.body.append(anchor);
  anchor.click();anchor.remove();
  setTimeout(()=>URL.revokeObjectURL(url),60000);
}
