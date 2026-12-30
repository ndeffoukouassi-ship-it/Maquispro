import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
import {generateServerCode,credentialsFromCode} from './credentials.mjs';

const origin='https://maquispro-igc-supabase.onrender.com';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const ownerEmail=/^p[.]225[0-9]{10}@proprietaires[.]maquispro[.]example$/;
const password=()=> 'Mp!'+Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join('');
const actions=['lire','telephone','mot_de_passe','code_gerant','suspendre','reactiver'];
Deno.serve(async req=>{
 if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return response({error:'Origine non autorisée.'},403);
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return response({error:'Méthode non autorisée.'},405);
 const authorization=req.headers.get('Authorization')||'';
 if(!authorization.startsWith('Bearer '))return response({error:'Connexion requise.'},401);
 const url=Deno.env.get('SUPABASE_URL'),anon=Deno.env.get('SUPABASE_ANON_KEY'),key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!anon||!key)return response({error:'Service non configuré.'},503);
 const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
 const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
   const {data:{user},error:authError}=await caller.auth.getUser(authorization.slice(7));
   if(authError||!user)return response({error:'Connexion requise.'},401);
   const {data:direction,error:dirErr}=await caller.rpc('mp_est_admin_igc');
   if(dirErr||direction!==true)return response({error:'Accès réservé à la direction IGC.'},403);
   const body=await req.json(),maquis=body.maquis,action=body.action;
   if(typeof maquis!=='string'||!uuid.test(maquis)||!actions.includes(action))return response({error:'Maquis ou action invalide.'},400);
   const {data:m,error:maquisErr}=await admin.from('mp_maquis').select('id,nom,ville,telephone,statut,periode_abonnement,proprietaire_uid').eq('id',maquis).maybeSingle();
   if(maquisErr||!m)return response({error:'Maquis introuvable.'},404);
   const {data:members,error:memberErr}=await admin.from('mp_membres').select('user_id,role').eq('maquis_id',maquis).eq('actif',true);
   if(memberErr)return response({error:'Accès du maquis indisponibles.'},500);
   const owner=(members||[]).find(x=>x.role==='proprietaire'&&x.user_id===m.proprietaire_uid);
   const managers=(members||[]).filter(x=>x.role==='gerant');
   const manager=managers.length===1?managers[0]:null;
   if(action==='lire'){
     const userResult=owner?await admin.auth.admin.getUserById(owner.user_id):null;
     const o=userResult?.data?.user;
     const meta=o?.app_metadata||{};
     const {count,error:countErr}=await admin.from('mp_maquis').select('id',{count:'exact',head:true}).eq('proprietaire_uid',m.proprietaire_uid);
     if(countErr)return response({error:'Liste des établissements indisponible.'},500);
     return response({nom:m.nom,ville:m.ville,statut:m.statut,telephone:m.telephone,proprietaire:!!o,proprietaire_nom:[meta.prenom,meta.nom].filter(x=>typeof x==='string').join(' '),telephone_modifiable:!!(o&&ownerEmail.test(o.email||'')),gerant:!!manager,nb_maquis:count||1});
   }
   if(action==='suspendre'||action==='reactiver'){
     const {data,error}=await admin.rpc('mp_direction_acces_statut',{p_acteur:user.id,p_maquis:maquis,p_action:action});
     if(error)return response({error:'Modification du statut impossible.'},409);
     return response({ok:true,statut:data});
   }
   const target=action==='code_gerant'?manager:owner;
   if(!target)return response({error:action==='code_gerant'?'Aucun gérant actif. Le propriétaire peut créer son code.':'Propriétaire actif introuvable.'},404);
   // Ne jamais autoriser un identifiant fourni par le client, ni modifier un compte de direction/commercial.
   const [{data:directionTarget,error:dtErr},{data:commercialTarget,error:ctErr},{data:memberships,error:msErr}]=await Promise.all([
     admin.from('mp_igc_admins').select('user_id').eq('user_id',target.user_id).maybeSingle(),
     admin.from('mp_commerciaux').select('user_id').eq('user_id',target.user_id).maybeSingle(),
     admin.from('mp_membres').select('maquis_id,role').eq('user_id',target.user_id).eq('actif',true)
   ]);
   if(dtErr||ctErr||msErr||directionTarget||commercialTarget)return response({error:'Ce compte nécessite une vérification IGC.'},403);
   if(action==='code_gerant'&&((memberships||[]).length!==1||memberships[0].maquis_id!==maquis||memberships[0].role!=='gerant'))return response({error:'Ce gérant possède d’autres accès. Vérification IGC requise.'},409);
   const userResult=await admin.auth.admin.getUserById(target.user_id);
   const old=userResult.data?.user;
   if(userResult.error||!old)return response({error:'Compte Auth introuvable.'},404);
   let attributes={},secret='';
   if(action==='telephone'){
     const tel=body.telephone;
     if(typeof tel!=='string'||!/^225[0-9]{10}$/.test(tel)||!ownerEmail.test(old.email||''))return response({error:'Numéro ivoirien invalide ou compte non compatible.'},400);
     if(body.ancien_telephone!==m.telephone)return response({error:'Le numéro a changé. Actualisez le dossier.'},409);
     if(tel===m.telephone)return response({error:'Saisissez un nouveau numéro.'},400);
     const duplicate=await admin.from('mp_maquis').select('id').eq('telephone',tel).neq('proprietaire_uid',target.user_id).limit(1);
     if(duplicate.error||duplicate.data?.length)return response({error:'Ce numéro est déjà attribué ou indisponible.'},409);
     attributes={email:'p.'+tel+'@proprietaires.maquispro.example',email_confirm:true,app_metadata:{...old.app_metadata,tel}};
   }else if(action==='mot_de_passe'){
     if(!ownerEmail.test(old.email||''))return response({error:'Ce propriétaire ne dispose pas d’un accès téléphonique standard.'},409);
     secret=password();attributes={password:secret};
   }else{
     secret=generateServerCode();attributes={...await credentialsFromCode(secret),email_confirm:true,app_metadata:{...old.app_metadata,mp_code_manager:true}};
   }
   // Revérifier la direction juste avant le changement Auth.
   if((await caller.rpc('mp_est_admin_igc')).data!==true)return response({error:'Accès refusé.'},403);
   const {error:updateError}=await admin.auth.admin.updateUserById(target.user_id,attributes);
   if(updateError)return response({error:action==='telephone'?'Numéro déjà utilisé ou modification refusée.':'Réinitialisation refusée. Réessayez.'},409);
   const completed=await admin.rpc('mp_direction_acces_fin',{p_acteur:user.id,p_maquis:maquis,p_action:action,p_cible:target.user_id});
   // Même si le journal est indisponible, ne pas perdre un secret déjà remplacé.
   return response({ok:true,secret:secret||undefined,attention:completed.error?'Identifiant modifié, mais fermeture des anciennes sessions non confirmée. Contactez IGC.':undefined});
 }catch{return response({error:'Opération indisponible. Réessayez.'},500);}
});
