function createProjectStatusBadges(status) {
  if (!status) return "";
  const statuses = Array.isArray(status) ? status : [status];
  return statuses
    .map((item) => {
      if (!item || !item.text) return "";
      return `<span class="member-badge-pill" style="${badgePillStyle(item.color)}">${escapeHtml(item.text)}</span>`;
    })
    .join("");
}

function createResearchProjectItem(project) {
  const statusBadges = createProjectStatusBadges(project.status);
  const searchTokens = [
    project.name,
    project.shortDescription,
    project.description,
    ...(Array.isArray(project.status)
      ? project.status.map((s) => s?.text)
      : [project.status?.text]),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return `
    <li
      class="research-project-item"
      data-project-search="${escapeHtml(searchTokens)}"
      onclick="openTab(event, '${escapeHtml(project.id)}')"
      tabindex="0"
      role="button"
      onkeydown="if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); openTab(event, '${escapeHtml(project.id)}'); }"
    >
      <div class="research-project-content">
        <div class="research-project-information">
          <div class="research-project-title-row">
            <span class="research-project-name">${escapeHtml(project.name)}</span>
            ${statusBadges ? `<div class="research-project-status">${statusBadges}</div>` : ""}
          </div>
          <p class="research-project-description">
            ${escapeHtml(project.shortDescription || "")}
          </p>
        </div>
        <span class="project-open-arrow" aria-hidden="true">→</span>
      </div>
    </li>
  `;
}

function createResearchProjectSection({
  title,
  projects,
  sectionType,
  emptyMessage,
}) {
  const projectList =
    projects && projects.length > 0
      ? projects.map((project) => createResearchProjectItem(project)).join("")
      : `<li class="research-project-empty">${escapeHtml(emptyMessage)}</li>`;

  return `
    <section class="research-project-section research-project-section-${sectionType}">
      <div class="research-project-section-head">
        <h2 class="research-project-section-title">${escapeHtml(title)}</h2>
      </div>
      <ul class="research-project-list">
        ${projectList}
      </ul>
    </section>
  `;
}

function filterResearchProjects(query) {
  const normalized = String(query || "").trim().toLowerCase();
  const sections = document.querySelectorAll("#WorkinProg .research-project-section");
  let totalVisible = 0;

  sections.forEach((section) => {
    const items = section.querySelectorAll(".research-project-item");
    if (!items.length) return;
    let visibleInSection = 0;
    items.forEach((item) => {
      const hay = item.getAttribute("data-project-search") || "";
      const match = !normalized || hay.includes(normalized);
      item.style.display = match ? "" : "none";
      if (match) visibleInSection += 1;
    });
    section.style.display = visibleInSection > 0 ? "" : "none";
    totalVisible += visibleInSection;
  });

  const empty = document.getElementById("projectSearchEmpty");
  if (empty) {
    empty.style.display = totalVisible === 0 && normalized ? "block" : "none";
  }
}

function workInProgressPage() {
  const workPage = document.getElementById("WorkinProg");
  if (!workPage) return;

  const ongoingProjects = websiteData.projects || [];
  const upcomingProjects = websiteData.upcomingProjects || [];

  const ongoingProjectsSection = createResearchProjectSection({
    title: "Ongoing Research Projects",
    projects: ongoingProjects,
    sectionType: "ongoing",
    emptyMessage: "No ongoing research projects available.",
  });

  const upcomingProjectsSection = createResearchProjectSection({
    title: "Upcoming Initiatives",
    projects: upcomingProjects,
    sectionType: "upcoming",
    emptyMessage: "No upcoming research projects available.",
  });

  workPage.innerHTML = `
    <div class="members-page research-projects-page">
      <div class="projects-top-header">
        <div>
          <h1 class="research-projects-main-title">Research Projects</h1>
          <p class="projects-main-subtitle">Testbeds, protocols, simulations, and frameworks developed by DHMAI-NetRG.</p>
        </div>
        <div class="search-input-wrap">
          <i class="fa-solid fa-magnifying-glass"></i>
          <input
            type="search"
            placeholder="Search projects…"
            aria-label="Search research projects"
            oninput="filterResearchProjects(this.value)"
          />
        </div>
      </div>

      <div class="research-project-sections">
        ${ongoingProjectsSection}
        ${upcomingProjectsSection}
      </div>

      <div id="projectSearchEmpty" class="filter-empty-state" style="display: none;">
        No projects match your search.
      </div>
    </div>
  `;
}
