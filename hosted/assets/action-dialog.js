(()=>{
  let active=null;
  const element=(tag,cls,text)=>{const node=document.createElement(tag);if(cls)node.className=cls;if(text!==undefined)node.textContent=text;return node};
  function show(message,{title,action,cancel=true,danger=false}={}){
    if(active)return Promise.resolve(false);
    return new Promise(resolve=>{
      const previous=document.activeElement,dialog=element('dialog','ad-action-dialog');
      dialog.setAttribute('aria-labelledby','ad-dialog-title');dialog.setAttribute('aria-describedby','ad-dialog-message');
      const head=element('div','ad-dialog-head'),icon=element('span','ad-dialog-icon',danger?'!':'i');icon.setAttribute('aria-hidden','true');const heading=element('h2','',title||'Confirm action');heading.id='ad-dialog-title';
      const close=element('button','ad-dialog-close','×');close.type='button';close.setAttribute('aria-label','Close dialog');head.append(icon,heading,close);
      const body=element('p','ad-dialog-message',String(message));body.id='ad-dialog-message';
      const actions=element('div','ad-dialog-actions'),back=element('button','ad-dialog-cancel','Cancel'),ok=element('button','ad-dialog-primary'+(danger?' is-danger':''),action||'Continue');
      back.type=ok.type='button';if(cancel)actions.append(back);actions.append(ok);dialog.append(head,body,actions);document.body.append(dialog);
      let accepted=false,settled=false;
      const finish=value=>{accepted=value;dialog.close()};
      dialog.onclose=()=>{if(settled)return;settled=true;active=null;dialog.remove();if(previous?.isConnected)previous.focus();resolve(accepted)};
      dialog.oncancel=event=>{event.preventDefault();finish(false)};
      dialog.onclick=event=>{if(event.target===dialog){const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)finish(false)}};
      close.onclick=back.onclick=()=>finish(false);ok.onclick=()=>finish(true);active=dialog;dialog.showModal();(cancel?back:ok).focus();
    });
  }
  function confirmAction(message){
    const value=String(message),lower=value.toLowerCase();
    if(/^delete|^cancel and delete|^remove/.test(lower))return show(value,{title:'Remove this item?',action:'Delete',danger:true});
    if(/^disconnect|^revoke/.test(lower))return show(value,{title:'Disconnect account?',action:lower.startsWith('revoke')?'Revoke access':'Disconnect',danger:true});
    if(/^approve/.test(lower))return show(value,{title:'Approve and submit ad?',action:'Approve & submit',danger:true});
    if(/^schedule/.test(lower))return show(value,{title:'Confirm schedule',action:'Schedule'});
    if(/^prepare/.test(lower))return show(value,{title:'Prepare paused campaign?',action:'Prepare'});
    return show(value);
  }
  window.afterDarkDialog={confirm:confirmAction,alert:message=>show(message,{title:'Something needs attention',action:'OK',cancel:false})};
})();
