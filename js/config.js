var websiteData = null;
var previousTabId = "homepage";

function escapeHtml(value) {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function closeSidebar() {
  const sidebar = document.getElementById("tabs");
  if (sidebar) sidebar.classList.remove("show");
}

function toggleSidebar() {
  const sidebar = document.getElementById("tabs");
  if (sidebar) sidebar.classList.toggle("show");
}

function togglePubMenu(forceOpen) {
  const menu = document.getElementById("pubMenu");
  const button = document.getElementById("publicationsMenuButton");
  if (!menu) return;

  const shouldOpen =
    typeof forceOpen === "boolean"
      ? forceOpen
      : !menu.classList.contains("open");

  menu.classList.toggle("open", shouldOpen);
  if (button) {
    button.setAttribute("aria-expanded", String(shouldOpen));
  }
}

function resolveNavHighlightTab(tabName) {
  if (
    [
      "homepage",
      "ListPub",
      "ListSub",
      "WorkinProg",
      "CertificatesPage",
      "AlumniPage",
      "AboutPage",
    ].includes(tabName)
  ) {
    return tabName;
  }

  if (websiteData) {
    const isProject =
      (websiteData.projects || []).some((p) => p.id === tabName) ||
      (websiteData.upcomingProjects || []).some((p) => p.id === tabName);
    if (isProject) return "WorkinProg";

    const allMembers = [
      websiteData.team.principalInvestigator,
      ...(websiteData.team.coDirectors || []),
      ...(websiteData.team.externalAdvisors || []),
      ...(websiteData.team.researchers || []),
    ].filter(Boolean);
    const member = allMembers.find((m) => m.id === tabName);
    if (member) {
      return member.alumni ? "AlumniPage" : "homepage";
    }
  }

  return null;
}

function openTab(evt, tabName, pushState = true) {
  const target = document.getElementById(tabName);
  if (!target) return;

  const currentActive = document.querySelector(".tabcontent.active");
  if (currentActive && currentActive.id !== tabName) {
    previousTabId = currentActive.id;
  }

  history.replaceState(
    Object.assign({}, history.state, {
      tab: currentActive ? currentActive.id : tabName,
      scrollY: window.scrollY,
    }),
    "",
    window.location.hash || "",
  );

  const tabcontent = document.getElementsByClassName("tabcontent");
  for (let i = 0; i < tabcontent.length; i += 1) {
    tabcontent[i].style.display = "none";
    tabcontent[i].classList.remove("active");
  }

  const tablinks = document.getElementsByClassName("tablinks");
  for (let i = 0; i < tablinks.length; i += 1) {
    tablinks[i].classList.remove("active");
  }

  target.style.display = "block";
  target.classList.add("active");

  const navTab = resolveNavHighlightTab(tabName);
  const matchingBtn = navTab
    ? document.querySelector(`#tabs .tablinks[data-tab="${navTab}"]`)
    : null;

  if (matchingBtn) {
    matchingBtn.classList.add("active");
  } else if (
    evt &&
    evt.currentTarget &&
    evt.currentTarget.classList?.contains("tablinks")
  ) {
    evt.currentTarget.classList.add("active");
  }

  if (tabName === "ListPub" || tabName === "ListSub") {
    togglePubMenu(true);
  }

  closeSidebar();

  if (pushState) {
    history.pushState({ tab: tabName, scrollY: 0 }, "", "#" + tabName);
    window.scrollTo({ top: 0, behavior: "instant" });
  }
}

window.addEventListener("popstate", function (event) {
  const tab =
    (event.state && event.state.tab) ||
    window.location.hash.replace("#", "") ||
    "homepage";
  if (document.getElementById(tab)) {
    openTab(null, tab, false);
    setTimeout(function () {
      window.scrollTo({
        top: (event.state && event.state.scrollY) || 0,
        behavior: "instant",
      });
    }, 0);
  }
});

document.addEventListener("keydown", function (event) {
  if (event.key === "Escape") {
    closeSidebar();
  }
});

window.addEventListener(
  "scroll",
  function () {
    const btn = document.getElementById("backToTop");
    if (btn) {
      btn.classList.toggle("visible", window.scrollY > 420);
    }
  },
  { passive: true },
);

function badgePillStyle(hexColor) {
  const clean = String(hexColor || "").trim();
  if (/^#[0-9a-fA-F]{6}$/.test(clean)) {
    return `background-color: ${clean}18; color: ${clean}; border: 1px solid ${clean}3d;`;
  }
  return `background-color: var(--brand-50); color: var(--brand-700); border: 1px solid var(--brand-100);`;
}

function createMemberCard(member, onClick = true) {
  const clickable = onClick
    ? `onclick="openTab(event, '${escapeHtml(member.id)}')" style="cursor: pointer;" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openTab(event,'${escapeHtml(member.id)}');}"`
    : "";

  const badges =
    member.badges && member.badges.length > 0
      ? `<div class="member-badges">${member.badges
          .map(
            (badge) =>
              `<span class="member-badge-pill" style="${badgePillStyle(badge.color)}">${escapeHtml(badge.text)}</span>`,
          )
          .join("")}</div>`
      : "";

  const institution = member.institution
    ? `<div class="member-role">${escapeHtml(member.institution)}</div>`
    : "";

  const searchTokens = [
    member.name,
    member.role,
    member.institution,
    ...(member.badges || []).map((b) => b.text),
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  return `
    <div class="member-card" data-member-search="${escapeHtml(searchTokens)}">
      <div class="member-card-trigger" ${clickable}>
        <img src="${escapeHtml(member.image)}" alt="${escapeHtml(member.name)}" loading="lazy">
        <div class="member-name">${escapeHtml(member.name)}</div>
      </div>
      <div class="member-role">${escapeHtml(member.role)}</div>
      ${institution}
      ${badges}
      <div class="member-links">
        ${member.email ? `<a href="mailto:${escapeHtml(member.email)}" title="Email ${escapeHtml(member.name)}" aria-label="Email ${escapeHtml(member.name)}"><i class="fas fa-envelope"></i></a>` : ""}
        ${member.scholar ? `<a href="${escapeHtml(member.scholar)}" target="_blank" rel="noopener" title="Google Scholar" aria-label="Google Scholar"><i class="fa-brands fa-google-scholar"></i></a>` : ""}
        ${member.github ? `<a href="${escapeHtml(member.github)}" target="_blank" rel="noopener" title="GitHub" aria-label="GitHub"><i class="fa-brands fa-github"></i></a>` : ""}
        ${member.linkedin ? `<a href="${escapeHtml(member.linkedin)}" target="_blank" rel="noopener" title="LinkedIn" aria-label="LinkedIn"><i class="fa-brands fa-linkedin-in"></i></a>` : ""}
        ${member.website ? `<a href="${escapeHtml(member.website)}" target="_blank" rel="noopener" title="Website" aria-label="Website"><i class="fa-solid fa-globe"></i></a>` : ""}
      </div>
    </div>
  `;
}

function filterHomeMembers(query) {
  const normalized = String(query || "").trim().toLowerCase();
  const sections = document.querySelectorAll("#homepage .team-section");
  let totalVisible = 0;

  sections.forEach((section) => {
    const cards = section.querySelectorAll(".member-card");
    let sectionVisible = 0;
    cards.forEach((card) => {
      const haystack = card.getAttribute("data-member-search") || "";
      const match = !normalized || haystack.includes(normalized);
      card.style.display = match ? "" : "none";
      if (match) sectionVisible += 1;
    });
    section.style.display = sectionVisible > 0 ? "" : "none";
    totalVisible += sectionVisible;
  });

  const emptyEl = document.getElementById("homeMemberEmpty");
  if (emptyEl) {
    emptyEl.style.display = totalVisible === 0 ? "block" : "none";
  }
}

function homePage() {
  const homepage = document.getElementById("homepage");
  if (!homepage) return;

  const pi = websiteData.team.principalInvestigator;
  const cd = (websiteData.team.coDirectors || []).filter(
    (coDirector) => !coDirector.hideFromHome && !coDirector.alumni,
  );
  const advisors = websiteData.team.externalAdvisors || [];
  const activeResearchers = (websiteData.team.researchers || []).filter(
    (researcher) => !researcher.hideFromHome && !researcher.alumni,
  );

  homepage.innerHTML = `
    <div class="members-page home-team-page">
      <header class="home-intro-banner">
        <span class="home-eyebrow">DHMAI-NetRG · East West University</span>
        <h1 class="home-editorial-title">${escapeHtml(websiteData.about?.title || "DHMAI Network Research Group")}</h1>
        <p class="home-editorial-lead">
          Exploring Future Internet Architecture, Information-Centric Networking, lightweight IoT protocols, and edge intelligence.
        </p>
      </header>

      <div class="team-directory-bar" id="teamDirectoryHeading">
        <h2 class="section-title section-title-accent">Meet the Team</h2>
        <div class="search-input-wrap">
          <i class="fa-solid fa-magnifying-glass"></i>
          <input
            type="search"
            id="homeMemberSearch"
            placeholder="Search team members…"
            aria-label="Filter team members"
            oninput="filterHomeMembers(this.value)"
          />
        </div>
      </div>

      <section class="team-section">
        <div class="team-section-header">
          <h3 class="subsection-title">Principal Investigator</h3>
        </div>
        <div class="member-group member-group-principal">
          ${createMemberCard(pi)}
        </div>
      </section>

      <section class="team-section">
        <div class="team-section-header">
          <h3 class="subsection-title">External Advisors</h3>
        </div>
        <div class="member-group member-group-advisors">
          ${advisors.map((advisor) => createMemberCard(advisor)).join("")}
        </div>
      </section>

      ${
        cd.length > 0
          ? `
        <section class="team-section">
          <div class="team-section-header">
            <h3 class="subsection-title">Co-Directors</h3>
          </div>
          <div class="member-group member-group-co-directors">
            ${cd.map((coDirector) => createMemberCard(coDirector)).join("")}
          </div>
        </section>
      `
          : ""
      }

      <section class="team-section">
        <div class="team-section-header">
          <h3 class="subsection-title">Researchers</h3>
        </div>
        <div class="member-group member-group-researchers">
          ${activeResearchers.map((researcher) => createMemberCard(researcher)).join("")}
        </div>
      </section>

      <div id="homeMemberEmpty" class="filter-empty-state" style="display: none;">
        No team members match your search.
      </div>
    </div>
  `;
}

function createProjectList(projects) {
  return projects
    .map((projectId) => {
      const project = websiteData.projects.find((p) => p.id === projectId);
      if (!project) return "";

      const status = project.status
        ? project.status
            .map(
              (st) =>
                `<span class="member-badge-pill" style="margin-left: 0.5rem; ${badgePillStyle(st.color)}">${escapeHtml(st.text)}</span>`,
            )
            .join("")
        : "";

      return `<li class="profile-project-item" onclick="openTab(event, '${escapeHtml(project.id)}')" role="button" tabindex="0" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openTab(event,'${escapeHtml(project.id)}');}"><strong><u>${escapeHtml(project.name)}:</u></strong> ${escapeHtml(project.shortDescription)}${status}</li>`;
    })
    .join("");
}

function getProjectsForMember(memberId) {
  return websiteData.projects
    .filter((project) =>
      Object.values(project.team).some((memberIds) =>
        memberIds.includes(memberId),
      ),
    )
    .map((project) => project.id);
}

function ensurePageContainer(pageId) {
  let page = document.getElementById(pageId);
  if (!page) {
    page = document.createElement("div");
    page.id = pageId;
    page.className = "tabcontent";
    const host = document.getElementById("site-content") || document.body;
    host.appendChild(page);
  }
  return page;
}

function memberDetailPage(member) {
  const detailPage = ensurePageContainer(member.id);

  const isPrincipal = member.id === websiteData.team.principalInvestigator?.id;
  const isAdvisor = (websiteData.team.externalAdvisors || []).some(
    (advisor) => advisor.id === member.id,
  );
  const isCoDirector = (websiteData.team.coDirectors || []).some(
    (coDirector) => coDirector.id === member.id,
  );

  let roleTitle = member.alumni ? "Alumni Researcher" : "Research Assistant";
  if (isPrincipal) roleTitle = "Principal Investigator";
  else if (isAdvisor) roleTitle = "External Advisor";
  else if (isCoDirector) roleTitle = "Co-Director";

  const backTarget = member.alumni ? "AlumniPage" : "homepage";
  const backLabel = member.alumni ? "Back to Alumni" : "Back to Team";

  const badges =
    member.badges && member.badges.length > 0
      ? `<div class="member-badges">${member.badges
          .map(
            (badge) =>
              `<span class="member-badge-pill" style="${badgePillStyle(badge.color)}">${escapeHtml(badge.text)}</span>`,
          )
          .join("")}</div>`
      : "";

  const memberProjects = getProjectsForMember(member.id);
  const projectsSection =
    memberProjects.length > 0
      ? `
        <div class="profile-detail-block">
          <h3>${isPrincipal || isAdvisor ? "Current Projects" + (isAdvisor ? " with DHMAINetRG" : "") : "Research Projects"}</h3>
          <ul class="profile-list">
            ${createProjectList(memberProjects)}
          </ul>
        </div>
      `
      : "";

  const experienceSection =
    member.experience && member.experience.length > 0
      ? `
        <div class="profile-detail-block">
          <h3>Professional &amp; Academic Experience</h3>
          <ul class="profile-list">
            ${member.experience.map((exp) => `<li>${exp}</li>`).join("")}
          </ul>
        </div>
      `
      : "";

  const recognitionsSection =
    member.recognitions && member.recognitions.length > 0
      ? `
        <div class="profile-detail-block">
          <h3>Recognitions</h3>
          <ul class="profile-list">
            ${member.recognitions.map((rec) => `<li>${rec}</li>`).join("")}
          </ul>
        </div>
      `
      : "";

  const publicationsSection = `
    <div class="profile-detail-block">
      <h3>Publications</h3>
      <div class="papers" data-member-id="${escapeHtml(member.id)}"></div>
    </div>
  `;

  detailPage.innerHTML = `
    <div class="members-page">
      <div class="page-back-bar">
        <button type="button" class="back-nav-btn" onclick="openTab(event, '${backTarget}')">
          <i class="fa-solid fa-arrow-left"></i>
          <span>${backLabel}</span>
        </button>
      </div>

      <section class="profile-hero-card">
        <div class="profile-avatar-wrap">
          <img src="${escapeHtml(member.image)}" alt="${escapeHtml(member.name)}">
        </div>
        <div class="profile-hero-info">
          <span class="profile-eyebrow">${escapeHtml(roleTitle)}</span>
          <h1>${escapeHtml(member.name)}</h1>
          <div class="profile-subtitle">
            ${escapeHtml(member.role)}${member.institution ? ` · ${escapeHtml(member.institution)}` : ""}
          </div>
          ${badges}
          <div class="member-links">
            ${member.email ? `<a href="mailto:${escapeHtml(member.email)}" title="Email"><i class="fas fa-envelope"></i></a>` : ""}
            ${member.scholar ? `<a href="${escapeHtml(member.scholar)}" target="_blank" rel="noopener" title="Google Scholar"><i class="fa-brands fa-google-scholar"></i></a>` : ""}
            ${member.github ? `<a href="${escapeHtml(member.github)}" target="_blank" rel="noopener" title="GitHub"><i class="fa-brands fa-github"></i></a>` : ""}
            ${member.linkedin ? `<a href="${escapeHtml(member.linkedin)}" target="_blank" rel="noopener" title="LinkedIn"><i class="fa-brands fa-linkedin-in"></i></a>` : ""}
            ${member.website ? `<a href="${escapeHtml(member.website)}" target="_blank" rel="noopener" title="Website"><i class="fa-solid fa-globe"></i></a>` : ""}
          </div>
        </div>
      </section>

      ${member.bio ? `<div class="profile-bio-card">${member.bio}</div>` : ""}

      <div class="profile-sections-stack">
        ${projectsSection}
        ${experienceSection}
        ${recognitionsSection}
        ${publicationsSection}
      </div>
    </div>
  `;
}

function loadPapers() {
  const publicationRecords = [
    ...(websiteData.publications?.years || []).flatMap((yearData) =>
      yearData.items.map((paper) => ({ ...paper, year: yearData.year })),
    ),
    ...(websiteData.submittedPublications?.years || []).flatMap((yearData) =>
      yearData.items.map((paper) => ({
        ...paper,
        year: yearData.year,
        submitted: true,
      })),
    ),
  ];
  const membersById = new Map(
    [
      websiteData.team.principalInvestigator,
      ...(websiteData.team.coDirectors || []),
      ...websiteData.team.externalAdvisors,
      ...websiteData.team.researchers,
    ].map((member) => [member.id, member]),
  );

  document.querySelectorAll(".papers[data-member-id]").forEach((container) => {
    const memberId = container.getAttribute("data-member-id");
    const filtered = publicationRecords.filter((paper) =>
      paper.memberIds?.includes(memberId),
    );

    if (filtered.length === 0) {
      container.innerHTML = `<p style="color: var(--slate-500); font-size: 0.92rem;">No publications listed yet.</p>`;
      return;
    }

    const byYear = {};
    filtered.forEach((paper) => {
      if (!byYear[paper.year]) byYear[paper.year] = [];
      byYear[paper.year].push(paper);
    });

    const sortedYears = Object.keys(byYear).sort((a, b) => Number(b) - Number(a));
    let html = "";
    let counter = 1;

    sortedYears.forEach((year) => {
      html += `<h4 style="margin: 1.15rem 0 0.45rem; color: var(--brand-800); font-size: 0.92rem; font-weight: 700;">${escapeHtml(year)}</h4><ul class="profile-list">`;
      byYear[year].forEach((paper) => {
        let text = paper.text;
        const member = membersById.get(memberId);
        const highlightNames = [
          ...(paper.highlightForMember?.[memberId] || []),
          ...(member ? [member.name] : []),
        ];
        highlightNames.forEach((name) => {
          text = text.replaceAll(name, `<strong>${name}</strong>`);
        });

        const typePill = paper.submitted
          ? `<span class="paper-type-pill paper-type-review">Under Review</span>`
          : paper.type === "journal"
            ? `<span class="paper-type-pill paper-type-journal">Journal</span>`
            : `<span class="paper-type-pill paper-type-conference">Conference</span>`;

        const submissionLabel =
          paper.submitted && !/\[(submitted|under review)\]/i.test(paper.text)
            ? " <em>[Under Review]</em>"
            : "";
        html += `<li><strong style="color: var(--brand-700); margin-right: 0.35rem;">[${counter++}]</strong> ${typePill}${text}${submissionLabel}</li>`;
      });
      html += "</ul>";
    });

    container.innerHTML = html;
  });
}

function validateWebsiteData() {
  const members = [
    websiteData.team.principalInvestigator,
    ...(websiteData.team.coDirectors || []),
    ...websiteData.team.externalAdvisors,
    ...websiteData.team.researchers,
  ];
  const memberIds = new Set(members.map((member) => member.id));
  if (memberIds.size !== members.length) {
    console.error("Member IDs must be unique.");
  }

  websiteData.projects.forEach((project) => {
    Object.entries(project.team).forEach(([role, assignedMemberIds]) => {
      assignedMemberIds.forEach((memberId) => {
        if (!memberIds.has(memberId)) {
          console.error(
            `Unknown member ID "${memberId}" in project "${project.id}" (${role}).`,
          );
        }
      });
    });
  });

  [
    ...(websiteData.publications?.years || []),
    ...(websiteData.submittedPublications?.years || []),
  ].forEach((yearData) => {
    yearData.items.forEach((paper) => {
      if (!Array.isArray(paper.memberIds)) {
        console.error(`Publication is missing memberIds: "${paper.text}".`);
        return;
      }

      paper.memberIds.forEach((memberId) => {
        if (!memberIds.has(memberId)) {
          console.error(
            `Unknown member ID "${memberId}" on publication "${paper.text}".`,
          );
        }
      });
    });
  });
}

function allMemberPage() {
  const pi = websiteData.team.principalInvestigator;
  const coDirectors = websiteData.team.coDirectors || [];
  const advisors = websiteData.team.externalAdvisors;
  const researchers = websiteData.team.researchers;

  validateWebsiteData();
  memberDetailPage(pi);
  coDirectors.forEach((coDirector) => memberDetailPage(coDirector));
  advisors.forEach((advisor) => memberDetailPage(advisor));
  researchers.forEach((researcher) => memberDetailPage(researcher));
  loadPapers();
}

async function loadWebsiteData() {
  const response = await fetch("api/content.php", { cache: "no-store" });
  const payload = await response.json();

  if (!response.ok || !payload.ok || !payload.data) {
    throw new Error(payload.error || "The site content could not be loaded.");
  }

  websiteData = payload.data;
}
