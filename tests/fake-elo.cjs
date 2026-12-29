// Elo em memória: só o que a sincronização das orações usa da API do banco dele.
const {randomUUID}=require('node:crypto');
const UID='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
module.exports=function createFakeElo(tables={}){
 let tick=Date.parse('2026-01-01T00:00:00Z');const now=()=>new Date(tick=Math.max(Date.now(),tick+1)).toISOString();
 const data={collections:[],items:[],prayer_history:[],prayer_sessions:[],settings:[],...tables},writes=[];
 for(const rows of Object.values(data))for(const row of rows)row.user_id=UID;
 const find=id=>data.items.find(item=>item.id===id);
 const remove=(table,row)=>{data[table]=data[table].filter(other=>other!==row);for(const child of data.items.filter(item=>table==='collections'?item.collection_id===row.id:table==='items'&&item.parent_id===row.id))remove('items',child)};
 const rpc={
  move_prayer_item({p_item_id,p_collection_id,p_parent_id}){for(const item of data.items.filter(item=>item.id===p_item_id||item.parent_id===p_item_id))Object.assign(item,{collection_id:p_collection_id,updated_at:now()},item.id===p_item_id?{parent_id:p_parent_id}:{})},
  prayer_apply({p_item_id,p_action,p_date}){
   const item=find(p_item_id),done=!!item.resolved_at;if({pray:done||item.cycle_done,unpray:done||!item.cycle_done,resolve:done,reopen:!done}[p_action])return;
   Object.assign(item,{pray:{cycle_done:true,prayed_at:now()},unpray:{cycle_done:false,prayed_at:null},resolve:{cycle_done:true,completed:true,resolved_at:now()},reopen:{completed:false,resolved_at:null}}[p_action],{updated_at:now()});
   data.prayer_history.push({id:randomUUID(),user_id:UID,item_id:item.id,title_snapshot:item.title,person_snapshot:find(item.parent_id)?.title||null,action:p_action,prayed_on:p_date,created_at:now()});
  }
 };
 function handle(method,url,body){
  const {pathname,searchParams}=new URL(url),name=pathname.split('/rest/v1/')[1];
  if(method!=='GET')writes.push(name.startsWith('rpc/')?body.p_action||name:`${method} ${name}`);
  if(name.startsWith('rpc/')){rpc[name.slice(4)](body);return null}
  const tests=[...searchParams].filter(([key])=>!['select','order','limit','offset','on_conflict','columns'].includes(key)).map(([key,value])=>{const at=value.indexOf('.'),op=value.slice(0,at),arg=value.slice(at+1);return row=>op==='in'?arg.slice(1,-1).split(',').includes(String(row[key])):op==='gte'?Date.parse(row[key])>=Date.parse(arg):String(row[key])===arg});
  const rows=data[name].filter(row=>tests.every(test=>test(row)));
  if(method==='GET'){const from=Number(searchParams.get('offset')||0);return rows.slice(from,from+Number(searchParams.get('limit')||1000))}
  if(method==='PATCH')for(const row of rows)Object.assign(row,body,{updated_at:now()});
  if(method==='DELETE')for(const row of rows)remove(name,row);
  if(method==='POST'){const key=searchParams.get('on_conflict'),old=key&&data[name].find(row=>key.split(',').every(field=>row[field]===({user_id:UID,...body})[field]));if(old)Object.assign(old,body);else data[name].push({id:randomUUID(),user_id:UID,created_at:now(),updated_at:now(),...body});return [data[name].at(-1)]}
  return null;
 }
 const fetch=async(url,{method='GET',body,headers}={})=>{const result=handle(method,String(url),body?JSON.parse(body):null),one=new Headers(headers).get('accept')?.includes('pgrst.object');return new Response(result===null?null:JSON.stringify(one?result[0]:result),{status:result===null?204:200,headers:{'content-type':'application/json'}})};
 return {data,writes,handle,fetch,find,rpc,now,UID};
};
