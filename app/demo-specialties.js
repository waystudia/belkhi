// Requests in the training workspace never leave this browser tab.
const key='belkhi-demo-specialties';
export function demoRequests(){
 try{return JSON.parse(sessionStorage.getItem(key)||'[]')}catch{return []}
}
export function storeDemo(row){
 sessionStorage.setItem(key,JSON.stringify([row,...demoRequests().filter(r=>r.id!==row.id)]));
}
