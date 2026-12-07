import {useEffect,useState} from 'react';

const weekdays = ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'];
const examples = {5:'Photo', 11:'Video', 19:'Photo', 24:'Video'};

export function Calendar({sample = false, records}) {
  const [posts,setPosts]=useState([]);
  useEffect(()=>{if(sample||records!==undefined)return;let live=true;async function update(){if(document.visibilityState==='hidden')return;try{const r=await fetch('/api/customer/youtube',{cache:'no-store'});if(r.ok){const d=await r.json();if(live)setPosts(d.posts||[])}}catch{}}update();const timer=setInterval(update,60000);window.addEventListener('focus',update);return()=>{live=false;clearInterval(timer);window.removeEventListener('focus',update)}},[sample,records]);
  const [month, setMonth] = useState(() => {
    const now = new Date();
    return sample ? new Date(2026, 10, 1) : new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const year = month.getFullYear();
  const index = month.getMonth();
  const offset = (month.getDay() + 6) % 7;
  const days = new Date(year, index + 1, 0).getDate();
  const label = new Intl.DateTimeFormat('en', {month:'long', year:'numeric'}).format(month);
  const move = delta => setMonth(new Date(year, index + delta, 1));

  return <section className="calendar" aria-label={sample ? 'Example post calendar' : 'Post calendar'}>
    <div className="calendar-head">
      <div><span className="muted">{sample ? 'Planner preview' : 'Post calendar'}</span><h2>{label}</h2></div>
      {!sample && <div className="actions">
        <button className="button quiet" onClick={() => move(-1)} aria-label="Previous month">‹</button>
        <button className="button quiet" onClick={() => move(1)} aria-label="Next month">›</button>
      </div>}
    </div>
    <div className="calendar-grid">
      {weekdays.map(day => <span className="weekday" key={day}>{day}</span>)}
      {Array.from({length:offset}, (_, i) => <span aria-hidden="true" key={'blank'+i}/>)}
      {Array.from({length:days}, (_, i) => i+1).map(day => <div className="day" key={day}>
        {day}{sample && examples[day] && <span className="post-chip">{examples[day]}</span>}{!sample && (records??posts).filter(p=>{const d=new Date(p.at||p.due);return d.getFullYear()===year&&d.getMonth()===index&&d.getDate()===day}).map(p=><span className="post-chip" key={p.id} title={p.title||p.caption}>{p.channel} · {p.status==='staging_only'?'Draft':p.status}</span>)}
      </div>)}
    </div>
  </section>;
}
