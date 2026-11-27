function aboutPage() {
  const aboutPageDiv = document.getElementById("AboutPage");
  if (!aboutPageDiv) return;

  const about = websiteData.about || {};
  const contact = websiteData.contact || {};
  const researchDomains = about.researchDomains || [];

  const researchDomainsList =
    researchDomains.length > 0
      ? researchDomains
          .map(
            (domain) => `<li class="about-domain-item">${escapeHtml(domain)}</li>`,
          )
          .join("")
      : `<li class="about-empty-message">No research domains available.</li>`;

  aboutPageDiv.innerHTML = `
    <div class="members-page about-page">
      ${
        about.banner
          ? `
        <div class="banner-wrapper">
          <img
            src="${escapeHtml(about.banner)}"
            alt="${escapeHtml(about.title || "Research group")} banner"
            class="full-banner"
          >
        </div>
      `
          : ""
      }

      <section class="about-introduction">
        <h1 class="about-main-title">${escapeHtml(about.title || "About Us")}</h1>
        <p class="about-description">${about.description || ""}</p>
      </section>

      <div class="about-sections">
        <section class="about-block">
          <div class="about-block-head">
            <h2 class="about-section-title">Research Domains</h2>
          </div>
          <ul class="about-domain-list">
            ${researchDomainsList}
          </ul>
        </section>

        <div class="about-bottom-grid">
          <section class="about-block">
            <div class="about-block-head">
              <h2 class="about-section-title">Academic Profiles</h2>
            </div>
            <p class="about-publications-text">
              Complete citation indexes and publication records on external repositories.
            </p>
            <div class="about-scholar-links">
              ${
                about.scholarLinks?.googleScholar
                  ? `<a href="${escapeHtml(about.scholarLinks.googleScholar)}" target="_blank" rel="noopener noreferrer" class="about-scholar-link">Google Scholar ↗</a>`
                  : ""
              }
              ${
                about.scholarLinks?.dblp
                  ? `<a href="${escapeHtml(about.scholarLinks.dblp)}" target="_blank" rel="noopener noreferrer" class="about-scholar-link">DBLP ↗</a>`
                  : ""
              }
              ${
                about.scholarLinks?.researchGate
                  ? `<a href="${escapeHtml(about.scholarLinks.researchGate)}" target="_blank" rel="noopener noreferrer" class="about-scholar-link">ResearchGate ↗</a>`
                  : ""
              }
            </div>
          </section>

          <section class="about-block">
            <div class="about-block-head">
              <h2 class="about-section-title">Contact</h2>
            </div>
            <div class="about-contact-content">
              <p class="about-contact-name">${escapeHtml(contact.name || "")}</p>
              <p>${escapeHtml(contact.title || "")}</p>
              <p>${escapeHtml(contact.department || "")}</p>
              <p>${escapeHtml(contact.institution || "")}</p>
              <p>${escapeHtml(contact.location || "")}</p>
              ${
                contact.email
                  ? `<p class="about-contact-email"><a href="mailto:${escapeHtml(contact.email)}">${escapeHtml(contact.email)}</a></p>`
                  : ""
              }
            </div>
          </section>
        </div>
      </div>
    </div>
  `;
}
