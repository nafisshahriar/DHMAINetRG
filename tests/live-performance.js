const path = require("node:path");
const { performance } = require("node:perf_hooks");

const baseUrl = process.env.SITE_URL;
const maxP95Ms = Number(process.env.SITE_MAX_P95_MS || 2000);

if (!baseUrl) {
  console.error("Set SITE_URL to the deployed HTTPS origin before running this check.");
  process.exit(2);
}

const origin = new URL(baseUrl);
if (origin.protocol !== "https:") {
  console.error("Live admin/performance checks require an HTTPS SITE_URL.");
  process.exit(2);
}
if (!Number.isFinite(maxP95Ms) || maxP95Ms <= 0) {
  console.error("SITE_MAX_P95_MS must be a positive number.");
  process.exit(2);
}

function p95(values) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1];
}

async function fetchMeasured(url, parseJson = false) {
  const start = performance.now();
  const response = await fetch(url, { cache: "no-store" });
  const body = await response.arrayBuffer();
  const elapsedMs = performance.now() - start;
  if (!response.ok) throw new Error(`${url} returned HTTP ${response.status}`);

  let payload;
  if (parseJson) {
    payload = JSON.parse(Buffer.from(body).toString("utf8"));
    if (!payload.ok) throw new Error(`${url} returned an unsuccessful API response`);
  }
  return { elapsedMs, bytes: body.byteLength, payload, headers: response.headers };
}

async function mapLimit(values, limit, callback) {
  const results = new Array(values.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, values.length) }, async () => {
    while (next < values.length) {
      const index = next++;
      results[index] = await callback(values[index]);
    }
  }));
  return results;
}

function imagePaths(data) {
  const members = [
    data.team.principalInvestigator,
    ...data.team.coDirectors,
    ...data.team.externalAdvisors,
    ...data.team.researchers,
  ];
  return [...new Set([
    ...members.map((member) => member.image),
    ...data.projects.map((project) => project.banner),
    ...data.upcomingProjects.map((project) => project.banner),
    data.about.banner,
    ...data.certificates.map((certificate) => certificate.image),
  ].filter(Boolean))];
}

function localFileReferences(html, pageUrl) {
  return [...new Set([...html.matchAll(/(?:src|href)="([^"]+\.[a-z0-9]+(?:[?#][^"]*)?)"/gi)]
    .map((match) => match[1])
    .filter((source) => !/^(?:https?:)?\/\//i.test(source))
    .map((source) => new URL(source.split(/[?#]/, 1)[0], pageUrl).toString()))];
}

async function main() {
  const pageUrl = new URL("/", origin);
  const contentUrl = new URL("/api/content.php", origin);
  const adminUrl = new URL("/admin/", origin);
  const adminStatusUrl = new URL("/api/admin.php?action=status", origin);
  const [publicHtml, adminHtml] = await Promise.all([
    fetch(pageUrl).then((response) => response.text()),
    fetch(adminUrl).then((response) => response.text()),
  ]);
  const staticAssets = [...new Set([
    ...localFileReferences(publicHtml, pageUrl),
    ...localFileReferences(adminHtml, adminUrl),
  ])];

  const pageSamples = [];
  const contentSamples = [];
  for (let attempt = 0; attempt < 5; attempt += 1) {
    pageSamples.push(await fetchMeasured(pageUrl));
    contentSamples.push(await fetchMeasured(contentUrl, true));
  }
  const adminPage = await fetchMeasured(adminUrl);
  const adminStatus = await fetchMeasured(adminStatusUrl, true);
  if (typeof adminStatus.payload.authenticated !== "boolean" ||
      typeof adminStatus.payload.setupRequired !== "boolean") {
    throw new Error("Admin status API returned an invalid response shape.");
  }
  const cookie = adminStatus.headers.get("set-cookie") || "";
  if (!/httponly/i.test(cookie) || !/secure/i.test(cookie) || !/samesite=strict/i.test(cookie)) {
    throw new Error("Admin session cookie is missing Secure, HttpOnly, or SameSite=Strict flags.");
  }
  if (!/no-store/i.test(adminStatus.headers.get("cache-control") || "")) {
    throw new Error("Admin status responses must not be cached.");
  }

  const blockedSave = await fetch(new URL("/api/admin.php?action=save", origin), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ data: {} }),
  });
  if (blockedSave.status !== 401) {
    throw new Error(`Unauthenticated admin save should return 401, got ${blockedSave.status}.`);
  }

  const seedResponse = await fetch(new URL("/data/site-content.json", origin));
  if (![403, 404].includes(seedResponse.status)) {
    throw new Error(`Seed content must not be web-accessible; got HTTP ${seedResponse.status}.`);
  }

  const data = contentSamples[contentSamples.length - 1].payload.data;
  if (!data || !Array.isArray(data.certificates)) {
    throw new Error("Content API returned an invalid site content shape.");
  }
  const assets = imagePaths(data);
  const imageResults = await mapLimit(assets, 6, async (asset) => {
    const safePath = path.posix.normalize(asset.replace(/\\/g, "/"));
    if (safePath.startsWith("../") || safePath.startsWith("/")) {
      throw new Error(`Unsafe image path in content: ${asset}`);
    }
    return fetchMeasured(new URL(safePath, origin));
  });
  const staticAssetResults = await mapLimit(staticAssets, 6, (asset) => fetchMeasured(asset));

  const apiP95 = p95(contentSamples.map((sample) => sample.elapsedMs));
  const pageP95 = p95(pageSamples.map((sample) => sample.elapsedMs));
  const largestImage = imageResults.reduce((largest, asset) => Math.max(largest, asset.bytes), 0);
  const totalImages = imageResults.reduce((total, asset) => total + asset.bytes, 0);
  const staticBytes = staticAssetResults.reduce((total, asset) => total + asset.bytes, 0);
  const contentBytes = contentSamples[contentSamples.length - 1].bytes;
  if (!/no-store/i.test(contentSamples[0].headers.get("cache-control") || "")) {
    throw new Error("Content API responses must not be cached.");
  }

  console.log(JSON.stringify({
    origin: origin.origin,
    checks: {
      publicPageStatus: "ok",
      contentApiStatus: "ok",
      adminPageStatus: "ok",
      adminStatusApi: "ok",
      referencedImages: assets.length,
      localStaticAssets: staticAssets.length,
    },
    performance: {
      publicPageP95Ms: Number(pageP95.toFixed(1)),
      contentApiP95Ms: Number(apiP95.toFixed(1)),
      contentPayloadBytes: contentBytes,
      adminPageBytes: adminPage.bytes,
      staticAssetBytes: staticBytes,
      imageBytesTotal: totalImages,
      largestImageBytes: largestImage,
      p95BudgetMs: maxP95Ms,
    },
  }, null, 2));

  if (pageP95 > maxP95Ms || apiP95 > maxP95Ms) {
    throw new Error(`Page/API p95 exceeded the ${maxP95Ms} ms budget.`);
  }
  if (contentBytes > 128 * 1024) {
    throw new Error(`Content API payload is ${contentBytes} bytes; budget is 128 KiB.`);
  }
  if (largestImage > 2 * 1024 * 1024) {
    throw new Error(`A referenced image is larger than 2 MiB (${largestImage} bytes).`);
  }
  if (totalImages > 16 * 1024 * 1024) {
    throw new Error(`Referenced images total ${totalImages} bytes; budget is 16 MiB.`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
