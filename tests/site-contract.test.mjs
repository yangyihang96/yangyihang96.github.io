import assert from "node:assert/strict";
import crypto from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import test from "node:test";
import vm from "node:vm";

const root = path.resolve(import.meta.dirname, "..");
const read = (file) => fs.readFileSync(path.join(root, file), "utf8");
const html = read("index.html");
const css = read("styles.css");
const script = read("script.js");
const themeInit = read("theme-init.js");
const resolvedProfile = JSON.parse(execFileSync("python3", ["tools/profile_data.py"], {cwd:root, encoding:"utf8"}));
// The generator owns the release version; tests read it rather than repeating it.
const version = read("tools/sync_site_content.py").match(/^VERSION = '(portfolio-v\d+-\d{8}(?:-r\d+)?)'$/m)?.[1];
const releaseDate = version?.match(/-(\d{4})(\d{2})(\d{2})(?:-r\d+)?$/)?.slice(1).join("-");
const linkedinUrl = "https://au.linkedin.com/in/henry-yang-9644382bb";
const githubUrl = "https://github.com/yangyihang96";
const sriSha384 = (source) =>
  "sha384-" + crypto.createHash("sha384").update(source).digest("base64");

test("generated JSON-LD preserves special text without allowing a script-element breakout", () => {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), "portfolio-jsonld-"));
  try {
    for (const name of ["content", "tools"]) fs.mkdirSync(path.join(directory, name));
    for (const name of ["index.html", "script.js", "styles.css", "theme-init.js", "_headers", "sitemap.xml", "content/profile.json", "tools/profile_data.py", "tools/sync_site_content.py"]) {
      fs.copyFileSync(path.join(root, name), path.join(directory, name));
    }
    const profile = JSON.parse(read("content/profile.json"));
    const hostileText = '</script><script>globalThis.unwanted = true</script><div title="x"> & 悉尼';
    profile.metadata.en.description = hostileText;
    fs.writeFileSync(path.join(directory, "content/profile.json"), JSON.stringify(profile));
    execFileSync("python3", ["tools/sync_site_content.py"], { cwd: directory });
    const generated = fs.readFileSync(path.join(directory, "index.html"), "utf8");
    const jsonLd = generated.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
    assert.equal(JSON.parse(jsonLd).description, hostileText);
    assert.doesNotMatch(jsonLd, /[<>&]/);
    assert.equal((generated.match(/<script\b/g) || []).length, (html.match(/<script\b/g) || []).length);
    const hash = crypto.createHash("sha256").update(jsonLd).digest("base64");
    assert.ok(generated.includes("sha256-" + hash));
    assert.ok(fs.readFileSync(path.join(directory, "_headers"), "utf8").includes("sha256-" + hash));
  } finally {
    fs.rmSync(directory, { recursive: true, force: true });
  }
});

// Exercise the actual browser functions with only their platform boundaries stubbed.
const browserFunction = (name, context) => {
  const start = script.indexOf(`const ${name} =`);
  assert.notEqual(start, -1);
  const end = script.indexOf("\n};", start) + 3;
  return vm.runInNewContext(script.slice(start, end) + `\n${name}`, context);
};

const sectionById = (id) => {
  const start = html.indexOf('<section id="' + id + '"');
  assert.notEqual(start, -1, "missing section #" + id);
  const end = html.indexOf("</section>", start);
  assert.notEqual(end, -1, "missing end for section #" + id);
  return html.slice(start, end);
};

const sectionByClass = (className) => {
  const start = html.indexOf('<section class="' + className);
  assert.notEqual(start, -1, "missing section ." + className);
  const end = html.indexOf("</section>", start);
  assert.notEqual(end, -1, "missing end for section ." + className);
  return html.slice(start, end);
};

const extractPdfText = () =>
  execFileSync(
    "python3",
    [
      "-c",
      [
        "from pypdf import PdfReader",
        "r=PdfReader('assets/Henry_Yang_Biomedical_Engineer_Resume.pdf')",
        "print('\\n'.join((p.extract_text() or '') for p in r.pages))",
      ].join("; "),
    ],
    { cwd: root, encoding: "utf8" }
  );

const extractDocxText = () =>
  execFileSync(
    "python3",
    [
      "-c",
      [
        "from docx import Document",
        "d=Document('assets/Henry_Yang_Biomedical_Engineer_Resume.docx')",
        "print('\\n'.join(p.text for p in d.paragraphs if p.text))",
      ].join("; "),
    ],
    { cwd: root, encoding: "utf8" }
  );

test("clipboard denial falls back, reports failure, and always restores focus and removes the field", async () => {
  for (const mode of ["modern", "denied", "missing", "false", "throws"]) {
    let removed = 0, focused = 0, fallback = 0;
    const textarea = { setAttribute() {}, select() {}, remove() { removed++; } };
    const document = {
      activeElement: { focus() { focused++; } },
      body: { append() {} },
      createElement: () => textarea,
      execCommand: () => {
        fallback++;
        if (mode === "throws") throw new Error("Unavailable");
        return mode !== "false";
      },
    };
    const navigator = mode === "missing" ? {} : { clipboard: { writeText: async () => {
      if (mode !== "modern") throw new Error("Denied");
    } } };
    const copy = browserFunction("copyTextToClipboard", { document, navigator });
    if (["false", "throws"].includes(mode)) await assert.rejects(copy("test@example.com"));
    else await copy("test@example.com");
    const expected = mode === "modern" ? 0 : 1;
    assert.equal(fallback, expected, mode);
    assert.equal(removed, expected, mode);
    assert.equal(focused, expected, mode);
    if (expected) assert.equal(textarea.value, "test@example.com");
  }
});

test("closing compact navigation returns focus only when its focused control would be hidden", () => {
  for (const [compact, inside, open, expected] of [
    [true, true, false, 1], [true, false, false, 0],
    [true, true, true, 0], [false, true, false, 0],
  ]) {
    let focused = 0;
    const attributes = {};
    const setMenuOpen = browserFunction("setMenuOpen", {
      compactMenuMedia: { matches: compact },
      document: { activeElement: {} },
      headerActions: { contains: () => inside },
      header: { classList: { toggle() {} } },
      menuToggle: { focus() { focused++; }, setAttribute(name, value) { attributes[name] = value; } },
      getActiveDictionary: () => ({ menu: { open: "Open", close: "Close" } }),
    });
    setMenuOpen(open);
    assert.equal(focused, expected);
    assert.equal(attributes["aria-expanded"], String(compact && open));
    assert.equal(attributes["aria-label"], compact && open ? "Close" : "Open");
  }
});

test("metadata and structured data target a Sydney biomedical field-service recruiter", () => {
  assert.match(html, /<title>Yihang \(Henry\) Yang \| Biomedical Field Service Engineer in Sydney<\/title>/);
  assert.match(html, /<meta name="description" content="Sydney-based Biomedical Field Service Engineer at Nova Biomedical Australia since July 2023/);
  assert.match(html, /<link rel="canonical" href="https:\/\/yangyihang96\.com\/">/);
  assert.ok(html.includes("theme-init.js?v=" + version));
  assert.ok(html.includes("styles.css?v=" + version));
  assert.ok(html.includes("script.js?v=" + version));

  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, "missing JSON-LD");
  const person = JSON.parse(match[1]);
  assert.equal(person.name, "Yihang (Henry) Yang");
  assert.equal(person.jobTitle, "Biomedical Field Service Engineer");
  assert.equal(person.address.addressLocality, "Sydney");
  assert.deepEqual(person.sameAs, [linkedinUrl, githubUrl]);
  ["Preventive maintenance", "Medical device repair", "Installation support"].forEach((term) =>
    assert.ok(person.knowsAbout.includes(term), term)
  );
});

test("document CSP keeps the static site surface constrained", () => {
  const csp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];
  const jsonLd = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)?.[1];
  assert.ok(csp);
  assert.ok(jsonLd);
  const hash = crypto.createHash("sha256").update(jsonLd).digest("base64");
  const directives = [
    "default-src 'self'",
    "base-uri 'self'",
    "object-src 'none'",
    "script-src-attr 'none'",
    "style-src 'self'",
    "img-src 'self'",
    "font-src 'none'",
    "connect-src 'none'",
    "form-action 'none'",
    "frame-src 'none'",
    "worker-src 'none'",
    "media-src 'none'",
    "manifest-src 'none'",
    "require-trusted-types-for 'script'",
    "trusted-types default",
    "upgrade-insecure-requests",
  ];
  directives.forEach((directive) => assert.ok(csp.includes(directive), directive));
  assert.ok(csp.includes("sha256-" + hash));
  assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval|\*/);
  assert.doesNotMatch(csp, /img-src[^;]*data:/);
});

test("static assets carry exact subresource integrity metadata", () => {
  assert.ok(html.includes('<script src="theme-init.js?v=' + version + '" integrity="' + sriSha384(themeInit) + '" crossorigin="anonymous"></script>'));
  assert.ok(html.includes('<link rel="stylesheet" href="styles.css?v=' + version + '" integrity="' + sriSha384(css) + '" crossorigin="anonymous">'));
  assert.ok(html.includes('<script defer src="script.js?v=' + version + '" integrity="' + sriSha384(script) + '" crossorigin="anonymous"></script>'));
});

test("hosting security files remain aligned with the document policy", () => {
  const headers = read("_headers");
  const securityTxt = read(".well-known/security.txt");
  const documentCsp = html.match(/<meta http-equiv="Content-Security-Policy" content="([^"]+)">/)?.[1];
  const headerCsp = headers.match(/^\s*Content-Security-Policy:\s*(.+)$/m)?.[1];
  assert.ok(fs.existsSync(path.join(root, ".nojekyll")));
  assert.equal(headerCsp?.replace("; frame-ancestors 'none'", ""), documentCsp);
  assert.match(headers, /X-Content-Type-Options: nosniff/);
  assert.match(headers, /X-Frame-Options: DENY/);
  assert.match(headers, /Strict-Transport-Security: max-age=31536000/);
  assert.match(headers, /Permissions-Policy:/);
  assert.match(securityTxt, /Contact: mailto:yangyihang96@gmail\.com/);
});

test("the public page avoids phone exposure and unsupported qualification claims", () => {
  const publicBody = html.slice(html.indexOf("<body"));
  assert.doesNotMatch(publicBody, /tel:|\+61\s?4|\b04\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/);
  assert.doesNotMatch(publicBody + "\n" + script, /Restricted Electrical Licence|AHPRA|ISO 13485|IEC 60601|AS\/NZS 3551|permanent resident|citizen/i);
});

test("resume PDF and DOCX share verified work evidence and AI wording", () => {
  const facts = resolvedProfile;
  for (const raw of [extractPdfText(), extractDocxText()]) {
    const text = raw.replace(/\s+/g, " ");
    for (const key of ["novaBullet1", "novaBullet2", "novaBullet3", "novaBullet4", "novaBullet5", "aiIntro", "mphilScope"]) {
      assert.ok(text.includes(facts.en[key]), key);
    }
    for (const term of ["Nova Biomedical Australia", "Affiniti 70G", "IntelliVue X3", "V60", "FIX100", "Internal practical training", "Master of Philosophy", "Driver licence"]) assert.ok(text.includes(term), term);
    assert.doesNotMatch(text, /electrical safety testing awareness|Work rights|Work eligibility|Target roles|Selected service outcomes|Jaeger/i);
  }
});

test("resume can be rebuilt from the shared profile without changing a word", () => {
  const result = execFileSync("python3", ["-B", "-c", `
import pathlib, sys, tempfile
sys.path.insert(0, 'tools')
import build_resume
from docx import Document
words = lambda path: [p.text for p in Document(path).paragraphs]
published = words(build_resume.DOCX_PATH)
with tempfile.TemporaryDirectory() as directory:
    build_resume.DOCX_PATH = pathlib.Path(directory) / 'resume.docx'
    build_resume.build_docx()
    print(published == words(build_resume.DOCX_PATH))
`], { cwd: root, encoding: "utf8" });
  assert.equal(result.trim(), "True");
});

test("downloadable resume files keep professional metadata", () => {
  const pdfSource = fs.readFileSync(path.join(root, "assets/Henry_Yang_Biomedical_Engineer_Resume.pdf"), "latin1");
  const docxCoreProperties = execFileSync(
    "/usr/bin/unzip",
    ["-p", path.join(root, "assets/Henry_Yang_Biomedical_Engineer_Resume.docx"), "docProps/core.xml"],
    { encoding: "utf8" }
  );
  const pdfMetadata = JSON.parse(execFileSync("python3", ["-c", "import json; from pypdf import PdfReader; print(json.dumps(dict(PdfReader('assets/Henry_Yang_Biomedical_Engineer_Resume.pdf').metadata)))"], {cwd:root,encoding:"utf8"}));
  assert.equal(pdfMetadata["/Title"], "Henry Yang Biomedical Field Service Engineer Resume");
  assert.equal(pdfMetadata["/Author"], "Yihang Henry Yang");
  assert.doesNotMatch(pdfSource, /127\.0\.0\.1|localhost|HeadlessChrome|Mozilla\/5\.0/);
  assert.match(docxCoreProperties, /<dc:title>Henry Yang Biomedical Field Service Engineer Resume<\/dc:title>/);
  assert.match(docxCoreProperties, /<dc:creator>Yihang Henry Yang<\/dc:creator>/);
});

test("published assets, robots, and sitemap stay aligned with the site", () => {
  [
    "favicon.svg",
    "favicon.ico",
    "apple-touch-icon.png",
    "assets/yihang-professional-headshot-960.webp",
    "assets/yihang-professional-headshot-1400.webp",
    "assets/studio-v23/portrait-320.webp",
    "assets/studio-v23/portrait-640.webp",
    "assets/studio-v23/portrait-960.webp",
            "assets/Henry_Yang_Biomedical_Engineer_Resume.pdf",
    "assets/Henry_Yang_Biomedical_Engineer_Resume.docx",
    "assets/logo-nova-biomedical-au.png",
    "assets/logo-lundbeck.svg",
    "assets/logo-university-of-sydney.svg",
    "assets/logo-university-of-sydney-white.svg",
    "assets/logo-philips.svg",
    "assets/logo-bd.svg",
    "assets/logo-device-technologies.svg",
    "assets/logo-hologic.svg",
    "assets/logo-jaeger.svg",
  ].forEach((asset) => assert.ok(fs.existsSync(path.join(root, asset)), asset));
  const robots = read("robots.txt");
  const sitemap = read("sitemap.xml");
  assert.match(robots, /Sitemap: https:\/\/yangyihang96\.com\/sitemap\.xml/);
  assert.match(sitemap, /<loc>https:\/\/yangyihang96\.com\/<\/loc>/);
  assert.ok(releaseDate, "VERSION carries a release date");
  assert.ok(sitemap.includes("<lastmod>" + releaseDate + "</lastmod>"), "sitemap lastmod follows the release version");
});


test("hero retains identity, contact actions and recruiter facts before mobile artwork", () => {
  const hero = sectionByClass("hero");
  for (const term of ["Yihang (Henry) Yang", "Biomedical Field Service Engineer", "Sydney-based", "Since Jul 2023", "Sydney, NSW", "Driver licence", "English / Mandarin", "Download résumé (PDF)", "Email Henry"]) assert.ok(hero.includes(term), term);
  assert.equal((hero.match(/<a\b/g) || []).length, 2);
  assert.match(hero, /fetchpriority="high"/);
  assert.match(hero, /assets\/studio-v23\/portrait-960.webp/);
  assert.doesNotMatch(hero, /studio-v18|data-art-zoom/);
  assert.ok(hero.indexOf("hero-content") < hero.indexOf("hero-art"), "identity and contact precede image");
  assert.match(css, /\.hero-content[^{}]*\{[^{}]*order:\s*0/);
});

test("all section anchors and native download paths remain valid", () => {
  const sections = ["capabilities", "experience", "case-notes", "study", "ai-tools", "contact"];
  let previous = -1;
  sections.forEach(id => {
    const position = html.indexOf('<section id="' + id + '"');
    assert.ok(position > previous, id); previous = position;
  });
  const menu = html.slice(html.indexOf('<nav class="site-nav"'), html.indexOf("</nav>"));
  assert.deepEqual([...menu.matchAll(/href="#([^"]+)"/g)].map(m => m[1]), sections.filter(id => id !== "ai-tools"), "the menu follows the page");
  assert.equal((html.match(/AI-generated/g) || []).length, 1, "the illustration note is given once, under the devices");
  assert.match(css, /\.js-pending \.platform-navigation\[hidden\] \{ display: grid !important; \}/, "the device row keeps its place while the script loads");
  assert.equal((html.match(/<section\b/g) || []).length, 7);
  const ids = [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]);
  assert.equal(new Set(ids).size, ids.length, "unique IDs");
  for (const legacy of ["fit-title", "partners-title", "scope-title"]) assert.ok(ids.includes(legacy), "legacy anchor " + legacy);
  for (const match of html.matchAll(/href="#([^"]+)"/g)) assert.ok(ids.includes(match[1]), match[1]);
  for (const match of html.matchAll(/href="(assets\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(root, match[1].split("?")[0])));
});

test("seven evidence-supported equipment categories preserve qualification boundaries", () => {
  const equipment = sectionById("capabilities");
  for (const name of ["Philips Healthcare", "BD / BD Rowa", "Device Technologies / Corpuls", "Hologic"]) assert.ok(equipment.includes(name));
  assert.equal((equipment.match(/data-platform-panel=/g) || []).length, 7);
  assert.doesNotMatch(equipment, /Jaeger|Vyntus|SentrySuite|certified|official partner/i);
  assert.match(equipment, /Completed training/);
  for (const model of ["Affiniti", "CX50", "Efficia CM10", "MX40", "FM20", "PageWriter", "HeartStart Intrepid", "Horizon EMI"]) assert.ok(equipment.includes(model), model);
  assert.match(equipment, /data-platform-navigation[^>]*hidden/);
  assert.equal((equipment.match(/<noscript>/g) || []).length, 6);
});

test("platform selection updates panels, focus and deferred image loading together", () => {
  const ids = ["philips", "philips-ultrasound", "philips-monitor", "philips-ecg", "bd", "corpuls", "hologic"];
  const tabs = ids.map(id => ({ dataset: { platform: id }, attrs: {}, setAttribute(k,v) { this.attrs[k]=v; }, focus() { this.focused=true; } }));
  const panels = ids.map(id => ({ dataset: { platformPanel: id } }));
  const loaded = [];
  const activate = browserFunction("activatePlatform", { platformTabs: tabs, platformPanels: panels, hydrateArt: panel => loaded.push(panel.dataset.platformPanel) });
  activate("bd", true);
  assert.deepEqual(panels.map(p => p.hidden), ids.map(id => id !== "bd"));
  assert.deepEqual(tabs.map(t => t.tabIndex), ids.map(id => id === "bd" ? 0 : -1));
  assert.equal(tabs[4].attrs["aria-selected"], "true");
  assert.equal(tabs[4].focused, true);
  assert.deepEqual(loaded, ["bd"]);
  activate("unknown");
  assert.deepEqual(loaded, ["bd"]);
});

test("service projects and digital tools are readable without opening anything", () => {
  assert.doesNotMatch(html, /<details\b|<summary\b/);
  for (const term of ["Affiniti 70G", "IntelliVue X3", "V60", "Work carried out", "Outcome", "missing C12 option"]) assert.ok(sectionById("case-notes").includes(term), term);
  for (const term of ["Simpro", "Codex", "Claude Code", "ChatGPT", "checking facts, content and behaviour before use", "This website is a personal project", "View website source"]) assert.ok(sectionById("ai-tools").includes(term), term);
});

test("stable bilingual keys cover every translated leaf and preserve unsafe-language fallback", () => {
  const match = script.match(/text: (\{[\s\S]*?\}),\n    menu: \{ open: "打开导航"/);
  assert.ok(match);
  const zh = JSON.parse(match[1]);
  for (const key of new Set([...html.matchAll(/data-i18n="([^"]+)"/g)].map(m => m[1]))) assert.equal(typeof zh[key], "string", key);
  const initial = browserFunction("getInitialLanguage", { localStorage: { getItem: () => "__proto__" }, isSupportedLanguage: value => ["en", "zh"].includes(value) });
  assert.equal(initial(), "en");
  assert.match(script, /Object\.hasOwn\(translations, language\)/);
  assert.doesNotMatch(script, /nth-child|innerHTML|insertAdjacentHTML|eval\(/);
});

test("keyboard equipment navigation and safe long-section navigation are present", () => {
  for (const key of ["ArrowRight", "ArrowLeft", "ArrowDown", "ArrowUp", "Home", "End"]) assert.ok(script.includes('"' + key + '"'));
  const target = {id:"ai-tools"};
  const getTarget = browserFunction("getHashTarget", {document:{getElementById:id => id==="ai-tools" ? target : null}});
  assert.equal(getTarget("#ai-tools"), target);
  assert.equal(getTarget("#%invalid"), null);
  assert.equal(getTarget("https://example.com"), null);
  assert.match(script, /getBoundingClientRect\(\)\.top <= offset/);
  assert.match(script, /requestAnimationFrame\(updateActiveNav\)/);
  assert.match(script, /passive: true/);
});

test("responsive themes and reduced-motion mode retain readable content", () => {
  for (const width of [1120,900,700]) assert.ok(css.includes("(max-width: " + width + "px)"));
  assert.match(css, /prefers-color-scheme: dark/);
  assert.match(css, /prefers-reduced-motion: reduce/);
  assert.match(css, /animation-timeline: scroll\(root\)/);
  assert.match(css, /\[hidden\]/);
  assert.match(css, /\.is-menu-open \.header-actions/);
  assert.match(themeInit, /#47667c/);
  assert.match(themeInit, /#94b5ca/);
});

test("every image has fixed dimensions and all local image references exist", () => {
  const images=[...html.matchAll(/<img\b[^>]*>/g)].map(m=>m[0]);
  for(const img of images) {
    assert.match(img,/\bwidth="\d+"/,img);
    assert.match(img,/\bheight="\d+"/,img);
    assert.match(img,/\balt="/,img);
  }
  for(const match of html.matchAll(/(?:src|data-src)="(assets\/[^"]+)"/g)) assert.ok(fs.existsSync(path.join(root,match[1])),match[1]);
  for(const [name,max] of [["yihang-professional-headshot-960.webp",250000],["yihang-professional-headshot-1400.webp",450000],["studio-v23/portrait-960.webp",120000]]) assert.ok(fs.statSync(path.join(root,"assets",name)).size<=max,name);
});


test("public fact source matches the rendered English and embedded Chinese content", () => {
  const facts = resolvedProfile;
  const decode = text => text.replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&quot;/g,'"').replace(/&#x27;/g,"'");
  const leaves = [...html.matchAll(/data-i18n="([^"]+)"[^>]*>([^<]*)</g)];
  for (const [,key,value] of leaves) assert.equal(decode(value), facts.en[key], key);
  const zh = JSON.parse(script.match(/text: (\{[\s\S]*?\}),\n    menu: \{ open: "打开导航"/)[1]);
  assert.deepEqual(zh, facts.zh);
  assert.deepEqual(Object.keys(facts.en).sort(), Object.keys(facts.zh).sort());
});

test("professional evidence is visible before interacting with equipment tabs", () => {
  const experience = sectionById("experience"), projects = sectionById("case-notes"), equipment = sectionById("capabilities");
  assert.equal((experience.match(/data-i18n="novaBullet/g)||[]).length,5);
  for (const field of ["Action", "Result"]) assert.equal((projects.match(new RegExp('data-i18n="case(?:Ultrasound|Monitor|V60)' + field + '"', "g")) || []).length, 3, field);
  assert.doesNotMatch(equipment, /class="equipment-overview"/);
  for (const term of ["Both maintenance visits", "missing C12 option", "April 2026"]) assert.ok(projects.includes(term), term);
  assert.ok(equipment.includes("Hands-on service") && equipment.includes("Implementation support"));
  assert.match(equipment, /Internal practical training|internal practical training/);
  assert.doesNotMatch(html+script, /Work eligibility|confirmable during recruitment|工作资格/);
  assert.equal(html.split('href="assets/Henry_Yang_Biomedical_Engineer_Resume.docx?v=' + version + '"').length - 1, 1);
});

test("resume export is two A4 pages with correct section order and native headings", () => {
  const result = JSON.parse(execFileSync("python3", ["-c", `
import json
from pypdf import PdfReader
from docx import Document
r=PdfReader('assets/Henry_Yang_Biomedical_Engineer_Resume.pdf')
d=Document('assets/Henry_Yang_Biomedical_Engineer_Resume.docx')
print(json.dumps({'pages':[p.extract_text() for p in r.pages], 'sizes':[[float(p.mediabox.width),float(p.mediabox.height)] for p in r.pages], 'headings':[p.text for p in d.paragraphs if p.style.name=='Heading 1'], 'bodyFont':d.styles['Normal'].font.size.pt, 'floatingTables':len(d.tables)}))
  `], {cwd:root, encoding:"utf8"}));
  assert.equal(result.pages.length,2);
  assert.ok(result.pages[0].includes("SELECTED SERVICE PROJECTS"));
  assert.ok(result.pages[1].replace(/^Yihang \(Henry\) Yang\s+·\s+2\s*/, "").startsWith("EQUIPMENT & COMPLETED TRAINING"));
  assert.ok(result.pages[1].indexOf("EDUCATION & RESEARCH") < result.pages[1].indexOf("DIGITAL TOOLS & APPLIED AI"));
  result.sizes.forEach(([w,h])=>{assert.ok(Math.abs(w-595.3)<1);assert.ok(Math.abs(h-841.9)<1);});
  assert.equal(result.headings.length,7);
  assert.equal(result.bodyFont,11);
  assert.equal(result.floatingTables,0);
});

test("navigation marks the contact section when the short footer reaches the viewport bottom", () => {
  for (const bottom of [false,true]) {
    const items = ["study","ai-tools","contact"].map((id,i)=>({target:{getBoundingClientRect:()=>({top:i*220-20})},link:{attrs:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}}}));
    const update = browserFunction("updateActiveNav", {navFrame:0,header:{offsetHeight:84},navSections:items,window:{innerHeight:800,scrollY:bottom?200:100},document:{documentElement:{scrollHeight:1000}}});
    update();
    assert.equal(items.findIndex(i=>i.link.attrs['aria-current']==='location'),bottom?2:0);
  }
  assert.doesNotMatch(css,/scroll-margin-top:\s*(?:104|85)px/);
});

test("a section without a menu entry leaves the menu unmarked", () => {
  const links = ["study","contact"].map(() => ({attrs:{},classList:{toggle(){}},setAttribute(k,v){this.attrs[k]=v},removeAttribute(k){delete this.attrs[k]}}));
  const at = top => ({getBoundingClientRect:()=>({top})});
  const items = [{target:at(-600),link:links[0]},{target:at(60),link:undefined},{target:at(700),link:links[1]}];
  browserFunction("updateActiveNav", {navFrame:0,header:{offsetHeight:68},navSections:items,window:{innerHeight:800,scrollY:900},document:{documentElement:{scrollHeight:3000}}})();
  assert.ok(links.every(link => !("aria-current" in link.attrs)));
  assert.match(script, /querySelectorAll\("main > section\[id\]"\)/);
});

test("switching language holds the first visible line, and switching back returns to the same spot", () => {
  const node = (top, inMain = true, height = 20) => ({getBoundingClientRect:()=>({top,height}),closest:()=>inMain ? {} : null});
  const hidden = node(0, true, 0), menu = node(90, false), above = node(-40), reading = node(120), later = node(300);
  const context = (scrollY, held = null) => ({held,window:{scrollY,innerHeight:800},header:{getBoundingClientRect:()=>({bottom:68})},textTargets:[menu,hidden,above,reading,later]});
  assert.equal(browserFunction("readingAnchor", context(500))().node, reading);
  assert.equal(browserFunction("readingAnchor", context(0))(), null, "the top of the page stays at the top");
  const held = {node:later,top:140,now:300};
  assert.equal(browserFunction("readingAnchor", context(500, held))(), held, "nothing moved since the last switch");
  assert.equal(browserFunction("readingAnchor", context(500, {...held,now:310}))().node, reading, "the page moved, so pick the line again");
  assert.match(script, /scrollBy\(\{ top: anchor[^\n]*behavior: "instant" \}\)/);
});

test("the Chinese page uses the Chinese name, and each equipment panel is headed by its device type", () => {
  assert.equal(resolvedProfile.zh.fullName, "杨翌航 Henry Yang");
  assert.equal(resolvedProfile.zh.brandName, "杨翌航");
  assert.match(html, /class="brand" href="#top"><span data-i18n="brandName">/);
  assert.equal((html.match(/data-i18n="fullName"/g) || []).length, 2, "hero and footer");
  const headings = [...sectionById("capabilities").matchAll(/<h3 id="platform-title-[^"]+" data-i18n="([^"]+Category)">([^<]+)<\/h3><p class="platform-brand">([^<]+)<\/p>/g)];
  assert.equal(headings.length, 7);
  assert.equal(new Set(headings.map(m => m[2])).size, 7, "no two panels share a heading");
  assert.doesNotMatch(html, /HC20140401_DG|c-dam\/b2bhc/, "manufacturer links that no longer resolve");
});

test("early header enhancement avoids delayed-script layout shifts and retains failure fallback", () => {
  for (const outcome of ["success","missing","runtime-error"]) {
    const classes = new Set(); const events = {};
    const root = {dataset:{},style:{},classList:{add(...names){names.forEach(n=>classes.add(n))},remove(...names){names.forEach(n=>classes.delete(n))},contains(name){return classes.has(name)}}};
    const document = {documentElement:root,querySelector(){return {setAttribute(){}}},addEventListener(name,fn){events[name]=fn}};
    vm.runInNewContext(themeInit,{document,window:{matchMedia:()=>({matches:false})}});
    assert.ok(classes.has("js-pending"));
    if(outcome!=="missing")classes.add("js-ready");
    if(outcome==="success")classes.delete("js-pending");
    events.DOMContentLoaded();
    assert.equal(classes.has("js-pending"),false);
    assert.equal(classes.has("js-ready"),outcome==="success");
  }
  assert.match(css,/:root:not\(\.js-ready\):not\(\.js-pending\)/);
  assert.match(script,/classList\.remove\("js-pending"\)/);
});


test("shared fact resolution reaches metadata, visible cases and resume without stale years", () => {
  const facts = resolvedProfile;
  for (const selector of ['name="description"', 'property="og:description"', 'name="twitter:description"']) assert.ok(html.includes(selector + ' content="' + facts.metadata.en.description + '"'));
  const person = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
  assert.equal(person.description, facts.metadata.en.description);
  assert.doesNotMatch(html + script + extractPdfText(), /three years|Nearly 3 years|工作三年|\$\{/);
  assert.ok(extractDocxText().includes(facts.en.novaDate));
  assert.ok(extractDocxText().includes(facts.en.mphil));
  for (const key of ["Ultrasound", "Monitor", "V60"]) for (const field of ["Context", "Action", "Result"]) assert.ok(html.includes('data-i18n="case' + key + field + '"'));
});

test("illustrations have independent original-size sources and failure feedback", () => {
  const sources = [...html.matchAll(/data-full-src="([^\"]+)"/g)].map(m=>m[1]);
  assert.equal(new Set(sources).size, 7);
  for (const file of sources) assert.ok(fs.existsSync(path.join(root,file)),file);
  assert.match(script,/viewerImage.src = source.dataset.fullSrc/);
  assert.match(script,/viewerImage.addEventListener\("error"/);
  assert.match(html,/data-viewer-error/);
  assert.match(html,/Efficia CM150. The X3 case concerns a different device/);
  assert.doesNotMatch(html,/research-cell|contact-cable|class="platform-logo"/);
  assert.equal((html.match(/class="hero-visual"/g)||[]).length,1);
  const card = 'assets/studio-v26/social-card.jpg';
  assert.ok(fs.existsSync(path.join(root,card)));
  for (const name of ["og:image", "og:image:secure_url", "twitter:image"]) assert.ok(html.includes('"' + name + '" content="https://yangyihang96.com/' + card + '"'), name);
  assert.match(html,/og:image:width" content="1200"/);
  assert.match(html,/og:image:height" content="630"/);
});

test("equipment scope marks come only from the rows each panel lists", () => {
  const equipment = sectionById("capabilities");
  const navigation = equipment.slice(equipment.indexOf("data-platform-navigation"), equipment.indexOf('class="platform-hint"'));
  assert.match(navigation, /<p class="scope-legend" aria-hidden="true">/);
  for (const [scope, key] of [["service", "serviceContext"], ["support", "supportLabel"], ["training", "trainingLabel"]])
    assert.ok(navigation.includes('data-scope="' + scope + '"><span data-i18n="' + key + '">'), scope);
  const tabs = equipment.slice(equipment.indexOf('<div class="platform-tabs"'), equipment.indexOf('class="platform-hint"'));
  assert.doesNotMatch(tabs, /<svg/, "category tabs do not show a dropdown chevron");
  const scopeRows = JSON.parse(script.match(/^const scopeRows = (\[.+\]);$/m)[1]);
  const panelScopes = browserFunction("panelScopes", { scopeRows });
  const listed = new Set(["serviceContext", "trainingLabel"]);
  const panel = { querySelector: selector => listed.has(selector.match(/data-i18n="([^"]+)"/)[1]) ? {} : null };
  assert.deepEqual(panelScopes(panel), ["service", "training"]);
  assert.deepEqual(panelScopes(undefined), []);
  for (const block of equipment.split('class="platform-panel"').slice(1)) {
    const keys = [...block.matchAll(/<dt data-i18n="([^"]+)"/g)].map(m => m[1]).filter(key => key !== "equipmentModelsLabel");
    assert.ok(keys.length > 0, "each panel lists at least one scope");
    for (const key of keys) assert.ok(scopeRows.some(([, rowKey]) => rowKey === key), key);
  }
  assert.match(script, /signal\.setAttribute\("aria-hidden", "true"\)/);
});

test("system theme changes keep native controls on the same colour scheme", () => {
  for (const dark of [true, false]) {
    const root = { dataset: {}, style: {} };
    let themeColor = null;
    const applyTheme = browserFunction("applyTheme", {
      themePreferenceMedia: { matches: dark },
      document: { documentElement: root, querySelector: () => ({ setAttribute: (name, value) => { themeColor = value; } }) },
    });
    applyTheme();
    assert.equal(root.dataset.theme, dark ? "dark" : "light");
    assert.equal(root.style.colorScheme, dark ? "dark" : "light");
    assert.equal(themeColor, dark ? "#47667c" : "#94b5ca");
  }
});

test("the vendored carousel is pinned to the file in the repository and ships with its licence", () => {
  const tag = html.match(/<script defer src="(assets\/vendor\/embla-carousel-[\d.]+\.umd\.js)" integrity="([^"]+)" crossorigin="anonymous"><\/script>/);
  assert.ok(tag, "the carousel is loaded with an integrity hash");
  assert.equal(tag[2], sriSha384(read(tag[1])));
  assert.match(read("assets/vendor/embla-carousel-LICENSE.txt"), /MIT License/);
  assert.ok(html.indexOf(tag[0]) < html.indexOf('src="script.js'), "the carousel loads before the script that uses it");
});

test("language buttons announce their own language", () => {
  assert.match(html, /<button type="button" lang="en" data-language-option="en"/);
  assert.match(html, /<button type="button" lang="zh-CN" data-language-option="zh"/);
});
