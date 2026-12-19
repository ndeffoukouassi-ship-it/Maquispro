import {mkdir,copyFile,readdir} from 'node:fs/promises';
import {resolve} from 'node:path';
const target=resolve('public/ocr');
await mkdir(target,{recursive:true});
const core=resolve('node_modules/tesseract.js-core');
for(const name of await readdir(core)){
  if(/\.wasm(?:\.js)?$/.test(name)||/^(LICENSE|LICENSE.md|LICENSE.txt)$/.test(name))await copyFile(resolve(core,name),resolve(target,name));
}
await copyFile('node_modules/tesseract.js/dist/worker.min.js',resolve(target,'worker.min.js'));
await copyFile('node_modules/tesseract.js/dist/worker.min.js.LICENSE.txt',resolve(target,'worker.min.js.LICENSE.txt'));
await copyFile('node_modules/@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz',resolve(target,'fra.traineddata.gz'));
