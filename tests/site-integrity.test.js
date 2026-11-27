const assert = require("node:assert/strict");
const { spawnSync } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");
const { performance } = require("node:perf_hooks");
const { test } = require("node:test");

const root = path.resolve(__dirname, "..");
const contentPath = path.join(root, "data", "site-content.json");
const content = JSON.parse(fs.readFileSync(contentPath, "utf8"));
const publicHtml = fs.readFileSync(path.join(root, "index.html"), "utf8");
const adminHtml = fs.readFileSync(path.join(root, "admin", "index.html"), "utf8");
const members = [
  content.team.principalInvestigator,
  ...content.team.coDirectors,
  ...content.team.externalAdvisors,
  ...content.team.researchers,
];
const memberIds = new Set(members.map((member) => member.id));

function assertUnique(values, label) {
  assert.equal(new Set(values).size, values.length, `${label} must be unique`);
}

function assertLocalImage(imagePath, label) {
  assert.equal(typeof imagePath, "string", `${label} image path must be a string`);
  assert.ok(imagePath.length > 0, `${label} image path must not be empty`);
  assert.ok(!/^(?:https?:)?\/\//i.test(imagePath), `${label} should use a local image`);
  const resolved = path.resolve(root, imagePath);
  assert.ok(resolved.startsWith(`${root}${path.sep}`), `${label} image path must stay in the repository`);
  const image = fs.statSync(resolved);
  assert.ok(image.isFile(), `${label} image should exist: ${imagePath}`);
  assert.ok(image.size <= 2 * 1024 * 1024, `${label} image exceeds the 2 MiB image budget: ${imagePath}`);
}

function localSourceReferences(html) {
  return [...html.matchAll(/(?:src|href)="([^"]+\.[a-z0-9]+(?:[?#][^"]*)?)"/gi)]
    .map((match) => match[1])
    .filter((source) => !/^(?:https?:)?\/\//i.test(source))
    .map((source) => source.split(/[?#]/, 1)[0]);
}

test("site content contains every managed section and usable collections", () => {
  for (const key of [
    "team",
    "projects",
    "upcomingProjects",
    "publications",
    "submittedPublications",
    "certificates",
    "about",
    "contact",
  ]) {
    assert.ok(Object.hasOwn(content, key), `Missing managed content section: ${key}`);
  }

  assert.ok(content.team.principalInvestigator);
  assert.ok(content.about.title && content.about.description);
  assert.ok(Array.isArray(content.about.researchDomains));
  assert.ok(content.contact.name && content.contact.email);
  for (const group of ["coDirectors", "externalAdvisors", "researchers"]) {
    assert.ok(Array.isArray(content.team[group]), `team.${group} must be an array`);
  }
  for (const collection of ["projects", "upcomingProjects", "certificates"]) {
    assert.ok(Array.isArray(content[collection]), `${collection} must be an array`);
  }
});

test("member and page IDs are valid and unique", () => {
  const ids = members.map((member) => member.id);
  assert.ok(members.every((member) => typeof member.name === "string" && member.name.trim()));
  assert.ok(ids.every((id) => /^[A-Za-z0-9_-]+$/.test(id)), "Member IDs must be safe page identifiers");
  assertUnique(ids, "Member IDs");

  const pageIds = [
    ...ids,
    ...content.projects.map((project) => project.id),
    ...content.upcomingProjects.map((project) => project.id),
  ];
  assert.ok(pageIds.every((id) => typeof id === "string" && /^[A-Za-z0-9_-]+$/.test(id)));
  assertUnique(pageIds, "Page IDs across people and projects");
});

test("projects and publication authors reference existing members", () => {
  for (const project of content.projects) {
    assert.ok(project.team && typeof project.team === "object", `${project.id} needs a team`);
    for (const role of ["principalInvestigator", "externalAdvisors", "teamLeads", "teamMembers"]) {
      assert.ok(Array.isArray(project.team[role]), `${project.id}.team.${role} must be an array`);
      for (const id of project.team[role]) {
        assert.ok(memberIds.has(id), `${project.id}.team.${role} references missing member ${id}`);
      }
    }
  }

  for (const collection of ["publications", "submittedPublications"]) {
    const years = content[collection].years;
    assert.ok(Array.isArray(years), `${collection}.years must be an array`);
    assertUnique(years.map((entry) => String(entry.year)), `${collection} years`);
    for (const year of years) {
      assert.ok(Array.isArray(year.items), `${collection}/${year.year} must have an items array`);
      for (const paper of year.items) {
        assert.ok(["journal", "conference"].includes(paper.type), "Paper type must be supported");
        assert.ok(typeof paper.text === "string" && paper.text.trim(), "Paper citation must not be empty");
        assert.ok(Array.isArray(paper.memberIds), "Every paper must include memberIds");
        for (const id of paper.memberIds) {
          assert.ok(memberIds.has(id), `${collection}/${year.year} references missing member ${id}`);
        }
      }
    }
  }
});

test("local image references resolve to files", () => {
  const imagePaths = [];
  for (const member of members) assertLocalImage(member.image, `Member ${member.id}`);
  for (const project of [...content.projects, ...content.upcomingProjects]) {
    if (project.banner) {
      assertLocalImage(project.banner, `Project ${project.id}`);
      imagePaths.push(project.banner);
    }
  }
  imagePaths.push(...members.map((member) => member.image));
  if (content.about.banner) {
    assertLocalImage(content.about.banner, "About page");
    imagePaths.push(content.about.banner);
  }
  for (const certificate of content.certificates) {
    assert.ok(certificate.title && certificate.event && certificate.recipient && certificate.date);
    assert.ok(["appreciation", "best_paper", "presentation", "participation", "other"].includes(certificate.category));
    if (certificate.image) {
      assertLocalImage(certificate.image, `Certificate ${certificate.title}`);
      imagePaths.push(certificate.image);
    }
  }
  const totalBytes = [...new Set(imagePaths)].reduce(
    (total, image) => total + fs.statSync(path.join(root, image)).size,
    0,
  );
  assert.ok(totalBytes <= 16 * 1024 * 1024, `Referenced images total ${(totalBytes / 1024 / 1024).toFixed(1)} MiB; budget is 16 MiB`);
});

test("projectPages.js looks up coDirectors in getMemberById", () => {
  const projectPagesSource = fs.readFileSync(path.join(root, "js", "projectPages.js"), "utf8");
  assert.match(projectPagesSource, /function\s+getMemberById[\s\S]*coDirectors/);
});

test("public and admin entrypoints include enhanced navigation and management controls", () => {
  for (const id of [
    "site-content",
    "homepage",
    "ListPub",
    "ListSub",
    "WorkinProg",
    "CertificatesPage",
    "AlumniPage",
    "AboutPage",
    "sidebar-overlay",
    "backToTop",
  ]) {
    assert.match(publicHtml, new RegExp(`id="${id}"`), `Public HTML missing #${id}`);
  }

  for (const id of ["import-json", "export-json", "discard-changes", "modal-root", "save", "logout"]) {
    assert.match(adminHtml, new RegExp(`id="${id}"`), `Admin HTML missing #${id}`);
  }

  const adminJs = fs.readFileSync(path.join(root, "admin", "admin.js"), "utf8");
  const adminPhp = fs.readFileSync(path.join(root, "api", "admin.php"), "utf8");
  for (const action of ["upload", "restore", "password", "save"]) {
    assert.match(adminJs, new RegExp(`action=${action}`), `admin.js missing ${action} integration`);
    assert.match(adminPhp, new RegExp(`\\$action\\s*===\\s*'${action}'`), `admin.php missing ${action} handler`);
  }
  for (const safetyFn of ["cascadeRenameMemberId", "openPublishReviewModal", "confirmDeleteMember"]) {
    assert.match(adminJs, new RegExp(`function\\s+${safetyFn}\\b`), `admin.js missing safety helper ${safetyFn}`);
  }
});

test("entrypoint asset references exist and admin is not linked publicly", () => {
  assert.doesNotMatch(publicHtml, /href=["'][^"']*admin/i, "The public site must not link to the admin route");
  assert.match(adminHtml, /name="robots" content="noindex, nofollow"/i);
  assert.match(fs.readFileSync(path.join(root, "data", ".htaccess"), "utf8"), /Require all denied/);

  for (const [label, html, base] of [
    ["public site", publicHtml, root],
    ["admin", adminHtml, path.join(root, "admin")],
  ]) {
    for (const source of localSourceReferences(html)) {
      assert.ok(fs.statSync(path.join(base, source)).isFile(), `${label} asset should exist: ${source}`);
    }
  }
});

test("client-side JavaScript parses", () => {
  const scriptFiles = [
    ...fs.readdirSync(path.join(root, "js"))
      .filter((name) => name.endsWith(".js"))
      .map((name) => path.join(root, "js", name)),
    path.join(root, "admin", "admin.js"),
  ];
  for (const file of scriptFiles) {
    const result = spawnSync(process.execPath, ["--check", file], { encoding: "utf8" });
    assert.equal(result.status, 0, `${path.relative(root, file)} syntax error:\n${result.stderr}`);
  }
});

test("content and entrypoint payloads remain within the static budget", () => {
  const files = [
    contentPath,
    path.join(root, "index.html"),
    path.join(root, "admin", "index.html"),
    ...fs.readdirSync(path.join(root, "js")).filter((name) => name.endsWith(".js"))
      .map((name) => path.join(root, "js", name)),
    ...fs.readdirSync(path.join(root, "css")).filter((name) => name.endsWith(".css"))
      .map((name) => path.join(root, "css", name)),
    path.join(root, "admin", "admin.js"),
    path.join(root, "admin", "admin.css"),
  ];
  const bytes = files.reduce((total, file) => total + fs.statSync(file).size, 0);
  assert.ok(bytes < 512 * 1024, `Initial content and source payload is ${(bytes / 1024).toFixed(1)} KiB; budget is 512 KiB`);

  const contentJson = fs.readFileSync(contentPath, "utf8");
  const parseStart = performance.now();
  for (let iteration = 0; iteration < 100; iteration += 1) {
    JSON.parse(contentJson);
  }
  const parseMs = performance.now() - parseStart;
  assert.ok(parseMs < 1000, `100 content parses took ${parseMs.toFixed(1)} ms; budget is 1000 ms`);
});

test("PHP syntax and backend smoke tests run when PHP CLI is installed", (context) => {
  const version = spawnSync("php", ["-v"], { encoding: "utf8" });
  if (version.error && version.error.code === "ENOENT") {
    context.skip("PHP CLI is not installed; run npm run test:php on a PHP 7.3+ runtime.");
    return;
  }
  assert.equal(version.status, 0, version.stderr || "PHP CLI could not start");

  const phpFiles = [
    ...fs.readdirSync(path.join(root, "api"))
      .filter((name) => name.endsWith(".php"))
      .map((name) => path.join(root, "api", name)),
    path.join(root, "tests", "php-smoke.php"),
  ];
  for (const file of phpFiles) {
    const result = spawnSync("php", ["-l", file], { encoding: "utf8" });
    assert.equal(result.status, 0, `${path.relative(root, file)} PHP syntax error:\n${result.stdout}\n${result.stderr}`);
  }

  for (const [mode, expected] of [
    ["unauthenticated", "Please sign in to continue."],
    ["invalid-csrf", "Your session expired."],
    ["valid-csrf", "Valid admin session checks passed."],
  ]) {
    const result = spawnSync("php", [path.join(root, "tests", "php-smoke.php"), mode], {
      cwd: root,
      encoding: "utf8",
    });
    assert.equal(result.status, 0, `${mode} auth check exited unexpectedly:\n${result.stderr}`);
    assert.match(result.stdout, new RegExp(expected.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  const smoke = spawnSync("php", [path.join(root, "tests", "php-smoke.php")], {
    cwd: root,
    encoding: "utf8",
  });
  assert.equal(smoke.status, 0, `${smoke.stdout}\n${smoke.stderr}`);
});
