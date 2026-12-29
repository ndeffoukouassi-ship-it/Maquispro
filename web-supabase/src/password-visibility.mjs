// Le champ reste masqué par défaut ; le bouton ne soumet jamais le formulaire.
const EYE='<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7-10-7-10-7Z"/><circle cx="12" cy="12" r="3"/></svg>';
const EYE_OFF='<svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="m3 3 18 18M10.6 5.2A10 10 0 0 1 12 5c6.4 0 10 7 10 7a15 15 0 0 1-3.1 3.9M6.3 6.3C3.5 8.4 2 12 2 12s3.6 7 10 7a10 10 0 0 0 4.1-.9M10 10a2.8 2.8 0 0 0 4 4"/></svg>';
export function bindPasswordVisibility(root=document){
 const fields=[...root.querySelectorAll('input[type="password"]')];
 const doc=root.ownerDocument||root;
 fields.forEach((input,index)=>{
   if(input.closest('.password-field'))return;
   if(!input.id)input.id='mp-password-field-'+index;
   const label=input.closest('label');
   const isCode=input.name==='code';
   const subject=isCode?'le code personnel':'le mot de passe';
   const group=doc.createElement('div');group.className='password-field';
   // Séparer le bouton du label pour garder une structure HTML accessible.
   if(label){
     const parent=doc.createElement('div');parent.className='password-group';
     label.before(parent);parent.append(label,group);label.htmlFor=input.id;
   }else input.before(group);
   group.append(input);
   const button=doc.createElement('button');
   button.type='button';button.className='password-eye';
   button.setAttribute('aria-controls',input.id);
   group.append(button);
   const setVisible=visible=>{
     input.type=visible?'text':'password';
     const action=(visible?'Masquer ':'Afficher ')+subject;
     button.setAttribute('aria-pressed',String(visible));
     button.setAttribute('aria-label',action);button.title=action;
     button.innerHTML=visible?EYE_OFF:EYE;
   };
   setVisible(false);
   button.addEventListener('click',()=>setVisible(input.type==='password'));
   input.form?.addEventListener('reset',()=>setVisible(false));
   input.form?.addEventListener('submit',()=>setVisible(false),true);
   root.querySelectorAll('[data-access]').forEach(profile=>profile.addEventListener('click',()=>setVisible(false)));
 });
}
