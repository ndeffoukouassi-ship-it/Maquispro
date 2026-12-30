export function initDirectionAccess({$,client,state,phone,errorText,refreshClients}){
 let selected=null,version=0,busy=false,details=null;
 const el=id=>$('#'+id);
 const msg=(text,bad=false)=>{el('directionAccessMessage').textContent=text;el('directionAccessMessage').classList.toggle('bad',bad);};
 function clearSecret(){el('directionAccessSecret').textContent='';el('directionAccessSecretBox').hidden=true;}
 function controls(){
   el('directionAccessPhoneSave').disabled=busy||!details?.telephone_modifiable;
   el('directionAccessPassword').disabled=busy||!details?.telephone_modifiable;
   el('directionAccessManager').disabled=busy||!details?.gerant;
   el('directionAccessStatus').disabled=busy||!details;
 }
 function reset(){
   version++;selected=null;details=null;busy=false;
   el('directionAccessPanel').hidden=true;
   el('directionAccessPhone').value='';el('directionAccessOwner').textContent='';
   el('directionAccessCurrentStatus').textContent='';el('directionAccessName').textContent='';
   clearSecret();msg('');controls();
 }
 const valid=(v,id)=>state.admin&&version===v&&selected===id;
 async function api(action,extra={}){
   const {data,error}=await client.functions.invoke('maquis-acces-direction',{body:{action,maquis:selected,...extra}});
   if(error){let message;try{message=(await error.context.json()).error;}catch{}throw Error(message||'Service indisponible. Réessayez.');}
   return data;
 }
 function show(data){
   details=data;
   el('directionAccessName').textContent=data.nom+' · '+(data.ville||'');
   const count=data.nb_maquis>1?' · '+data.nb_maquis+' maquis rattachés au même compte':'';
   el('directionAccessOwner').textContent=(data.proprietaire_nom||'Propriétaire')+count;
   el('directionAccessPhone').value=data.telephone||'';
   el('directionAccessCurrentStatus').textContent='Statut : '+data.statut+(data.gerant?' · Gérant actif':' · Aucun gérant actif');
   el('directionAccessStatus').textContent=data.statut==='suspendu'?'Réactiver ce maquis':'Suspendre ce maquis';
 }
 async function open(item){
   if(!state.admin||!client||!item?.id)return;
   reset();selected=item.id;const v=version,id=selected;
   busy=true;el('directionAccessPanel').hidden=false;el('directionAccessName').textContent=item.nom;
   el('directionAccessPanel').scrollIntoView({behavior:'smooth',block:'start'});controls();msg('Chargement du compte…');
   try{const data=await api('lire');if(!valid(v,id))return;show(data);msg('');}
   catch(e){if(valid(v,id))msg(errorText(e),true);}
   finally{if(valid(v,id)){busy=false;controls();}}
 }
 async function change(action,extra={},question){
   if(!state.admin||!selected||busy||!details)return;
   if(!window.confirm(question))return;
   const v=version,id=selected;
   clearSecret();busy=true;controls();msg('Modification en cours…');
   try{
     const result=await api(action,extra);
     if(!valid(v,id))return;
     if(result.secret){
       el('directionAccessSecretLabel').textContent=action==='code_gerant'?'Nouveau code gérant':'Nouveau mot de passe';
       el('directionAccessSecret').textContent=result.secret;
       el('directionAccessSecretBox').hidden=false;
     }
     if(result.statut)details.statut=result.statut;
     if(action==='telephone')details.telephone=extra.telephone;
     show(details);
     msg(result.attention||'Modification enregistrée. Les données du maquis sont conservées.',!!result.attention);
     void refreshClients();
   }catch(e){if(valid(v,id))msg(errorText(e),true);}
   finally{if(valid(v,id)){busy=false;controls();}}
 }
 function bind(){
   el('directionAccessClose').onclick=reset;
   el('directionAccessPhoneForm').onsubmit=e=>{
     e.preventDefault();
     if(!details?.telephone_modifiable)return;
     try{
       const telephone=phone(el('directionAccessPhone').value);
       if(telephone===details.telephone)return msg('Saisissez un nouveau numéro.',true);
       void change('telephone',{telephone,ancien_telephone:details.telephone},'Modifier le téléphone de connexion de '+details.nom+' ? Le nouveau numéro s’appliquera à tous les maquis de ce propriétaire. Son mot de passe ne change pas.');
     }catch(e){msg(errorText(e),true);}
   };
   el('directionAccessPassword').onclick=()=>void change('mot_de_passe',{},'Réinitialiser le mot de passe de '+details.nom+' ? Un nouveau mot de passe sera affiché une seule fois. L’ancien sera inutilisable pour les nouvelles connexions.');
   el('directionAccessManager').onclick=()=>void change('code_gerant',{},'Remplacer le code personnel du gérant de '+details.nom+' ? L’ancien code ne fonctionnera plus.');
   el('directionAccessStatus').onclick=()=>{
     if(!details)return;
     const suspended=details.statut==='suspendu';
     void change(suspended?'reactiver':'suspendre',{},suspended?'Réactiver les accès de '+details.nom+' sans modifier son abonnement ?':'Suspendre les accès au maquis '+details.nom+' (propriétaire, gérant et serveurs) ? Aucune donnée ne sera effacée.');
   };
   el('directionAccessCopy').onclick=async()=>{
     const secret=el('directionAccessSecret').textContent;
     if(!secret||el('directionAccessSecretBox').hidden)return;
     try{await navigator.clipboard.writeText(secret);msg('Identifiant copié. Transmettez-le en privé.');}
     catch{msg('Copiez manuellement l’identifiant affiché.');}
   };
   el('directionAccessHideSecret').onclick=clearSecret;
 }
 return {bind,open,reset};
}
