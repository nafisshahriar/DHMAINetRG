const adminApi = "../api/admin.php";
const contentApi = "../api/content.php";
const resources = [
  { key: "overview", label: "Overview", group: "Dashboard", kind: "overview" },
  { key: "principalInvestigator", label: "Principal investigator", group: "Team", kind: "single", path: ["team", "principalInvestigator"] },
  { key: "coDirectors", label: "Co-directors", group: "Team", kind: "array", path: ["team", "coDirectors"], template: () => memberTemplate() },
  { key: "externalAdvisors", label: "External advisors", group: "Team", kind: "array", path: ["team", "externalAdvisors"], template: () => memberTemplate() },
  { key: "researchers", label: "Researchers & alumni", group: "Team", kind: "array", path: ["team", "researchers"], template: () => memberTemplate() },
  { key: "projects", label: "Projects", group: "Projects", kind: "array", path: ["projects"], template: () => projectTemplate() },
  { key: "upcomingProjects", label: "Upcoming projects", group: "Projects", kind: "array", path: ["upcomingProjects"], template: () => upcomingTemplate() },
  { key: "publications", label: "Published papers", group: "Publications", kind: "papers", path: ["publications"], template: () => publicationTemplate() },
  { key: "submittedPublications", label: "Under review", group: "Publications", kind: "papers", path: ["submittedPublications"], template: () => publicationTemplate() },
  { key: "certificates", label: "Certificates", group: "Publications", kind: "array", path: ["certificates"], template: () => certificateTemplate() },
  { key: "about", label: "About & research areas", group: "Site information", kind: "single", path: ["about"] },
  { key: "contact", label: "Contact details", group: "Site information", kind: "single", path: ["contact"] },
];

let siteData;
let csrfToken = "";
let activeResource = resources[0];
let selectedIndex = 0;
let selectedYearIndex = 0;
let isDirty = false;
let noticeTimer;

const authRoot = document.getElementById("auth-root");
const dashboard = document.getElementById("dashboard");
const workspace = document.getElementById("workspace");
const saveState = document.getElementById("save-state");

function memberTemplate() {
  return { id: "", name: "", image: "", role: "", email: "", bio: "", experience: [], recognitions: [] };
}

function projectTemplate() {
  return {
    id: "", name: "", shortDescription: "", banner: "", description: "",
    status: [], team: { principalInvestigator: [], externalAdvisors: [], teamLeads: [], teamMembers: [] },
  };
}

function upcomingTemplate() {
  return { id: "", name: "", shortDescription: "", banner: "", description: "" };
}

function publicationTemplate() {
  return { type: "conference", memberIds: [], highlightForMember: {}, text: "", link: "" };
}

function certificateTemplate() {
  return { title: "", event: "", recipient: "", date: "", category: "other", image: "" };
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

function renderAuth(setupRequired) {
  const formFields = setupRequired
    ? `<label class="field"><span class="field-label">One-time setup code</span><input name="setupToken" type="password" autocomplete="off" required></label>
       <label class="field"><span class="field-label">Admin username</span><input name="username" minlength="3" maxlength="48" autocomplete="username" required></label>
       <label class="field"><span class="field-label">Password</span><input name="password" type="password" minlength="12" autocomplete="new-password" required></label>`
    : `<label class="field"><span class="field-label">Username</span><input name="username" autocomplete="username" required></label>
       <label class="field"><span class="field-label">Password</span><input name="password" type="password" autocomplete="current-password" required></label>`;

  authRoot.innerHTML = `
    <main class="auth-screen">
      <section class="auth-card">
        <div class="auth-brand"><img src="../images/rg_logo.png" alt=""><span><strong>DHMAI-NetRG</strong><small>Private site management</small></span></div>
        <h1>${setupRequired ? "Set up your admin account" : "Welcome back"}</h1>
        <p>${setupRequired ? "Create the first administrator account to manage the site." : "Sign in to manage site content."}</p>
        <form id="auth-form" class="auth-form">${formFields}<div id="auth-error" class="auth-error" role="alert"></div><button class="button button-primary" type="submit">${setupRequired ? "Create admin account" : "Sign in"}</button></form>
        ${setupRequired ? `<p class="auth-note">Setup is protected by a one-time code stored outside the public website. See the repository README for the cPanel setup steps.</p>` : ""}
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
  authRoot.replaceChildren();
  dashboard.hidden = false;
  buildNavigation();
  document.getElementById("save").addEventListener("click", saveContent);
  document.getElementById("export-json").addEventListener("click", exportSiteJson);
  document.getElementById("logout").addEventListener("click", logout);
  renderResource();
  updateSaveState();
}

function buildNavigation() {
  const navigation = document.getElementById("navigation");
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
    button.textContent = resource.label;
    button.addEventListener("click", () => {
      activeResource = resource;
      selectedIndex = 0;
      selectedYearIndex = 0;
      renderResource();
    });
    navigation.append(button);
  });
}

function pathValue(path) {
  return path.reduce((value, key) => value == null ? undefined : value[key], siteData);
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
  if (activeResource.kind === "papers") return truncate(record.text || "Untitled paper", 72);
  return record.name || record.title || record.id || `${activeResource.label} ${index + 1}`;
}

function truncate(text, length) {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function renderResource() {
  document.getElementById("page-title").textContent = activeResource.label;
  document.querySelectorAll(".nav-button[data-resource]").forEach((button) => {
    button.classList.toggle("active", button.dataset.resource === activeResource.key);
  });

  if (activeResource.key === "overview") {
    renderOverview();
    return;
  }

  const collection = activeCollection();
  if (collection.length && selectedIndex >= collection.length) selectedIndex = collection.length - 1;
  if (!collection.length) selectedIndex = -1;

  workspace.replaceChildren();
  const heading = document.createElement("div");
  heading.className = "section-heading";
  const headingText = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = activeResource.label;
  const description = document.createElement("p");
  description.textContent = descriptionFor(activeResource);
  headingText.append(title, description);
  heading.append(headingText, createToolbar());
  workspace.append(heading);

  if (activeResource.kind === "single") {
    const record = activeRecord();
    if (!record) {
      workspace.append(emptyState("This section has no content."));
      return;
    }
    workspace.append(createEditor(record, activeResource.label, false));
    return;
  }

  const layout = document.createElement("div");
  layout.className = "management";
  const list = document.createElement("section");
  list.className = "record-list";

  if (activeResource.kind === "papers") {
    list.append(createYearToolbar());
  }
  collection.forEach((record, index) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `record-row${index === selectedIndex ? " selected" : ""}`;
    row.addEventListener("click", () => {
      selectedIndex = index;
      renderResource();
    });
    const name = document.createElement("strong");
    name.textContent = recordTitle(record, index);
    const meta = document.createElement("small");
    meta.textContent = activeResource.kind === "papers" ? `${record.type || "Paper"} · ${record.memberIds?.length || 0} authors` : (record.id || `Record ${index + 1}`);
    row.append(name, meta);
    list.append(row);
  });
  if (!collection.length) list.append(emptyState("No records yet.", "Use the add button to create the first one."));
  layout.append(list);

  const record = activeRecord();
  if (record) {
    layout.append(createEditor(record, recordTitle(record, selectedIndex), true));
  } else {
    layout.append(emptyState("Select a record", "Choose an item from the list to edit its details."));
  }
  workspace.append(layout);
}

function descriptionFor(resource) {
  const descriptions = {
    principalInvestigator: "Edit the lead profile used across the home and profile pages.",
    coDirectors: "Manage co-director profiles and their public biographies.",
    externalAdvisors: "Manage the external advisor profiles shown on the site.",
    researchers: "Manage researcher profiles, alumni status, and profile details.",
    projects: "Manage active projects, descriptions, banners, status, and project teams.",
    upcomingProjects: "Manage upcoming work and the project preview cards.",
    publications: "Manage published papers by year and their author links.",
    submittedPublications: "Manage papers currently listed as under review.",
    certificates: "Manage certificate details, categories, and image paths.",
    about: "Edit the site introduction, research domains, and academic links.",
    contact: "Edit the contact information displayed around the site.",
  };
  return descriptions[resource.key];
}

function createToolbar() {
  const toolbar = document.createElement("div");
  toolbar.className = "top-actions";
  if (activeResource.kind === "papers") {
    const addYear = document.createElement("button");
    addYear.type = "button";
    addYear.className = "button";
    addYear.textContent = "Add year";
    addYear.addEventListener("click", addYearRecord);
    toolbar.append(addYear);
  }
  if (activeResource.kind !== "single") {
    const add = document.createElement("button");
    add.type = "button";
    add.className = "button button-primary";
    add.textContent = activeResource.kind === "papers" ? "Add paper" : `Add ${activeResource.label.replace(/s$/, "").toLowerCase()}`;
    add.addEventListener("click", addRecord);
    toolbar.append(add);
  }
  return toolbar;
}

function createYearToolbar() {
  const toolbar = document.createElement("div");
  toolbar.className = "list-toolbar";
  const select = document.createElement("select");
  select.setAttribute("aria-label", "Publication year");
  const years = pathValue([...activeResource.path, "years"]) || [];
  years.forEach((year, index) => {
    const option = document.createElement("option");
    option.value = String(index);
    option.textContent = year.year;
    option.selected = index === selectedYearIndex;
    select.append(option);
  });
  select.addEventListener("change", () => {
    selectedYearIndex = Number(select.value);
    selectedIndex = 0;
    renderResource();
  });
  toolbar.append(select);
  if (years.length) {
    const yearInput = document.createElement("input");
    yearInput.type = "number";
    yearInput.min = "1900";
    yearInput.max = "2200";
    yearInput.value = years[selectedYearIndex].year;
    yearInput.setAttribute("aria-label", "Edit selected publication year");
    yearInput.addEventListener("input", () => {
      years[selectedYearIndex].year = yearInput.value;
      markDirty();
    });
    toolbar.append(yearInput);
    const removeYear = document.createElement("button");
    removeYear.className = "button button-danger";
    removeYear.type = "button";
    removeYear.title = "Delete selected year and its papers";
    removeYear.textContent = "Remove year";
    removeYear.addEventListener("click", () => {
      if (!window.confirm(`Remove ${years[selectedYearIndex].year} and all of its papers?`)) return;
      years.splice(selectedYearIndex, 1);
      selectedYearIndex = Math.max(0, selectedYearIndex - 1);
      selectedIndex = 0;
      markDirty();
      renderResource();
    });
    toolbar.append(removeYear);
  }
  return toolbar;
}

function createEditor(record, titleText, deletable) {
  const editor = document.createElement("section");
  editor.className = "editor";
  const head = document.createElement("div");
  head.className = "editor-head";
  const titleGroup = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = titleText;
  const hint = document.createElement("p");
  hint.textContent = "Changes are not published until you save.";
  titleGroup.append(title, hint);
  head.append(titleGroup);
  editor.append(head);

  const fields = document.createElement("div");
  fields.className = "fields";
  renderObjectChildren(record, [], fields);
  editor.append(fields);

  if (deletable) {
    const danger = document.createElement("div");
    danger.className = "danger-zone";
    const remove = document.createElement("button");
    remove.type = "button";
    remove.className = "button button-danger";
    remove.textContent = activeResource.kind === "papers" ? "Delete paper" : "Delete record";
    remove.addEventListener("click", deleteRecord);
    danger.append(remove);
    editor.append(danger);
  }
  return editor;
}

function renderObjectChildren(object, path, container) {
  Object.keys(object).forEach((key) => {
    renderField(object[key], [...path, key], key, container);
  });
}

function renderField(value, path, key, container) {
  if (Array.isArray(value)) {
    if (isMemberReference(path, key)) {
      const group = document.createElement("fieldset");
      group.className = "array-group member-picker";
      const legend = document.createElement("legend");
      legend.textContent = labelFor(key);
      group.append(legend);
      const members = [
        siteData.team.principalInvestigator,
        ...(siteData.team.coDirectors || []),
        ...(siteData.team.externalAdvisors || []),
        ...(siteData.team.researchers || []),
      ];
      const ids = [...new Set([...members.map((member) => member.id), ...value])];
      ids.forEach((id) => {
        const member = members.find((item) => item.id === id);
        const label = document.createElement("label");
        const checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.checked = value.includes(id);
        checkbox.addEventListener("change", () => {
          const selected = valueAtPath(path);
          if (checkbox.checked && !selected.includes(id)) selected.push(id);
          if (!checkbox.checked) {
            const index = selected.indexOf(id);
            if (index >= 0) selected.splice(index, 1);
          }
          markDirty();
        });
        const text = document.createElement("span");
        text.textContent = member ? `${member.name} (${id})` : `${id} (profile not found)`;
        label.append(checkbox, text);
        group.append(label);
      });
      container.append(group);
      return;
    }

    const group = document.createElement("fieldset");
    group.className = "array-group";
    const legend = document.createElement("legend");
    legend.textContent = labelFor(key);
    group.append(legend);
    value.forEach((item, index) => {
      const row = document.createElement("div");
      row.className = "array-entry";
      const child = document.createElement("div");
      const label = document.createElement("span");
      label.className = "field-label";
      label.textContent = `${labelFor(key)} ${index + 1}`;
      child.append(label);
      renderField(item, [...path, index], key, child);
      row.append(child);
      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-item";
      remove.textContent = "Remove";
      remove.addEventListener("click", () => {
        const array = valueAtPath(path);
        array.splice(index, 1);
        markDirty();
        renderResource();
      });
      row.append(remove);
      group.append(row);
    });
    const add = document.createElement("button");
    add.type = "button";
    add.className = "button array-add";
    add.textContent = `Add ${labelFor(key).toLowerCase()}`;
    add.addEventListener("click", () => {
      const array = valueAtPath(path);
      array.push(array.length ? structuredClone(array[0]) : defaultArrayItem(key));
      markDirty();
      renderResource();
    });
    group.append(add);
    container.append(group);
    return;
  }

  if (value && typeof value === "object") {
    const group = document.createElement("fieldset");
    group.className = "object-group";
    const legend = document.createElement("legend");
    legend.textContent = labelFor(key);
    group.append(legend);
    const children = document.createElement("div");
    children.className = "object-fields";
    renderObjectChildren(value, path, children);
    const addField = document.createElement("form");
    addField.className = "add-property";
    const input = document.createElement("input");
    input.placeholder = "New field name";
    input.setAttribute("aria-label", `Add a field to ${labelFor(key)}`);
    const button = document.createElement("button");
    button.type = "submit";
    button.className = "button";
    button.textContent = "Add field";
    addField.append(input, button);
    addField.addEventListener("submit", (event) => {
      event.preventDefault();
      const name = input.value.trim();
      if (!name || Object.prototype.hasOwnProperty.call(value, name)) return;
      value[name] = "";
      markDirty();
      renderResource();
    });
    group.append(children, addField);
    container.append(group);
    return;
  }

  if (typeof value === "boolean") {
    const label = document.createElement("label");
    label.className = "field";
    const title = document.createElement("span");
    title.className = "field-label";
    title.textContent = labelFor(key);
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = value;
    input.addEventListener("change", () => {
      setValueAtPath(path, input.checked);
      markDirty();
    });
    label.append(title, input);
    container.append(label);
    return;
  }

  const enumOptions = selectOptionsFor(key);
  if (enumOptions) {
    const field = document.createElement("label");
    field.className = "field";
    const title = document.createElement("span");
    title.className = "field-label";
    title.textContent = labelFor(key);
    const select = document.createElement("select");
    enumOptions.forEach(([optionValue, optionLabel]) => {
      const option = document.createElement("option");
      option.value = optionValue;
      option.textContent = optionLabel;
      option.selected = optionValue === value;
      select.append(option);
    });
    select.addEventListener("change", () => {
      setValueAtPath(path, select.value);
      markDirty();
    });
    field.append(title, select);
    container.append(field);
    return;
  }

  const field = document.createElement("label");
  field.className = "field";
  const title = document.createElement("span");
  title.className = "field-label";
  title.textContent = labelFor(key);
  const input = document.createElement(typeof value === "number" ? "input" : (isLongText(key, value) ? "textarea" : "input"));
  if (typeof value === "number") input.type = "number";
  input.value = value == null ? "" : String(value);
  input.addEventListener("input", () => {
    const nextValue = typeof value === "number" && input.value !== "" ? Number(input.value) : input.value;
    setValueAtPath(path, nextValue);
    markDirty();
  });
  field.append(title, input);
  container.append(field);
}

function selectOptionsFor(key) {
  if (activeResource.kind === "papers" && key === "type") {
    return [["journal", "Journal"], ["conference", "Conference"]];
  }
  if (activeResource.key === "certificates" && key === "category") {
    return [
      ["appreciation", "Certificate of appreciation"],
      ["best_paper", "Best paper award"],
      ["presentation", "Certificate of presentation"],
      ["participation", "Certificate of participation"],
      ["other", "Other"],
    ];
  }
  return null;
}

function defaultArrayItem(key) {
  if (key === "items") return publicationTemplate();
  if (key === "badges" || key === "status") return { text: "", color: "#3158b7" };
  return "";
}

function isMemberReference(path, key) {
  if (activeResource.kind === "papers" && key === "memberIds") return true;
  return activeResource.key === "projects" &&
    path[0] === "team" &&
    ["principalInvestigator", "externalAdvisors", "teamLeads", "teamMembers"].includes(key);
}

function valueAtPath(path) {
  let value = activeRecord();
  for (const key of path) value = value[key];
  return value;
}

function setValueAtPath(path, value) {
  let target = activeRecord();
  for (let index = 0; index < path.length - 1; index += 1) target = target[path[index]];
  target[path[path.length - 1]] = value;
}

function isLongText(key, value) {
  return ["bio", "description", "text", "experience", "recognitions"].includes(String(key).toLowerCase()) ||
    (typeof value === "string" && value.length > 150);
}

function labelFor(key) {
  return String(key)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function addRecord() {
  if (activeResource.kind === "papers") {
    const years = pathValue([...activeResource.path, "years"]);
    if (!years.length) {
      years.push({ year: String(new Date().getFullYear()), items: [] });
      selectedYearIndex = 0;
    }
    years[selectedYearIndex].items.push(publicationTemplate());
  } else {
    pathValue(activeResource.path).push(activeResource.template());
  }
  selectedIndex = activeCollection().length - 1;
  markDirty();
  renderResource();
}

function addYearRecord() {
  const years = pathValue([...activeResource.path, "years"]);
  let year = new Date().getFullYear();
  while (years.some((entry) => String(entry.year) === String(year))) year += 1;
  year = String(year);
  years.push({ year, items: [] });
  selectedYearIndex = years.length - 1;
  selectedIndex = -1;
  markDirty();
  renderResource();
}

function deleteRecord() {
  const record = activeRecord();
  const title = recordTitle(record, selectedIndex);
  if (!window.confirm(`Delete “${title}”? This will be saved when you click Save changes.`)) return;
  activeCollection().splice(selectedIndex, 1);
  selectedIndex = Math.max(0, selectedIndex - 1);
  markDirty();
  renderResource();
}

function emptyState(title, message = "") {
  const empty = document.createElement("div");
  empty.className = "empty-state";
  const strong = document.createElement("strong");
  strong.textContent = title;
  empty.append(strong);
  if (message) {
    const text = document.createElement("span");
    text.textContent = message;
    empty.append(text);
  }
  return empty;
}

function renderOverview() {
  const members = [
    siteData.team.principalInvestigator,
    ...(siteData.team.coDirectors || []),
    ...(siteData.team.externalAdvisors || []),
    ...(siteData.team.researchers || []),
  ];
  const countPapers = (collection) => (collection.years || []).reduce((count, year) => count + year.items.length, 0);
  workspace.innerHTML = `
    <p class="intro">Manage the content that appears across the public research group website.</p>
    <div class="stats">
      <article class="stat-card"><span>People</span><strong>${members.length}</strong></article>
      <article class="stat-card"><span>Projects</span><strong>${siteData.projects.length + siteData.upcomingProjects.length}</strong></article>
      <article class="stat-card"><span>Published papers</span><strong>${countPapers(siteData.publications)}</strong></article>
      <article class="stat-card"><span>Under review</span><strong>${countPapers(siteData.submittedPublications)}</strong></article>
      <article class="stat-card"><span>Certificates</span><strong>${siteData.certificates.length}</strong></article>
    </div>
    <section class="panel"><h2>One place for your site content</h2><p>Use the sidebar to manage people, projects, publications, research areas, and contact details. Changes remain private until saved. Images should be uploaded to the website’s images folder; enter their relative path in the image or banner field.</p></section>`;
}

function markDirty() {
  isDirty = true;
  updateSaveState();
}

function updateSaveState() {
  saveState.textContent = isDirty ? "Unsaved changes" : "All changes saved";
  saveState.classList.toggle("dirty", isDirty);
  document.getElementById("save").disabled = !isDirty;
}

async function saveContent() {
  const saveButton = document.getElementById("save");
  saveButton.disabled = true;
  try {
    await requestJson(`${adminApi}?action=save`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ data: siteData }),
    });
    isDirty = false;
    updateSaveState();
    showNotice("Changes saved and published.");
  } catch (error) {
    showNotice(error.message, true);
    saveButton.disabled = false;
  }
}

async function exportSiteJson() {
  if (!siteData) return;
  const blob = new Blob([`${JSON.stringify(siteData, null, 2)}\n`], { type: "application/json" });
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
  noticeTimer = window.setTimeout(() => notice.classList.remove("visible"), 4000);
}

window.addEventListener("beforeunload", (event) => {
  if (!isDirty) return;
  event.preventDefault();
  event.returnValue = "";
});

initialize();
