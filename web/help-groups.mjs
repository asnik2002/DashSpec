// One analytical topic belongs to exactly one help domain. Search/index can still expose individual articles.
export function analyticsHelpDomain(title){
 const t=String(title);
 if(/утилит|utilit/i.test(t))return "utilities";
 if(/^(Аналитика|Analytics)\b/i.test(t)||/^(Аналитика|Analytics)(?:\s|—)/u.test(t))return "software";
 return null;
}
export function analyticsHelpTopics(pages,domain){return pages.filter(([title])=>analyticsHelpDomain(title)===domain)}
