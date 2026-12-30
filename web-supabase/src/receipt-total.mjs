// Lecture prudente des totaux FCFA. Jamais de déduction basée sur le plus grand nombre.
const fold=text=>String(text??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
export function parseReceiptTotal(input){
 const lines=fold(input).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);
 const results=[];
 for(let i=0;i<lines.length;i++){
   const line=lines[i];
   if(/\b(SOUS[ -]?TOTAL|TOTAL\s+HT|TVA|MONNAIE|RENDU|REMISE|ECONOMIE|ECONOMIES)\b/.test(line))continue;
   const strong=line.match(/^(?:\*+\s*)?(?:NET\s+A\s+PAYER|NET\s+PAYE|MONTANT\s+A\s+PAYER|MONTANT\s+TOTAL(?:\s+TTC)?|TOTAL\s+TTC|TOTAL\s+GENERAL|TOTAL\s+A\s+PAYER|TOTAL\s+PAYE|A\s+PAYER)\b/);
   const weak=line.match(/^(?:\*+\s*)?TOTAL(?:\s*[:=]|\s+(?=[\dFCX])|$)/);
   const label=strong||weak;
   if(!label)continue;
   // Une ligne TOTAL sans montant peut être suivie du montant seul.
   const tail=line.slice(label[0].length).trim().replace(/^[:=\s]+/,'');
   const candidate=tail||lines[i+1]||'';
   const clean=candidate.replace(/^(?:F\s*CFA|FCFA|XOF|CFA|F)\s*/,'').replace(/(?:F\s*CFA|FCFA|XOF|CFA|F)\s*$/,'').replace(/\*/g,'').trim();
   if(!/^(?:\d{1,3}(?:[ .,'\u00a0\u202f]\d{3})+|\d+)(?:[.,]00)?$/.test(clean))continue;
   const amount=Number(clean.replace(/[.,]00$/,'').replace(/[^\d]/g,''));
   // FCFA est entier ; pas de cents présumés ni de montants hors limites.
   if(Number.isSafeInteger(amount)&&amount>0&&amount<=1000000000)results.push({amount,priority:strong?2:1});
 }
 if(!results.length)return null;
 const priority=Math.max(...results.map(x=>x.priority));
 const totals=[...new Set(results.filter(x=>x.priority===priority).map(x=>x.amount))];
 return totals.length===1?totals[0]:null;
}
