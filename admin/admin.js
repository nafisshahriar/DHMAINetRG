const adminApi = "../api/admin.php";
const contentApi = "../api/content.php";

const resources = [
  { key: "overview", label: "Overview", group: "Studio", kind: "overview" },
  { key: "principalInvestigator", label: "Principal investigator", group: "People", kind: "single", schema: "member", path: ["team", "principalInvestigator"] },
  { key: "coDirectors", label: "Co-directors", group: "People", kind: "array", schema: "member", path: ["team", "coDirectors"], template: () => memberTemplate(true) },
  { key: "externalAdvisors", label: "External advisors", group: "People", kind: "array", schema: "member", path: ["team", "externalAdvisors"], template: () => memberTemplate(true) },
  { key: "researchers", label: "Researchers & alumni", group: "People", kind: "array", schema: "member", path: ["team", "researchers"], template: () => memberTemplate(true) },
  { key: "projects", label: "Ongoing projects", group: "Research", kind: "array", schema: "project", path: ["projects"], template: () => projectTemplate(true) },
  { key: "upcomingProjects", label: "Upcoming projects", group: "Research", kind: "array", schema: "upcoming", path: ["upcomingProjects"], template: () => upcomingTemplate(true) },
  { key: "publications", label: "Published papers", group: "Publications", kind: "papers", schema: "paper", path: ["publications"], template: () => publicationTemplate() },
  { key: "submittedPublications", label: "Under review", group: "Publications", kind: "papers", schema: "paper", path: ["submittedPublications"], template: () => publicationTemplate() },
  { key: "certificates", label: "Certificates & awards", group: "Publications", kind: "array", schema: "certificate", path: ["certificates"], template: () => certificateTemplate() },
  { key: "about", label: "About & domains", group: "Site info", kind: "single", schema: "about", path: ["about"] },
  { key: "contact", label: "Contact details", group: "Site info", kind: "single", schema: "contact", path: ["contact"] },
  { key: "security", label: "Backup & security", group: "System", kind: "security" },
];

let siteData = null;
let originalSiteData = null;
let savedIdsBaseline = new Set();
let csrfToken = "";
let adminUsername = "";
let hasBackup = false;
let activeResource = resources[0];
let selectedIndex = 0;
let selectedYearIndex = 0;
let listFilterQuery = "";
let isDirty = false;
let noticeTimer;
let shortcutsBound = false;

const authRoot = document.getElementById("auth-root");
const dashboard = document.getElementById("dashboard");
const workspace = document.getElementById("workspace");
const saveState = document.getElementById("save-state");
const modalRoot = document.getElementById("modal-root");

function memberTemplate(isNew = false) {
  const rec = {
    id: "",
    name: "",
    image: "",
    role: "Assistant",
    institution: "",
    alumni: false,
    hideFromHome: false,
    badges: [],
    email: "",
    scholar: "",
    github: "",
    linkedin: "",
    website: "",
    bio: "",
    experience: [],
    recognitions: [],
  };
  if (isNew) Object.defineProperty(rec, "_isNew", { value: true, enumerable: false, writable: true });
  return rec;
}

function projectTemplate(isNew = false) {
  const rec = {
    id: "",
    name: "",
    shortDescription: "",
    banner: "",
    description: "",
    status: [],
    team: { principalInvestigator: [], externalAdvisors: [], teamLeads: [], teamMembers: [] },
  };
  if (isNew) Object.defineProperty(rec, "_isNew", { value: true, enumerable: false, writable: true });
  return rec;
}

function upcomingTemplate(isNew = false) {
  const rec = { id: "", name: "", shortDescription: "", banner: "", description: "" };
  if (isNew) Object.defineProperty(rec, "_isNew", { value: true, enumerable: false, writable: true });
  return rec;
}

function publicationTemplate() {
  return { type: "conference", memberIds: [], highlightForMember: {}, text: "", link: "" };
}

function certificateTemplate() {
  return { title: "", event: "", recipient: "", date: "", category: "other", image: "" };
}

function escHtml(val) {
  return String(val ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function stripTags(html) {
  const div = document.createElement("div");
  div.innerHTML = String(html || "");
  return (div.textContent || div.innerText || "").replace(/\s+/g, " ").trim();
}

function allTeamMembers(data = siteData) {
  if (!data?.team) return [];
  return [
    data.team.principalInvestigator,
    ...(data.team.externalAdvisors || []),
    ...(data.team.coDirectors || []),
    ...(data.team.researchers || []),
  ].filter(Boolean);
}

function rebuildBaselineIds() {
  savedIdsBaseline = new Set();
  if (!originalSiteData) return;
  allTeamMembers(originalSiteData).forEach((m) => m.id && savedIdsBaseline.add(m.id));
  (originalSiteData.projects || []).forEach((p) => p.id && savedIdsBaseline.add(p.id));
  (originalSiteData.upcomingProjects || []).forEach((p) => p.id && savedIdsBaseline.add(p.id));
}

async function requestJson(url, options) {
  const response = await fetch(url, options);
  let payload;
  try {
    payload = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response.");
  }
  if (!response.ok || !payload.ok) {
    throw new Error(payload.error || "The request could not be completed.");
  }
  return payload;
}

/* =========================================
   Modal Helper
========================================= */

function closeModal() {
  modalRoot.hidden = true;
  modalRoot.replaceChildren();
}

function openModal({ title, subtitle = "", bodyNode, actions = [] }) {
  modalRoot.replaceChildren();
  const card = document.createElement("div");
  card.className = "modal-card";

  const head = document.createElement("div");
  head.className = "modal-head";
  const h2 = document.createElement("h2");
  h2.textContent = title;
  head.append(h2);
  if (subtitle) {
    const p = document.createElement("p");
    p.textContent = subtitle;
    head.append(p);
  }

  const body = document.createElement("div");
  body.className = "modal-body";
  if (typeof bodyNode === "string") {
    body.innerHTML = bodyNode;
  } else if (bodyNode) {
    body.append(bodyNode);
  }

  const foot = document.createElement("div");
  foot.className = "modal-foot";
  actions.forEach((act) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `button ${act.variant || ""}`.trim();
    btn.textContent = act.label;
    btn.addEventListener("click", () => act.onClick(btn));
    foot.append(btn);
  });

  card.append(head, body, foot);
  modalRoot.append(card);
  modalRoot.hidden = false;
}

modalRoot.addEventListener("click", (event) => {
  if (event.target === modalRoot) closeModal();
});

/* =========================================
   Auth & Initialization
========================================= */

function renderAuth(setupRequired) {
  const formFields = setupRequired
    ? `<label class="field"><span class="field-label">One-time setup code</span><input name="setupToken" type="password" autocomplete="off" required></label>
       <label class="field"><span class="field-label">Admin username</span><input name="username" minlength="3" maxlength="48" autocomplete="username" required></label>
       <label class="field"><span class="field-label">Password (12+ characters)</span><input name="password" type="password" minlength="12" autocomplete="new-password" required></label>`
    : `<label class="field"><span class="field-label">Username</span><input name="username" autocomplete="username" required></label>
       <label class="field"><span class="field-label">Password</span><input name="password" type="password" autocomplete="current-password" required></label>`;

  authRoot.innerHTML = `
    <main class="auth-screen">
      <section class="auth-card">
        <div class="auth-brand"><img src="../images/rg_logo.png" alt=""><span><strong>DHMAI-NetRG</strong><small>Private Content Studio</small></span></div>
        <h1>${setupRequired ? "Set up your admin account" : "Sign in"}</h1>
        <p>${setupRequired ? "Create the administrator account to manage website content." : "Enter your credentials to manage the research group website."}</p>
        <form id="auth-form" class="auth-form">${formFields}<div id="auth-error" class="auth-error" role="alert"></div><button class="button button-primary" type="submit">${setupRequired ? "Create admin account" : "Sign in"}</button></form>
        ${setupRequired ? `<p class="auth-note">Protected by a one-time token in <code>$HOME/site-private/setup-token.txt</code>. See README for setup instructions.</p>` : ""}
      </section>
    </main>`;

  document.getElementById("auth-form").addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const payload = Object.fromEntries(form.entries());
    const error = document.getElementById("auth-error");
    const button = event.currentTarget.querySelector("button");
    button.disabled = true;
    error.textContent = "";
    try {
      const result = await requestJson(`${adminApi}?action=${setupRequired ? "setup" : "login"}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      csrfToken = result.csrfToken;
      adminUsername = result.username || payload.username || "";
      hasBackup = Boolean(result.hasBackup);
      await openDashboard();
    } catch (requestError) {
      error.textContent = requestError.message;
      button.disabled = false;
    }
  });
}

async function initialize() {
  try {
    const status = await requestJson(`${adminApi}?action=status`, { cache: "no-store" });
    if (status.authenticated) {
      csrfToken = status.csrfToken;
      adminUsername = status.username || "";
      hasBackup = Boolean(status.hasBackup);
      await openDashboard();
      return;
    }
    renderAuth(status.setupRequired);
  } catch (error) {
    renderAuth(false);
    document.getElementById("auth-error").textContent = error.message;
  }
}

async function openDashboard() {
  const response = await requestJson(contentApi, { cache: "no-store" });
  siteData = response.data;
  originalSiteData = structuredClone(siteData);
  rebuildBaselineIds();

  authRoot.replaceChildren();
  dashboard.hidden = false;

  const userLabel = document.getElementById("admin-user-label");
  if (userLabel && adminUsername) {
    userLabel.textContent = `Signed in as ${adminUsername}`;
  }

  buildNavigation();
  document.getElementById("save").onclick = openPublishReviewModal;
  document.getElementById("discard-changes").onclick = confirmDiscardChanges;
  document.getElementById("export-json").onclick = exportSiteJson;
  document.getElementById("import-json").onclick = () =>
    document.getElementById("import-json-input").click();
  document.getElementById("import-json-input").onchange = handleImportJson;
  document.getElementById("logout").onclick = logout;

  if (!shortcutsBound) {
    shortcutsBound = true;
    window.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && !modalRoot.hidden) {
        closeModal();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (isDirty) openPublishReviewModal();
      }
    });
  }

  renderResource();
  updateSaveState();
}

/* =========================================
   Navigation & Resource State
========================================= */

function pathValue(path, root = siteData) {
  return path.reduce((val, key) => (val == null ? undefined : val[key]), root);
}

function resourceCount(resource) {
  if (!siteData) return null;
  if (resource.kind === "array") {
    const arr = pathValue(resource.path);
    return Array.isArray(arr) ? arr.length : 0;
  }
  if (resource.kind === "papers") {
    const years = pathValue([...resource.path, "years"]) || [];
    return years.reduce((sum, yr) => sum + (yr.items?.length || 0), 0);
  }
  return null;
}

function buildNavigation() {
  const navigation = document.getElementById("navigation");
  navigation.replaceChildren();
  let previousGroup = "";
  resources.forEach((resource) => {
    if (resource.group !== previousGroup) {
      const group = document.createElement("span");
      group.className = "nav-label";
      group.textContent = resource.group;
      navigation.append(group);
      previousGroup = resource.group;
    }
    const button = document.createElement("button");
    button.className = "nav-button";
    button.type = "button";
    button.dataset.resource = resource.key;

    const labelSpan = document.createElement("span");
    labelSpan.textContent = resource.label;
    button.append(labelSpan);

    const count = resourceCount(resource);
    if (count !== null) {
      const badge = document.createElement("small");
      badge.className = "nav-badge";
      badge.dataset.countFor = resource.key;
      badge.textContent = String(count);
      button.append(badge);
    }

    button.addEventListener("click", () => {
      activeResource = resource;
      selectedIndex = 0;
      selectedYearIndex = 0;
      listFilterQuery = "";
      renderResource();
    });
    navigation.append(button);
  });
}

function refreshNavigationCounts() {
  resources.forEach((resource) => {
    const badge = document.querySelector(`.nav-badge[data-count-for="${resource.key}"]`);
    if (badge) {
      const count = resourceCount(resource);
      badge.textContent = count !== null ? String(count) : "";
    }
  });
}

function activeCollection() {
  if (activeResource.kind === "papers") {
    const years = pathValue([...activeResource.path, "years"]) || [];
    if (!years.length) return [];
    selectedYearIndex = Math.min(selectedYearIndex, years.length - 1);
    return years[selectedYearIndex].items;
  }
  if (activeResource.kind === "array") return pathValue(activeResource.path);
  return [pathValue(activeResource.path)];
}

function activeRecord() {
  if (activeResource.kind === "papers") {
    const years = pathValue([...activeResource.path, "years"]);
    return years[selectedYearIndex] && years[selectedYearIndex].items[selectedIndex];
  }
  if (activeResource.kind === "array") return activeCollection()[selectedIndex];
  return pathValue(activeResource.path);
}

function recordTitle(record, index) {
  if (!record) return "";
  if (activeResource.kind === "papers") {
    const plain = stripTags(record.text || "");
    return plain.length > 68 ? `${plain.slice(0, 68)}…` : plain || "Untitled paper";
  }
  return record.name || record.title || record.id || `New ${activeResource.label.replace(/s$/, "").toLowerCase()} ${index + 1}`;
}

/* =========================================
   Dependency & Impact Calculators
========================================= */

function getMemberDependencies(memberId) {
  if (!memberId) return { projects: [], pubPapers: 0, subPapers: 0 };
  const projects = (siteData.projects || []).filter((proj) =>
    Object.values(proj.team || {}).some((ids) => Array.isArray(ids) && ids.includes(memberId)),
  );
  let pubPapers = 0;
  (siteData.publications?.years || []).forEach((yr) => {
    (yr.items || []).forEach((p) => {
      if ((p.memberIds || []).includes(memberId)) pubPapers += 1;
    });
  });
  let subPapers = 0;
  (siteData.submittedPublications?.years || []).forEach((yr) => {
    (yr.items || []).forEach((p) => {
      if ((p.memberIds || []).includes(memberId)) subPapers += 1;
    });
  });
  return { projects, pubPapers, subPapers };
}

function countProjectMembers(project) {
  const unique = new Set(Object.values(project.team || {}).flat().filter(Boolean));
  return unique.size;
}

function suggestInitialsId(name) {
  const parts = String(name || "")
    .replace(/[^A-Za-z\s]/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (!parts.length) return "";
  const base = parts.map((w) => w[0].toUpperCase()).join("");
  const existing = new Set([
    ...allTeamMembers().map((m) => m.id),
    ...(siteData.projects || []).map((p) => p.id),
    ...(siteData.upcomingProjects || []).map((p) => p.id),
  ]);
  if (!existing.has(base)) return base;
  let n = 2;
  while (existing.has(`${base}${n}`)) n += 1;
  return `${base}${n}`;
}

function cascadeRenameMemberId(oldId, newId) {
  (siteData.projects || []).forEach((proj) => {
    ["principalInvestigator", "externalAdvisors", "teamLeads", "teamMembers"].forEach((role) => {
      const list = proj.team?.[role];
      if (Array.isArray(list)) {
        for (let i = 0; i < list.length; i += 1) {
          if (list[i] === oldId) list[i] = newId;
        }
      }
    });
  });

  [siteData.publications, siteData.submittedPublications].forEach((col) => {
    (col?.years || []).forEach((yr) => {
      (yr.items || []).forEach((paper) => {
        if (Array.isArray(paper.memberIds)) {
          for (let i = 0; i < paper.memberIds.length; i += 1) {
            if (paper.memberIds[i] === oldId) paper.memberIds[i] = newId;
          }
        }
        if (paper.highlightForMember && Object.prototype.hasOwnProperty.call(paper.highlightForMember, oldId)) {
          paper.highlightForMember[newId] = paper.highlightForMember[oldId];
          delete paper.highlightForMember[oldId];
        }
      });
    });
  });
}

function unlinkMemberEverywhere(memberId) {
  (siteData.projects || []).forEach((proj) => {
    ["principalInvestigator", "externalAdvisors", "teamLeads", "teamMembers"].forEach((role) => {
      if (Array.isArray(proj.team?.[role])) {
        proj.team[role] = proj.team[role].filter((id) => id !== memberId);
      }
    });
  });

  [siteData.publications, siteData.submittedPublications].forEach((col) => {
    (col?.years || []).forEach((yr) => {
      (yr.items || []).forEach((paper) => {
        if (Array.isArray(paper.memberIds)) {
          paper.memberIds = paper.memberIds.filter((id) => id !== memberId);
        }
        if (paper.highlightForMember) {
          delete paper.highlightForMember[memberId];
        }
      });
    });
  });
}

/* =========================================
   Main Workspace Renderer
========================================= */

function renderResource() {
  refreshNavigationCounts();
  document.getElementById("page-eyebrow").textContent = activeResource.group.toUpperCase();
  document.getElementById("page-title").textContent = activeResource.label;
  document.querySelectorAll(".nav-button[data-resource]").forEach((button) => {
    button.classList.toggle("active", button.dataset.resource === activeResource.key);
  });

  if (activeResource.key === "overview") {
    renderOverview();
    return;
  }

  if (activeResource.key === "security") {
    renderSecurityView();
    return;
  }

  workspace.replaceChildren();

  if (activeResource.kind === "single") {
    const record = activeRecord();
    if (!record) {
      workspace.append(emptyState("No data found for this section."));
      return;
    }
    workspace.append(buildSchemaEditor(record, false));
    return;
  }

  const collection = activeCollection();
  if (collection.length && selectedIndex >= collection.length) selectedIndex = collection.length - 1;
  if (!collection.length) selectedIndex = -1;

  const sectionBar = document.createElement("div");
  sectionBar.className = "section-bar";
  const desc = document.createElement("p");
  desc.textContent = descriptionFor(activeResource);
  sectionBar.append(desc, createCollectionToolbar());
  workspace.append(sectionBar);

  const layout = document.createElement("div");
  layout.className = "management";

  const list = document.createElement("section");
  list.className = "record-list";

  if (activeResource.kind === "papers") {
    list.append(createYearToolbar());
  }

  if (collection.length > 2) {
    list.append(createListSearchBox());
  }

  const rowsWrap = document.createElement("div");
  rowsWrap.className = "record-rows-scroll";
  let visibleCount = 0;

  collection.forEach((record, index) => {
    const titleStr = recordTitle(record, index);
    const metaStr = formatRowSubtitle(record, index);

    if (listFilterQuery) {
      const hay = `${titleStr} ${metaStr}`.toLowerCase();
      if (!hay.includes(listFilterQuery)) return;
    }
    visibleCount += 1;

    const row = document.createElement("button");
    row.type = "button";
    row.className = `record-row${index === selectedIndex ? " selected" : ""}`;
    row.addEventListener("click", () => {
      selectedIndex = index;
      renderResource();
    });

    if (activeResource.schema === "member") {
      const avatar = document.createElement("img");
      avatar.className = "record-row-avatar";
      if (record.image) {
        avatar.src = /^https?:\/\//i.test(record.image)
          ? record.image
          : `../${record.image.replace(/^\/+/, "")}`;
      }
      avatar.alt = "";
      avatar.addEventListener("error", () => {
        avatar.style.visibility = "hidden";
      });
      row.append(avatar);
    }

    const textCol = document.createElement("div");
    textCol.className = "record-row-text";
    const strong = document.createElement("strong");
    strong.textContent = titleStr;
    const small = document.createElement("small");
    small.textContent = metaStr;
    textCol.append(strong, small);
    row.append(textCol);
    rowsWrap.append(row);
  });

  if (!collection.length) {
    rowsWrap.append(emptyState("No items yet", "Click the + Add button above to create one."));
  } else if (visibleCount === 0) {
    rowsWrap.append(emptyState("No matches", "Clear the search filter above."));
  }

  list.append(rowsWrap);
  layout.append(list);

  const current = activeRecord();
  if (current) {
    layout.append(buildSchemaEditor(current, true));
  } else {
    layout.append(emptyState("Select an item", "Choose a record from the list on the left to edit it."));
  }

  workspace.append(layout);
}

function formatRowSubtitle(record, index) {
  if (activeResource.schema === "member") {
    const parts = [record.id ? `#${record.id}` : "No ID", record.role || "Member"];
    if (record.alumni) parts.push("Alumni");
    else if (record.hideFromHome) parts.push("Hidden on Home");
    return parts.join(" · ");
  }
  if (activeResource.schema === "project") {
    return `#${record.id || "new"} · ${countProjectMembers(record)} team members`;
  }
  if (activeResource.schema === "upcoming") {
    return `#${record.id || "new"} · Upcoming`;
  }
  if (activeResource.schema === "paper") {
    const kind = record.type === "journal" ? "Journal" : "Conference";
    const authCount = record.memberIds?.length || 0;
    return `${kind} · ${authCount} group author${authCount === 1 ? "" : "s"}`;
  }
  if (activeResource.schema === "certificate") {
    return `${record.recipient || "No recipient"} · ${record.date || ""}`;
  }
  return `Item ${index + 1}`;
}

function descriptionFor(resource) {
  const map = {
    coDirectors: "Manage Co-Director profiles, leadership badges, and biographies.",
    externalAdvisors: "Manage External Advisor profiles and institutional affiliations.",
    researchers: "Manage student researchers and alumni. Reorder items to change how they appear on the website.",
    projects: "Manage active research projects, banners, status tags, and assigned project teams.",
    upcomingProjects: "Manage upcoming research initiatives shown on the Projects page.",
    publications: "Manage peer-reviewed journal articles and conference papers grouped by year.",
    submittedPublications: "Manage manuscripts currently under peer review.",
    certificates: "Manage best paper awards, presentations, and appreciation certificates.",
  };
  return map[resource.key] || "";
}

function createCollectionToolbar() {
  const bar = document.createElement("div");
  bar.className = "top-actions";
  if (activeResource.kind === "papers") {
    const addYear = document.createElement("button");
    addYear.type = "button";
    addYear.className = "button";
    addYear.textContent = "+ Add year";
    addYear.addEventListener("click", addYearRecord);
    bar.append(addYear);
  }
  const add = document.createElement("button");
  add.type = "button";
  add.className = "button button-primary";
  const singular = {
    coDirectors: "co-director",
    externalAdvisors: "advisor",
    researchers: "researcher",
    projects: "project",
    upcomingProjects: "upcoming project",
    publications: "paper",
    submittedPublications: "submission",
    certificates: "certificate",
  }[activeResource.key] || "item";
  add.textContent = `+ Add ${singular}`;
  add.addEventListener("click", addRecord);
  bar.append(add);
  return bar;
}

function createYearToolbar() {
  const wrap = document.createElement("div");
  wrap.className = "year-tabs-bar";
  const years = pathValue([...activeResource.path, "years"]) || [];

  const row = document.createElement("div");
  row.className = "year-tabs-row";

  const select = document.createElement("select");
  select.setAttribute("aria-label", "Select publication year");
  years.forEach((yr, idx) => {
    const opt = document.createElement("option");
    opt.value = String(idx);
    opt.textContent = `${yr.year} (${yr.items?.length || 0} paper${(yr.items?.length || 0) === 1 ? "" : "s"})`;
    opt.selected = idx === selectedYearIndex;
    select.append(opt);
  });
  select.addEventListener("change", () => {
    selectedYearIndex = Number(select.value);
    selectedIndex = 0;
    renderResource();
  });
  row.append(select);

  if (years.length) {
    const delYearBtn = document.createElement("button");
    delYearBtn.type = "button";
    delYearBtn.className = "button button-compact button-danger";
    delYearBtn.textContent = "Delete year…";
    delYearBtn.addEventListener("click", () => confirmDeleteYear(years));
    row.append(delYearBtn);
  }

  wrap.append(row);
  return wrap;
}

function createListSearchBox() {
  const wrap = document.createElement("div");
  wrap.className = "list-search-bar";
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Search this list…";
  input.value = listFilterQuery;
  input.addEventListener("input", () => {
    const pos = input.selectionStart;
    listFilterQuery = input.value.trim().toLowerCase();
    renderResource();
    const next = workspace.querySelector(".list-search-bar input");
    if (next) {
      next.focus();
      if (typeof pos === "number") next.setSelectionRange(pos, pos);
    }
  });
  wrap.append(input);
  return wrap;
}

/* =========================================
   Shared Form Building Helpers
========================================= */

function createFormCard(title, subtitle = "") {
  const card = document.createElement("section");
  card.className = "form-card";
  const head = document.createElement("div");
  head.className = "form-card-head";
  const h3 = document.createElement("h3");
  h3.textContent = title;
  head.append(h3);
  if (subtitle) {
    const p = document.createElement("p");
    p.textContent = subtitle;
    head.append(p);
  }
  card.append(head);
  return card;
}

function createTextField({ label, value, placeholder = "", required = false, help = "", span2 = false, onInput }) {
  const wrap = document.createElement("label");
  wrap.className = `field${span2 ? " form-span-2" : ""}`;
  const lblRow = document.createElement("div");
  lblRow.className = "field-label-row";
  const span = document.createElement("span");
  span.className = "field-label";
  span.innerHTML = `${escHtml(label)}${required ? '<span class="field-required">*</span>' : ""}`;
  lblRow.append(span);
  wrap.append(lblRow);

  const input = document.createElement("input");
  input.type = "text";
  input.value = value ?? "";
  input.placeholder = placeholder;
  input.addEventListener("input", () => {
    onInput(input.value);
    markDirty();
  });
  wrap.append(input);

  if (help) {
    const small = document.createElement("span");
    small.className = "field-help";
    small.textContent = help;
    wrap.append(small);
  }
  return { wrap, input };
}

function createRichTextarea({ label, value, placeholder = "", help = "", showLivePreview = false, onInput }) {
  const wrap = document.createElement("div");
  wrap.className = "field form-span-2";

  const topRow = document.createElement("div");
  topRow.className = "field-label-row";
  const lbl = document.createElement("span");
  lbl.className = "field-label";
  lbl.textContent = label;

  const fmtBar = document.createElement("div");
  fmtBar.className = "format-mini-bar";

  const textarea = document.createElement("textarea");
  textarea.value = value ?? "";
  textarea.placeholder = placeholder;

  const preview = document.createElement("div");
  preview.className = "citation-live-preview";
  const refreshPreview = () => {
    if (!showLivePreview) return;
    preview.innerHTML = textarea.value.trim()
      ? `<strong style="display:block;font-size:11px;color:#64748b;margin-bottom:3px;">LIVE PREVIEW</strong>${textarea.value}`
      : `<span style="color:#94a3b8;">Preview will appear as you type…</span>`;
  };
  refreshPreview();

  const wrapSelection = (before, after, fallback) => {
    const start = textarea.selectionStart ?? textarea.value.length;
    const end = textarea.selectionEnd ?? textarea.value.length;
    const selected = textarea.value.slice(start, end) || fallback;
    textarea.setRangeText(`${before}${selected}${after}`, start, end, "end");
    onInput(textarea.value);
    refreshPreview();
    markDirty();
    textarea.focus();
  };

  const boldBtn = document.createElement("button");
  boldBtn.type = "button";
  boldBtn.className = "format-btn";
  boldBtn.textContent = "Bold";
  boldBtn.title = "Wrap selected text in <strong>…</strong>";
  boldBtn.addEventListener("click", () => wrapSelection("<strong>", "</strong>", "bold text"));

  const linkBtn = document.createElement("button");
  linkBtn.type = "button";
  linkBtn.className = "format-btn";
  linkBtn.textContent = "+ Link / DOI";
  linkBtn.title = "Insert a clickable HTML link";
  linkBtn.addEventListener("click", () => {
    const url = window.prompt("Enter full URL (e.g. https://doi.org/10.1109/...):", "https://doi.org/");
    if (!url || !url.trim()) return;
    const cleanUrl = url.trim();
    const defaultLabel = cleanUrl.replace(/^https?:\/\/(dx\.)?doi\.org\//i, "");
    wrapSelection(`<a href="${cleanUrl}">`, `</a>`, defaultLabel);
  });

  fmtBar.append(boldBtn, linkBtn);
  topRow.append(lbl, fmtBar);
  wrap.append(topRow, textarea);

  textarea.addEventListener("input", () => {
    onInput(textarea.value);
    refreshPreview();
    markDirty();
  });

  if (help) {
    const small = document.createElement("span");
    small.className = "field-help";
    small.textContent = help;
    wrap.append(small);
  }
  if (showLivePreview) {
    wrap.append(preview);
  }
  return wrap;
}

function createImageUploader({ label, value, isBanner = false, help = "", onChange }) {
  const wrap = document.createElement("div");
  wrap.className = "field form-span-2";

  const lbl = document.createElement("span");
  lbl.className = "field-label";
  lbl.textContent = label;
  wrap.append(lbl);

  const row = document.createElement("div");
  row.className = "image-field-row";

  const previewBox = document.createElement("div");
  previewBox.className = `image-preview-box${isBanner ? " banner-preview" : ""}`;
  const img = document.createElement("img");
  img.alt = "";
  const syncPreview = (pathVal) => {
    const clean = String(pathVal || "").trim();
    if (!clean) {
      img.hidden = true;
      previewBox.classList.add("empty");
      return;
    }
    img.src = /^https?:\/\//i.test(clean) ? clean : `../${clean.replace(/^\/+/, "")}`;
    img.hidden = false;
    previewBox.classList.remove("empty");
  };
  img.addEventListener("error", () => {
    img.hidden = true;
    previewBox.classList.add("empty");
  });
  previewBox.append(img);
  syncPreview(value);

  const controls = document.createElement("div");
  controls.className = "image-field-controls";

  const input = document.createElement("input");
  input.type = "text";
  input.value = value ?? "";
  input.placeholder = isBanner ? "images/banner1.webp" : "images/member-photo.webp";
  input.addEventListener("input", () => {
    onChange(input.value);
    syncPreview(input.value);
    markDirty();
  });

  const actions = document.createElement("div");
  actions.className = "image-upload-actions";

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".webp,.png,.jpg,.jpeg,.gif,image/webp,image/png,image/jpeg,image/gif";
  fileInput.hidden = true;

  const upBtn = document.createElement("button");
  upBtn.type = "button";
  upBtn.className = "button button-compact";
  upBtn.textContent = "Upload image…";
  upBtn.addEventListener("click", () => fileInput.click());

  const hint = document.createElement("span");
  hint.className = "field-help";
  hint.textContent = help || "WebP, PNG, JPG, or GIF (max 2 MiB)";

  fileInput.addEventListener("change", async () => {
    const file = fileInput.files && fileInput.files[0];
    if (!file) return;
    if (file.size > 2 * 1024 * 1024) {
      showNotice("Image exceeds 2 MiB limit. Compress or resize it first.", true);
      fileInput.value = "";
      return;
    }
    upBtn.disabled = true;
    upBtn.textContent = "Uploading…";
    try {
      const formData = new FormData();
      formData.append("image", file);
      const res = await requestJson(`${adminApi}?action=upload`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken },
        body: formData,
      });
      input.value = res.path;
      onChange(res.path);
      syncPreview(res.path);
      markDirty();
      renderResource();
      showNotice(`Uploaded to ${res.path}. Remember to Review & publish.`);
    } catch (err) {
      showNotice(err.message, true);
    } finally {
      upBtn.disabled = false;
      upBtn.textContent = "Upload image…";
      fileInput.value = "";
    }
  });

  actions.append(upBtn, fileInput, hint);
  controls.append(input, actions);
  row.append(previewBox, controls);
  wrap.append(row);
  return wrap;
}

function createBadgesEditor({ title, subtitle, list, addButtonLabel }) {
  const card = createFormCard(title, subtitle);
  const rows = document.createElement("div");
  rows.className = "badge-rows";

  list.forEach((badge, idx) => {
    const row = document.createElement("div");
    row.className = "badge-editor-row";

    const textInput = document.createElement("input");
    textInput.type = "text";
    textInput.placeholder = "Badge label (e.g. OppNDA Lead, Under Review)";
    textInput.value = badge.text ?? "";
    textInput.style.height = "35px";
    textInput.style.padding = "0 10px";
    textInput.style.border = "1px solid var(--line-strong)";
    textInput.style.borderRadius = "7px";

    const colorInput = document.createElement("input");
    colorInput.type = "color";
    colorInput.className = "color-swatch";
    colorInput.value = /^#[0-9a-fA-F]{6}$/.test(badge.color || "") ? badge.color : "#2c50b1";

    const preview = document.createElement("span");
    preview.className = "badge-live-preview";
    const updatePill = () => {
      const col = colorInput.value;
      preview.textContent = badge.text || "Preview";
      preview.style.background = `${col}18`;
      preview.style.color = col;
      preview.style.border = `1px solid ${col}40`;
    };
    updatePill();

    textInput.addEventListener("input", () => {
      badge.text = textInput.value;
      updatePill();
      markDirty();
    });
    colorInput.addEventListener("input", () => {
      badge.color = colorInput.value;
      updatePill();
      markDirty();
    });

    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "button button-compact button-danger";
    delBtn.textContent = "Remove";
    delBtn.addEventListener("click", () => {
      list.splice(idx, 1);
      markDirty();
      renderResource();
    });

    row.append(textInput, colorInput, preview, delBtn);
    rows.append(row);
  });

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "button button-compact";
  addBtn.style.marginTop = list.length ? "10px" : "0";
  addBtn.textContent = addButtonLabel;
  addBtn.addEventListener("click", () => {
    list.push({ text: "", color: "#2c50b1" });
    markDirty();
    renderResource();
  });

  card.append(rows, addBtn);
  return card;
}

function createStringListCard({ title, subtitle, list, placeholder, addLabel }) {
  const card = createFormCard(title, subtitle);
  const rows = document.createElement("div");
  rows.className = "string-list-rows";

  list.forEach((entry, idx) => {
    const row = document.createElement("div");
    row.className = "string-list-row";

    const input = document.createElement("input");
    input.type = "text";
    input.value = entry ?? "";
    input.placeholder = placeholder;
    input.style.height = "38px";
    input.style.padding = "0 11px";
    input.style.border = "1px solid var(--line-strong)";
    input.style.borderRadius = "8px";
    input.addEventListener("input", () => {
      list[idx] = input.value;
      markDirty();
    });

    const acts = document.createElement("div");
    acts.className = "string-list-actions";

    const up = document.createElement("button");
    up.type = "button";
    up.className = "button button-compact";
    up.textContent = "↑";
    up.disabled = idx === 0;
    up.addEventListener("click", () => {
      [list[idx - 1], list[idx]] = [list[idx], list[idx - 1]];
      markDirty();
      renderResource();
    });

    const down = document.createElement("button");
    down.type = "button";
    down.className = "button button-compact";
    down.textContent = "↓";
    down.disabled = idx === list.length - 1;
    down.addEventListener("click", () => {
      [list[idx + 1], list[idx]] = [list[idx], list[idx + 1]];
      markDirty();
      renderResource();
    });

    const del = document.createElement("button");
    del.type = "button";
    del.className = "button button-compact button-danger";
    del.textContent = "×";
    del.title = "Remove line";
    del.addEventListener("click", () => {
      list.splice(idx, 1);
      markDirty();
      renderResource();
    });

    acts.append(up, down, del);
    row.append(input, acts);
    rows.append(row);
  });

  const addBtn = document.createElement("button");
  addBtn.type = "button";
  addBtn.className = "button button-compact";
  addBtn.style.marginTop = list.length ? "10px" : "0";
  addBtn.textContent = addLabel;
  addBtn.addEventListener("click", () => {
    list.push("");
    markDirty();
    renderResource();
  });

  card.append(rows, addBtn);
  return card;
}

function createOrderToolbar() {
  const collection = activeCollection();
  const wrap = document.createElement("div");
  wrap.className = "item-order-actions";

  const upBtn = document.createElement("button");
  upBtn.type = "button";
  upBtn.className = "button button-compact";
  upBtn.textContent = "↑ Move up";
  upBtn.disabled = selectedIndex <= 0;
  upBtn.addEventListener("click", () => moveRecord(-1));

  const downBtn = document.createElement("button");
  downBtn.type = "button";
  downBtn.className = "button button-compact";
  downBtn.textContent = "↓ Move down";
  downBtn.disabled = selectedIndex >= collection.length - 1;
  downBtn.addEventListener("click", () => moveRecord(1));

  wrap.append(upBtn, downBtn);
  return wrap;
}

/* =========================================
   Purpose-Built Schema Editors
========================================= */

function buildSchemaEditor(record, isCollectionItem) {
  switch (activeResource.schema) {
    case "member":
      return renderMemberEditor(record, isCollectionItem);
    case "project":
      return renderProjectEditor(record, isCollectionItem);
    case "upcoming":
      return renderUpcomingEditor(record, isCollectionItem);
    case "paper":
      return renderPaperEditor(record, isCollectionItem);
    case "certificate":
      return renderCertificateEditor(record, isCollectionItem);
    case "about":
      return renderAboutEditor(record);
    case "contact":
      return renderContactEditor(record);
    default:
      return emptyState("Unsupported section.");
  }
}

/* 1. Member Editor */

function renderMemberEditor(member, isCollectionItem) {
  if (!Array.isArray(member.badges)) member.badges = [];
  if (!Array.isArray(member.experience)) member.experience = [];
  if (!Array.isArray(member.recognitions)) member.recognitions = [];

  const stack = document.createElement("div");
  stack.className = "editor-stack";

  const deps = getMemberDependencies(member.id);
  const isLockedId = !member._isNew && Boolean(member.id) && savedIdsBaseline.has(member.id);

  // Top Summary & Impact Card
  const summary = document.createElement("div");
  summary.className = "editor-summary-card";

  const personInfo = document.createElement("div");
  personInfo.className = "editor-summary-person";
  const avatar = document.createElement("img");
  if (member.image) {
    avatar.src = /^https?:\/\//i.test(member.image)
      ? member.image
      : `../${member.image.replace(/^\/+/, "")}`;
  }
  avatar.alt = "";
  avatar.addEventListener("error", () => {
    avatar.style.visibility = "hidden";
  });

  const placementLabel = member.alumni
    ? "Listed on Alumni page"
    : member.hideFromHome
      ? "Hidden from Home page"
      : "Shown on Home page";
  const placementClass = member.alumni || member.hideFromHome ? "impact-chip-amber" : "impact-chip-blue";

  const summaryText = document.createElement("div");
  summaryText.innerHTML = `
    <h2>${escHtml(member.name || "New Team Member")}</h2>
    <div class="editor-summary-meta">
      <span class="impact-chip ${placementClass}">${escHtml(placementLabel)}</span>
      ${member.id ? `<span class="impact-chip">URL: #${escHtml(member.id)}</span>` : ""}
      <span class="impact-chip">${deps.projects.length} project${deps.projects.length === 1 ? "" : "s"}</span>
      <span class="impact-chip">${deps.pubPapers + deps.subPapers} paper${deps.pubPapers + deps.subPapers === 1 ? "" : "s"}</span>
    </div>
  `;
  personInfo.append(avatar, summaryText);
  summary.append(personInfo);
  if (isCollectionItem) summary.append(createOrderToolbar());
  stack.append(summary);

  // Card 1: Identity & Photo
  const identityCard = createFormCard(
    "Profile Identity & Photo",
    "Basic details displayed on member face cards and their personal profile page.",
  );
  const idGrid = document.createElement("div");
  idGrid.className = "form-grid-2";

  // ID Field (locked if existing saved member, editable + auto-suggested if new)
  const idFieldWrap = document.createElement("div");
  idFieldWrap.className = "field";
  idFieldWrap.innerHTML = `<div class="field-label-row"><span class="field-label">Member ID (URL Slug)<span class="field-required">*</span></span></div>`;
  const idRow = document.createElement("div");
  idRow.className = "locked-id-row";
  const idInput = document.createElement("input");
  idInput.type = "text";
  idInput.value = member.id ?? "";
  idInput.placeholder = "e.g. SMNS";
  if (isLockedId) {
    idInput.readOnly = true;
    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "button button-compact";
    renameBtn.textContent = "Change ID…";
    renameBtn.addEventListener("click", () => openRenameMemberIdModal(member, deps));
    idRow.append(idInput, renameBtn);
  } else {
    idInput.addEventListener("input", () => {
      member.id = idInput.value.trim();
      markDirty();
    });
    idRow.append(idInput);
  }
  const idHelp = document.createElement("span");
  idHelp.className = "field-help";
  idHelp.textContent = isLockedId
    ? "Locked to protect project & publication links. Use 'Change ID…' to safely update all references."
    : "Short unique code (initials like SMNS or MRM) used for #URL and paper/project links.";
  idFieldWrap.append(idRow, idHelp);

  const nameField = createTextField({
    label: "Full Name",
    value: member.name,
    placeholder: "e.g. Dr. Hasan Mahmood Aminul Islam",
    required: true,
    onInput: (val) => {
      member.name = val;
      if (!isLockedId && !idInput.dataset.manualEdit && member._isNew) {
        const suggested = suggestInitialsId(val);
        member.id = suggested;
        idInput.value = suggested;
      }
    },
  });
  idInput.addEventListener("keydown", () => {
    idInput.dataset.manualEdit = "1";
  });

  const roleField = createTextField({
    label: "Role / Position",
    value: member.role,
    placeholder: "e.g. Assistant, Associate, Assistant Professor",
    onInput: (val) => { member.role = val; },
  });

  const instField = createTextField({
    label: "Institution (optional)",
    value: member.institution,
    placeholder: "e.g. East West University, Dhaka, Bangladesh",
    onInput: (val) => { member.institution = val; },
  });

  const photoField = createImageUploader({
    label: "Profile Portrait",
    value: member.image,
    help: "Square portrait works best (WebP/PNG/JPG up to 2 MiB).",
    onChange: (val) => { member.image = val; },
  });

  idGrid.append(nameField.wrap, idFieldWrap, roleField.wrap, instField.wrap, photoField);
  identityCard.append(idGrid);
  stack.append(identityCard);

  // Card 2: Placement & Visibility (for Co-Directors and Researchers)
  if (activeResource.key === "researchers" || activeResource.key === "coDirectors") {
    const visCard = createFormCard(
      "Website Placement & Visibility",
      "Control where this member's face card appears without losing their project or paper history.",
    );
    const toggleGrid = document.createElement("div");
    toggleGrid.className = "toggle-cards-grid";

    const alumniToggle = document.createElement("label");
    alumniToggle.className = `toggle-card${member.alumni ? " active" : ""}`;
    alumniToggle.innerHTML = `
      <input type="checkbox" ${member.alumni ? "checked" : ""} />
      <div>
        <strong>Mark as Alumni</strong>
        <small>Moves this person from the Home page "Meet the Team" grid to the dedicated Alumni page. Keeps all paper and project links intact.</small>
      </div>
    `;
    alumniToggle.querySelector("input").addEventListener("change", (e) => {
      member.alumni = e.target.checked;
      markDirty();
      renderResource();
    });

    const hideToggle = document.createElement("label");
    hideToggle.className = `toggle-card${member.hideFromHome ? " active" : ""}`;
    hideToggle.innerHTML = `
      <input type="checkbox" ${member.hideFromHome ? "checked" : ""} />
      <div>
        <strong>Hide from Home Page</strong>
        <small>Hides their card on the Home page while keeping them visible on assigned Project pages and Publications.</small>
      </div>
    `;
    hideToggle.querySelector("input").addEventListener("change", (e) => {
      member.hideFromHome = e.target.checked;
      markDirty();
      renderResource();
    });

    toggleGrid.append(alumniToggle, hideToggle);
    visCard.append(toggleGrid);

    if (member.alumni || member.hideFromHome) {
      const impact = document.createElement("div");
      impact.className = "impact-callout impact-callout-amber";
      impact.style.marginTop = "12px";
      impact.innerHTML = member.alumni
        ? `<strong>Impact preview:</strong> ${escHtml(member.name || "This member")} will <u>not</u> appear under Home → Meet the Team. They will appear on the <strong>Alumni</strong> page, and their ${deps.projects.length} project(s) and ${deps.pubPapers + deps.subPapers} paper(s) remain linked.`
        : `<strong>Impact preview:</strong> ${escHtml(member.name || "This member")} is hidden from the Home page, but still appears on their ${deps.projects.length} assigned project page(s).`;
      visCard.append(impact);
    }

    stack.append(visCard);
  }

  // Card 3: Badges
  stack.append(
    createBadgesEditor({
      title: "Leadership & Role Badges",
      subtitle: "Optional colored tags shown beneath the member's name (e.g. Co-Director, OppNDA Lead).",
      list: member.badges,
      addButtonLabel: "+ Add badge",
    }),
  );

  // Card 4: Contact & Academic Links
  const linksCard = createFormCard(
    "Contact & Academic Profile Links",
    "Leave any link blank if not applicable—only filled links display icons on their card.",
  );
  const linksGrid = document.createElement("div");
  linksGrid.className = "form-grid-2";
  linksGrid.append(
    createTextField({
      label: "Email Address",
      value: member.email,
      placeholder: "name@ewubd.edu",
      onInput: (v) => { member.email = v; },
    }).wrap,
    createTextField({
      label: "Google Scholar URL",
      value: member.scholar,
      placeholder: "https://scholar.google.com/citations?user=...",
      onInput: (v) => { member.scholar = v; },
    }).wrap,
    createTextField({
      label: "GitHub URL",
      value: member.github,
      placeholder: "https://github.com/username",
      onInput: (v) => { member.github = v; },
    }).wrap,
    createTextField({
      label: "LinkedIn URL",
      value: member.linkedin,
      placeholder: "https://www.linkedin.com/in/username/",
      onInput: (v) => { member.linkedin = v; },
    }).wrap,
    createTextField({
      label: "Personal / Faculty Website URL",
      value: member.website,
      placeholder: "https://...",
      span2: true,
      onInput: (v) => { member.website = v; },
    }).wrap,
  );
  linksCard.append(linksGrid);
  stack.append(linksCard);

  // Card 5: Bio, Experience & Recognitions
  const bioCard = createFormCard(
    "Biography",
    "Shown at the top of the member's individual profile page.",
  );
  bioCard.append(
    createRichTextarea({
      label: "Biography Paragraph",
      value: member.bio,
      placeholder: "Write a short academic biography…",
      onInput: (v) => { member.bio = v; },
    }),
  );
  stack.append(bioCard);

  stack.append(
    createStringListCard({
      title: "Professional & Academic Experience",
      subtitle: "Tip: Wrap date ranges in <strong>(Jan 2025 – Present)</strong> to highlight them.",
      list: member.experience,
      placeholder: "e.g. Research Assistant at DHMAINetRG, Dhaka <strong>(Jan 2025 – Present)</strong>",
      addLabel: "+ Add experience entry",
    }),
  );

  stack.append(
    createStringListCard({
      title: "Recognitions & Awards",
      subtitle: "Scholarships, competition rankings, or best paper/demo honors.",
      list: member.recognitions,
      placeholder: "e.g. ACM ICN 2017 - <strong>Best Demo Award</strong>",
      addLabel: "+ Add recognition",
    }),
  );

  // Danger Zone
  if (isCollectionItem) {
    const danger = document.createElement("div");
    danger.className = "danger-card";
    danger.innerHTML = `
      <div>
        <strong>Remove ${escHtml(member.name || "this member")}</strong>
        <small>${
          deps.projects.length || deps.pubPapers || deps.subPapers
            ? `Referenced in ${deps.projects.length} project(s) and ${deps.pubPapers + deps.subPapers} paper(s). Consider marking as Alumni instead.`
            : "Not currently linked to any projects or publications."
        }</small>
      </div>
    `;
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "button button-danger";
    delBtn.textContent = "Delete member…";
    delBtn.addEventListener("click", () => confirmDeleteMember(member, deps));
    danger.append(delBtn);
    stack.append(danger);
  }

  return stack;
}

/* 2. Ongoing Project Editor */

function renderProjectEditor(project, isCollectionItem) {
  if (!Array.isArray(project.status)) project.status = [];
  if (!project.team || typeof project.team !== "object") {
    project.team = { principalInvestigator: [], externalAdvisors: [], teamLeads: [], teamMembers: [] };
  }
  ["principalInvestigator", "externalAdvisors", "teamLeads", "teamMembers"].forEach((r) => {
    if (!Array.isArray(project.team[r])) project.team[r] = [];
  });

  const stack = document.createElement("div");
  stack.className = "editor-stack";
  const isLockedId = !project._isNew && Boolean(project.id) && savedIdsBaseline.has(project.id);
  const memberCount = countProjectMembers(project);

  const summary = document.createElement("div");
  summary.className = "editor-summary-card";
  summary.innerHTML = `
    <div>
      <h2>${escHtml(project.name || "New Research Project")}</h2>
      <div class="editor-summary-meta">
        ${project.id ? `<span class="impact-chip impact-chip-blue">Page URL: #${escHtml(project.id)}</span>` : ""}
        <span class="impact-chip">${memberCount} assigned researcher${memberCount === 1 ? "" : "s"}</span>
      </div>
    </div>
  `;
  if (isCollectionItem) summary.append(createOrderToolbar());
  stack.append(summary);

  const infoCard = createFormCard(
    "Project Overview & Banner",
    "Displayed on the Research Projects directory and the dedicated project detail page.",
  );
  const grid = document.createElement("div");
  grid.className = "form-grid-2";

  const idWrap = document.createElement("div");
  idWrap.className = "field";
  idWrap.innerHTML = `<div class="field-label-row"><span class="field-label">Project ID (URL Slug)<span class="field-required">*</span></span></div>`;
  const idRow = document.createElement("div");
  idRow.className = "locked-id-row";
  const idInput = document.createElement("input");
  idInput.type = "text";
  idInput.value = project.id ?? "";
  idInput.placeholder = "e.g. OppNDA";
  if (isLockedId) {
    idInput.readOnly = true;
    const renameBtn = document.createElement("button");
    renameBtn.type = "button";
    renameBtn.className = "button button-compact";
    renameBtn.textContent = "Change ID…";
    renameBtn.addEventListener("click", () => openRenameProjectIdModal(project));
    idRow.append(idInput, renameBtn);
  } else {
    idInput.addEventListener("input", () => {
      project.id = idInput.value.trim();
      markDirty();
    });
    idRow.append(idInput);
  }
  const idHelp = document.createElement("span");
  idHelp.className = "field-help";
  idHelp.textContent = "Used for the project's direct link (#ProjectID). Letters, numbers, hyphens, underscores only.";
  idWrap.append(idRow, idHelp);

  const nameField = createTextField({
    label: "Project Name / Acronym",
    value: project.name,
    placeholder: "e.g. OppNDA",
    required: true,
    onInput: (val) => {
      project.name = val;
      if (!isLockedId && !idInput.dataset.manualEdit && project._isNew) {
        const slug = val.replace(/[^A-Za-z0-9_-]+/g, "-").replace(/^-|-$/g, "");
        project.id = slug;
        idInput.value = slug;
      }
    },
  });
  idInput.addEventListener("keydown", () => { idInput.dataset.manualEdit = "1"; });

  const shortField = createTextField({
    label: "One-Line Summary",
    value: project.shortDescription,
    placeholder: "Shown on the Research Projects list and member profiles",
    span2: true,
    onInput: (v) => { project.shortDescription = v; },
  });

  const bannerField = createImageUploader({
    label: "Project Banner Image",
    value: project.banner,
    isBanner: true,
    help: "Wide banner image shown at the top of the project page (max 2 MiB).",
    onChange: (v) => { project.banner = v; },
  });

  const descField = createRichTextarea({
    label: "Full Project Description",
    value: project.description,
    placeholder: "Describe the research problem, architecture, and goals…",
    onInput: (v) => { project.description = v; },
  });

  grid.append(nameField.wrap, idWrap, shortField.wrap, bannerField, descField);
  infoCard.append(grid);
  stack.append(infoCard);

  stack.append(
    createBadgesEditor({
      title: "Project Status Tags",
      subtitle: "Optional status badges (e.g. Published, Under Review, Ongoing).",
      list: project.status,
      addButtonLabel: "+ Add status tag",
    }),
  );

  // Team Assignment Card
  const teamCard = createFormCard(
    "Project Team Assignment",
    "Impact: Checking a member here automatically adds them to this project's page AND lists this project on their personal profile.",
  );
  const members = allTeamMembers();
  const roles = [
    ["principalInvestigator", "Principal Investigator(s)"],
    ["externalAdvisors", "External Advisor(s)"],
    ["teamLeads", "Team Lead(s)"],
    ["teamMembers", "Team Member(s)"],
  ];

  const roleBlocks = document.createElement("div");
  roleBlocks.className = "editor-stack";

  roles.forEach(([roleKey, roleTitle]) => {
    const block = document.createElement("div");
    const h4 = document.createElement("h4");
    h4.style.fontSize = "12.5px";
    h4.style.color = "var(--ink-soft)";
    h4.style.marginBottom = "8px";
    h4.textContent = roleTitle;
    block.append(h4);

    const picker = document.createElement("div");
    picker.className = "author-picker-grid";
    const assigned = project.team[roleKey];

    members.forEach((m) => {
      if (!m.id) return;
      const checked = assigned.includes(m.id);
      const item = document.createElement("div");
      item.className = `author-pick-card${checked ? " checked" : ""}`;
      const label = document.createElement("label");
      label.className = "author-pick-top";
      const cb = document.createElement("input");
      cb.type = "checkbox";
      cb.checked = checked;
      cb.addEventListener("change", () => {
        if (cb.checked && !assigned.includes(m.id)) assigned.push(m.id);
        if (!cb.checked) {
          const idx = assigned.indexOf(m.id);
          if (idx >= 0) assigned.splice(idx, 1);
        }
        item.classList.toggle("checked", cb.checked);
        markDirty();
      });
      const span = document.createElement("span");
      span.textContent = m.name || m.id;
      const code = document.createElement("small");
      code.textContent = m.id;
      label.append(cb, span, code);
      item.append(label);
      picker.append(item);
    });

    block.append(picker);
    roleBlocks.append(block);
  });

  teamCard.append(roleBlocks);
  stack.append(teamCard);

  if (isCollectionItem) {
    const danger = document.createElement("div");
    danger.className = "danger-card";
    danger.innerHTML = `
      <div>
        <strong>Delete project ${escHtml(project.name || "")}</strong>
        <small>Removes the #${escHtml(project.id || "project")} page and unlinks ${memberCount} assigned team member(s) from this project.</small>
      </div>
    `;
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "button button-danger";
    delBtn.textContent = "Delete project…";
    delBtn.addEventListener("click", () =>
      confirmSimpleDelete(
        `Delete project “${project.name || "Untitled"}”?`,
        `This removes the #${project.id || ""} project page and removes this project from ${memberCount} member profile(s) once published.`,
      ),
    );
    danger.append(delBtn);
    stack.append(danger);
  }

  return stack;
}

/* 3. Upcoming Project Editor */

function renderUpcomingEditor(project, isCollectionItem) {
  const stack = document.createElement("div");
  stack.className = "editor-stack";
  const isLockedId = !project._isNew && Boolean(project.id) && savedIdsBaseline.has(project.id);

  const summary = document.createElement("div");
  summary.className = "editor-summary-card";
  summary.innerHTML = `
    <div>
      <h2>${escHtml(project.name || "New Upcoming Project")}</h2>
      <div class="editor-summary-meta">
        <span class="impact-chip impact-chip-blue">Upcoming Initiative</span>
        ${project.id ? `<span class="impact-chip">URL: #${escHtml(project.id)}</span>` : ""}
      </div>
    </div>
  `;
  if (isCollectionItem) summary.append(createOrderToolbar());
  stack.append(summary);

  const card = createFormCard("Upcoming Project Details", "Displayed under Upcoming Initiatives with a Coming Soon preview page.");
  const grid = document.createElement("div");
  grid.className = "form-grid-2";

  const idField = createTextField({
    label: "Project ID (URL Slug)",
    value: project.id,
    placeholder: "e.g. FL-ORCH",
    required: true,
    help: isLockedId ? "Keep stable if already shared publicly." : "Unique short code (letters, numbers, hyphens).",
    onInput: (v) => { project.id = v.trim(); },
  });

  const nameField = createTextField({
    label: "Project Name",
    value: project.name,
    placeholder: "e.g. FL-ORCH",
    required: true,
    onInput: (v) => { project.name = v; },
  });

  const shortField = createTextField({
    label: "Short Description",
    value: project.shortDescription,
    placeholder: "Brief overview shown on the Projects list and Coming Soon page",
    span2: true,
    onInput: (v) => { project.shortDescription = v; },
  });

  const bannerField = createImageUploader({
    label: "Optional Banner Image",
    value: project.banner,
    isBanner: true,
    onChange: (v) => { project.banner = v; },
  });

  grid.append(nameField.wrap, idField.wrap, shortField.wrap, bannerField);
  card.append(grid);
  stack.append(card);

  if (isCollectionItem) {
    const danger = document.createElement("div");
    danger.className = "danger-card";
    danger.innerHTML = `<div><strong>Delete upcoming project</strong><small>Removes ${escHtml(project.name || "this item")} from Upcoming Initiatives.</small></div>`;
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "button button-danger";
    delBtn.textContent = "Delete…";
    delBtn.addEventListener("click", () =>
      confirmSimpleDelete(`Delete “${project.name || "Untitled"}”?`, "This upcoming project will be removed when you publish."),
    );
    danger.append(delBtn);
    stack.append(danger);
  }

  return stack;
}

/* 4. Publication & Submission Editor */

function renderPaperEditor(paper, isCollectionItem) {
  if (!Array.isArray(paper.memberIds)) paper.memberIds = [];
  if (!paper.highlightForMember || typeof paper.highlightForMember !== "object") {
    paper.highlightForMember = {};
  }

  const stack = document.createElement("div");
  stack.className = "editor-stack";
  const years = pathValue([...activeResource.path, "years"]) || [];
  const currentYear = years[selectedYearIndex]?.year || "";

  const summary = document.createElement("div");
  summary.className = "editor-summary-card";
  summary.innerHTML = `
    <div>
      <h2>${paper.type === "journal" ? "Journal Paper" : "Conference Paper"} (${escHtml(currentYear)})</h2>
      <div class="editor-summary-meta">
        <span class="impact-chip impact-chip-blue">${paper.memberIds.length} group co-author${paper.memberIds.length === 1 ? "" : "s"} linked</span>
      </div>
    </div>
  `;
  if (isCollectionItem) summary.append(createOrderToolbar());
  stack.append(summary);

  const detailsCard = createFormCard(
    "Citation & Publication Link",
    "Enter the full academic citation. You can embed a clickable DOI link directly in the citation text or paste an external URL below.",
  );
  const grid = document.createElement("div");
  grid.className = "form-grid-2";

  const typeWrap = document.createElement("label");
  typeWrap.className = "field";
  typeWrap.innerHTML = `<span class="field-label">Publication Venue Type<span class="field-required">*</span></span>`;
  const typeSelect = document.createElement("select");
  [
    ["journal", "Journal Article"],
    ["conference", "Conference Paper"],
  ].forEach(([val, lbl]) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = lbl;
    opt.selected = paper.type === val;
    typeSelect.append(opt);
  });
  typeSelect.addEventListener("change", () => {
    paper.type = typeSelect.value;
    markDirty();
    renderResource();
  });
  typeWrap.append(typeSelect);

  const linkField = createTextField({
    label: "External Paper / DOI URL (optional)",
    value: paper.link,
    placeholder: "https://doi.org/10.1109/...",
    help: "Shows a 'Paper ↗' shortcut link below the citation.",
    onInput: (v) => { paper.link = v; },
  });

  const citationField = createRichTextarea({
    label: "Full Citation Text *",
    value: paper.text,
    placeholder: 'S.M.N. Shahriar, H.M.A. Islam. "Paper Title." in IEEE Access, 2026.',
    help: "Use '+ Link / DOI' above to add clickable DOI text if desired.",
    showLivePreview: true,
    onInput: (v) => { paper.text = v; },
  });

  grid.append(typeWrap, linkField.wrap, citationField);
  detailsCard.append(grid);
  stack.append(detailsCard);

  // Unified Co-Authors + Name Highlighting Card
  const authorsCard = createFormCard(
    "DHMAINetRG Co-Authors & Profile Highlighting",
    "Check every group member who co-authored this paper. Checked members automatically get this paper on their personal profile, with their name bolded using the spelling entered in the box.",
  );

  if (paper.memberIds.length === 0) {
    const warn = document.createElement("div");
    warn.className = "impact-callout impact-callout-amber";
    warn.style.marginBottom = "12px";
    warn.innerHTML = `<strong>Heads up:</strong> No group co-authors are checked yet. This paper will appear on the main Publications page, but won't appear on any individual member's profile until you check their name below.`;
    authorsCard.append(warn);
  }

  const picker = document.createElement("div");
  picker.className = "author-picker-grid";

  allTeamMembers().forEach((m) => {
    if (!m.id) return;
    const isChecked = paper.memberIds.includes(m.id);
    const card = document.createElement("div");
    card.className = `author-pick-card${isChecked ? " checked" : ""}`;

    const top = document.createElement("label");
    top.className = "author-pick-top";
    const cb = document.createElement("input");
    cb.type = "checkbox";
    cb.checked = isChecked;
    const nameSpan = document.createElement("span");
    nameSpan.textContent = m.name || m.id;
    const idSmall = document.createElement("small");
    idSmall.textContent = m.id;
    top.append(cb, nameSpan, idSmall);
    card.append(top);

    const hlInput = document.createElement("input");
    hlInput.type = "text";
    hlInput.className = "author-highlight-input";
    hlInput.placeholder = `Spelling in citation (e.g. ${m.name})`;
    const existingHl = Array.isArray(paper.highlightForMember[m.id])
      ? paper.highlightForMember[m.id][0] || ""
      : "";
    hlInput.value = existingHl;
    hlInput.hidden = !isChecked;

    hlInput.addEventListener("input", () => {
      const val = hlInput.value.trim();
      if (val) {
        paper.highlightForMember[m.id] = [val];
      } else {
        delete paper.highlightForMember[m.id];
      }
      markDirty();
    });

    cb.addEventListener("change", () => {
      if (cb.checked) {
        if (!paper.memberIds.includes(m.id)) paper.memberIds.push(m.id);
        hlInput.hidden = false;
      } else {
        paper.memberIds = paper.memberIds.filter((id) => id !== m.id);
        delete paper.highlightForMember[m.id];
        hlInput.value = "";
        hlInput.hidden = true;
      }
      card.classList.toggle("checked", cb.checked);
      markDirty();
      renderResource();
    });

    card.append(hlInput);
    picker.append(card);
  });

  authorsCard.append(picker);
  stack.append(authorsCard);

  if (isCollectionItem) {
    const danger = document.createElement("div");
    danger.className = "danger-card";
    danger.innerHTML = `
      <div>
        <strong>Delete this paper</strong>
        <small>Removes it from ${escHtml(currentYear)} and unlinks it from ${paper.memberIds.length} member profile(s).</small>
      </div>
    `;
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "button button-danger";
    delBtn.textContent = "Delete paper…";
    delBtn.addEventListener("click", () =>
      confirmSimpleDelete(
        "Delete this publication?",
        `This removes the paper from ${currentYear} and from ${paper.memberIds.length} author profile(s) once published.`,
      ),
    );
    danger.append(delBtn);
    stack.append(danger);
  }

  return stack;
}

/* 5. Certificate Editor */

function renderCertificateEditor(cert, isCollectionItem) {
  const stack = document.createElement("div");
  stack.className = "editor-stack";

  const summary = document.createElement("div");
  summary.className = "editor-summary-card";
  summary.innerHTML = `
    <div>
      <h2>${escHtml(cert.title || "New Certificate / Award")}</h2>
      <div class="editor-summary-meta">
        <span class="impact-chip impact-chip-blue">${escHtml(cert.recipient || "Recipient not set")}</span>
      </div>
    </div>
  `;
  if (isCollectionItem) summary.append(createOrderToolbar());
  stack.append(summary);

  const card = createFormCard("Certificate & Award Details", "All four text fields are required so visitors can filter and search awards.");
  const grid = document.createElement("div");
  grid.className = "form-grid-2";

  const titleField = createTextField({
    label: "Certificate / Award Title",
    value: cert.title,
    placeholder: "e.g. Best Paper Award — NSysS 2026",
    required: true,
    span2: true,
    onInput: (v) => { cert.title = v; },
  });

  const catWrap = document.createElement("label");
  catWrap.className = "field";
  catWrap.innerHTML = `<span class="field-label">Category<span class="field-required">*</span></span>`;
  const catSelect = document.createElement("select");
  [
    ["best_paper", "Best paper award"],
    ["appreciation", "Certificate of appreciation"],
    ["presentation", "Certificate of presentation"],
    ["participation", "Certificate of participation"],
    ["other", "Other"],
  ].forEach(([val, lbl]) => {
    const opt = document.createElement("option");
    opt.value = val;
    opt.textContent = lbl;
    opt.selected = cert.category === val;
    catSelect.append(opt);
  });
  catSelect.addEventListener("change", () => {
    cert.category = catSelect.value;
    markDirty();
  });
  catWrap.append(catSelect);

  const dateField = createTextField({
    label: "Date / Year",
    value: cert.date,
    placeholder: "e.g. December 2025",
    required: true,
    onInput: (v) => { cert.date = v; },
  });

  const recField = createTextField({
    label: "Recipient(s)",
    value: cert.recipient,
    placeholder: "e.g. S. M. Nafis Shahriar, Pulok Akibuzzaman",
    required: true,
    span2: true,
    onInput: (v) => { cert.recipient = v; },
  });

  const eventField = createTextField({
    label: "Conference / Issuing Organization",
    value: cert.event,
    placeholder: "e.g. 28th International Conference on Computer and Information Technology (ICCIT)",
    required: true,
    span2: true,
    onInput: (v) => { cert.event = v; },
  });

  const imgField = createImageUploader({
    label: "Certificate Scan / Image",
    value: cert.image,
    isBanner: true,
    onChange: (v) => { cert.image = v; },
  });

  grid.append(titleField.wrap, catWrap, dateField.wrap, recField.wrap, eventField.wrap, imgField);
  card.append(grid);
  stack.append(card);

  if (isCollectionItem) {
    const danger = document.createElement("div");
    danger.className = "danger-card";
    danger.innerHTML = `<div><strong>Delete certificate</strong><small>Removes “${escHtml(cert.title || "Untitled")}” from the Certificates gallery.</small></div>`;
    const delBtn = document.createElement("button");
    delBtn.type = "button";
    delBtn.className = "button button-danger";
    delBtn.textContent = "Delete certificate…";
    delBtn.addEventListener("click", () =>
      confirmSimpleDelete(`Delete “${cert.title || "Untitled"}”?`, "This gallery item will be removed once published."),
    );
    danger.append(delBtn);
    stack.append(danger);
  }

  return stack;
}

/* 6. About & Contact Editors */

function renderAboutEditor(about) {
  if (!Array.isArray(about.researchDomains)) about.researchDomains = [];
  if (!about.scholarLinks || typeof about.scholarLinks !== "object") {
    about.scholarLinks = { googleScholar: "", dblp: "", researchGate: "" };
  }

  const stack = document.createElement("div");
  stack.className = "editor-stack";

  const impact = document.createElement("div");
  impact.className = "impact-callout";
  impact.innerHTML = `<strong>Where this appears:</strong> The Group Title edited here is displayed both in the <strong>Home page header</strong> and on the <strong>About</strong> page.`;
  stack.append(impact);

  const introCard = createFormCard("Group Title, Banner & Mission", "Introduce DHMAI-NetRG and its core research vision.");
  const grid = document.createElement("div");
  grid.className = "form-grid-2";
  grid.append(
    createTextField({
      label: "Research Group Title",
      value: about.title,
      required: true,
      span2: true,
      onInput: (v) => { about.title = v; },
    }).wrap,
    createImageUploader({
      label: "About Page Banner",
      value: about.banner,
      isBanner: true,
      onChange: (v) => { about.banner = v; },
    }),
    createRichTextarea({
      label: "About Description",
      value: about.description,
      onInput: (v) => { about.description = v; },
    }),
  );
  introCard.append(grid);
  stack.append(introCard);

  stack.append(
    createStringListCard({
      title: "Research Domains",
      subtitle: "Core research topics listed on the About page.",
      list: about.researchDomains,
      placeholder: "e.g. Information-Centric Networking (ICN)",
      addLabel: "+ Add research domain",
    }),
  );

  const linksCard = createFormCard("External Academic Indexes", "Displayed under Academic Profiles on the About page.");
  const linksGrid = document.createElement("div");
  linksGrid.className = "form-grid-2";
  linksGrid.append(
    createTextField({
      label: "Google Scholar URL",
      value: about.scholarLinks.googleScholar,
      onInput: (v) => { about.scholarLinks.googleScholar = v; },
    }).wrap,
    createTextField({
      label: "DBLP URL",
      value: about.scholarLinks.dblp,
      onInput: (v) => { about.scholarLinks.dblp = v; },
    }).wrap,
    createTextField({
      label: "ResearchGate URL",
      value: about.scholarLinks.researchGate,
      span2: true,
      onInput: (v) => { about.scholarLinks.researchGate = v; },
    }).wrap,
  );
  linksCard.append(linksGrid);
  stack.append(linksCard);

  return stack;
}

function renderContactEditor(contact) {
  const stack = document.createElement("div");
  stack.className = "editor-stack";

  const impact = document.createElement("div");
  impact.className = "impact-callout";
  impact.innerHTML = `<strong>Where this appears:</strong> Displayed in the Contact card on the <strong>About</strong> page and at the bottom of every <strong>Project detail</strong> page.`;
  stack.append(impact);

  const card = createFormCard("Primary Contact Information", "Point of contact for prospective students, collaborators, and inquiries.");
  const grid = document.createElement("div");
  grid.className = "form-grid-2";
  grid.append(
    createTextField({ label: "Contact Name", value: contact.name, required: true, onInput: (v) => { contact.name = v; } }).wrap,
    createTextField({ label: "Email Address", value: contact.email, required: true, onInput: (v) => { contact.email = v; } }).wrap,
    createTextField({ label: "Title / Position", value: contact.title, onInput: (v) => { contact.title = v; } }).wrap,
    createTextField({ label: "Department", value: contact.department, onInput: (v) => { contact.department = v; } }).wrap,
    createTextField({ label: "Institution", value: contact.institution, onInput: (v) => { contact.institution = v; } }).wrap,
    createTextField({ label: "City & Country", value: contact.location, onInput: (v) => { contact.location = v; } }).wrap,
  );
  card.append(grid);
  stack.append(card);
  return stack;
}

/* =========================================
   Overview & Security Views
========================================= */

function renderOverview() {
  const members = allTeamMembers();
  const alumniCount = members.filter((m) => m.alumni).length;
  const countPapers = (col) => (col?.years || []).reduce((c, y) => c + (y.items?.length || 0), 0);

  workspace.innerHTML = `
    <p class="overview-lead">Select a category below or in the left sidebar to edit content. Nothing goes live until you review and publish your changes.</p>
    <div class="stats">
      <button type="button" class="stat-card" data-jump="researchers">
        <span>Team &amp; Alumni</span>
        <strong>${members.length}</strong>
        <small>${members.length - alumniCount} active · ${alumniCount} alumni</small>
      </button>
      <button type="button" class="stat-card" data-jump="projects">
        <span>Research Projects</span>
        <strong>${siteData.projects.length + siteData.upcomingProjects.length}</strong>
        <small>${siteData.projects.length} ongoing · ${siteData.upcomingProjects.length} upcoming</small>
      </button>
      <button type="button" class="stat-card" data-jump="publications">
        <span>Published Papers</span>
        <strong>${countPapers(siteData.publications)}</strong>
        <small>Across ${(siteData.publications?.years || []).length} publication years</small>
      </button>
      <button type="button" class="stat-card" data-jump="submittedPublications">
        <span>Under Review</span>
        <strong>${countPapers(siteData.submittedPublications)}</strong>
        <small>Active manuscript submissions</small>
      </button>
      <button type="button" class="stat-card" data-jump="certificates">
        <span>Certificates &amp; Awards</span>
        <strong>${siteData.certificates.length}</strong>
        <small>Gallery items</small>
      </button>
    </div>

    <div class="overview-grid">
      <section class="guide-card">
        <h2>Built-in safety &amp; impact protection</h2>
        <ul>
          <li><strong>Locked IDs:</strong> Existing member and project IDs are locked so links never break accidentally—use <em>Change ID…</em> to safely cascade updates everywhere.</li>
          <li><strong>Alumni vs. Delete:</strong> Graduated researchers should be marked as <em>Alumni</em> so their past projects and papers stay credited.</li>
          <li><strong>Review before publishing:</strong> Clicking <em>Review &amp; publish</em> shows a full summary of edits and potential impacts before updating the live website.</li>
        </ul>
      </section>
      <section class="guide-card">
        <h2>Backups &amp; Git synchronization</h2>
        <ul>
          <li>Every publish automatically saves the previous live data as <code>site-content.json.previous.json</code> (restorable under <strong>Backup &amp; security</strong>).</li>
          <li>Normal code or CSS deployments from Git will not overwrite your admin edits.</li>
          <li>Use <strong>Export JSON</strong> in the bottom-left sidebar anytime to save a copy for your Git repository.</li>
        </ul>
      </section>
    </div>
  `;

  workspace.querySelectorAll("[data-jump]").forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = resources.find((r) => r.key === btn.dataset.jump);
      if (target) {
        activeResource = target;
        selectedIndex = 0;
        selectedYearIndex = 0;
        renderResource();
      }
    });
  });
}

function renderSecurityView() {
  workspace.innerHTML = `
    <div class="overview-grid">
      <section class="form-card">
        <div class="form-card-head">
          <h3>Rollback to Previous Saved Version</h3>
          <p>Every publish keeps a private backup of the prior version on the server.</p>
        </div>
        <div class="impact-callout impact-callout-amber" style="margin-bottom: 14px;">
          <strong>Impact:</strong> Restoring replaces the current live website data with the previous snapshot (and saves your current version as the new backup so you can undo if needed).
        </div>
        <button id="restore-backup-btn" type="button" class="button" ${hasBackup ? "" : "disabled"}>
          ${hasBackup ? "Restore previous saved version…" : "No previous backup available yet"}
        </button>
      </section>

      <section class="form-card">
        <div class="form-card-head">
          <h3>Change Administrator Password</h3>
          <p>Update the sign-in password for <strong>${escHtml(adminUsername || "admin")}</strong> (minimum 12 characters).</p>
        </div>
        <form id="password-form" class="editor-stack">
          <label class="field">
            <span class="field-label">Current password</span>
            <input type="password" name="currentPassword" autocomplete="current-password" required />
          </label>
          <label class="field">
            <span class="field-label">New password (12+ characters)</span>
            <input type="password" name="newPassword" minlength="12" autocomplete="new-password" required />
          </label>
          <div>
            <button type="submit" class="button button-primary">Update password</button>
          </div>
        </form>
      </section>
    </div>
  `;

  const restoreBtn = document.getElementById("restore-backup-btn");
  if (restoreBtn) {
    restoreBtn.addEventListener("click", () => {
      openModal({
        title: "Restore previous saved version?",
        subtitle: "This immediately reverts the live website to the backup before your last publish.",
        bodyNode: `<div class="impact-callout impact-callout-amber">Any unsaved draft edits currently in your browser will also be replaced by the restored backup.</div>`,
        actions: [
          { label: "Cancel", onClick: closeModal },
          {
            label: "Restore backup now",
            variant: "button-primary",
            onClick: async (btn) => {
              btn.disabled = true;
              try {
                const result = await requestJson(`${adminApi}?action=restore`, {
                  method: "POST",
                  headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
                  body: "{}",
                });
                siteData = result.data;
                originalSiteData = structuredClone(siteData);
                rebuildBaselineIds();
                hasBackup = Boolean(result.hasBackup);
                isDirty = false;
                updateSaveState();
                closeModal();
                renderSecurityView();
                refreshNavigationCounts();
                showNotice("Restored previous saved content.");
              } catch (err) {
                showNotice(err.message, true);
                btn.disabled = false;
              }
            },
          },
        ],
      });
    });
  }

  const pwForm = document.getElementById("password-form");
  if (pwForm) {
    pwForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const payload = Object.fromEntries(new FormData(pwForm).entries());
      const btn = pwForm.querySelector("button");
      btn.disabled = true;
      try {
        const res = await requestJson(`${adminApi}?action=password`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify(payload),
        });
        csrfToken = res.csrfToken;
        pwForm.reset();
        showNotice("Administrator password updated.");
      } catch (err) {
        showNotice(err.message, true);
      } finally {
        btn.disabled = false;
      }
    });
  }
}

/* =========================================
   Collection Actions & Safety Modals
========================================= */

function addRecord() {
  listFilterQuery = "";
  if (activeResource.kind === "papers") {
    const years = pathValue([...activeResource.path, "years"]);
    if (!years.length) {
      years.unshift({ year: String(new Date().getFullYear()), items: [] });
      selectedYearIndex = 0;
    }
    years[selectedYearIndex].items.unshift(publicationTemplate());
    selectedIndex = 0;
  } else {
    pathValue(activeResource.path).push(activeResource.template());
    selectedIndex = activeCollection().length - 1;
  }
  markDirty();
  renderResource();
}

function addYearRecord() {
  const years = pathValue([...activeResource.path, "years"]);
  const body = document.createElement("div");
  let suggested = new Date().getFullYear();
  while (years.some((y) => String(y.year) === String(suggested))) suggested += 1;

  body.innerHTML = `
    <label class="field">
      <span class="field-label">Publication Year</span>
      <input id="new-year-val" type="number" min="1990" max="2100" value="${suggested}" />
    </label>
  `;
  openModal({
    title: "Add publication year",
    subtitle: "Creates a new year group for adding papers.",
    bodyNode: body,
    actions: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "Create year",
        variant: "button-primary",
        onClick: () => {
          const val = String(document.getElementById("new-year-val").value || "").trim();
          if (!val) return;
          if (years.some((y) => String(y.year) === val)) {
            showNotice(`Year ${val} already exists.`, true);
            return;
          }
          years.push({ year: val, items: [] });
          years.sort((a, b) => Number(b.year) - Number(a.year));
          selectedYearIndex = years.findIndex((y) => String(y.year) === val);
          selectedIndex = -1;
          markDirty();
          closeModal();
          renderResource();
        },
      },
    ],
  });
}

function confirmDeleteYear(years) {
  const yr = years[selectedYearIndex];
  if (!yr) return;
  const count = yr.items?.length || 0;
  openModal({
    title: `Delete year ${yr.year}?`,
    subtitle: "Review the impact before removing this year.",
    bodyNode: `<div class="impact-callout impact-callout-red"><strong>Impact:</strong> Removing <strong>${escHtml(yr.year)}</strong> will permanently delete <strong>${count} paper${count === 1 ? "" : "s"}</strong> listed under ${escHtml(yr.year)} and unlink them from member profiles when published.</div>`,
    actions: [
      { label: "Cancel", onClick: closeModal },
      {
        label: `Delete ${yr.year} (${count} papers)`,
        variant: "button-danger",
        onClick: () => {
          years.splice(selectedYearIndex, 1);
          selectedYearIndex = Math.max(0, selectedYearIndex - 1);
          selectedIndex = 0;
          markDirty();
          closeModal();
          renderResource();
        },
      },
    ],
  });
}

function moveRecord(delta) {
  const collection = activeCollection();
  const next = selectedIndex + delta;
  if (next < 0 || next >= collection.length) return;
  const [moved] = collection.splice(selectedIndex, 1);
  collection.splice(next, 0, moved);
  selectedIndex = next;
  markDirty();
  renderResource();
}

function openRenameMemberIdModal(member, deps) {
  const body = document.createElement("div");
  body.className = "editor-stack";
  body.innerHTML = `
    <div class="impact-callout impact-callout-amber">
      <strong>Impact of changing ID <code>${escHtml(member.id)}</code>:</strong><br>
      • Changes their direct profile URL from <code>#${escHtml(member.id)}</code> to the new ID.<br>
      • Automatically updates references across <strong>${deps.projects.length} project(s)</strong> and <strong>${deps.pubPapers + deps.subPapers} publication(s)</strong> so nothing breaks.
    </div>
    <label class="field">
      <span class="field-label">New Member ID</span>
      <input id="rename-id-input" type="text" value="${escHtml(member.id)}" />
    </label>
  `;
  openModal({
    title: `Change ID for ${member.name}`,
    bodyNode: body,
    actions: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "Update ID everywhere",
        variant: "button-primary",
        onClick: () => {
          const nextId = document.getElementById("rename-id-input").value.trim();
          if (!/^[A-Za-z0-9_-]+$/.test(nextId)) {
            showNotice("ID can only use letters, numbers, hyphens, and underscores.", true);
            return;
          }
          if (nextId === member.id) {
            closeModal();
            return;
          }
          const taken = new Set([
            ...allTeamMembers().map((m) => m.id),
            ...(siteData.projects || []).map((p) => p.id),
            ...(siteData.upcomingProjects || []).map((p) => p.id),
          ]);
          if (taken.has(nextId)) {
            showNotice(`ID "${nextId}" is already in use.`, true);
            return;
          }
          const oldId = member.id;
          member.id = nextId;
          cascadeRenameMemberId(oldId, nextId);
          markDirty();
          closeModal();
          renderResource();
          showNotice(`Renamed ${oldId} → ${nextId} across all projects and papers.`);
        },
      },
    ],
  });
}

function openRenameProjectIdModal(project) {
  const body = document.createElement("div");
  body.className = "editor-stack";
  body.innerHTML = `
    <div class="impact-callout impact-callout-amber">
      <strong>Impact:</strong> Changing <code>#${escHtml(project.id)}</code> changes the shareable URL link for this project page. Member profile links to this project will update automatically.
    </div>
    <label class="field">
      <span class="field-label">New Project ID</span>
      <input id="rename-proj-id-input" type="text" value="${escHtml(project.id)}" />
    </label>
  `;
  openModal({
    title: `Change Project ID for ${project.name}`,
    bodyNode: body,
    actions: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "Update Project ID",
        variant: "button-primary",
        onClick: () => {
          const nextId = document.getElementById("rename-proj-id-input").value.trim();
          if (!/^[A-Za-z0-9_-]+$/.test(nextId)) {
            showNotice("Project ID can only use letters, numbers, hyphens, and underscores.", true);
            return;
          }
          if (nextId === project.id) {
            closeModal();
            return;
          }
          const taken = new Set([
            ...allTeamMembers().map((m) => m.id),
            ...(siteData.projects || []).map((p) => p.id),
            ...(siteData.upcomingProjects || []).map((p) => p.id),
          ]);
          if (taken.has(nextId)) {
            showNotice(`ID "${nextId}" is already in use.`, true);
            return;
          }
          project.id = nextId;
          markDirty();
          closeModal();
          renderResource();
        },
      },
    ],
  });
}

function confirmDeleteMember(member, deps) {
  const totalRefs = deps.projects.length + deps.pubPapers + deps.subPapers;
  const projNames = deps.projects.map((p) => p.name).join(", ");
  const body = document.createElement("div");
  body.className = "editor-stack";
  body.innerHTML = totalRefs > 0
    ? `
      <div class="impact-callout impact-callout-red">
        <strong>High impact warning:</strong><br>
        • Removes <strong>${escHtml(member.name || member.id)}</strong> and their profile URL (<code>#${escHtml(member.id)}</code>).<br>
        ${deps.projects.length ? `• Unlinks them from <strong>${deps.projects.length} project(s)</strong> (${escHtml(projNames)}).<br>` : ""}
        ${deps.pubPapers + deps.subPapers ? `• Unlinks their profile from <strong>${deps.pubPapers + deps.subPapers} publication(s)</strong>.` : ""}
      </div>
      <div class="impact-callout">
        <strong>Recommended alternative:</strong> If this researcher graduated or left the lab, click <strong>Mark as Alumni instead</strong> so their past projects and publications remain properly credited.
      </div>
    `
    : `<p>This member is not linked to any projects or publications. Deleting removes them from ${escHtml(activeResource.label)}.</p>`;

  const actions = [{ label: "Cancel", onClick: closeModal }];
  if (!member.alumni && (activeResource.key === "researchers" || activeResource.key === "coDirectors")) {
    actions.push({
      label: "Mark as Alumni instead",
      variant: "button-primary",
      onClick: () => {
        member.alumni = true;
        markDirty();
        closeModal();
        renderResource();
        showNotice(`${member.name} moved to Alumni.`);
      },
    });
  }
  actions.push({
    label: totalRefs > 0 ? "Unlink everywhere & delete" : "Delete member",
    variant: "button-danger",
    onClick: () => {
      if (member.id) unlinkMemberEverywhere(member.id);
      activeCollection().splice(selectedIndex, 1);
      selectedIndex = Math.max(0, selectedIndex - 1);
      markDirty();
      closeModal();
      renderResource();
    },
  });

  openModal({
    title: `Delete ${member.name || "member"}?`,
    bodyNode: body,
    actions,
  });
}

function confirmSimpleDelete(title, impactMessage) {
  openModal({
    title,
    bodyNode: `<div class="impact-callout impact-callout-red"><strong>Impact:</strong> ${escHtml(impactMessage)}</div>`,
    actions: [
      { label: "Cancel", onClick: closeModal },
      {
        label: "Delete",
        variant: "button-danger",
        onClick: () => {
          activeCollection().splice(selectedIndex, 1);
          selectedIndex = Math.max(0, selectedIndex - 1);
          markDirty();
          closeModal();
          renderResource();
        },
      },
    ],
  });
}

function confirmDiscardChanges() {
  openModal({
    title: "Discard all unsaved edits?",
    subtitle: "Your draft changes will be reverted back to what is currently live on the website.",
    bodyNode: `<div class="impact-callout impact-callout-amber">Any edits made since your last publish will be lost.</div>`,
    actions: [
      { label: "Keep editing", onClick: closeModal },
      {
        label: "Discard edits",
        variant: "button-danger",
        onClick: () => {
          siteData = structuredClone(originalSiteData);
          selectedIndex = 0;
          selectedYearIndex = 0;
          isDirty = false;
          updateSaveState();
          closeModal();
          renderResource();
          showNotice("Reverted unsaved edits.");
        },
      },
    ],
  });
}

/* =========================================
   Pre-Publish Diff, Validation & Review Modal
========================================= */

function validateBeforeSave(data) {
  const groups = [
    ["Principal investigator", [data.team?.principalInvestigator]],
    ["External advisors", data.team?.externalAdvisors || []],
    ["Co-directors", data.team?.coDirectors || []],
    ["Researchers & alumni", data.team?.researchers || []],
  ];
  const memberIds = new Set();
  for (const [groupName, list] of groups) {
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      if (!m || !String(m.id || "").trim() || !String(m.name || "").trim()) {
        return `${groupName}: Item #${i + 1} is missing a Full Name or Member ID.`;
      }
      if (!/^[A-Za-z0-9_-]+$/.test(m.id)) {
        return `${groupName}: ID "${m.id}" may only contain letters, numbers, hyphens, and underscores.`;
      }
      if (memberIds.has(m.id)) {
        return `Duplicate ID "${m.id}": Every team member must have a unique ID.`;
      }
      memberIds.add(m.id);
    }
  }

  const pageIds = new Set(memberIds);
  for (const [label, col] of [
    ["Ongoing projects", data.projects || []],
    ["Upcoming projects", data.upcomingProjects || []],
  ]) {
    for (let i = 0; i < col.length; i += 1) {
      const p = col[i];
      if (!p || !String(p.id || "").trim() || !String(p.name || "").trim()) {
        return `${label}: Item #${i + 1} is missing a Project Name or Project ID.`;
      }
      if (!/^[A-Za-z0-9_-]+$/.test(p.id)) {
        return `${label}: Project ID "${p.id}" may only contain letters, numbers, hyphens, and underscores.`;
      }
      if (pageIds.has(p.id)) {
        return `Duplicate ID "${p.id}": Project IDs cannot match any member or other project ID.`;
      }
      pageIds.add(p.id);
    }
  }

  for (const [label, col] of [
    ["Published papers", data.publications?.years || []],
    ["Under review", data.submittedPublications?.years || []],
  ]) {
    const seenYears = new Set();
    for (const yr of col) {
      const yKey = String(yr.year || "").trim();
      if (!yKey) return `${label}: A year group is missing its year number.`;
      if (seenYears.has(yKey)) return `${label}: Duplicate year group "${yKey}".`;
      seenYears.add(yKey);
      for (let i = 0; i < (yr.items || []).length; i += 1) {
        const paper = yr.items[i];
        if (!String(paper.text || "").trim()) {
          return `${label} (${yKey}): Paper #${i + 1} has empty citation text.`;
        }
      }
    }
  }

  for (let i = 0; i < (data.certificates || []).length; i += 1) {
    const c = data.certificates[i];
    if (!String(c.title || "").trim() || !String(c.event || "").trim() || !String(c.recipient || "").trim() || !String(c.date || "").trim()) {
      return `Certificates & awards: Item #${i + 1} requires Title, Recipient, Event, and Date.`;
    }
  }

  return null;
}

function summarizeChangesAndImpact(before, after) {
  const changes = [];
  const warnings = [];

  const beforeMembers = new Map(allTeamMembers(before).map((m) => [m.id, m]));
  const afterMembers = new Map(allTeamMembers(after).map((m) => [m.id, m]));

  const addedMembers = [...afterMembers.values()].filter((m) => !beforeMembers.has(m.id));
  const removedMembers = [...beforeMembers.values()].filter((m) => !afterMembers.has(m.id));
  const editedMembers = [...afterMembers.values()].filter(
    (m) => beforeMembers.has(m.id) && JSON.stringify(beforeMembers.get(m.id)) !== JSON.stringify(m),
  );

  if (addedMembers.length) changes.push(`Added ${addedMembers.length} person(s): ${addedMembers.map((m) => m.name).join(", ")}`);
  if (removedMembers.length) {
    changes.push(`Removed ${removedMembers.length} person(s): ${removedMembers.map((m) => m.name).join(", ")}`);
    warnings.push(`${removedMembers.length} member profile(s) will be removed from the public site.`);
  }
  if (editedMembers.length) {
    changes.push(`Updated ${editedMembers.length} profile(s): ${editedMembers.map((m) => m.name).join(", ")}`);
    editedMembers.forEach((m) => {
      const prev = beforeMembers.get(m.id);
      if (!prev.alumni && m.alumni) {
        warnings.push(`${m.name} will move from the Home page to the Alumni page.`);
      }
      if (!prev.hideFromHome && m.hideFromHome) {
        warnings.push(`${m.name} will be hidden from the Home page.`);
      }
    });
  }

  allTeamMembers(after).forEach((m) => {
    if (!String(m.image || "").trim()) {
      warnings.push(`${m.name} does not have a profile photo set yet.`);
    }
  });

  if (JSON.stringify(before.projects) !== JSON.stringify(after.projects)) {
    changes.push(`Updated Ongoing Projects (${before.projects.length} → ${after.projects.length} projects).`);
  }
  if (JSON.stringify(before.upcomingProjects) !== JSON.stringify(after.upcomingProjects)) {
    changes.push(`Updated Upcoming Projects (${before.upcomingProjects.length} → ${after.upcomingProjects.length}).`);
  }

  const countP = (c) => (c?.years || []).reduce((s, y) => s + (y.items?.length || 0), 0);
  if (JSON.stringify(before.publications) !== JSON.stringify(after.publications)) {
    changes.push(`Updated Published Papers (${countP(before.publications)} → ${countP(after.publications)} total papers).`);
  }
  if (JSON.stringify(before.submittedPublications) !== JSON.stringify(after.submittedPublications)) {
    changes.push(`Updated Under-Review Submissions (${countP(before.submittedPublications)} → ${countP(after.submittedPublications)} total).`);
  }

  let unlinkedPapers = 0;
  [after.publications, after.submittedPublications].forEach((col) => {
    (col?.years || []).forEach((yr) => {
      (yr.items || []).forEach((p) => {
        if (!p.memberIds || p.memberIds.length === 0) unlinkedPapers += 1;
      });
    });
  });
  if (unlinkedPapers > 0) {
    warnings.push(`${unlinkedPapers} paper(s) have no DHMAINetRG co-authors checked, so they won't appear on individual member profiles.`);
  }

  if (JSON.stringify(before.certificates) !== JSON.stringify(after.certificates)) {
    changes.push(`Updated Certificates & Awards (${before.certificates.length} → ${after.certificates.length} items).`);
  }
  if (JSON.stringify(before.about) !== JSON.stringify(after.about)) {
    changes.push("Updated About & Research Domains.");
  }
  if (JSON.stringify(before.contact) !== JSON.stringify(after.contact)) {
    changes.push("Updated Contact Details.");
  }

  if (!changes.length) {
    changes.push("Reordered items or formatting adjustments.");
  }

  return { changes, warnings };
}

function openPublishReviewModal() {
  const validationError = validateBeforeSave(siteData);
  if (validationError) {
    showNotice(validationError, true);
    return;
  }

  const { changes, warnings } = summarizeChangesAndImpact(originalSiteData, siteData);
  const body = document.createElement("div");
  body.className = "editor-stack";

  const diffList = document.createElement("ul");
  diffList.className = "change-diff-list";
  changes.forEach((line) => {
    const li = document.createElement("li");
    li.className = "change-diff-item";
    li.textContent = line;
    diffList.append(li);
  });
  body.append(diffList);

  if (warnings.length) {
    const warnBox = document.createElement("div");
    warnBox.className = "impact-callout impact-callout-amber";
    warnBox.innerHTML = `<strong>Impact notes to double-check:</strong><br>${warnings.map((w) => `• ${escHtml(w)}`).join("<br>")}`;
    body.append(warnBox);
  }

  const safeNote = document.createElement("div");
  safeNote.className = "impact-callout";
  safeNote.innerHTML = `<strong>Automatic backup:</strong> Publishing saves the current live version to <code>site-content.json.previous.json</code> so you can roll back anytime under Backup &amp; security.`;
  body.append(safeNote);

  openModal({
    title: "Review & publish changes",
    subtitle: "Confirm what will update on the live DHMAI-NetRG website.",
    bodyNode: body,
    actions: [
      { label: "Keep editing", onClick: closeModal },
      {
        label: "Publish to live website",
        variant: "button-primary",
        onClick: async (btn) => {
          btn.disabled = true;
          btn.textContent = "Publishing…";
          await saveContent();
        },
      },
    ],
  });
}

async function saveContent() {
  const saveButton = document.getElementById("save");
  saveButton.disabled = true;
  try {
    const res = await requestJson(`${adminApi}?action=save`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ data: siteData }),
    });
    hasBackup = Boolean(res.hasBackup);
    originalSiteData = structuredClone(siteData);
    rebuildBaselineIds();
    isDirty = false;
    closeModal();
    updateSaveState();
    renderResource();
    showNotice("Published! Changes are now live on the website.");
  } catch (error) {
    closeModal();
    showNotice(error.message, true);
    saveButton.disabled = false;
  }
}

/* =========================================
   Import / Export / Session Helpers
========================================= */

function emptyState(title, message = "") {
  const empty = document.createElement("div");
  empty.className = "empty-state";
  const strong = document.createElement("strong");
  strong.textContent = title;
  empty.append(strong);
  if (message) {
    const span = document.createElement("span");
    span.textContent = message;
    empty.append(span);
  }
  return empty;
}

function markDirty() {
  isDirty = true;
  updateSaveState();
}

function updateSaveState() {
  saveState.textContent = isDirty ? "Unsaved draft edits" : "All changes saved";
  saveState.classList.toggle("dirty", isDirty);
  document.getElementById("save").disabled = !isDirty;
  const discardBtn = document.getElementById("discard-changes");
  if (discardBtn) discardBtn.hidden = !isDirty;
}

async function handleImportJson(event) {
  const file = event.target.files && event.target.files[0];
  event.target.value = "";
  if (!file) return;
  try {
    const raw = await file.text();
    const parsed = JSON.parse(raw);
    const err = validateBeforeSave(parsed);
    if (err) {
      showNotice(`Imported JSON is invalid: ${err}`, true);
      return;
    }
    siteData = parsed;
    selectedIndex = 0;
    selectedYearIndex = 0;
    markDirty();
    renderResource();
    showNotice("Imported JSON into draft. Click 'Review & publish' to inspect changes before saving.");
  } catch {
    showNotice("Could not parse the selected JSON file.", true);
  }
}

async function exportSiteJson() {
  if (!siteData) return;
  const blob = new Blob([`${JSON.stringify(siteData, null, 2)}\n`], {
    type: "application/json",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "site-content.json";
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
  showNotice("Downloaded site-content.json.");
}

async function logout() {
  try {
    await requestJson(`${adminApi}?action=logout`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: "{}",
    });
    window.location.reload();
  } catch (error) {
    showNotice(error.message, true);
  }
}

function showNotice(message, isError = false) {
  const notice = document.getElementById("notice");
  notice.textContent = message;
  notice.classList.toggle("error", isError);
  notice.classList.add("visible");
  window.clearTimeout(noticeTimer);
  noticeTimer = window.setTimeout(() => notice.classList.remove("visible"), 4800);
}

window.addEventListener("beforeunload", (event) => {
  if (!isDirty) return;
  event.preventDefault();
  event.returnValue = "";
});

initialize();
