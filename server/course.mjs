// Keep the immutable public build input separate from any private course.
import {readFileSync,statSync} from 'node:fs';
import {validateCourse} from '../src/engine.mjs';
import {course as publicCourse} from '../tools/render.mjs';

export function privateCourse(env) {
  if(env.LAB_COURSE===undefined) return publicCourse;
  if(env.LAB_MODE!=='llm' || !env.LAB_COURSE || !env.LAB_EVIDENCE || env.LAB_EVIDENCE==='demo') {
    throw new Error('COURSE_CONFIG');
  }
  const file=statSync(env.LAB_COURSE);
  if(!file.isFile() || file.size>2000000) throw new Error('COURSE_SIZE');
  return validateCourse(JSON.parse(readFileSync(env.LAB_COURSE,'utf8')));
}
