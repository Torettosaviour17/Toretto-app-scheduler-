import {useState} from 'react';

const steps = [
  {label:'Compose', detail:'Write a caption and add a photo or video for your Facebook Page.'},
  {label:'Schedule', detail:'Pick a time and see the post take its place in your publishing calendar.'},
  {label:'Review', detail:'Use Posts to check what’s queued and what has been published.'},
];

const week = [
  {name:'Mon', date:16}, {name:'Tue', date:17}, {name:'Wed', date:18},
  {name:'Thu', date:19}, {name:'Fri', date:20},
];

export function PlannerDemo() {
  const [step, setStep] = useState(1);
  return <section className="planner-demo" aria-label="Interactive planner demo">
    <div className="demo-header">
      <span className="demo-title"><span className="demo-window" aria-hidden="true"><i/><i/><i/></span> Content planner</span>
      <span className="demo-pill">Demo</span>
    </div>
    <div className="demo-body">
      <div className="demo-week">
        <div className="demo-week-title"><div><span>Publishing calendar</span><h2>Nov 16–20</h2></div><span className="demo-platform">Facebook</span></div>
        <div className="demo-days">
          {week.map(({name,date}) => <div key={date} className={'demo-day' + (date === 19 ? ' chosen' : '')}>
            <span>{name}</span><b>{date}</b>
            {date === 17 && <span className="demo-event old">Photo</span>}
            {date === 19 && step > 0 && <span key={step} className="demo-event new">Video</span>}
          </div>)}
        </div>
      </div>
      <div className="demo-post" key={step}>
        <div className="demo-art" aria-hidden="true"><span/></div>
        <div className="demo-post-copy"><strong>Behind the scenes</strong><span>{step === 0 ? 'Video draft' : 'Thu, Nov 19 · 6:00 PM'}</span></div>
        <span className={'demo-post-status stage-' + step}>{['Draft', 'Scheduled', 'Published'][step]}</span>
      </div>
    </div>
    <div className="demo-controls" aria-label="Try the workflow">
      {steps.map(({label}, index) => <button key={label} type="button" aria-pressed={index === step} onClick={() => setStep(index)}>{label}</button>)}
    </div>
    <p className="demo-caption" aria-live="polite">{steps[step].detail}</p>
  </section>;
}
