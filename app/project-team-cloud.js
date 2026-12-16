import {api,currentAuth} from './auth.js';

const uuid=/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const statuses=new Set(['pending','accepted','declined','revoked']);
const fail=message=>{throw Error(message);};
function id(value){if(!uuid.test(String(value)))fail('Объект или приглашение не найдено.');return value;}
function actor(){const account=currentAuth()?.user?.id;if(!account)fail('Войдите, чтобы работать с командой.');return account;}
async function call(name,body={}){
 const account=actor();
 try {
  const result=await api('/rest/v1/rpc/'+name,{method:'POST',body});
  if(currentAuth()?.user?.id!==account)fail('Аккаунт изменился. Обновите страницу.');
  return result;
 } catch(error) {
  if(currentAuth()?.user?.id!==account)fail('Аккаунт изменился. Обновите страницу.');
  if(error.code==='40001')error.status=409;
  throw error;
 }
}
function member(row){
 if(!row||!uuid.test(String(row.id))||!uuid.test(String(row.tender_id))||!uuid.test(String(row.member_id))||!uuid.test(String(row.inviter_id))||!statuses.has(row.status))fail('Не удалось получить подтверждение приглашения. Обновите страницу.');
 return row;
}
function members(rows){if(!Array.isArray(rows))fail('Не удалось загрузить команду.');return rows.map(member);}
export async function inviteTeamMember({tenderId,handle}){
 const clean=String(handle||'').trim().replace(/^@/,'').toLowerCase();
 if(!/^[a-z0-9._]{3,30}$/.test(clean))fail('Укажите ник пользователя без пробелов.');
 return member(await call('belkhi_team_invite',{p_tender_id:id(tenderId),p_handle:clean}));
}
export async function listTeamMembers(tenderId){return members(await call('belkhi_team_members',{p_tender_id:id(tenderId)}));}
export async function listTeamInvitations(){return currentAuth()?members(await call('belkhi_team_invitations')):[];}
export async function respondTeamInvitation(invitationId,accept){
 if(typeof accept!=='boolean')fail('Выберите: принять или отклонить приглашение.');
 return member(await call('belkhi_team_respond',{p_invitation_id:id(invitationId),p_accept:accept}));
}
export async function revokeTeamMember(invitationId){return member(await call('belkhi_team_revoke',{p_invitation_id:id(invitationId)}));}
export async function listAssignedProjects(){
 if(!currentAuth())return [];
 const rows=await call('belkhi_team_assigned_projects');
 if(!Array.isArray(rows)||rows.some(row=>!uuid.test(String(row?.id))||row.teamAccess!==true||!Array.isArray(row.plan)||!Number.isSafeInteger(Number(row.projectRevision))))fail('Не удалось загрузить назначенные задачи.');
 return rows;
}
export async function submitTeamTaskReport({tenderId,taskId,revision,amount,note='',photo=null}){
 if(typeof taskId!=='string'||!taskId||taskId.length>90)fail('Задача не найдена.');
 if(!Number.isSafeInteger(Number(revision))||Number(revision)<1)fail('Обновите задачи перед отправкой отчёта.');
 if(amount!==undefined&&amount!==null&&(!Number.isSafeInteger(Number(amount))||Number(amount)<1||Number(amount)>1000000000))fail('Укажите корректный объём работы.');
 if(typeof note!=='string'||note.length>1000)fail('Сократите отчёт до 1000 символов.');
 if(photo!==null&&(typeof photo!=='string'||photo.length>7*1024*1024||!/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/]*={0,2}$/.test(photo)))fail('Выберите фото JPG, PNG или WebP до 5 МБ.');
 const result=await call('belkhi_team_report',{p_tender_id:id(tenderId),p_task_id:taskId,p_revision:Number(revision),p_amount:amount===undefined||amount===null?null:Number(amount),p_note:note.trim(),p_photo:photo});
 if(!result?.task||result.task.id!==taskId||!Number.isSafeInteger(Number(result.revision))||Number(result.revision)<=Number(revision))fail('Не удалось подтвердить сохранение отчёта. Обновите задачи.');
 return result;
}

const inviteToken = /^[a-f0-9]{64}$/;
function checkedToken(value) {
 if (typeof value !== 'string' || !inviteToken.test(value)) fail('Ссылка приглашения недействительна.');
 return value;
}
export async function searchTeamCandidates({tenderId,query}) {
 const term = String(query || '').trim().replace(/^@/, '').trim();
 if (!term) return [];
 const rows = await call('belkhi_team_search', {p_tender_id:id(tenderId), p_query:term.slice(0,90)});
 if (!Array.isArray(rows) || rows.some(row => !uuid.test(row?.id) || typeof row.name !== 'string' || typeof row.handle !== 'string')) {
  fail('Не удалось загрузить сотрудников. Попробуйте ещё раз.');
 }
 return rows;
}
export async function createTeamInviteLink(tenderId) {
 const link = await call('belkhi_team_create_link', {p_tender_id:id(tenderId)});
 checkedToken(link?.token);
 if (!Number.isFinite(Date.parse(link.expires_at))) fail('Не удалось получить срок действия ссылки.');
 return link;
}
export async function previewTeamInviteLink(token) {
 const body = {p_token:checkedToken(token)};
 const preview = currentAuth() ? await call('belkhi_team_preview_link', body)
  : await api('/rest/v1/rpc/belkhi_team_preview_link', {method:'POST',body,token:null});
 if (!preview || typeof preview.title !== 'string' || !Number.isFinite(Date.parse(preview.expires_at))) {
  fail('Ссылка приглашения недействительна.');
 }
 return preview;
}
export async function joinTeamInviteLink(token) {
 const result = member(await call('belkhi_team_join_link', {p_token:checkedToken(token)}));
 if (result.status !== 'accepted') fail('Не удалось подтвердить вступление в команду.');
 return result;
}

export function specialties(params={}) {
 return call('belkhi_specialties',params);
}
