function toggleSidebar() {
  document.getElementById("tabs").classList.toggle("show");
  document.addEventListener("click", function (event) {
    const sidebar = document.getElementById("tabs");
    const hamburger = document.getElementById("hamburger");
    // Only run on mobile
    if (window.innerWidth <= 768) {
      if (
        sidebar.classList.contains("show") &&
        !sidebar.contains(event.target) &&
        !hamburger.contains(event.target)
      ) {
        sidebar.classList.remove("show");
      }
    }
  });
}

function openTab(evt, tabName, pushState = true) {
  var i, tabcontent, tablinks;
  tabcontent = document.getElementsByClassName("tabcontent");

  // Save scroll position for current tab before switching
  history.replaceState(
    Object.assign({}, history.state, { scrollY: window.scrollY }),
    "",
    window.location.hash || "",
  );

  // Always scroll to top when switching tab normally
  if (pushState) {
    window.scrollTo({ top: 0, behavior: "instant" });
  }

  for (i = 0; i < tabcontent.length; i++) {
    tabcontent[i].style.display = "none";
  }
  tablinks = document.getElementsByClassName("tablinks");
  for (i = 0; i < tablinks.length; i++) {
    tablinks[i].className = tablinks[i].className.replace(" active", "");
  }
  document.getElementById(tabName).style.display = "block";
  if (evt && evt.currentTarget) {
    evt.currentTarget.className += " active";
  }
  // Only push state if not handling popstate
  if (pushState) {
    history.pushState({ tab: tabName }, "", "#" + tabName);
  }
}

window.addEventListener("popstate", function (event) {
  let tab =
    (event.state && event.state.tab) ||
    window.location.hash.replace("#", "") ||
    "homepage";
  if (document.getElementById(tab)) {
    openTab(null, tab, false); // Show tab even if no button found
    // Restore previous scroll position if available
    setTimeout(function () {
      window.scrollTo({
        top: (event.state && event.state.scrollY) || 0,
        behavior: "instant",
      });
    }, 0);
  }
});

// Function to create member card
function createMemberCard(member, onClick = true) {
  const clickable = onClick
    ? `onclick="openTab(event, '${member.id}')" style="cursor: pointer;"`
    : "";

  const badges = member.badges
    ? member.badges
        .map(
          (badge) =>
            `<div class="member-role"><mark style="background-color:${badge.color}; color: white; padding: 0.1em 0.3em 0.1em 0.25em; border-radius: 0.25rem;">${badge.text}</mark></div>`,
        )
        .join("")
    : "";

  const institution = member.institution
    ? `<div class="member-role">${member.institution}</div>`
    : "";

  return `
        <div class="member-card">
            <div ${clickable}>
                <img src="${member.image}" alt="${member.name}">
                <div class="member-name">${member.name}</div>
            </div>
            <div class="member-role">${member.role}</div>
            ${institution}
            ${badges}
            <div class="member-links">
                <a href="mailto:${member.email}" target="_blank" rel="noopener"><i class="fas fa-envelope"></i></a>
                ${member.scholar ? `<a href="${member.scholar}" target="_blank" rel="noopener"><i class="fa-brands fa-google-scholar"></i></a>` : ""}
                ${member.github ? `<a href="${member.github}" target="_blank" rel="noopener"><i class="fa-brands fa-github"></i></a>` : ""}
                ${member.linkedin ? `<a href="${member.linkedin}" target="_blank" rel="noopener"><i class="fa-brands fa-linkedin"></i></a>` : ""}
                ${member.website ? `<a href="${member.website}" target="_blank" rel="noopener"><i class="fa-solid fa-globe"></i></a>` : ""}
            </div>
        </div>
    `;
}

// Function to homepage
// function homePage() {
//   const homepage = document.getElementById("homepage");
//   if (!homepage) return;

//   const pi = websiteData.team.principalInvestigator;
//   const advisors = websiteData.team.externalAdvisors;
//   const researchers = websiteData.team.researchers;

//   homepage.innerHTML = `
//         <div class="spacing"></div>
//         <div class="members-page">
//             <h1 class="section-title" style="color:#2c50b1;">Meet the Team</h1>
            
//             <h2 class="subsection-title">Principal Investigator</h2>
//             <br>
//             <div class="member-group">
//                 ${createMemberCard(pi)}
//             </div>
            
//             <br>
//             <h2 class="subsection-title">External Advisor</h2>
//             <br>
//             <div class="member-group">
//                 ${advisors.map((advisor) => createMemberCard(advisor)).join("")}
//             </div>
            
//             <br>
//             <h2 class="subsection-title">Researchers</h2>
//             <br>
//             <div class="member-group">
//                 ${researchers
//                   .filter((r) => !r.hideFromHome)
//                   .map((researcher) => createMemberCard(researcher))
//                   .join("")}
//             </div>
//         </div>
//     `;
// }

function homePage() {
  const homepage = document.getElementById("homepage");

  if (!homepage) {
    return;
  }

  const pi = websiteData.team.principalInvestigator;
  const cd = websiteData.team.coDirectors || [];
  const advisors = websiteData.team.externalAdvisors;
  const researchers = websiteData.team.researchers;

  homepage.innerHTML = `
    <div class="spacing"></div>

    <div class="members-page home-team-page">

      <h1 class="section-title">
        Meet the Team
      </h1>

      <section class="team-section">
        <h2 class="subsection-title">
          Principal Investigator
        </h2>

        <div class="member-group member-group-principal">
          ${createMemberCard(pi)}
        </div>
        <br>
      </section>
     
      <section class="team-section">
        <h2 class="subsection-title">
          External Advisor
        </h2>
        <br>
        <div class="member-group member-group-advisors">
          ${advisors
            .map((advisor) => createMemberCard(advisor))
            .join("")}
        </div>
        <br>
      </section>

      <section class="team-section">
        <h2 class="subsection-title">
          Co-Directors
        </h2>
        <br>
        <div class="member-group member-group-co-directors">
          ${cd
            .filter(
              (coDirector) =>
                !coDirector.hideFromHome && !coDirector.alumni,
            )
            .map((coDirector) => createMemberCard(coDirector))
            .join("")}
        </div>
        <br>
      </section>


      <section class="team-section">
        <h2 class="subsection-title">
          Researchers
        </h2>
        <br>
        <div class="member-group member-group-researchers">
          ${researchers
            .filter(
              (researcher) =>
                !researcher.hideFromHome && !researcher.alumni,
            )
            .map((researcher) => createMemberCard(researcher))
            .join("")}
        </div>
      </section>

    </div>
  `;
}

// Function to create project list
function createProjectList(projects) {
  return projects
    .map((projectId) => {
      const project = websiteData.projects.find((p) => p.id === projectId);
      if (!project) return "";
      console.log("project : ", project.status);

      const status = project.status
        ? project.status
            .map(
              (st) =>
                `<mark style="background-color:${st.color}; color: white; padding: 0.1em 0.3em 0.1em 0.25em; margin-left: 0.5em; border-radius: 0.25rem;">${st.text}</mark>`,
            )
            .join("")
        : "";

      return `<li onclick="openTab(event, '${project.id}')" style="cursor: pointer;"><strong><u>${project.name}:</u> ${project.shortDescription}</strong>${status}</li>`;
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

// Function to individual member detail page
function memberDetailPage(member) {
  let detailPage = document.getElementById(member.id);
  if (!detailPage) {
    detailPage = document.createElement("div");
    detailPage.id = member.id;
    detailPage.className = "tabcontent";
    document.body.appendChild(detailPage);
  }

  const isPrincipal = member.id === "DHMAI";
  const isAdvisor = ["DRI", "DMG"].includes(member.id);
  const isCoDirector = (websiteData.team.coDirectors || []).some(
    (coDirector) => coDirector.id === member.id,
  );

  let roleTitle = "Research Assistant";
  if (isPrincipal) roleTitle = "Principal Investigator";
  else if (isAdvisor) roleTitle = "External Advisor";
  else if (isCoDirector) roleTitle = "Co-Director";

  const badges = member.badges
    ? member.badges
        .map(
          (badge) =>
            `<div class="member-role"><mark style="background-color:${badge.color}; color: white; padding: 0.1em 0.3em 0.1em 0.25em; border-radius: 0.25rem;">${badge.text}</mark></div>`,
        )
        .join("")
    : "";

  const institution = member.institution
    ? `<div class="member-role">${member.institution}</div>`
    : "";

  const memberProjects = getProjectsForMember(member.id);
  const projectsSection =
    memberProjects.length > 0
      ? `
        <h3 style="color: #2c50b1;" class="subsection-title">📚 ${isPrincipal || isAdvisor ? "Current Projects" + (isAdvisor ? " with DHMAINetRG" : "") : "Projects"}:</h3>
        <ul>
            ${createProjectList(memberProjects)}
        </ul>
        <br>
    `
      : "";

  const experienceSection =
    member.experience && member.experience.length > 0
      ? `
        <h3 style="color: #2c50b1;" class="subsection-title">💼 Professional Experience:</h3>
        <ul>
            ${member.experience.map((exp) => `<li>${exp}</li>`).join("")}
        </ul>
        <br>
    `
      : "";

  const recognitionsSection =
    member.recognitions && member.recognitions.length > 0
      ? `
        <h3 style="color: #2c50b1;" class="subsection-title">🏆 Recognitions:</h3>
        <ul>
            ${member.recognitions.map((rec) => `<li>${rec}</li>`).join("")}
        </ul>
        <br>
    `
      : "";

  const publicationsSection = `
  <h3 style="color: #2c50b1;" class="subsection-title">
    📄 Publications:
  </h3>

  <div class="papers" data-member-id="${member.id}"></div>
`;

  detailPage.innerHTML = `
        <div class="spacing"></div>
        <div class="members-page">
            <h2 class="subsection-title" style="color: #2c50b1;">${roleTitle}</h2>
            <br>
            <div class="member-group">
                <div class="member-card">
                    <img src="${member.image}" alt="${member.name}">
                    <div class="member-name">${member.name}</div>
                    <div class="member-role">${member.role}</div>
                    ${institution}
                    ${badges}
                    <div class="member-links">
                        <a href="mailto:${member.email}"><i class="fas fa-envelope"></i></a>
                        ${member.scholar ? `<a href="${member.scholar}"><i class="fa-brands fa-google-scholar"></i></a>` : ""}
                        ${member.github ? `<a href="${member.github}"><i class="fa-brands fa-github"></i></a>` : ""}
                        ${member.linkedin ? `<a href="${member.linkedin}"><i class="fa-brands fa-linkedin"></i></a>` : ""}
                        ${member.website ? `<a href="${member.website}"><i class="fa-solid fa-globe"></i></a>` : ""}
                    </div>
                </div>
            </div>

            <br>
            <p style="text-align: left;">${member.bio || ""}</p>

            <div class="manual-section" style="text-align: left; max-width: 95vw; margin: 2em auto; background: #f8f9fa; border-radius: 8px; padding: 2em; box-shadow: 0 2px 8px rgba(0,0,0,0.05);">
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
      container.innerHTML = "<p>No publications yet</p>";
      return;
    }

    const byYear = {};
    filtered.forEach((paper) => {
      if (!byYear[paper.year]) byYear[paper.year] = [];
      byYear[paper.year].push(paper);
    });

    const sortedYears = Object.keys(byYear).sort((a, b) => b - a);
    let html = "";
    let counter = 1;

    sortedYears.forEach((year) => {
      html += `<h4 style="margin-top:1em;">${year} :</h4><ul>`;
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

        const submissionLabel =
          paper.submitted && !/\[(submitted|under review)\]/i.test(paper.text)
            ? " <em>[Under Review]</em>"
            : "";
        html += `<li>[${counter++}] ${text}${submissionLabel}</li>`;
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

// all member detail pages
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

var websiteData = null;

async function loadWebsiteData() {
  const response = await fetch("api/content.php", { cache: "no-store" });
  const payload = await response.json();

  if (!response.ok || !payload.ok || !payload.data) {
    throw new Error(payload.error || "The site content could not be loaded.");
  }

  websiteData = payload.data;
}
