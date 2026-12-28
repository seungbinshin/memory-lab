// Original isometric illustration. This is a schematic, not a package cross-section.
function stackArt() {
  const many=(n,fn)=>Array.from({length:n},(_,i)=>fn(i)).join('');
  const grid=many(16,i=>`<path d="M${i*11-82.5} -84V84 M-84 ${i*11-82.5}H84"/>`);
  const cells=many(4,x=>many(4,y=>`<g transform="translate(${x*40-79} ${y*40-79})">
      <rect width="37" height="37" rx="1.2" fill="url(#die)" stroke="#98ffdc" stroke-width=".6"/>
      <path d="${many(8,i=>'M3 '+(3+4*i)+'H34 ')}" stroke="#8bffed" opacity=".40" stroke-width=".6"/>
      <path d="M8 3v31M18 3v31M28 3v31" stroke="#083b36" opacity=".5" stroke-width="1.3"/>
      <rect x="2" y="2" width="2.1" height="2.1" stroke="none" fill="#baffde"/></g>`));
  const traces=many(2,index=>`<g transform="scale(${index?1:-1} 1)">`+
    many(15,i=>{
      const x=87+i*6.2, y=48-i*4.15;
      const n=30+(i%5)*11;
      return `<path d="M${x} ${y}l${n} ${-n*.41}h${38+(i%5)*12}l${64+i*5} ${-28-i*2}h120"
        stroke="${i%5===2?'#67eacf':'#329b8a'}" stroke-width="${i%5===2?1.25:.8}" fill="none" opacity="${.9-i%5*.12}"/>
        <circle cx="${x+n+38+(i%5)*12}" cy="${y-n*.41}" r="${i%4===1?2.4:1.3}" fill="#70f1ce" />`;
    })+'</g>');
  const pins=many(19,i=>`<path d="M${i*6-114} ${i*2.52}v8m${228-i*12} -8v8"/>`);
  return `<svg class="stackArt" viewBox="0 0 600 238" aria-hidden="true" fill="none" xmlns="http://www.w3.org/2000/svg">
  <defs>
    <radialGradient id="light"><stop stop-color="#35d5a9" stop-opacity=".38"/><stop offset="1" stop-color="#128175" stop-opacity="0"/></radialGradient>
    <linearGradient id="die" x2="1" y2="1"><stop stop-color="#64dfbd"/><stop offset=".4" stop-color="#239f87"/><stop offset="1" stop-color="#0a544f"/></linearGradient>
    <linearGradient id="metal" x2="1" y2="0"><stop stop-color="#cafde5"/><stop offset=".3" stop-color="#4dd0a3"/><stop offset=".5" stop-color="#99ffda"/><stop offset=".5" stop-color="#16796e"/><stop offset="1" stop-color="#5be9cd"/></linearGradient>
    <g id="plate" stroke-linejoin="round">
      <path d="M-120 0L0 50.4 120 0v6L0 56.4 -120 6Z" fill="url(#metal)" stroke="#b1ffe9" stroke-width=".9"/>
      <path d="M-120 0L0 -50.4 120 0 0 50.4Z" fill="#0b4a45" stroke="#adffdf" stroke-width="1.5"/>
      <path d="M-120 5L0 55.4 120 5" stroke="#087267" stroke-width="1"/>
      <g transform="matrix(.67 .2814 -.67 .2814 0 0)" stroke="#45d8b4" stroke-width=".7" opacity=".95">${grid}</g>
    </g>
  </defs>
  <ellipse cx="333" cy="130" rx="310" ry="163" fill="url(#light)"/>
  <g transform="translate(323 141) scale(.92)">${traces}
    <g transform="translate(0 17) scale(1 -1)" opacity=".65">${traces}</g>
    <g transform="translate(0 6) scale(1.36)"><use href="#plate"/></g>
    <path d="M-146 5L0 67 146 5 0 -56Z" stroke="#85ffd7" stroke-dasharray="2 4"/>
    ${many(5,i=>`<g transform="translate(0 ${-8-i*19})">
       <g transform="translate(0 6)" stroke="#92efd0" stroke-width="1.7" opacity=".75">${pins}</g>
       <use href="#plate"/>
       ${i===4?`<g transform="matrix(.687 .28854 -.687 .28854 0 0)">${cells}</g>`:''}</g>`)}
    <path d="M-120 -85v89M120 -85v89M0 -34v98" stroke="#b2ffdd" opacity=".8" stroke-dasharray="1 4"/>
  </g></svg>`;
}

const paths={
 book:'M12 6C8 3 5 4 2 4.5v14C6 18 9 18 12 21c3-3 6-3 10-2.5v-14C18 4 15 3 12 6v15',
 compass:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM16.5 7.5l-3 6-6 3 3-6Z',
 chart:'M4 4v16h16M9 15v-4m5 4V5m5 10V8',
 notes:'M5 4a2 2 0 0 1 2-2h12v20H7a2 2 0 0 1-2-2zM3 7h4m-4 5h4m-4 5h4m4-10h5m-5 5h4',
 sliders:'M3 7h3m4 0h11M3 17h10m4 0h4M10 7a2 2 0 1 1-4 0 2 2 0 1 1 4 0Zm7 10a2 2 0 1 1-4 0 2 2 0 1 1 4 0Z',
 help:'M22 12A10 10 0 1 1 2 12a10 10 0 1 1 20 0ZM9 9a3 3 0 1 1 4.2 2.75C12 12.3 12 13 12 14m0 3h.01',
 gear:'M10 2h4l.6 2.5 2 .9 2.35-1.1 2.3 3.6-1.8 1.8.15 2.3 2 1.8-1.6 4-2.75-.25-1.65 1.52-.1 2.7h-6l-.1-2.7-1.85-1.52-2.7.25-1.7-4 2-1.8.1-2.3-1.7-1.8 2.3-3.6 2.25 1.1 2-.9ZM15.5 12A3.5 3.5 0 1 1 8.5 12a3.5 3.5 0 1 1 7 0Z',
 skip:'m5 5 10 7-10 7ZM19 5v14',
 check:'m4 12 5 5L20 6',close:'M6 6l12 12M6 18 18 6',
 chip:'M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
 bulb:'M9 18h6m-5 3h4M9 15c0-2-4-3-4-7a7 7 0 0 1 14 0c0 4-4 5-4 7',
 layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
 target:'M22 12a10 10 0 1 1-10-10m5 10a5 5 0 1 1-5-5m0 5L22 2m-4 0v4h4',
 tick:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0Zm-14 0 3 3 5-6',
 lock:'M5 10h14v11H5Zm3 0V7a4 4 0 1 1 8 0v3m-4 5v1',
 reload:'M3 11a9 9 0 1 1 2 7M3 4v7h7', time:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 6v6l4 2',
 pen:'M4 15 16 3l5 5L9 20l-6 1zM14 5l5 5M4 15l5 5',
 list:'M8 6h13M8 12h13M8 18h13M3 6h.1M3 12h.1M3 18h.1'
};
function icon(name,size=18) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
function logo(){
  return '<svg viewBox="0 0 36 36" width="36" height="36" aria-hidden="true"><path d="m1 24 17-9 17 9-17 10Z" fill="#094a40"/><path d="m1 17 17-9 17 9-17 10Z" fill="#11977d" stroke="#fff" stroke-width="1.5"/><path d="m1 10 17-9 17 9-17 10Z" fill="#1fc89e" stroke="#fff" stroke-width="1.5"/></svg>';
}
