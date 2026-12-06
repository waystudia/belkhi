import { accountKey } from "./account-storage.js";
import { openWorkspaceRoute } from "./workspace-nav.js";
export function mountUnifiedCRM(screen, { jobs, people, offers, onPeopleChange, deletedProjectIds = [] }) {
  const scope = accountKey("workspace");
  screen.innerHTML =
    '<iframe id="crm-workspace" title="Работы — объекты, задачи, команда и документы"></iframe>';
  const frame = screen.querySelector("iframe");
  const send = () =>
    frame.contentWindow?.postMessage(
      { type: "belkhi-crm-init", jobs, people, offers, deletedProjectIds },
      location.origin,
    );
  const receive = (e) => {
    if (!frame.isConnected || e.source !== frame.contentWindow || e.origin !== location.origin)
      return;
    if (e.data?.type === "belkhi-crm-ready") send();
    if (e.data?.type === "belkhi-crm-people" && typeof onPeopleChange === "function") {
      const members = e.data.people;
      if (!Array.isArray(members) || members.length > 500 || !members.every(member =>
        member && typeof member.id === "string" && member.id.length > 0 && member.id.length <= 120 &&
        typeof member.name === "string" && member.name.trim() && member.name.length <= 100 &&
        typeof member.role === "string" && member.role.length <= 100) ||
        new Set(members.map(member => member.id)).size !== members.length) return;
      onPeopleChange(members.map(member => ({id:member.id,name:member.name.trim(),job:member.role.trim()})));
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
      const target = "#crm/" + encodeURIComponent(job.id) +
        (taskId === undefined ? "" : "?task=" + encodeURIComponent(taskId));
      openWorkspaceRoute(target, frame);
    }
  };
  window.addEventListener("message", receive);
  frame.src = "workspace-crm/?scope=" + encodeURIComponent(scope) + "&build=20261206-remove-photos-1";
  new MutationObserver(function (_, observer) {
    if (!frame.isConnected) {
      window.removeEventListener("message", receive);
      observer.disconnect();
    }
  }).observe(screen, { childList: true });
}
