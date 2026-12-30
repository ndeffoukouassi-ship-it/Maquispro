import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {bindPasswordVisibility} from '../web-supabase/src/password-visibility.mjs';

function fixture(name='password'){
 const control=()=>({attributes:{},listeners:{},children:[],setAttribute(k,v){this.attributes[k]=v;},addEventListener(k,cb){(this.listeners[k]??=[]).push(cb);},emit(k){for(const cb of this.listeners[k]||[])cb();},append(...nodes){this.children.push(...nodes);},before(){}});
 const label=control(),form=control(),profile=control(),input=Object.assign(control(),{name,type:'password',value:'EXEMPLE1234',id:'',form,closest(s){return s==='label'?label:null;}});
 const created=[];
 const root={ownerDocument:{createElement(tag){const el=Object.assign(control(),{tag});created.push(el);return el;}},querySelectorAll(s){return s==='input[type="password"]'?[input]:[profile];}};
 bindPasswordVisibility(root);
 return {input,form,profile,button:created.find(el=>el.tag==='button'),label};
}
test('Œil accessible : affichage et masquage sans modifier le mot de passe ni soumettre',()=>{
 const {input,form,button,label,profile}=fixture();
 assert.equal(input.type,'password');
 assert.equal(button.type,'button');
 assert.equal(button.attributes['aria-controls'],input.id);
 assert.equal(label.htmlFor,input.id);
 assert.equal(button.attributes['aria-label'],'Afficher le mot de passe');
 button.emit('click');
 assert.equal(input.type,'text');assert.equal(input.value,'EXEMPLE1234');
 assert.equal(button.attributes['aria-pressed'],'true');
 assert.equal(button.attributes['aria-label'],'Masquer le mot de passe');
 button.emit('click');assert.equal(input.type,'password');
 button.emit('click');form.emit('reset');assert.equal(input.type,'password');
 button.emit('click');form.emit('submit');assert.equal(input.type,'password');
 button.emit('click');profile.emit('click');assert.equal(input.type,'password');
});
test('Le code personnel possède aussi un œil, avec sa propre description',()=>{
 const {button,input}=fixture('code');assert.equal(button.attributes['aria-label'],'Afficher le code personnel');
 button.emit('click');assert.equal(input.type,'text');assert.equal(button.attributes['aria-label'],'Masquer le code personnel');
});
test('Les six champs protégés du site sont traités et les boutons de soumission restent distincts',()=>{
 const html=readFileSync(new URL('../web-supabase/index.html',import.meta.url),'utf8');
 const js=readFileSync(new URL('../web-supabase/src/main.js',import.meta.url),'utf8');
 assert.equal([...html.matchAll(/type="password"/g)].length,6);
 assert.match(js,/async function init\(\)\{\s*bindPasswordVisibility\(\)/);
 assert.match(js,/el\.querySelector\('button\[type=submit\],button:not\(\[type\]\)'\)/);
 assert.match(js,/form\.querySelector\('button\[type=submit\],button:not\(\[type\]\)'\);button\.disabled=true/);
});
