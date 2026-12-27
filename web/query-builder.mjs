import {schema} from "./query-engine.mjs";
const tables=Object.keys(schema),ops=new Set(["=","!=","<>",">",">=","<","<=","LIKE"]),aggs=new Set(["COUNT","SUM","AVG","MIN","MAX"]);
const ident=(table,field)=>{if(!Object.hasOwn(schema,table)||!schema[table].includes(field))throw Error("Unknown table field");return field};
const valueSql=v=>{const s=String(v??"").trim();if(!s)throw Error("A filter value is required");if(s.length>200)throw Error("Filter value too long");if(/^-?\d+(?:\.\d+)?$/.test(s))return s;return "'"+s.replace(/'/g,"''")+"'";};
export function buildSql(c){
 if(!c||!tables.includes(c.table))throw Error("Choose a table");
 const fields=Array.isArray(c.fields)?[...new Set(c.fields)]:[];for(const f of fields)ident(c.table,f);
 const selected=fields.length?fields.join(", "):"*";let sql="SELECT "+selected+" FROM "+c.table;
 if(c.joinTable){if(!tables.includes(c.joinTable)||c.joinTable===c.table)throw Error("Choose a different join table");ident(c.table,c.joinLeft);ident(c.joinTable,c.joinRight);sql+=" INNER JOIN "+c.joinTable+" ON "+c.table+"."+c.joinLeft+" = "+c.joinTable+"."+c.joinRight}
 if(c.whereField){ident(c.table,c.whereField);if(!ops.has(c.whereOp))throw Error("Invalid WHERE operator");sql+=" WHERE "+c.whereField+" "+c.whereOp+" "+valueSql(c.whereValue)}
 if(c.groupBy){ident(c.table,c.groupBy);sql+=" GROUP BY "+c.groupBy}
 if(c.havingAgg){if(!aggs.has(c.havingAgg)||(!c.havingField&&c.havingAgg!=="COUNT"))throw Error("Invalid HAVING aggregate");if(c.havingField)ident(c.table,c.havingField);if(![">",">=","=","<","<="].includes(c.havingOp))throw Error("Invalid HAVING operator");sql+=" HAVING "+c.havingAgg+"("+(c.havingAgg==="COUNT"&&!c.havingField?"*":c.havingField)+") "+c.havingOp+" "+valueSql(c.havingValue)}
 if(c.orderBy){ident(c.table,c.orderBy);sql+=" ORDER BY "+c.orderBy+" "+(c.orderDir==="DESC"?"DESC":"ASC")}
 if(c.limit!==""&&c.limit!=null){const n=Number(c.limit);if(!Number.isInteger(n)||n<1||n>10000)throw Error("LIMIT must be 1–10000");sql+=" LIMIT "+n}
 return sql+";";
}
export function parseBuilderSql(sql){
 if(typeof sql!=="string"||sql.length>16000)throw Error("Invalid SQL");
 const re=/^\s*SELECT\s+(\*|[\w, ]+)\s+FROM\s+(software_usage|software|utility_usage)(?:\s+INNER\s+JOIN\s+(software_usage|software|utility_usage)\s+ON\s+(software_usage|software|utility_usage)\.(\w+)\s*=\s*(software_usage|software|utility_usage)\.(\w+))?(?:\s+WHERE\s+(\w+)\s+(=|!=|<>|>=|<=|>|<|LIKE)\s+('(?:''|[^'])*'|-?\d+(?:\.\d+)?))?(?:\s+GROUP\s+BY\s+(\w+))?(?:\s+HAVING\s+(COUNT|SUM|AVG|MIN|MAX)\((\*|\w+)\)\s*(>=|<=|=|>|<)\s+('(?:''|[^'])*'|-?\d+(?:\.\d+)?))?(?:\s+ORDER\s+BY\s+(\w+)\s+(ASC|DESC))?(?:\s+LIMIT\s+(\d+))?\s*;?\s*$/i;
 const m=sql.match(re);if(!m)throw Error("SQL is outside the visual builder's supported subset");
 let [,colText,table,joinTable,leftTable,joinLeft,rightTable,joinRight,whereField,whereOp,whereRaw,groupBy,havingAgg,havingRaw,havingOp,havingRawValue,orderBy,orderDir,limit]=m;
 table=table.toLowerCase();joinTable=joinTable?.toLowerCase();leftTable=leftTable?.toLowerCase();rightTable=rightTable?.toLowerCase();whereOp=whereOp?.toUpperCase();
 if(joinTable&&leftTable===joinTable&&rightTable===table){[leftTable,rightTable]=[rightTable,leftTable];[joinLeft,joinRight]=[joinRight,joinLeft]}
 // Reject literals that cannot round-trip through the current form without changing meaning.
 for(const raw of [whereRaw,havingRawValue])if(raw?.startsWith("\x27")){const v=raw.slice(1,-1).replace(/\x27\x27/g,"\x27");if(v!==v.trim()||!v||/^-?\d+(?:\.\d+)?$/.test(v))throw Error("String literal cannot be represented losslessly by the visual builder")}
 const parseValue=v=>v?.startsWith("'")?v.slice(1,-1).replace(/''/g,"'"):v??"";
 const c={table,fields:colText.trim()==="*"?[]:colText.split(",").map(x=>x.trim()),joinTable:joinTable??"",joinLeft:joinLeft??"",joinRight:joinRight??"",whereField:whereField??"",whereOp:whereOp??"=",whereValue:parseValue(whereRaw),groupBy:groupBy??"",havingAgg:havingAgg?.toUpperCase()??"",havingField:havingRaw&&havingRaw!=="*"?havingRaw:"",havingOp:havingOp??">",havingValue:parseValue(havingRawValue),orderBy:orderBy??"",orderDir:orderDir?.toUpperCase()??"ASC",limit:limit??""};
 if(joinTable&&(!((leftTable===table&&rightTable===joinTable)||(rightTable===table&&leftTable===joinTable))))throw Error("Join aliases are not supported by the visual builder");
 buildSql(c);return c;
}
export {tables as queryBuilderTables};
