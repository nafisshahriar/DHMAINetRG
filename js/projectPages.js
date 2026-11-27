function getMemberById(memberId) {
  const pi = websiteData.team.principalInvestigator;
  const coDirectors = websiteData.team.coDirectors || [];
  const advisors = websiteData.team.externalAdvisors;
  const researchers = websiteData.team.researchers;

  if (pi.id === memberId) return pi;

  const coDirector = coDirectors.find((c) => c.id === memberId);
  if (coDirector) return coDirector;

  const advisor = advisors.find((a) => a.id === memberId);
  if (advisor) return advisor;

  const researcher = researchers.find((r) => r.id === memberId);
  if (researcher) return researcher;

  return null;
}

function createProjectDetailPage(project) {
  const projectDiv = ensurePageContainer(project.id);
  const contact = websiteData.contact || {};

  const piMembers = project.team.principalInvestigator
    .map((id) => getMemberById(id))
    .filter(Boolean);
  const advisorMembers = project.team.externalAdvisors
    .map((id) => getMemberById(id))
    .filter(Boolean);
  const leadMembers = project.team.teamLeads
    .map((id) => getMemberById(id))
    .filter(Boolean);
  const teamMembers = project.team.teamMembers
    .map((id) => getMemberById(id))
    .filter(Boolean);

  const renderRoleGroup = (label, list) =>
    list.length > 0
      ? `
      <div class="team-section">
        <div class="team-section-header">
          <h3 class="subsection-title">${escapeHtml(label)}</h3>
        </div>
        <div class="member-group">
          ${list.map((member) => createMemberCard(member, true)).join("")}
        </div>
      </div>
    `
      : "";

  const statusBadges = project.status
    ? project.status
        .map(
          (s) =>
            `<span class="member-badge-pill" style="${badgePillStyle(s.color)}">${escapeHtml(s.text)}</span>`,
        )
        .join("")
    : "";

  projectDiv.innerHTML = `
    <div class="members-page">
      <div class="page-back-bar">
        <button type="button" class="back-nav-btn" onclick="openTab(event, 'WorkinProg')">
          <i class="fa-solid fa-arrow-left"></i>
          <span>Back to Research Projects</span>
        </button>
      </div>

      ${
        project.banner
          ? `
        <div class="banner-wrapper">
          <img src="${escapeHtml(project.banner)}" alt="${escapeHtml(project.name)} Banner" class="full-banner">
        </div>
      `
          : ""
      }

      <div style="text-align: left; margin-bottom: 1.75rem;">
        <div style="display: flex; align-items: center; flex-wrap: wrap; gap: 0.65rem; margin-bottom: 0.45rem;">
          <h1 class="section-title" style="margin: 0;">${escapeHtml(project.name)}</h1>
          ${statusBadges}
        </div>
        ${
          project.shortDescription
            ? `<p style="color: var(--brand-800); font-weight: 600; font-size: 0.98rem; margin-bottom: 0.7rem;">${escapeHtml(project.shortDescription)}</p>`
            : ""
        }
        <p style="color: var(--slate-700); line-height: 1.78;">${project.description || ""}</p>
      </div>

      <div class="manual-section" style="text-align: center !important;">
        <h2 class="section-title section-title-accent" style="font-size: 1.65rem; margin-bottom: 1.75rem;">Team ${escapeHtml(project.name)}</h2>
        ${renderRoleGroup(piMembers.length > 1 ? "Principal Investigators" : "Principal Investigator", piMembers)}
        ${renderRoleGroup(advisorMembers.length > 1 ? "External Advisors" : "External Advisor", advisorMembers)}
        ${renderRoleGroup(leadMembers.length > 1 ? "Team Leads" : "Team Lead", leadMembers)}
        ${renderRoleGroup("Team Members", teamMembers)}
      </div>

      <div class="manual-section">
        <h3 style="color: var(--brand-900); font-size: 1.08rem; margin-bottom: 0.5rem;">Contact</h3>
        <p style="color: var(--slate-600); font-size: 0.92rem; line-height: 1.7;">
          <strong style="color: var(--slate-900);">${escapeHtml(contact.name || "")}</strong>
          ${contact.title ? ` · ${escapeHtml(contact.title)}` : ""}
          ${contact.institution ? `, ${escapeHtml(contact.institution)}` : ""}
          ${contact.email ? `<br>Email: <a href="mailto:${escapeHtml(contact.email)}">${escapeHtml(contact.email)}</a>` : ""}
        </p>
      </div>
    </div>
  `;
}

function allProjectPages() {
  websiteData.projects.forEach((project) => {
    createProjectDetailPage(project);
  });
}
