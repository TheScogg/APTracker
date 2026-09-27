// In-page confirmations also work inside AP Tracker's embedded browser.
export function confirmAction(message, label='Continue') {
  return new Promise(resolve=>{
    const dialog=document.createElement('dialog');
    const title=document.createElement('h2');title.textContent=message;
    const actions=document.createElement('div');actions.className='dialog-actions';
    const cancel=document.createElement('button');cancel.type='button';cancel.textContent='Cancel';
    const proceed=document.createElement('button');proceed.type='button';proceed.className='primary';proceed.textContent=label;
    actions.append(cancel,proceed);dialog.append(title,actions);document.body.append(dialog);
    let answer=false;
    proceed.onclick=()=>{answer=true;dialog.close();};cancel.onclick=()=>dialog.close();
    dialog.addEventListener('close',()=>{dialog.remove();resolve(answer);},{once:true});
    dialog.showModal();cancel.focus();
  });
}
