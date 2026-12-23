import {installFilesBridge} from "./deal-files.js";
import { accountKey } from "./account-storage.js";
import { openWorkspaceRoute } from "./workspace-nav.js";
import * as cloud from "./cloud.js";
import { api, currentAuth } from "./auth.js";
export function mountUnifiedCRM(screen, { archive, crewDemo = false, noticeProject, jobs, people, offers, onPeopleChange, deletedProjectIds = [], teamInvitations = [], serverPeople = [], authoritativeTeamProjects = false, canInviteTeam = false, onSpecialty, onSearchTeam, onCreateTeamLink, onInviteTeam, onRefresh }) {
  const scope = archive ? archive.viewer : accountKey("workspace");
  // Mount with the final URL so WebKit cannot restore an empty frame on Back.
  const frame = document.createElement("iframe");
  frame.id = "crm-workspace";
  frame.name = "crm-workspace";
  frame.title = "Работы — объекты, задачи, команда и документы";
  const params=new URLSearchParams(location.hash.split("?")[1]);
  const notice=params.get("notice");
  const selected=params.get("project");
  const roleTarget=notice==="role" && noticeProject && [noticeProject,noticeProject+"-finish"].includes(selected);
  const entry=roleTarget ? [selected.slice(noticeProject.length),"","people"] : noticeProject && new Map([
    ["rebar",["","rebar"]],["floor",["-finish","floor"]],
    ["crew",["-finish","","people"]],["photos",["","", "photos"]],["documents",["-finish","", "documents"]]
  ]).get(notice);
  let channel;
  const actor = currentAuth()?.user?.id;
  const send = () => {
    if (cloud.pilotEnabled === true && actor && scope === "workspace/" + actor && !archive && !crewDemo) {
      channel?.port1.close();
      channel = new MessageChannel();
      const port = channel.port1;
      const active = () => frame.isConnected && channel.port1 === port && currentAuth()?.user?.id === actor;
      port.onmessage = async ({data}) => {
        if (!active()) return;
        const {id, type, body} = data;
        if (type === "refresh") { onRefresh?.(); return; }
        if (type !== "file" && type !== "sync") return;
        try {
          const result = type === "file" ?
            await api("/belkhi-files/personal", {method:"POST",body:{...body,actorId:actor}}) :
            await api("/rest/v1/rpc/belkhi_sync_workspace", {method:"POST",body:{...body,p_actor:actor}});
          if (active()) port.postMessage({id,ok:true,result});
        } catch (error) {
          if (active()) port.postMessage({id,ok:false,status:error.status});
        }
      };
    }
    frame.contentWindow?.postMessage(
      { type: "belkhi-crm-init", archive, jobs, people, offers, deletedProjectIds, teamInvitations, serverPeople, authoritativeTeamProjects, canInviteTeam },
      location.origin, channel ? [channel.port2] : [],
    );
  };
  const pendingInvites = new Set();
  const receive = async (e) => {
    if (!frame.isConnected || e.source !== frame.contentWindow || e.origin !== location.origin)
      return;
    if(archive && e.data?.type==='archive-role' && archive.roles.some(r=>r.id===e.data.id)){
      location.hash='example/'+e.data.id;
      return;
    }
    if (entry && e.data?.type === "belkhi-notice-back") {
      if(history.state?.workspaceOrigin?.source?.startsWith("#notifications"))history.back();
      else location.replace("#notifications");
      return;
    }
    if (e.data?.type === "belkhi-crm-ready") send();
    if (e.data?.type === "belkhi-company-create") {
      if (!actor || currentAuth()?.user?.id !== actor || archive || !channel) return;
      const {title,city,stage,due,requestId}=e.data;
      try {
        const id=await api("/rest/v1/rpc/belkhi_create_company_project",{
          method:"POST",body:{p_title:title,p_city:city,p_stage:stage,p_due:due||null}
        });
        if (typeof id!=="string" || !id) throw Error();
        if (frame.isConnected && currentAuth()?.user?.id===actor) location.hash="crm/"+encodeURIComponent(id);
      } catch {
        if (frame.isConnected) frame.contentWindow.postMessage({type:"belkhi-company-create-result",requestId,ok:false},location.origin);
      }
      return;
    }
    if (e.data?.type === "belkhi-specialty") {
      const {requestId,membership,skill}=e.data;
      const reply=result=>frame.contentWindow?.postMessage({type:"belkhi-specialty-result",requestId,...result},location.origin);
      try {
        const result=await onSpecialty({membership,skill});
        reply({ok:result.status==="pending"});
      } catch(error){ reply({ok:false,error:error.message}); }
      return;
    }
    if (e.data?.type === "belkhi-team-search" || e.data?.type === "belkhi-team-link") {
      const {type, projectId, requestId, query} = e.data;
      if (typeof requestId !== "string" || !requestId || requestId.length > 120) return;
      const reply = result => {
        if (frame.isConnected) frame.contentWindow?.postMessage({type: type + "-result", requestId, ...result}, location.origin);
      };
      try {
        if (!canInviteTeam || !jobs.some(job => job.id === projectId && job.canInviteTeam))
          throw Error("Выберите общий объект, на который можете приглашать сотрудников.");
        if (type === "belkhi-team-search") {
          if (typeof query !== "string" || query.length > 100) throw Error("Введите имя или ник сотрудника.");
          reply({ok: true, candidates: await onSearchTeam({projectId, query})});
        } else {
          const link = await onCreateTeamLink({projectId});
          const url = new URL(location.pathname, location.origin);
          url.hash = "join/" + encodeURIComponent(link.token);
          reply({ok: true, url: url.href, expires_at: link.expires_at});
        }
      } catch (error) {
        reply({ok: false, error: error.message || "Не удалось связаться с сервером. Попробуйте ещё раз."});
      }
      return;
    }
    if (e.data?.type === "belkhi-team-invite") {
      const {requestId,projectId,handle}=e.data;
      if(typeof requestId!=="string"||!requestId||requestId.length>120||pendingInvites.has(requestId))return;
      const reply=result=>{if(frame.isConnected)frame.contentWindow?.postMessage({type:"belkhi-team-invite-result",requestId,...result},location.origin);};
      const job=jobs.find(job=>job.id===projectId&&job.canInviteTeam===true);
      if(!canInviteTeam||!job||typeof onInviteTeam!=="function"||typeof handle!=="string"||handle.length>31){reply({ok:false,error:"Приглашение недоступно. Выберите свой общий объект и проверьте ник."});return;}
      if(pendingInvites.size){reply({ok:false,error:"Дождитесь отправки предыдущего приглашения."});return;}
      pendingInvites.add(requestId);
      try{
        const invitation=await onInviteTeam({projectId,handle});
        if(!frame.isConnected)return;
        teamInvitations=[...teamInvitations.filter(item=>item.id!==invitation.id),invitation];
        reply({ok:true,message:"Приглашение отправлено. Сотрудник получит его в уведомлениях.",invitation});
      }catch(error){reply({ok:false,error:error.message||"Не удалось отправить приглашение. Попробуйте ещё раз."});}
      finally{pendingInvites.delete(requestId);}
      return;
    }
    if (e.data?.type === "belkhi-crm-people" && typeof onPeopleChange === "function") {
      const members = e.data.people;
      if (!Array.isArray(members) || members.length > 500 || !members.every(member =>
        member && typeof member.id === "string" && member.id.length > 0 && member.id.length <= 120 &&
        typeof member.name === "string" && member.name.trim() && member.name.length <= 100 &&
        typeof member.role === "string" && member.role.length <= 100) ||
        new Set(members.map(member => member.id)).size !== members.length) return;
      onPeopleChange(members.filter(member=>!member.serverMember).map(member => ({id:member.id,name:member.name.trim(),job:member.role.trim()})));
    }
    if (
      e.data?.type === "belkhi-crm-offer" &&
      offers.some((o) => o.id === e.data.id)
    )
      location.hash = "sent/" + encodeURIComponent(e.data.id);
    if (e.data?.type === "belkhi-crm-legacy") {
      const job = jobs.find((job) => job.id === e.data.id);
      if (!job) return;
      const taskId = e.data.taskId;
      if (taskId !== undefined && (typeof taskId !== "string" ||
        !(job.plan || []).some(stage => (stage.tasks || []).some(task => task.id === taskId)))) return;
      if(job.agreement){
        const document=e.data.document;
        const target="#estimate/"+encodeURIComponent(job.agreement)+(document?"":"?work=1"+(taskId===undefined?"":"&task="+encodeURIComponent(taskId)));
        openWorkspaceRoute(target,frame);
        return;
      }
      const target = (job.teamAccess ? "#team-project/" : "#crm/") + encodeURIComponent(job.id) +
        (taskId === undefined ? "" : "?task=" + encodeURIComponent(taskId));
      openWorkspaceRoute(target, frame);
    }
  };
  window.addEventListener("message", receive);
  let source = "workspace-crm/?scope=" + encodeURIComponent(scope) + "&build=20261221-archive";

  if(cloud.liveEnabled){
    source+="&inviteByLink=1";
    if(currentAuth()?.user?.user_metadata?.company_version!=="2026-12-23.2")source+="&memberOnly=1";
  }
  if(crewDemo)source+="&crew="+(params.get("crew")==="1" && !entry ? "open" : "available");
  if(jobs.some(job=>job.agreement && job.agreement===params.get("agreement")))source+="&agreement="+encodeURIComponent(params.get("agreement"));
  const teamProject=params.get("team");
  if(teamProject && jobs.some(job=>job.id===teamProject))source+="&team="+encodeURIComponent(teamProject)+(params.get("invite")==="1"?"&invite=1":"");
  if(entry){
    const [suffix,task,tab]=entry;
    const id=noticeProject+suffix;
    if(roleTarget)source+="&member="+encodeURIComponent(params.get("member"));
    source+="&notice=1"+(task?"#task="+encodeURIComponent(id+"/"+task):"#project="+encodeURIComponent(id)+"?tab="+tab);
  }
  const releaseFiles=installFilesBridge(frame,jobs);
  frame.src=source;
  screen.replaceChildren(frame);
  new MutationObserver(function (_, observer) {
    if (!frame.isConnected) {
      channel?.port1.close();
      window.removeEventListener("message", receive);
      releaseFiles();
      observer.disconnect();
    }
  }).observe(screen, { childList: true });
}
