// Thumbnail list of the preparation screen. Everything shown comes from the
// manifest and the aircraft file, so a new aircraft needs no code here.
const categories={F3A:'F3A 곡예',WARBIRD_RACER:'워버드 레이서',WARBIRD:'워버드',EDF_JET:'EDF 제트'};
export const categoryName=id=>categories[id]??id.replaceAll('_',' ');
// From this many aircraft on, show two columns, category buttons and search.
export const MANY=7;
const fold=text=>text.normalize('NFKC').toLowerCase().replace(/[\s-]/g,'');

export function specText({config}){
  if(!config)return '파일 누락';
  const p=config.aircraft_physics;
  return Math.round(p.geometry.wingspan_m*1000).toLocaleString('en-US')+' mm · '+p.propulsion.battery_cells_s+'S';
}
// Figures pilots compare first. All derived from the values the physics uses.
export function keyFigures({config}){
  const p=config.aircraft_physics,mass=p.mass_and_inertia.auw_mass_kg,g=p.geometry;
  return [
    ['날개폭',Math.round(g.wingspan_m*1000).toLocaleString('en-US'),'mm'],
    ['비행 무게',mass.toFixed(2),'kg'],
    ['추력비',(p.propulsion.static_thrust_n/(mass*9.80665)).toFixed(2),': 1'],
    ['익면하중',String(Math.round(mass*10/g.wing_area_m2)),'g/dm²']
  ];
}
export function matches(entry,category,query){
  return (!category||entry.category===category)&&
    fold([entry.short_name,entry.display_name,categoryName(entry.category)].filter(Boolean).join(' ')).includes(fold(query));
}

export class AircraftPicker {
  constructor(root,catalog,choose){
    const make=(tag,className,text)=>{
      const node=document.createElement(tag);
      if(className)node.className=className;
      if(text)node.textContent=text;
      return node;
    };
    this.cards=new Map();this.category='';this.query='';
    const head=make('div','hangar-head');
    head.append(make('b','','기체 선택'),make('span','',catalog.length+'대'));
    root.append(head);
    root.classList.toggle('many',catalog.length>=MANY);
    if(catalog.length>=MANY){
      const search=make('input','hangar-search');
      search.type='search';search.placeholder='이름으로 찾기';search.setAttribute('aria-label','기체 이름으로 찾기');
      search.oninput=()=>{this.query=search.value;this.filter();};
      const chips=make('div','hangar-chips');
      chips.setAttribute('role','group');chips.setAttribute('aria-label','기체 종류');
      for(const id of ['',...new Set(catalog.map(e=>e.category))]){
        const chip=make('button','',id?categoryName(id):'전체');
        chip.type='button';chip.setAttribute('aria-pressed',!id);
        chip.onclick=()=>{
          this.category=id;
          for(const b of chips.children)b.setAttribute('aria-pressed',b===chip);
          this.filter();
        };
        chips.append(chip);
      }
      root.append(search,chips);
    }
    this.list=make('div','hangar-list');
    for(const entry of catalog){
      const card=make('button','hangar-card'),picture=make('span','hangar-picture');
      if(entry.accent_color)card.style.setProperty('--accent',entry.accent_color);
      card.type='button';card.dataset.aircraft=entry.aircraft_id;card.disabled=!entry.ready;card.title=entry.display_name;
      if(entry.thumbnail_path){
        const image=make('img');
        image.alt='';image.width=480;image.height=270;image.loading='lazy';image.decoding='async';image.draggable=false;
        // An aircraft without a picture stays selectable by name.
        image.onerror=()=>image.remove();
        image.src=new URL('../'+entry.thumbnail_path,import.meta.url).href;
        picture.append(image);
      }
      card.append(picture,make('strong','',entry.short_name??entry.display_name),
        make('small','',categoryName(entry.category)),make('small','',specText(entry)));
      card.onclick=()=>choose(entry.aircraft_id);
      this.cards.set(entry.aircraft_id,{card,entry});
      this.list.append(card);
    }
    this.empty=make('p','hangar-empty','맞는 기체가 없습니다.');this.empty.hidden=true;
    this.list.append(this.empty);
    root.append(this.list);
  }

  filter(){
    let shown=0;
    for(const {card,entry} of this.cards.values())shown+=!(card.hidden=!matches(entry,this.category,this.query));
    this.empty.hidden=shown>0;
    this.list.scrollTop=this.list.scrollLeft=0;
  }

  select(id){
    for(const [key,{card}] of this.cards)card.setAttribute('aria-pressed',key===id);
    this.cards.get(id)?.card.scrollIntoView({block:'nearest',inline:'nearest'});
  }
}
