import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
import {generateServerCode,credentialsFromCode,credentialsFromCommercialCode} from './credentials.mjs';
const origin='https://maquispro-igc-supabase.onrender.com';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization, apikey, x-client-info, content-type','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store','Vary':'Origin'};
const response=(body,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
Deno.serve(async req=>{
  if(req.headers.get('origin')&&req.headers.get('origin')!==origin)return response({error:'Origine non autorisée.'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='POST')return response({error:'Méthode non autorisée.'},405);
  const authorization=req.headers.get('Authorization')||'';
  if(!authorization.startsWith('Bearer '))return response({error:'Connexion requise.'},401);
  const url=Deno.env.get('SUPABASE_URL');
  const anon=Deno.env.get('SUPABASE_ANON_KEY');
  const key=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if(!url||!anon||!key)return response({error:'Service non configuré.'},503);
  const caller=createClient(url,anon,{global:{headers:{Authorization:authorization}},auth:{persistSession:false,autoRefreshToken:false}});
  const admin=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
  try{
    const {data:{user},error:authError}=await caller.auth.getUser(authorization.slice(7));
    if(authError||!user)return response({error:'Connexion requise.'},401);
    const body=await req.json();
    const {data:direction}=await caller.rpc('mp_est_admin_igc');
    const action=body.action;
    const field=k=>String(body[k]??'').trim().slice(0,80);
    const nom=field('nom');
    if(action==='commercial'){
      if(direction!==true)return response({error:'Direction requise.'},403);
      const prenom=field('prenom'),tel=field('tel');
      if(!nom||!prenom||!/^225[0-9]{10}$/.test(tel))return response({error:'Saisissez le nom, le prénom et les 10 chiffres du téléphone ivoirien.'},400);
      const code=generateServerCode();
      const credentials=await credentialsFromCommercialCode(code);
      const {data,error}=await admin.auth.admin.createUser({...credentials,email_confirm:true,app_metadata:{mp_code_commercial:true}});
      if(error||!data.user)return response({error:'Création du compte impossible. Réessayez.'},500);
      const link=await admin.from('mp_commerciaux').insert({user_id:data.user.id,nom:nom+' '+prenom,telephone:tel});
      if(link.error){
        await admin.auth.admin.deleteUser(data.user.id);
        if(link.error.code==='23505')return response({error:'Un commercial utilise déjà ce numéro de téléphone.'},409);
        throw Error();
      }
      return response({ok:true,code});
    }
    if(direction!==false)return response({error:'Création réservée aux commerciaux.'},403);
    const managerOnly=action==='gerant';
    if(managerOnly){
      if(!uuid.test(body.maquis)|| (await caller.rpc('mp_role',{p_maquis:body.maquis})).data!=='proprietaire')return response({error:'Propriétaire requis.'},403);
    }else{
      if(action!=='dossier'||!(await caller.from('mp_commerciaux').select('user_id').eq('user_id',user.id).eq('actif',true).maybeSingle()).data)return response({error:'Accès refusé.'},403);
      if(!nom||!field('prenom')||!field('ville')||!field('maquis')||!/^225[0-9]{10}$/.test(field('tel'))||typeof body.password!=='string'||body.password.length<8)return response({error:'Dossier incomplet.'},400);
    }
    const code=generateServerCode();
    const manager=await admin.auth.admin.createUser({...await credentialsFromCode(code),email_confirm:true,app_metadata:{mp_code_manager:true}});
    if(manager.error||!manager.data.user)throw Error();
    const manager_id=manager.data.user.id;
    if(managerOnly){
      const link=await admin.from('mp_membres').insert({maquis_id:body.maquis,user_id:manager_id,role:'gerant'});
      if(link.error){await admin.auth.admin.deleteUser(manager_id);return response({error:'Vérifiez qu’aucun gérant n’est déjà actif.'},409);}
    }else{
      const tel=field('tel'),ville=field('ville');
      const owner=await admin.auth.admin.createUser({email:'p.'+tel+'@proprietaires.maquispro.example',password:body.password,email_confirm:true,app_metadata:{nom,prenom:field('prenom'),ville,tel,commercial:user.id}});
      if(owner.error||!owner.data.user){await admin.auth.admin.deleteUser(manager_id);return response({error:'Téléphone déjà utilisé ou mot de passe refusé.'},400);}
      const owner_id=owner.data.user.id;
      const link=await admin.rpc('mp_dossier_terrain',{actor:user.id,owner_id,manager_id,etablissement:field('maquis'),ville,tel});
      if(link.error){await Promise.all([manager_id,owner_id].map(id=>admin.auth.admin.deleteUser(id)));throw Error();}
    }
    return response({code});
  }catch{return response({error:'Création impossible. Vérifiez le dossier.'},500);}
});
