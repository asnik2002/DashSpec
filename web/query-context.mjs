import {schema,suggest,tokenize} from "./query-engine.mjs";
export const commands=["SELECT","FROM","WHERE","GROUP BY","ORDER BY","LIMIT","ASC","DESC","COUNT","DISTINCT","SUM","AVG","MIN","MAX","AS","AND","*",",","(",")","=","!=","<>","<",">","<=",">=",";","HAVING","JOIN","OR","INSERT","UPDATE","DELETE"];
const funcs=["COUNT","SUM","AVG","MIN","MAX"],tables=Object.keys(schema),allFields=[...new Set(Object.values(schema).flat())];
export function context(sql,cursor=sql.length){
 const prefix=sql.slice(0,cursor),word=prefix.match(/[a-z_]\w*$/i)?.[0]??"",start=cursor-word.length,end=cursor+(sql.slice(cursor).match(/^\w*/)?.[0].length??0);
 const lex=s=>tokenize(s,true).map(t=>t.v);
 const tokens=lex(prefix.slice(0,start)),full=lex(sql),from=full.findIndex(t=>t.toUpperCase()==="FROM"),table=tables.find(t=>t.toUpperCase()===full[from+1]?.toUpperCase()),fields=table?schema[table]:allFields;
 const upper=tokens.map(t=>t.toUpperCase()),last=upper.at(-1),clause=upper.reduce((a,t)=>["SELECT","FROM","WHERE","GROUP","HAVING","ORDER","LIMIT"].includes(t)?t:a,""),aliases=[];for(let i=0;i<full.length;i++){if(full[i].toUpperCase()==="FROM")break;if(full[i].toUpperCase()==="AS"&&full[i+1])aliases.push(full[i+1])}
 const selected=full.slice(1,from<0?full.length:from).filter(t=>fields.some(f=>f.toUpperCase()===t.toUpperCase()));const orderFields=[...new Set([...aliases,...selected,...(full[1]==="*"?fields:[])])];
 let allowed=[],kind="command";
 if(!tokens.length)allowed=["SELECT"];
 else if(last===";")allowed=[];
 else if(clause==="SELECT"){
  const depth=tokens.filter(t=>t==="(").length-tokens.filter(t=>t===")").length;
  if(last==="AS"){kind="alias"}
  else if(funcs.includes(last))allowed=["("];
  else if(depth>0){if(last==="(")allowed=["DISTINCT",...fields,...(upper.at(-2)==="COUNT"?["*"]:[])];else if(last==="DISTINCT")allowed=fields;else allowed=[")"]}
  else if(last==="SELECT"||last===",")allowed=[...fields,...funcs,...(last==="SELECT"?["*"]:[])];
  else if(last==="*")allowed=["FROM"];else allowed=["AS",",","FROM"];
 }else if(clause==="FROM"){if(last==="FROM")allowed=tables;else allowed=["WHERE","GROUP BY","ORDER BY","LIMIT",";"]}
 else if(clause==="WHERE"){const i=Math.max(upper.lastIndexOf("AND"),upper.lastIndexOf("OR"),upper.lastIndexOf("WHERE")),n=tokens.length-i-1;if(n===0)allowed=fields;else if(n===1)allowed=["=","!=","<>","<",">","<=",">="];else if(n===2)kind="value";else allowed=["AND","OR","GROUP BY","ORDER BY","LIMIT",";"]}
 else if(clause==="GROUP"){if(last==="GROUP")allowed=["BY"];else if(last==="BY"||last===",")allowed=fields;else allowed=[",","HAVING","ORDER BY","LIMIT",";"]}
 else if(clause==="HAVING"){const n=tokens.length-upper.lastIndexOf("HAVING")-1;if(n===0)allowed=aliases;else if(n===1)allowed=["=","!=","<>","<",">","<=",">="];else if(n===2)kind="value";else allowed=["ORDER BY","LIMIT",";"]}
 else if(clause==="ORDER"){if(last==="ORDER")allowed=["BY"];else if(last==="BY")allowed=orderFields;else if(last==="ASC"||last==="DESC")allowed=["LIMIT",";"];else allowed=["ASC","DESC","LIMIT",";"]}
 else if(clause==="LIMIT"){if(last==="LIMIT")kind="number";else allowed=[";"]}
 const matching=allowed.filter(k=>k.toLowerCase().startsWith(word.toLowerCase()));const corrections=word&&!matching.length?suggest(word).filter(k=>allowed.includes(k)):[];
 return {allowed,matching,corrections,word,start,end,kind,table};
}
