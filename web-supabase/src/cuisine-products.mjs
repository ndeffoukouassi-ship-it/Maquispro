// Catalogue visuel : les références, unités et quantités restent propres au maquis.
export const cuisineProducts=[
 {key:'poulet',name:'Poulet',unit:'piece',aliases:['poulet entier','poulet frais','poulet cru']},
 {key:'attieke',name:'Attiéké',unit:'kg',aliases:['attiéké frais','attiéké en sachet']},
 {key:'frites',name:'Frites de pomme de terre',unit:'portion',aliases:['frite de pomme de terre','frites','frite','frites de pommes de terre','frite de pommes de terre','pommes de terre frites']},
 {key:'alloco',name:'Alloco',unit:'portion',aliases:['aloco','alloko','bananes plantains frites','plantains frits']},
 {key:'poisson',name:'Poisson',unit:'piece',aliases:['poisson entier','poisson frais','poisson cru']},
 {key:'porc',name:'Porc frais',unit:'kg',aliases:['porc','morceau de porc frais','un morceau de porc frais','viande de porc fraîche','viande de porc','porc cru']},
 {key:'salade',name:'Salade',unit:'portion',aliases:['salade verte','salade fraîche','laitue']},
 {key:'brochettes',name:'Brochettes',unit:'piece',aliases:['brochette','brochette de viande','brochettes de viande','brochette de bœuf','brochettes de bœuf','brochette de boeuf','brochettes de boeuf','brochette de poulet','brochettes de poulet','brochette de porc','brochettes de porc']},
 {key:'gesiers',name:'Gésier',unit:'kg',aliases:['Gésiers (zisié)','gésiers','gésier de poulet','gésiers de poulet','zisié','zisiés','zizié','ziziés']}
];
export function normalizeCuisineProduct(name){
 return String(name??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
}
export function matchCuisineProduct(name){
 const normalized=normalizeCuisineProduct(name);
 return cuisineProducts.find(p=>[p.name,...p.aliases].some(a=>normalizeCuisineProduct(a)===normalized))??null;
}
export function cuisineProductAction(key,ingredients=[],isOwner=false){
 const product=cuisineProducts.find(p=>p.key===key);
 if(!product)return {kind:'unavailable'};
 const matches=ingredients.filter(i=>matchCuisineProduct(i.nom)?.key===key);
 if(matches.length===1)return {kind:'purchase',product,ingredient:matches[0]};
 if(matches.length>1)return {kind:'choose',product,matches};
 return {kind:isOwner?'create':'unavailable',product};
}
