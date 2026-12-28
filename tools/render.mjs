import {readFileSync} from 'node:fs';
import {validateCourse} from '../src/engine.mjs';
const read = path => readFileSync(new URL('../'+path,import.meta.url),'utf8');
export const course = validateCourse(JSON.parse(read('data/courses.json')));
export function render(offline, demo=false) {
  const engine=offline?read('src/engine.mjs').replace(/^export /gm,''):'';
  const data=offline?JSON.stringify(course).replaceAll('<','\\u003c'):'null';
  return read('src/index.html').replace('/*STYLE*/',()=>read('src/style.css'))
    .replace('/*APP*/',()=>`'use strict';\nconst LOCAL=${offline}, DEMO=${demo}, bank=${data};\n`+
      engine+'\n'+read('src/art.js')+'\n'+read('src/app.js'))
    .replace('@@CONNECT@@',offline?"'none'":"'self'");
}
