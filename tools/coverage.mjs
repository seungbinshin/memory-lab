import {privateCourse} from '../server/course.mjs';
import {loadPack} from '../server/pack.mjs';
try {
  const missing=loadPack(process.env,privateCourse(process.env)).missing(Date.now());
  console.log('Usable bindings:',43-missing.length,'/ 43');
  for(const {id,i} of missing) console.log('Unavailable:',id,i);
  if(missing.length) process.exitCode=1;
} catch { console.error('Invalid pack or pilot configuration.');process.exitCode=2; }
