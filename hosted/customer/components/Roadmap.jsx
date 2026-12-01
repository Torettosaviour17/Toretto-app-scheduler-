import {BrandLogo} from './Platforms.jsx';
const integrations = [
  {name:'Facebook Pages', status:'First at launch', detail:'Schedule photos and videos for a Page you manage.'},
  {name:'Instagram', status:'Planned', detail:'Plan posts and Reels for professional accounts.'},
  {name:'WhatsApp', status:'Coming soon', detail:'Business inbox, contacts and automated replies. Status remains manual.'},
  {name:'TikTok', status:'Planned', detail:'Plan video and photo posts in the same workspace.'},
  {name:'YouTube', status:'Planned', detail:'Plan Shorts and video releases in the same calendar.'},
  {name:'X', status:'Planned', detail:'Prepare updates and image posts alongside your other content.'},
  {name:'Meta Ads', status:'Coming soon', detail:'Manage advertising campaigns and performance.'},
  {name:'Google Ads', status:'Coming soon', detail:'Plan and manage eligible advertising campaigns.'},
  {name:'ChatGPT', status:'Planned', detail:'Draft content and request scheduling from a conversation.'},
];

const platformLinks = {'Facebook Pages':'home',WhatsApp:'platform-whatsapp',Instagram:'platform-instagram',TikTok:'platform-tiktok',YouTube:'platform-youtube',X:'platform-x','Meta Ads':'platform-meta-ads','Google Ads':'platform-google-ads'};
const brandIds={'Facebook Pages':'facebook',WhatsApp:'whatsapp',Instagram:'instagram',TikTok:'tiktok',YouTube:'youtube',X:'x','Meta Ads':'meta-ads','Google Ads':'google-ads'};
export function Roadmap({workspace = false}) {
  return <ul className="roadmap-grid">
    {integrations.map(({name,status,detail}) => <li key={name} className="roadmap-card">
      <div><h3>{brandIds[name]&&<BrandLogo id={brandIds[name]}/>} {name}</h3><small>{status}</small></div>
      <p>{detail}</p>
      {workspace && platformLinks[name] && <a className="button quiet" href={'#' + platformLinks[name]}>Open workspace</a>}
    </li>)}
  </ul>;
}
