function createComingSoonPage(project) {
  const projectDiv = ensurePageContainer(project.id);

  projectDiv.innerHTML = `
    <div class="members-page">
      <div class="page-back-bar">
        <button type="button" class="back-nav-btn" onclick="openTab(event, 'WorkinProg')">
          <i class="fa-solid fa-arrow-left"></i>
          <span>Research Projects</span>
        </button>
      </div>

      <div class="coming-soon-container">
        <div class="coming-soon-content">
          <p class="coming-soon-eyebrow">Upcoming Initiative</p>
          <h1 class="coming-soon-title">${escapeHtml(project.name)}</h1>
          <p class="coming-soon-description">${escapeHtml(project.shortDescription || project.description || "")}</p>
          <span class="coming-soon-note">Documentation and results in preparation</span>
        </div>
      </div>
    </div>
  `;
}

function allUpcomingProjectPages() {
  if (websiteData.upcomingProjects && websiteData.upcomingProjects.length > 0) {
    websiteData.upcomingProjects.forEach((project) => {
      createComingSoonPage(project);
    });
  }
}
