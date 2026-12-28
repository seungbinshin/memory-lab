import {mkdirSync,writeFileSync} from 'node:fs';
import {render} from './render.mjs';
const out=new URL('../dist/',import.meta.url);
mkdirSync(out,{recursive:true});
writeFileSync(new URL('Memory-Lab.html',out),render(true));
console.log('dist/Memory-Lab.html  ·  offline only');
