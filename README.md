# DHMAINetRG

The website for the DHMAI Network Research Group. It contains information about
the research group, its members, projects, and publications.

## Admin dashboard

The private content manager is available at `/admin/` and is intentionally not
linked from the public site. It provides create, edit, and delete controls for
team profiles, projects, upcoming projects, published papers, under-review
papers, certificates, research information, and contact details. Click
**Save changes** to publish edits. Each save keeps the previous content file in
private storage as `site-content.json.previous.json`.

The dashboard requires PHP 7.3 or later, HTTPS, and PHP write access to a
private `site-private` directory beside `public_html`. The cPanel deployment
configuration deploys the dashboard, API, and initial content.

### First-time cPanel setup

1. Enable SSL/HTTPS for the website and deploy the repository.
2. In cPanel Terminal, create a one-time setup code outside the public web
   directory:

   ```sh
   mkdir -p "$HOME/site-private"
   chmod 700 "$HOME/site-private"
   php -r 'echo bin2hex(random_bytes(32));' > "$HOME/site-private/setup-token.txt"
   chmod 600 "$HOME/site-private/setup-token.txt"
   cat "$HOME/site-private/setup-token.txt"
   ```

3. Open `https://your-domain.example/admin/`, enter the setup code, and create
   the admin username and a strong password of at least 12 characters. The
   setup code is removed after the account is created.
4. Sign in at `/admin/` to manage the live site. The data and password hash are
   stored outside `public_html`; the admin session is protected with a
   same-site, HTTP-only cookie and CSRF token.

Do not put the setup code, password, or private `site-private` files in Git.
If PHP cannot write to the private directory, check the hosting account's
permissions and PHP error log; do not make private storage publicly readable.

### Managing content

- **Team:** Create and edit profiles. Member IDs must be unique and should stay
  stable because projects and papers refer to them. Set `alumni` to `true` to
  list a researcher under Alumni, and use `hideFromHome` to hide one from Home.
- **Projects:** Project IDs become their page identifiers. Add team member IDs
  to the project team lists; the IDs must match existing profiles.
- **Publications:** Add papers under a year, choose journal or conference, and
  enter the citation and author member IDs. Under-review papers are managed in
  their own section.
- **Certificates:** Add, edit, or remove gallery entries, including their
  category and image path.
- **About and contact:** Update the research group description, domains,
  academic profile links, and contact details.
- **Images:** Upload WebP, PNG, JPG, or GIF images (up to 2 MiB) directly from
  any image/banner field in `/admin/`, or upload files to the `images/` folder
  via cPanel/Git and enter a relative path such as `images/new-member.webp`.
- **Reordering, Backup & Account Security:** Reorder records with `↑ Up` / `↓ Down`,
  duplicate entries, import/export `site-content.json`, restore the previous
  saved backup, or change the administrator password under **Security & backup**.

The initial content is supplied by `data/site-content.json`. After first-time
setup, the live version is stored outside the public directory. Deploying code,
CSS, or image changes without modifying `data/site-content.json` preserves any
edits saved through `/admin/`. When a new Git commit updates `data/site-content.json`,
the site backs up the previous live data to `site-content.json.previous.json` and
syncs the updated repository file. Use **Export JSON** in the dashboard to download
the current live `site-content.json` whenever you want to commit online edits back
into Git.

## Local development

The public pages now load their content from `api/content.php`, so run the site
through PHP 7.3+ rather than opening `index.html` directly. For example, from
the repository root, use a PHP-capable local web server and open its site URL.
The admin API additionally requires HTTPS.

## Quality checks

- `npm test` checks content shape and relationships, local image and entrypoint
  references, JavaScript syntax, and initial payload/JSON parse budgets. It also
  runs PHP lint and storage/validation smoke tests when PHP CLI is installed.
- `npm run test:php` runs the backend content-validation and atomic-storage
  smoke tests on PHP 7.3+.
- For a deployed HTTPS site, set `SITE_URL` and run `npm run test:live`. This
  checks the public page, content API, admin page/status endpoint, referenced
  images and static assets, private seed-file access, unauthenticated write
  rejection, session-cookie/security headers, payload size, and page/API p95
  response times (2 seconds by default). It also caps each image at 2 MiB and
  all referenced images at 16 MiB. Override the p95 threshold with
  `SITE_MAX_P95_MS`.

PowerShell live check:

```powershell
$env:SITE_URL = "https://your-domain.example"
npm run test:live
```
