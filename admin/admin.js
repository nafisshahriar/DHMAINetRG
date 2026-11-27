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
  { key: "security", label: "Security & backup", group: "Account", kind: "security" },
];

let siteData;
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

function memberTemplate() {
  return {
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
}

function projectTemplate() {
  return {
    id: "",
    name: "",
    shortDescription: "",
    banner: "",
    description: "",
    status: [],
    team: { principalInvestigator: [], externalAdvisors: [], teamLeads: [], teamMembers: [] },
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
       <label class="field"><span class="field-label">Password (12+ characters)</span><input name="password" type="password" minlength="12" autocomplete="new-password" required></label>`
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
  authRoot.replaceChildren();
  dashboard.hidden = false;

  const userLabel = document.getElementById("admin-user-label");
  if (userLabel && adminUsername) {
    userLabel.textContent = `Signed in as ${adminUsername}`;
  }

  buildNavigation();
  document.getElementById("save").onclick = saveContent;
  document.getElementById("export-json").onclick = exportSiteJson;
  document.getElementById("import-json").onclick = () =>
    document.getElementById("import-json-input").click();
  document.getElementById("import-json-input").onchange = handleImportJson;
  document.getElementById("logout").onclick = logout;

  if (!shortcutsBound) {
    shortcutsBound = true;
    window.addEventListener("keydown", (event) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
        event.preventDefault();
        if (isDirty) saveContent();
      }
    });
  }

  renderResource();
  updateSaveState();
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
      group.textContent = resource.group.toUpperCase();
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

function pathValue(path) {
  return path.reduce((value, key) => (value == null ? undefined : value[key]), siteData);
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
  if (activeResource.kind === "papers") {
    const plain = String(record.text || "").replace(/<[^>]*>/g, "").trim();
    return truncate(plain || "Untitled paper", 72);
  }
  return record.name || record.title || record.id || `${activeResource.label} ${index + 1}`;
}

function truncate(text, length) {
  return text.length > length ? `${text.slice(0, length)}…` : text;
}

function renderResource() {
  refreshNavigationCounts();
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

  if (collection.length > 3) {
    list.append(createListSearchBox());
  }

  const rowsWrap = document.createElement("div");
  rowsWrap.className = "record-rows-scroll";
  let visibleCount = 0;

  collection.forEach((record, index) => {
    const titleStr = recordTitle(record, index);
    const metaStr =
      activeResource.kind === "papers"
        ? `${record.type || "Paper"} · ${record.memberIds?.length || 0} authors`
        : [record.id, record.role, record.category, record.alumni ? "Alumni" : ""]
            .filter(Boolean)
            .join(" · ") || `Record ${index + 1}`;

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
    const name = document.createElement("strong");
    name.textContent = `${index + 1}. ${titleStr}`;
    const meta = document.createElement("small");
    meta.textContent = metaStr;
    row.append(name, meta);
    rowsWrap.append(row);
  });

  if (!collection.length) {
    rowsWrap.append(emptyState("No records yet.", "Use the add button to create the first one."));
  } else if (visibleCount === 0) {
    rowsWrap.append(emptyState("No matching records.", "Clear the search filter to see all items."));
  }

  list.append(rowsWrap);
  layout.append(list);

  const record = activeRecord();
  if (record) {
    layout.append(createEditor(record, recordTitle(record, selectedIndex), true));
  } else {
    layout.append(emptyState("Select a record", "Choose an item from the list to edit its details."));
  }
  workspace.append(layout);
}

function createListSearchBox() {
  const wrap = document.createElement("div");
  wrap.className = "list-search-bar";
  const input = document.createElement("input");
  input.type = "search";
  input.placeholder = "Filter list…";
  input.value = listFilterQuery;
  input.setAttribute("aria-label", "Filter records in list");
  input.addEventListener("input", () => {
    const cursorPos = input.selectionStart;
    listFilterQuery = input.value.trim().toLowerCase();
    renderResource();
    const nextInput = workspace.querySelector(".list-search-bar input");
    if (nextInput) {
      nextInput.focus();
      if (typeof cursorPos === "number") {
        nextInput.setSelectionRange(cursorPos, cursorPos);
      }
    }
  });
  wrap.append(input);
  return wrap;
}

function descriptionFor(resource) {
  const descriptions = {
    principalInvestigator: "Edit the lead profile used across the home and profile pages.",
    coDirectors: "Manage co-director profiles, badges, and public biographies.",
    externalAdvisors: "Manage the external advisor profiles shown on the site.",
    researchers: "Manage researcher profiles, ordering, alumni status, and profile details.",
    projects: "Manage active projects, descriptions, banners, status, and project teams.",
    upcomingProjects: "Manage upcoming work and the project preview cards.",
    publications: "Manage published papers by year and their author links.",
    submittedPublications: "Manage papers currently listed as under review.",
    certificates: "Manage certificate details, categories, and uploaded images.",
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
    add.textContent =
      activeResource.kind === "papers"
        ? "+ Add paper"
        : `+ Add ${activeResource.label.replace(/s$/, "").toLowerCase()}`;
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
    option.textContent = `${year.year} (${year.items?.length || 0})`;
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
    yearInput.style.maxWidth = "86px";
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
    removeYear.textContent = "Remove";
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

function moveRecord(delta) {
  const collection = activeCollection();
  const targetIndex = selectedIndex + delta;
  if (targetIndex < 0 || targetIndex >= collection.length) return;
  const [moved] = collection.splice(selectedIndex, 1);
  collection.splice(targetIndex, 0, moved);
  selectedIndex = targetIndex;
  markDirty();
  renderResource();
}

function duplicateRecord() {
  const collection = activeCollection();
  const record = activeRecord();
  if (!record) return;
  const copy = structuredClone(record);
  if (typeof copy.id === "string" && copy.id) {
    copy.id = `${copy.id}_copy`;
  }
  if (typeof copy.name === "string" && copy.name) {
    copy.name = `${copy.name} (Copy)`;
  }
  collection.splice(selectedIndex + 1, 0, copy);
  selectedIndex += 1;
  markDirty();
  renderResource();
}

function createEditor(record, titleText, isCollectionItem) {
  const editor = document.createElement("section");
  editor.className = "editor";
  const head = document.createElement("div");
  head.className = "editor-head";
  const titleGroup = document.createElement("div");
  const title = document.createElement("h2");
  title.textContent = titleText;
  const hint = document.createElement("p");
  hint.textContent = "Changes stay in draft until you click Save changes (or press Ctrl+S).";
  titleGroup.append(title, hint);
  head.append(titleGroup);

  if (isCollectionItem) {
    const collection = activeCollection();
    const itemActions = document.createElement("div");
    itemActions.className = "item-order-actions";

    const upBtn = document.createElement("button");
    upBtn.type = "button";
    upBtn.className = "button button-compact";
    upBtn.textContent = "↑ Up";
    upBtn.title = "Move item earlier in list";
    upBtn.disabled = selectedIndex <= 0;
    upBtn.addEventListener("click", () => moveRecord(-1));

    const downBtn = document.createElement("button");
    downBtn.type = "button";
    downBtn.className = "button button-compact";
    downBtn.textContent = "↓ Down";
    downBtn.title = "Move item later in list";
    downBtn.disabled = selectedIndex >= collection.length - 1;
    downBtn.addEventListener("click", () => moveRecord(1));

    const dupBtn = document.createElement("button");
    dupBtn.type = "button";
    dupBtn.className = "button button-compact";
    dupBtn.textContent = "Duplicate";
    dupBtn.addEventListener("click", duplicateRecord);

    itemActions.append(upBtn, downBtn, dupBtn);
    head.append(itemActions);
  }

  editor.append(head);

  const fields = document.createElement("div");
  fields.className = "fields";
  renderObjectChildren(record, [], fields);
  editor.append(fields);

  if (isCollectionItem) {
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

function isImagePathField(key) {
  return ["image", "banner"].includes(String(key).toLowerCase());
}

function isColorField(key, value) {
  return String(key).toLowerCase() === "color" && typeof value === "string";
}

function renderImageUploadField(value, path, key, container) {
  const field = document.createElement("div");
  field.className = "field image-field";

  const title = document.createElement("span");
  title.className = "field-label";
  title.textContent = labelFor(key);

  const row = document.createElement("div");
  row.className = "image-field-row";

  const previewWrap = document.createElement("div");
  previewWrap.className = "image-preview-box";
  const previewImg = document.createElement("img");
  const updatePreview = (srcVal) => {
    const clean = String(srcVal || "").trim();
    if (clean && !/^https?:\/\//i.test(clean)) {
      previewImg.src = `../${clean.replace(/^\/+/, "")}`;
      previewImg.hidden = false;
      previewWrap.classList.remove("empty");
    } else if (clean) {
      previewImg.src = clean;
      previewImg.hidden = false;
      previewWrap.classList.remove("empty");
    } else {
      previewImg.removeAttribute("src");
      previewImg.hidden = true;
      previewWrap.classList.add("empty");
    }
  };
  previewImg.alt = "Preview";
  previewImg.addEventListener("error", () => {
    previewImg.hidden = true;
    previewWrap.classList.add("empty");
  });
  previewWrap.append(previewImg);
  updatePreview(value);

  const controls = document.createElement("div");
  controls.className = "image-field-controls";

  const input = document.createElement("input");
  input.type = "text";
  input.placeholder = "images/example.webp";
  input.value = value == null ? "" : String(value);
  input.addEventListener("input", () => {
    setValueAtPath(path, input.value);
    updatePreview(input.value);
    markDirty();
  });

  const actions = document.createElement("div");
  actions.className = "image-upload-actions";

  const fileInput = document.createElement("input");
  fileInput.type = "file";
  fileInput.accept = ".webp,.png,.jpg,.jpeg,.gif,image/webp,image/png,image/jpeg,image/gif";
  fileInput.hidden = true;

  const uploadBtn = document.createElement("button");
  uploadBtn.type = "button";
  uploadBtn.className = "button button-compact";
  uploadBtn.textContent = "Upload image…";
  uploadBtn.addEventListener("click", () => fileInput.click());

  const hint = document.createElement("small");
  hint.className = "field-hint";
  hint.textContent = "WebP, PNG, JPG, or GIF up to 2 MiB";

  fileInput.addEventListener("change", async () => {
    const selectedFile = fileInput.files && fileInput.files[0];
    if (!selectedFile) return;
    if (selectedFile.size > 2 * 1024 * 1024) {
      showNotice("Please choose an image under 2 MiB.", true);
      fileInput.value = "";
      return;
    }
    uploadBtn.disabled = true;
    uploadBtn.textContent = "Uploading…";
    try {
      const formData = new FormData();
      formData.append("image", selectedFile);
      const res = await requestJson(`${adminApi}?action=upload`, {
        method: "POST",
        headers: { "X-CSRF-Token": csrfToken },
        body: formData,
      });
      input.value = res.path;
      setValueAtPath(path, res.path);
      updatePreview(res.path);
      markDirty();
      showNotice(`Uploaded ${res.path}. Click Save changes to publish.`);
    } catch (uploadErr) {
      showNotice(uploadErr.message, true);
    } finally {
      uploadBtn.disabled = false;
      uploadBtn.textContent = "Upload image…";
      fileInput.value = "";
    }
  });

  actions.append(uploadBtn, fileInput, hint);
  controls.append(input, actions);
  row.append(previewWrap, controls);
  field.append(title, row);
  container.append(field);
}

function renderColorField(value, path, key, container) {
  const field = document.createElement("label");
  field.className = "field";
  const title = document.createElement("span");
  title.className = "field-label";
  title.textContent = labelFor(key);

  const row = document.createElement("div");
  row.className = "color-picker-row";

  const swatch = document.createElement("input");
  swatch.type = "color";
  swatch.className = "color-swatch";
  swatch.value = /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#3158b7";

  const text = document.createElement("input");
  text.type = "text";
  text.value = value || "#3158b7";

  swatch.addEventListener("input", () => {
    text.value = swatch.value;
    setValueAtPath(path, swatch.value);
    markDirty();
  });
  text.addEventListener("input", () => {
    if (/^#[0-9a-fA-F]{6}$/.test(text.value.trim())) {
      swatch.value = text.value.trim();
    }
    setValueAtPath(path, text.value);
    markDirty();
  });

  row.append(swatch, text);
  field.append(title, row);
  container.append(field);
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
    add.className = "button button-compact array-add";
    add.textContent = `+ Add ${labelFor(key).toLowerCase()}`;
    add.addEventListener("click", () => {
      const array = valueAtPath(path);
      array.push(defaultArrayItem(key));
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
    button.className = "button button-compact";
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
    label.className = "field checkbox-field";
    const input = document.createElement("input");
    input.type = "checkbox";
    input.checked = value;
    input.addEventListener("change", () => {
      setValueAtPath(path, input.checked);
      markDirty();
    });
    const title = document.createElement("span");
    title.className = "field-label";
    title.textContent = labelFor(key);
    label.append(input, title);
    container.append(label);
    return;
  }

  if (isImagePathField(key)) {
    renderImageUploadField(value, path, key, container);
    return;
  }

  if (isColorField(key, value)) {
    renderColorField(value, path, key, container);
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
  const input = document.createElement(
    typeof value === "number" ? "input" : isLongText(key, value) ? "textarea" : "input",
  );
  if (typeof value === "number") input.type = "number";
  input.value = value == null ? "" : String(value);
  input.addEventListener("input", () => {
    const nextValue =
      typeof value === "number" && input.value !== "" ? Number(input.value) : input.value;
    setValueAtPath(path, nextValue);
    markDirty();
  });
  field.append(title, input);
  container.append(field);
}

function selectOptionsFor(key) {
  if (activeResource.kind === "papers" && key === "type") {
    return [
      ["journal", "Journal"],
      ["conference", "Conference"],
    ];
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
  return (
    activeResource.key === "projects" &&
    path[0] === "team" &&
    ["principalInvestigator", "externalAdvisors", "teamLeads", "teamMembers"].includes(key)
  );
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
  return (
    ["bio", "description", "text", "experience", "recognitions"].includes(
      String(key).toLowerCase(),
    ) ||
    (typeof value === "string" && value.length > 150)
  );
}

function labelFor(key) {
  return String(key)
    .replace(/([a-z])([A-Z])/g, "$1 $2")
    .replace(/[_-]/g, " ")
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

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
  let year = new Date().getFullYear();
  while (years.some((entry) => String(entry.year) === String(year))) year += 1;
  year = String(year);
  years.unshift({ year, items: [] });
  selectedYearIndex = 0;
  selectedIndex = -1;
  markDirty();
  renderResource();
}

function deleteRecord() {
  const record = activeRecord();
  const title = recordTitle(record, selectedIndex);
  if (!window.confirm(`Delete “${title}”? This will be published when you click Save changes.`)) {
    return;
  }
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
  const countPapers = (collection) =>
    (collection.years || []).reduce((count, year) => count + year.items.length, 0);

  workspace.innerHTML = `
    <p class="intro">Manage the content displayed across the public DHMAI-NetRG research group website.</p>
    <div class="stats">
      <button type="button" class="stat-card stat-card-btn" data-jump="researchers"><span>People</span><strong>${members.length}</strong><small>PI, advisors, co-directors &amp; researchers</small></button>
      <button type="button" class="stat-card stat-card-btn" data-jump="projects"><span>Projects</span><strong>${siteData.projects.length + siteData.upcomingProjects.length}</strong><small>${siteData.projects.length} ongoing · ${siteData.upcomingProjects.length} upcoming</small></button>
      <button type="button" class="stat-card stat-card-btn" data-jump="publications"><span>Published papers</span><strong>${countPapers(siteData.publications)}</strong><small>Journals &amp; conferences</small></button>
      <button type="button" class="stat-card stat-card-btn" data-jump="submittedPublications"><span>Under review</span><strong>${countPapers(siteData.submittedPublications)}</strong><small>Active submissions</small></button>
      <button type="button" class="stat-card stat-card-btn" data-jump="certificates"><span>Certificates</span><strong>${siteData.certificates.length}</strong><small>Awards &amp; gallery items</small></button>
    </div>
    <div class="overview-panels">
      <section class="panel">
        <h2>Direct image uploads &amp; ordering</h2>
        <p>Open any member, project, or certificate to upload WebP/PNG/JPG images directly to the server with live previews, reorder items with ↑ / ↓ buttons, and press <strong>Ctrl+S</strong> anytime to publish your edits.</p>
      </section>
      <section class="panel">
        <h2>Git &amp; backup safety</h2>
        <p>Every save automatically backs up the previous live version. Pushing code or CSS updates via Git preserves your dashboard edits, while <strong>Export JSON</strong> and <strong>Import JSON</strong> keep your repository seed file in sync whenever needed.</p>
      </section>
    </div>`;

  workspace.querySelectorAll("[data-jump]").forEach((card) => {
    card.addEventListener("click", () => {
      const target = resources.find((r) => r.key === card.dataset.jump);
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
    <div class="overview-panels">
      <section class="panel">
        <h2>Restore previous content backup</h2>
        <p>Every time you save changes (or sync a modified <code>data/site-content.json</code> from Git), the previous live version is stored privately as <code>site-content.json.previous.json</code>.</p>
        <div style="margin-top: 16px;">
          <button id="restore-backup-btn" type="button" class="button" ${hasBackup ? "" : "disabled"}>
            ${hasBackup ? "Restore previous saved version" : "No backup file available yet"}
          </button>
        </div>
      </section>

      <section class="panel">
        <h2>Change administrator password</h2>
        <p>Update the password for <strong>${adminUsername || "your admin account"}</strong>. Passwords must be at least 12 characters.</p>
        <form id="password-form" class="fields" style="margin-top: 16px; max-width: 440px;">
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
    restoreBtn.addEventListener("click", async () => {
      if (
        !window.confirm(
          "Restore the previous saved content version? Your current live content will become the new backup.",
        )
      ) {
        return;
      }
      restoreBtn.disabled = true;
      try {
        const result = await requestJson(`${adminApi}?action=restore`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: "{}",
        });
        siteData = result.data;
        hasBackup = Boolean(result.hasBackup);
        isDirty = false;
        updateSaveState();
        renderSecurityView();
        refreshNavigationCounts();
        showNotice("Restored previous content backup.");
      } catch (err) {
        showNotice(err.message, true);
        restoreBtn.disabled = false;
      }
    });
  }

  const pwForm = document.getElementById("password-form");
  if (pwForm) {
    pwForm.addEventListener("submit", async (event) => {
      event.preventDefault();
      const formData = new FormData(pwForm);
      const payload = Object.fromEntries(formData.entries());
      const submitBtn = pwForm.querySelector("button");
      submitBtn.disabled = true;
      try {
        const result = await requestJson(`${adminApi}?action=password`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
          body: JSON.stringify(payload),
        });
        csrfToken = result.csrfToken;
        pwForm.reset();
        showNotice("Administrator password updated.");
      } catch (err) {
        showNotice(err.message, true);
      } finally {
        submitBtn.disabled = false;
      }
    });
  }
}

function validateBeforeSave(data) {
  const groups = [
    ["Principal investigator", [data.team?.principalInvestigator]],
    ["External advisors", data.team?.externalAdvisors || []],
    ["Co-directors", data.team?.coDirectors || []],
    ["Researchers", data.team?.researchers || []],
  ];
  const memberIds = new Set();
  for (const [groupName, list] of groups) {
    for (let i = 0; i < list.length; i += 1) {
      const m = list[i];
      if (!m || !String(m.id || "").trim() || !String(m.name || "").trim()) {
        return `${groupName} item #${i + 1} requires both an ID and a Name.`;
      }
      if (!/^[A-Za-z0-9_-]+$/.test(m.id)) {
        return `Member ID "${m.id}" may only contain letters, numbers, underscores, and hyphens.`;
      }
      if (memberIds.has(m.id)) {
        return `Duplicate member ID "${m.id}". Every person must have a unique ID.`;
      }
      memberIds.add(m.id);
    }
  }

  const pageIds = new Set(memberIds);
  for (const [label, col] of [
    ["Projects", data.projects || []],
    ["Upcoming projects", data.upcomingProjects || []],
  ]) {
    for (let i = 0; i < col.length; i += 1) {
      const p = col[i];
      if (!p || !String(p.id || "").trim() || !String(p.name || "").trim()) {
        return `${label} item #${i + 1} requires both an ID and a Name.`;
      }
      if (!/^[A-Za-z0-9_-]+$/.test(p.id)) {
        return `Project ID "${p.id}" may only contain letters, numbers, underscores, and hyphens.`;
      }
      if (pageIds.has(p.id)) {
        return `Duplicate ID "${p.id}". Project IDs cannot collide with member or other project IDs.`;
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
      if (!yKey) return `${label} has a year entry with an empty year value.`;
      if (seenYears.has(yKey)) return `${label} has duplicate entries for year ${yKey}.`;
      seenYears.add(yKey);
      for (let i = 0; i < (yr.items || []).length; i += 1) {
        const paper = yr.items[i];
        if (!String(paper.text || "").trim()) {
          return `${label} (${yKey}) paper #${i + 1} is missing citation text.`;
        }
      }
    }
  }

  for (let i = 0; i < (data.certificates || []).length; i += 1) {
    const c = data.certificates[i];
    if (!String(c.title || "").trim() || !String(c.event || "").trim() || !String(c.recipient || "").trim() || !String(c.date || "").trim()) {
      return `Certificate #${i + 1} requires Title, Event, Recipient, and Date.`;
    }
  }

  return null;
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
  const validationError = validateBeforeSave(siteData);
  if (validationError) {
    showNotice(validationError, true);
    return;
  }

  const saveButton = document.getElementById("save");
  saveButton.disabled = true;
  saveButton.textContent = "Saving…";
  try {
    const res = await requestJson(`${adminApi}?action=save`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRF-Token": csrfToken },
      body: JSON.stringify({ data: siteData }),
    });
    hasBackup = Boolean(res.hasBackup);
    isDirty = false;
    updateSaveState();
    refreshNavigationCounts();
    showNotice("Changes saved and published.");
  } catch (error) {
    showNotice(error.message, true);
    saveButton.disabled = false;
  } finally {
    saveButton.textContent = "Save changes";
  }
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
    showNotice("Imported JSON into editor. Review and click Save changes to publish.");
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
  noticeTimer = window.setTimeout(() => notice.classList.remove("visible"), 4500);
}

window.addEventListener("beforeunload", (event) => {
  if (!isDirty) return;
  event.preventDefault();
  event.returnValue = "";
});

initialize();
