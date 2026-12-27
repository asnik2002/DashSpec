const keys=["location","project","product","user","utility","device","hour"];
export function packUtilityRows(rows){
 const dictionaries=keys.map(()=>[]),maps=keys.map(()=>new Map()),values=new Uint32Array(rows.length*keys.length);
 for(let i=0;i<rows.length;i++)for(let j=0;j<keys.length;j++){const v=j===6?rows[i].time.slice(11,13):rows[i][keys[j]],m=maps[j];let id=m.get(v);if(id===undefined){id=dictionaries[j].length;m.set(v,id);dictionaries[j].push(v)}values[i*keys.length+j]=id}
 return {dictionaries,values};
}
export function summarizePackedUtilities({dictionaries,values}){
 if(!(values instanceof Uint32Array)||values.length%7||dictionaries.length!==7)throw Error("Invalid utility payload");
 const counts=dictionaries.map(d=>new Uint32Array(d.length));
 for(let i=0;i<values.length;i++){const c=counts[i%7],id=values[i];if(id>=c.length)throw Error("Invalid utility dictionary index");c[id]++}
 const groups=Object.fromEntries(keys.filter(k=>k!=="device").map(k=>{const j=keys.indexOf(k);return [k,dictionaries[j].map((v,i)=>[v,counts[j][i]]).sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]))]}));
 return {total:values.length/7,unique:dictionaries[4].length,users:dictionaries[3].length,devices:dictionaries[5].length,groups};
}

export function summarizePackedUtilityHeat({dictionaries,values}){
 if(!(values instanceof Uint32Array)||values.length%7||dictionaries.length!==7)throw Error("Invalid utility heat payload");
 const names=dictionaries[4],hours=dictionaries[6],lookup=new Map();for(let i=0;i<names.length;i++)lookup.set(names[i],new Array(24).fill(null));let max=0;
 for(let i=0;i<values.length;i+=7){const name=names[values[i+4]],hour=hours[values[i+6]];if(!/^([01][0-9]|2[0-3])$/.test(hour))throw Error("Invalid hour");const cells=lookup.get(name),h=Number(hour);cells[h]=(cells[h]??0)+1;max=Math.max(max,cells[h])}
 return {max,rows:[...lookup].map(([name,cells])=>({name,cells,total:cells.reduce((a,b)=>a+(b??0),0)})).sort((a,b)=>b.total-a.total||a.name.localeCompare(b.name))};
}

export function summarizeUtilityTree(rows){
 const users=new Map();
 for(const row of rows){let utilities=users.get(row.user);if(!utilities){utilities=new Map();users.set(row.user,utilities)}let item=utilities.get(row.utility);if(!item){item={count:0,last:"",projects:new Set()};utilities.set(row.utility,item)}item.count++;if(row.time>item.last)item.last=row.time;if(row.project)item.projects.add(row.project)}
 return [...users].map(([user,utilities])=>[user,[...utilities].map(([utility,v])=>[utility,v.count,v.last,[...v.projects].sort().join("; ")]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))) ]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
}

export function packUtilityTreeRows(rows){
 const keys=["user","utility","time","project"],dictionaries=keys.map(()=>[]),maps=keys.map(()=>new Map()),values=new Uint32Array(rows.length*4);
 for(let i=0;i<rows.length;i++)for(let j=0;j<4;j++){const v=rows[i][keys[j]]??"",m=maps[j];let id=m.get(v);if(id===undefined){id=dictionaries[j].length;m.set(v,id);dictionaries[j].push(v)}values[i*4+j]=id}
 return {dictionaries,values};
}
export function summarizePackedUtilityTree({dictionaries,values}){
 if(!(values instanceof Uint32Array)||values.length%4||dictionaries.length!==4)throw Error("Invalid utility tree payload");
 const [users,utilities,times,projects]=dictionaries,groups=new Map();
 for(let i=0;i<values.length;i+=4){const user=users[values[i]],utility=utilities[values[i+1]],time=times[values[i+2]],project=projects[values[i+3]];let byUtility=groups.get(user);if(!byUtility){byUtility=new Map();groups.set(user,byUtility)}let item=byUtility.get(utility);if(!item){item={count:0,last:"",projects:new Set()};byUtility.set(utility,item)}item.count++;if(time>item.last)item.last=time;if(project)item.projects.add(project)}
 return [...groups].map(([user,items])=>[user,[...items].map(([utility,v])=>[utility,v.count,v.last,[...v.projects].sort().join("; ")]).sort((a,b)=>String(a[0]).localeCompare(String(b[0]))) ]).sort((a,b)=>String(a[0]).localeCompare(String(b[0])));
}
