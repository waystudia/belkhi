// Fixed IDs in the local demo's message and report stores. Never use account IDs here.
export const people = [
  {name:'Заур Ахмадов', role:'Директор', job:'Руководитель компании', to:'Зауру'},
  {name:'Иса Исаев', role:'Бригадир', job:'Бригадир · бетонщик', to:'Исе', portrait:'concrete'},
  {name:'Руслан Алиев', role:'Рабочий', job:'Отделочник', to:'Руслану', portrait:'finish'},
  {name:'Муса Абаев', role:'Рабочий', job:'Электрик', to:'Мусе', portrait:'electric'}
];

export function avatar(i) {
  const {portrait} = people[i];
  return portrait
    ? `<span aria-hidden="true" class="avatar crew-portrait portrait-${portrait}"></span>`
    : '<span aria-hidden="true" class="avatar">ЗА</span>';
}
