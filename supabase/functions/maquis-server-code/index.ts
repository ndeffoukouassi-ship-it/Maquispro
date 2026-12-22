import {createClient} from 'npm:@supabase/supabase-js@2.95.0';
import {generateServerCode,credentialsFromCode} from './credentials.mjs';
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
    const maquis=typeof body.maquis==='string'?body.maquis:'';
    if(!uuid.test(maquis))return response({error:'Maquis invalide.'},400);
    const {data:role,error:roleErr}=await caller.rpc('mp_role',{p_maquis:maquis});
    if(roleErr||role!=='proprietaire')return response({error:'Accès réservé au propriétaire.'},403);
    if(body.action==='list'){
      const {data:members,error}=await caller.from('mp_membres').select('user_id').eq('maquis_id',maquis).eq('role','serveur').eq('actif',true).limit(101);
      if(error)return response({error:'Impossible de charger les serveurs.'},500);
      const servers=await Promise.all((members||[]).map(async m=>{
        const result=await admin.auth.admin.getUserById(m.user_id);
        const meta=result.data?.user?.app_metadata;
        return {id:m.user_id,nom:typeof meta?.mp_server_name==='string'?meta.mp_server_name:'Serveur existant',code:meta?.mp_code_server===true};
      }));
      return response({servers});
    }
    if(body.action==='revoke'){
      const id=typeof body.user_id==='string'?body.user_id:'';
      if(!uuid.test(id))return response({error:'Serveur invalide.'},400);
      const {data:member,error:memberErr}=await caller.from('mp_membres').select('user_id').eq('maquis_id',maquis).eq('user_id',id).eq('role','serveur').eq('actif',true).maybeSingle();
      if(memberErr||!member)return response({error:'Serveur non trouvé dans ce maquis.'},404);
      const {data:stillOwner}=await caller.rpc('mp_role',{p_maquis:maquis});
      if(stillOwner!=='proprietaire')return response({error:'Accès refusé.'},403);
      const {data:updated,error}=await admin.from('mp_membres').update({actif:false}).eq('maquis_id',maquis).eq('user_id',id).eq('role','serveur').eq('actif',true).select('user_id').maybeSingle();
      if(error||!updated)return response({error:'Retrait impossible.'},409);
      return response({ok:true});
    }
    if(body.action!=='create')return response({error:'Action inconnue.'},400);
    const nom=typeof body.nom==='string'?body.nom.trim():'';
    if(nom.length<2||nom.length>80)return response({error:'Indique le nom du serveur (2 à 80 caractères).'},400);
    const {data:active,error:licenseErr}=await caller.rpc('mp_est_actif',{p_maquis:maquis});
    if(licenseErr||active!==true)return response({error:'Licence inactive.'},403);
    const {count,error:countErr}=await caller.from('mp_membres').select('user_id',{count:'exact',head:true}).eq('maquis_id',maquis).eq('role','serveur').eq('actif',true);
    if(countErr||count===null)return response({error:'Compte des serveurs indisponible.'},500);
    if(count>=100)return response({error:'Limite de 100 serveurs actifs atteinte.'},409);
    const code=generateServerCode(), credentials=await credentialsFromCode(code);
    const {data:created,error:createErr}=await admin.auth.admin.createUser({email:credentials.email,password:credentials.password,email_confirm:true,app_metadata:{mp_code_server:true,mp_server_name:nom,mp_code_maquis:maquis}});
    if(createErr||!created.user)return response({error:'Création du serveur impossible. Réessaie.'},500);
    // L'autorisation et la licence sont revérifiées dans la fonction RPC existante.
    const {error:linkErr}=await caller.rpc('mp_ajouter_membre',{p_maquis:maquis,p_email:credentials.email,p_role:'serveur'});
    if(linkErr){
      await admin.auth.admin.deleteUser(created.user.id);
      return response({error:'Accès non attribué. Vérifie la licence.'},409);
    }
    return response({code,nom,id:created.user.id});
  }catch{return response({error:'Opération indisponible. Réessaie.'},500);}
});
