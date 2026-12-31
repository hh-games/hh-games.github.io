export const el=(tag,cls='',text='')=>{
  const node=document.createElement(tag);
  if(cls) node.className=cls;
  if(text!=='') node.textContent=text;
  return node;
};
export const svg=(tag,props)=>{
  const node=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(props)) node.setAttribute(k,v);
  return node;
};
