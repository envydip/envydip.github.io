// resume.json -> index.html (wintermuted theme) + PDF (engineering theme)
// Usage: npm install --ignore-scripts && npm run build
import { execFileSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { render as renderWeb } from 'jsonresume-theme-wintermuted';
import engineering from 'jsonresume-theme-engineering';

const PDF = 'Navdeep_Singh_Dhillon_Resume.pdf';
const BROWSERS = [
  process.env.BROWSER_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge',
];

const resume = JSON.parse(readFileSync('resume.json', 'utf8'));
const { basics } = resume;
const place = basics.location.region;

const escape = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const bold = (s) => escape(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');

// Fail loudly if a theme update changes the markup we patch.
function patch(html, from, to) {
  if (!html.includes(from)) throw new Error(`Theme markup changed, not found: ${from}`);
  return html.replace(from, () => to);
}

// Both themes print "city, <something>" and turn a bare year into "Jan <year>".
const location = { ...basics.location, city: place, region: '', countryCode: '' };
const fixCommon = (html) =>
  patch(html, `${place}, <`, `${place}<`).replace(
    new RegExp(`Jan (${resume.education.flatMap((e) => [e.startDate, e.endDate]).filter((d) => /^\d{4}$/.test(d)).join('|')})`, 'g'),
    '$1',
  );

const work = resume.work.map((job) => ({ ...job, highlights: job.highlights.map(bold) }));

function buildWeb() {
  let html = fixCommon(renderWeb({ ...resume, basics: { ...basics, location }, work }));
  html = patch(html, '</title>', `</title>
    <meta name="description" content="${escape(basics.summary)}" />
    <link rel="canonical" href="${basics.url}/" />`);
  // Show job details by default; visitors can still switch to Summary.
  html = patch(html, "storedView || 'summary'", "storedView || 'detailed'");
  // The theme's header overflows on phones when the job title is long.
  html = patch(html, '</head>', `<style>@media (max-width: 640px) {
      .header-top, .header-name, .controls { flex-wrap: wrap; justify-content: flex-start; }
      .header-name, .header-name .label { min-width: 0; white-space: normal; }
    }</style>
  </head>`);
  html = patch(html, 'aria-label="Print resume" type="button" onclick="window.print()">&#9113; Print</button>',
    `aria-label="Download resume as PDF" type="button" onclick="document.getElementById('resume-pdf').click()">&#8595; PDF</button><a id="resume-pdf" href="${PDF}" download hidden></a>`);
  writeFileSync('index.html', html);
}

function buildPdf() {
  let html = fixCommon(engineering.render({
    ...resume,
    basics: { ...basics, location },
    work: work.map((job) => ({ ...job, position: `${job.position}, ${job.description}` })),
    education: resume.education.map((e) => ({ ...e, studyType: `${e.studyType} ${e.area}`, score: `Aggregate ${e.score}` })),
    awards: resume.awards.map((a) => ({ ...a, title: `${a.title}, ${a.awarder}` })),
  }));
  html = patch(html, '</h1>', `</h1><div class="centered">${escape(basics.label)}</div>`);
  const github = basics.profiles.find((p) => p.network === 'GitHub').url;
  html = patch(html, `<a href="${basics.url}">`,
    `<a href="${github}">${github.replace('https://', '')}</a></span><span class="vertical-separator"><a href="${basics.url}">`);

  const browser = BROWSERS.find((b) => b && existsSync(b));
  if (!browser) throw new Error('No Chrome or Edge found; set BROWSER_PATH');
  const tmp = mkdtempSync(join(tmpdir(), 'resume-'));
  try {
    const page = join(tmp, 'resume.html');
    writeFileSync(page, html);
    execFileSync(browser, ['--headless', '--disable-gpu', '--no-pdf-header-footer', `--user-data-dir=${join(tmp, 'profile')}`,
      `--print-to-pdf=${resolve(PDF)}`, pathToFileURL(page).href], { stdio: 'ignore', timeout: 45000 });
  } finally {
    rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  }
}

buildWeb();
buildPdf();
console.log(`Built index.html and ${PDF}`);
