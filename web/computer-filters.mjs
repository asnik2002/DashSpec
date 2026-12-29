export const defaultComputerFilters=()=>["CAD","SPI","SPPID"];
export function validateComputerFilters(values){if(!Array.isArray(values)||values.length>20||values.some(v=>typeof v!=="string"||!v.trim()||v.trim().length>64||v.includes(",")))throw Error("Invalid computer filters");return [...new Set(values.map(v=>v.trim().toUpperCase()))]}
export function readComputerFilters(){try{return validateComputerFilters(JSON.parse(localStorage.getItem("dashspec.computer-filters.v1")))}catch{return defaultComputerFilters()}}
export function saveComputerFilters(values){const v=validateComputerFilters(values);localStorage.setItem("dashspec.computer-filters.v1",JSON.stringify(v));return v}
export const computerGroupValue=v=>"@contains:"+v;
export function matchesComputer(name,filter){return !filter|| (filter.startsWith("@contains:")?String(name??"").toUpperCase().includes(filter.slice(10).toUpperCase()):name===filter)}
