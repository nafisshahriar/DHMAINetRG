function alumniPage() {
  const alumniPageElement = document.getElementById("AlumniPage");
  if (!alumniPageElement) return;

  const alumni = [
    ...(websiteData.team.coDirectors || []),
    ...websiteData.team.researchers,
  ].filter((member) => member.alumni);

  alumniPageElement.innerHTML = `
    <div class="members-page">
      <h1 class="section-title section-title-accent">Alumni</h1>
      <p style="max-width: 620px; margin: 0.85rem auto 2rem; color: var(--slate-500); font-size: 0.95rem;">
        Former DHMAI-NetRG researchers and contributors continuing their academic and industry journeys.
      </p>
      ${
        alumni.length > 0
          ? `<div class="member-group">${alumni.map((member) => createMemberCard(member)).join("")}</div>`
          : `<div class="filter-empty-state">No alumni profiles listed yet.</div>`
      }
    </div>
  `;
}
