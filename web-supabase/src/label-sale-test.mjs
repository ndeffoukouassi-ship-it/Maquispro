// Simulation locale : aucune API et aucune mutation du produit.
export function labelSaleSimulation(product,quantity){
  if(!product||product.actif===false)throw Error('Choisis la boisson photographiée.');
  const quantite=Number(quantity), stock=Number(product.stock), prix=Number(product.prix_vente);
  if(!Number.isSafeInteger(quantite)||quantite<1||quantite>100)throw Error('Indique une quantité entière de 1 à 100.');
  if(!Number.isSafeInteger(stock)||stock<quantite)throw Error('Stock insuffisant pour cette quantité.');
  if(!Number.isSafeInteger(prix)||prix<0||!Number.isSafeInteger(quantite*prix))throw Error('Prix de vente invalide.');
  return {nom:product.nom,quantite,total:quantite*prix,stockRestant:stock-quantite};
}