export const uuidv4 = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c=>{
    const r = Math.random()*16|0, v = c==='x'?r:(r&0x3|0x8); return v.toString(16);
  });

export const buildCharacterSpec = (c) => {
  const p = c.physical || {}, cl = c.clothing || {};
  return `Character: ${c.name}.
Physical: AGE ${p.age||'N/A'}; SEX ${p.sex||'N/A'}; HAIR ${p.hair||'N/A'}; EYES ${p.eyes||'N/A'}; NOSE ${p.nose||'N/A'}; MOUTH ${p.mouth||'N/A'}; BODY ${p.body||'N/A'}; TYPE ${p.bodyType||'N/A'}.
Clothing (WARDROBE LOCK – IMMUTABLE): SHIRT ${cl.shirtColor||'N/A'} ${cl.shirtType||''}; PANTS ${cl.pants||'N/A'} ${cl.pantsColorTypeLength||''}; SKIRT ${cl.skirt||'N/A'} ${cl.skirtColor||''} ${cl.skirtTypeLength||''}; SHORTS ${cl.shorts||'N/A'} ${cl.shortsType||''} ${cl.shortsLength||''}.`;
};

