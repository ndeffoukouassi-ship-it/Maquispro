import test from 'node:test';
import assert from 'node:assert/strict';
import {generateServerCode,normalizeServerCode,credentialsFromCode,credentialsFromCommercialCode} from '../web-supabase/src/server-code.mjs';
import {credentialsFromCode as edgeCredentials} from '../supabase/functions/maquis-server-code/credentials.mjs';
test('code aléatoire unique, format et saisie tolérante',()=>{
 const codes=Array.from({length:100},generateServerCode);
 assert.equal(new Set(codes).size,100);
 for(const code of codes){assert.match(code,/^[0-9A-HJKMNP-TV-Z]{4}(?:-[0-9A-HJKMNP-TV-Z]{4}){2}$/);assert.equal(normalizeServerCode(code.toLowerCase()).length,12);}
 for(const input of ['','1234','ABCDEFGHIJKL','1111111111111'])assert.throws(()=>normalizeServerCode(input));
});
test('le navigateur et le serveur produisent les mêmes identifiants sans adresse saisie',async()=>{
 const code=generateServerCode(), creds=await credentialsFromCode(code);
 assert.deepEqual(creds,await edgeCredentials(code.toLowerCase()));
 assert.match(creds.email,/^s\.[a-f0-9]{40}@serveurs\.maquispro\.example$/);
 assert.ok(!creds.email.includes(normalizeServerCode(code).toLowerCase()));
 assert.notDeepEqual(creds,await credentialsFromCode(generateServerCode()));
});

import {credentialsFromCommercialCode as edgeCommercialCredentials} from '../supabase/functions/maquis-equipe/credentials.mjs';
test('code commercial : identifiants identiques côté serveur et client, distincts du gérant',async()=>{
 const code=generateServerCode();
 const creds=await credentialsFromCommercialCode(code.toLowerCase());
 assert.deepEqual(creds,await edgeCommercialCredentials(code));
 assert.match(creds.email,/^c\.[a-f0-9]{40}@commerciaux\.maquispro\.example$/);
 assert.notDeepEqual(creds,await credentialsFromCode(code));
});
