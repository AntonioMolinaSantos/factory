// plugin/docs/conventions/ux-design.md: every design spec dated from UX_SINCE carries
// a UI/UX verdict, and a "needed" verdict carries a mockup and a grill record.
// Specs dated before it are records of their time and are not scanned.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";
import { describe, expect, test } from "vitest";

export const UX_SINCE = "2026-11-21";
export const RULES = ["R1", "R2", "R3", "R4", "R5", "R6", "R7", "R8", "R9"];
const RESULTS = ["met", "changed", "waived"];
// The factory reads a design spec's slug with this same expression (plugin/workflows/factory.js, DESIGN_NAME).
const SPEC_NAME = /^(\d{4}-\d{2}-\d{2})-([a-z0-9]+(?:-[a-z0-9]+)*)-design\.md$/;

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (...p) => readFileSync(path.join(root, ...p), "utf8");

// The section runs from its heading to the next heading of the same level.
function section(text) {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => /^## (?:\d+\.\s*)?UI\/UX\s*$/.test(l));
  if (start === -1) return null;
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return (end === -1 ? rest : rest.slice(0, end)).join("\n");
}

// A screen of the record names an HTML file of the mockup when the file's name
// without .html, hyphens and underscores read as spaces, appears as whole words
// in the screen's heading, ignoring case: product.html and "#### Product page".
const words = (s) => ` ${String(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim()} `;
export function namesFile(heading, file) {
  const name = words(file.replace(/[.]html$/i, ""));
  return name.trim() !== "" && words(heading).includes(name);
}

// mockupFiles(dir) lists the names of the files in the folder, an empty array
// when there is none. It is passed in so the rule can be tested without a tree.
export function uxProblems(text, slug, mockupFiles) {
  const body = section(text);
  if (body === null) return ["no UI/UX section"];
  const verdict = body.match(/^Verdict: (needed|not needed)(.*)$/m);
  if (!verdict) return ["no verdict line"];
  if (verdict[1] === "not needed") {
    return /^, because \S.{15,}/.test(verdict[2]) ? [] : ["not needed without a reason"];
  }
  const problems = [];
  const dir = `docs/design/${slug}/`;
  const html = (mockupFiles(dir) || []).map((f) => String(f).split("/").pop()).filter((f) => /[.]html$/i.test(f));
  if (!body.split("\n").includes(`Mockup: ${dir}`)) problems.push(`no mockup line naming ${dir}`);
  else if (!html.length) problems.push(`no HTML mockup under ${dir}`);
  const at = body.indexOf("### Grill record");
  if (at === -1) return [...problems, "no grill record"];
  const record = body.slice(at);
  if (!/^Grilled on \d{1,2} [A-Z][a-z]+ \d{4}\.$/m.test(record)) problems.push("grill record without its date");
  const screens = record.split(/^#### /m).slice(1);
  if (!screens.length) problems.push("grill record without a screen");
  for (const block of screens) {
    const name = block.split("\n")[0].trim();
    for (const rule of RULES) {
      // The result line is the first "- Rn: met|changed|waived"; any other line about the rule is a note.
      const line = block.match(new RegExp(`^- ${rule}: (${RESULTS.join("|")})\\b(.*)$`, "m"));
      if (!line) problems.push(`${name}: ${rule} has no result`);
      else if (line[1] === "waived" && !/^,\s*\S/.test(line[2])) problems.push(`${name}: ${rule} waived without a reason`);
    }
  }
  const headings = screens.map((b) => b.split("\n")[0]);
  for (const file of html) if (!headings.some((h) => namesFile(h, file))) problems.push(`${file} has no screen in the grill record`);
  return problems;
}

const record = (lines, screens = ["Dashboard"]) => ["### Grill record", "", "Grilled on 21 November 2026.", "", ...screens.flatMap((s) => [`#### ${s}`, ...lines, ""])].join("\n");
const allMet = RULES.map((r) => `- ${r}: met`);
const spec = (ux) => `# A design\n\n## Why\n\nText.\n\n${ux}\n\n## Testing\n\nText.\n`;
const yes = () => ["dashboard.html", "mockup.css"];

describe("the UI/UX rule", () => {
  test("a spec without the section or without a verdict fails", () => {
    expect(uxProblems("# A design\n", "a", yes)).toEqual(["no UI/UX section"]);
    expect(uxProblems(spec("## UI/UX\n\nNothing decided."), "a", yes)).toEqual(["no verdict line"]);
  });

  test("not needed asks for a reason and nothing else", () => {
    expect(uxProblems(spec("## UI/UX\n\nVerdict: not needed"), "a", yes)).toEqual(["not needed without a reason"]);
    expect(uxProblems(spec("## 7. UI/UX\n\nVerdict: not needed, because the change is a test and two documents."), "a", yes)).toEqual([]);
  });

  test("needed asks for the mockup folder and a grill record", () => {
    expect(uxProblems(spec("## UI/UX\n\nVerdict: needed"), "reports", yes)).toEqual(["no mockup line naming docs/design/reports/", "no grill record"]);
    const full = spec(`## UI/UX\n\nVerdict: needed\nMockup: docs/design/reports/\n\n${record(allMet)}`);
    expect(uxProblems(full, "reports", yes)).toEqual([]);
    expect(uxProblems(full, "reports", () => ["mockup.css"])).toEqual(["no HTML mockup under docs/design/reports/"]);
  });

  test("the mockup line is a whole line naming the folder, never prose or a path out of it", () => {
    for (const line of ["See Mockup: docs/design/reports/ for the screens.", "Mockup: docs/design/reports/../other/", "Mockup: docs/design/reports/dashboard.html"]) {
      expect(uxProblems(spec(`## UI/UX\n\nVerdict: needed\n${line}\n\n${record(allMet)}`), "reports", yes), line).toEqual(["no mockup line naming docs/design/reports/"]);
    }
  });

  test("every HTML file of the mockup is a screen of the record: its name, hyphens as spaces, in the heading", () => {
    const two = () => ["home.html", "product.html", "mockup.css"];
    const ux = (screens) => spec(`## UI/UX\n\nVerdict: needed\nMockup: docs/design/storefront/\n\n${record(allMet, screens)}`);
    expect(uxProblems(ux(["Home"]), "storefront", two)).toEqual(["product.html has no screen in the grill record"]);
    expect(uxProblems(ux(["Homepage", "Product"]), "storefront", two)).toEqual(["home.html has no screen in the grill record"]);
    expect(uxProblems(ux(["Home", "Product page"]), "storefront", two)).toEqual([]);
    expect(uxProblems(ux(["Product detail"]), "storefront", () => ["product-detail.html"])).toEqual([]);
  });

  test("a note line about a rule is not read as its result", () => {
    const noted = ["- R1: the banner keeps its image, see the notes", ...allMet, "", "Notes:", "", "- R3: two buttons, never in one view"];
    expect(uxProblems(spec(`## UI/UX\n\nVerdict: needed\nMockup: docs/design/reports/\n\n${record(noted)}`), "reports", yes)).toEqual([]);
  });

  test("every screen answers the nine rules, and a waiver says why", () => {
    const missing = spec(`## UI/UX\n\nVerdict: needed\nMockup: docs/design/reports/\n\n${record(allMet.slice(0, 8))}`);
    expect(uxProblems(missing, "reports", yes)).toEqual(["Dashboard: R9 has no result"]);
    const waived = (tail) => spec(`## UI/UX\n\nVerdict: needed\nMockup: docs/design/reports/\n\n${record([...allMet.slice(0, 8), `- R9: waived${tail}`])}`);
    expect(uxProblems(waived(""), "reports", yes)).toEqual(["Dashboard: R9 waived without a reason"]);
    expect(uxProblems(waived(", the screen has no action to confirm"), "reports", yes)).toEqual([]);
    // Any reason once trimmed, however short; the comma introduces it.
    expect(uxProblems(waived(", none"), "reports", yes)).toEqual([]);
    for (const tail of [",", ",   ", " because"]) expect(uxProblems(waived(tail), "reports", yes), tail).toEqual(["Dashboard: R9 waived without a reason"]);
  });

  test("a design spec is named <date>-<slug>-design.md, the slug in lower-case kebab case", () => {
    expect("2026-12-01-storefront-summary-design.md".match(SPEC_NAME)?.[2]).toBe("storefront-summary");
    for (const name of ["2026-12-01-Storefront-design.md", "2026-12-01-store_front-design.md", "2026-12-01-store--front-design.md"]) expect(name, name).not.toMatch(SPEC_NAME);
  });

  test("the section ends at the next heading, so a later verdict does not count", () => {
    expect(uxProblems(spec("## UI/UX\n\nOpen.\n\n## Notes\n\nVerdict: not needed, because nothing a user sees changes here."), "a", yes)).toEqual(["no verdict line"]);
  });
});

describe("the UI/UX convention in this repo", () => {
  const mockupFiles = (dir) => (existsSync(path.join(root, dir)) ? readdirSync(path.join(root, dir)) : []);

  test("every design spec dated from the adoption date passes the rule", () => {
    const offenders = [];
    let scanned = 0;
    const specs = path.join(root, "docs", "superpowers", "specs");
    for (const file of existsSync(specs) ? readdirSync(specs) : []) {
      const dated = file.match(/^(\d{4}-\d{2}-\d{2})-.*-design\.md$/);
      if (!dated || dated[1] < UX_SINCE) continue;
      scanned += 1;
      const m = file.match(SPEC_NAME);
      if (!m) offenders.push(`${file}: the slug is not lower-case kebab case`);
      else for (const p of uxProblems(read("docs", "superpowers", "specs", file), m[2], mockupFiles)) offenders.push(`${file}: ${p}`);
    }
    expect(offenders).toEqual([]);
    // A repo with a specs folder scans at least one spec; this repo has none yet.
    if (existsSync(specs)) expect(scanned).toBeGreaterThan(0);
  });

  test("the convention names the nine rules and the grill skill reads it rather than restating them", () => {
    const doc = read("plugin", "docs", "conventions", "ux-design.md");
    for (const rule of RULES) expect(doc, rule).toMatch(new RegExp(`\\| ${rule} \\|`));
    const skill = read("plugin", "skills", "ux-grill", "SKILL.md");
    expect(skill).toContain("docs/conventions/ux-design.md");
    expect(skill).not.toMatch(/\| R1 \|/);
  });

  // The rules were checked against primary texts (plugin/docs/research/ux-rules-sources.md).
  // The convention points to the findings in one line (from 0.6.2 its summary of them
  // lives there too), and the findings judge every rule it names.
  test("the convention cites its sources, and the findings carry a verdict for every rule", () => {
    const doc = read("plugin", "docs", "conventions", "ux-design.md");
    expect(doc.split("\n").filter((l) => l.includes("../research/ux-rules-sources.md"))).toHaveLength(1);
    expect(doc).not.toMatch(/^## Sources$/m);
    const findings = read("plugin", "docs", "research", "ux-rules-sources.md");
    // The summary the convention carried until 0.6.2: why three rules changed wording.
    const summary = (findings.split(/^## In short$/m)[1] ?? "").split(/^## /m)[0];
    for (const rule of ["R2", "R4", "R9"]) expect(summary, rule).toMatch(new RegExp(`${rule}: `));
    expect(summary).toMatch(/Three rules changed wording/);
    for (const rule of RULES) {
      const start = findings.search(new RegExp(`^### ${rule}: `, "m"));
      expect(start, rule).toBeGreaterThan(-1);
      const body = findings.slice(start + 1).split(/^### /m)[0];
      expect(body, rule).toMatch(/^\| Verdict \| \*\*(supported|needs correction|unsupported)\*\*/m);
    }
    // Every source says how far it was read: nothing is passed off as read.
    const sources = findings.split(/^## Sources$/m)[1] ?? "";
    const rows = sources.split("\n").filter((l) => /^\| (?!Source|---)/.test(l));
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).toMatch(/read in full|read in part|second-hand|not read, from memory/);
    expect(doc + findings).not.toMatch(/[\u2013\u2014]/);
  });

  // The grill borrows skills that already exist, each for one job, and works without
  // them: every rule keeps a checklist by hand. From 0.6.2 the checklists live in their
  // own file (plugin/docs/conventions/ux-checklists.md), read only when a rule's skill is
  // not installed or not at the vetted version, and for the checks no skill makes; the
  // convention and the skill both say so. The checklist is a list, never a second
  // table: the factory reads the rule ids off table rows.
  test("every rule has a checklist by hand, and the grill names each borrowed skill with its fallback", () => {
    const doc = read("plugin", "docs", "conventions", "ux-design.md");
    const checklists = read("plugin", "docs", "conventions", "ux-checklists.md");
    expect(checklists).toMatch(/^# /);
    for (const rule of RULES) {
      const line = checklists.split("\n\n").find((b) => b.startsWith(`- **${rule}.**`));
      expect(line, rule).toBeTruthy();
      expect(line, rule).toMatch(/By hand:/);
    }
    expect([...doc.matchAll(/^\| (R\d+) \|/gm)].map((m) => m[1])).toEqual(RULES);
    expect(checklists).not.toMatch(/^\| R\d+ \|/m);
    const skill = read("plugin", "skills", "ux-grill", "SKILL.md");
    const borrowed = ["mattpocock-skills:research", "mattpocock-skills:grilling", "design:design-critique", "design:accessibility-review", "design:ux-copy", "design:design-system"];
    for (const name of borrowed) {
      expect(skill, name).toContain(`\`${name}\``);
      expect(checklists, name).toContain(`\`${name}\``);
    }
    expect(skill).toMatch(/if it is installed/);
    expect(skill).toContain("${CLAUDE_PLUGIN_ROOT}/docs/conventions/ux-checklists.md");
    expect(doc).toContain("(ux-checklists.md)");
    // Read on demand: only for a rule whose skill is absent or not at the vetted
    // version (the test below holds that nothing else sends the grill there).
    for (const [name, text] of [["convention", doc], ["skill", skill]]) {
      const flat = text.replace(/\s+/g, " ");
      expect(flat, name).toMatch(/only for a rule whose skill is not installed, or not at the vetted version/);
    }
    expect(checklists.replace(/\s+/g, " ")).toMatch(/No skill checks R1's list of states against the data model, R4's decoration over text or R6's focus under sticky parts: those three stay by hand/);
    expect(checklists.replace(/\s+/g, " ")).toMatch(/the sticky check stays by hand/);
    // Each checklist lives once: neither the convention nor the skill restates one.
    expect(skill).not.toMatch(/By hand:/);
    expect(doc).not.toMatch(/By hand:/);
    expect(doc + skill + checklists).not.toMatch(/[\u2013\u2014]/);
  });

  // The checklists are read on demand, and the budget counts them so: the three checks
  // no skill makes (R1's states against the data model, R4's decoration over text, R6's
  // focus under sticky parts) live in the skill, which every grill reads, so nothing
  // sends the grill to the checklists except a rule whose skill is missing or unvetted.
  test("the checklists are read only for a missing or unvetted skill, and the skill carries the three checks by hand", () => {
    const files = [
      ["skill", read("plugin", "skills", "ux-grill", "SKILL.md")],
      ["convention", read("plugin", "docs", "conventions", "ux-design.md")],
      ["checklists", read("plugin", "docs", "conventions", "ux-checklists.md")],
    ];
    for (const [name, text] of files) {
      const flat = text.replace(/\s+/g, " ");
      const sentences = flat.split(/(?<=\.) /).filter((s) => /\bRead (that file|it) only\b/.test(s));
      expect(sentences.length, name).toBe(1);
      expect(sentences[0], name).toMatch(/only for a rule whose skill is not installed, or not at the vetted version\.$/);
      expect(flat, name).not.toMatch(/and for the (three )?checks? no skill makes/);
    }
    const skill = read("plugin", "skills", "ux-grill", "SKILL.md").replace(/\s+/g, " ");
    const step = (n) => skill.split(/ (?=\d+\. \*\*)/).find((s) => s.startsWith(`${n}. **`)) ?? "";
    expect(step(5)).toMatch(/every state of rule R1 the data model supports \(read the schema/);
    expect(step(6)).toMatch(/no decoration crosses a line of text/);
    expect(step(6)).toMatch(/sticky[^.]*keyboard focus[^.]*both widths|keyboard focus[^.]*sticky[^.]*both widths/);
  });

  // The guidance on the skills that draw and polish lives once, in the skill, which is
  // what runs; the convention keeps a one-line pointer. No condition is lost on the move.
  test("the drawing and polish skills are guided in the skill only, with every condition", () => {
    const doc = read("plugin", "docs", "conventions", "ux-design.md");
    expect(doc).not.toMatch(/^## Skills that draw and polish$/m);
    expect(doc.replace(/\s+/g, " ")).toMatch(/Skills that draw and polish[^.]*\]\(\.\.\/\.\.\/skills\/ux-grill\/SKILL\.md\)/);
    for (const name of ["frontend-design", "design-taste-frontend", "ui-ux-pro-max", "impeccable"]) expect(doc, name).not.toContain(name);
    const skill = read("plugin", "skills", "ux-grill", "SKILL.md").replace(/\s+/g, " ");
    const conditions = [
      /Text only: no script, no hook, no network/,
      /a style direction, only when the owner asks for one; one of the two, never both/,
      /public marketing or landing screen only/,
      /never invoked in the repo/,
      /scratch copy outside the repo/,
      /six more skills/,
      /palettes, fonts and kits never enter the mockup/,
      /installs it knowingly and turns that record off/,
      /work from a copy of the skill without hooks/,
      /after the owner approved the layout/,
      /Polish refines the approved layout and never redraws it/,
      /every animation has its reduced-motion path/,
      /never only to be seen/,
      /still goes through the nine rules and the grill/,
      /which skill did what, and at which version/,
    ];
    for (const c of conditions) expect(skill, String(c)).toMatch(c);
  });

  // The owner adopted the candidates the research found (21 November 2026). Each is
  // folded into the rule it belongs to: the row says it, the checklist by hand checks
  // it (plugin/docs/conventions/ux-checklists.md from 0.6.2), and the findings mark it
  // adopted. The count stays nine.
  test("the adopted candidates are folded into their rules, checked by hand, and marked adopted", () => {
    const doc = read("plugin", "docs", "conventions", "ux-design.md");
    const row = (rule) => doc.split("\n").find((l) => l.startsWith(`| ${rule} |`)) ?? "";
    const checklist = read("plugin", "docs", "conventions", "ux-checklists.md");
    const item = (rule) => (checklist.split("\n\n").find((b) => b.startsWith(`- **${rule}.**`)) ?? "").replace(/\s+/g, " ");
    const folds = [
      ["R1", /an error state says what went wrong and how to fix it/, /what went wrong/],
      ["R3", /a destructive action is never the primary one/, /destructive/],
      ["R4", /colour is never the only signal/, /colour alone|only signal/],
      ["R6", /never hidden by sticky parts/, /sticky/],
      ["R6", /a placeholder is never the label/, /placeholder/],
      ["R7", /a new component draws its interaction states \(hover, focus, active, disabled/, /hover, focus, active, disabled/],
      // Adopted 3 December 2026 (factory 0.6.10): Apple's guidelines and three laws from memory.
      ["R1", /a wait that can pass 400 ms \(any network call\) draws its loading state/, /over 400 ms \(any network call/],
      ["R2", /the primary action sits beside what it acts on/, /primary action sits beside the thing it acts on/],
      ["R3", /a menu lists its frequent actions first and stays short/, /names its frequent actions and they come first/],
      ["R3", /a modal sheet or dialog dims the screen behind it/, /modal sheet and dialog[^.]*dimmed \(a non-modal sheet/],
      ["R9", /the result shows on or beside the element acted on/, /result shows on or beside the element acted on/],
      // Restored 3 December 2026 (factory 0.6.11), agreed with the owner and dropped from 0.6.10.
      ["R9", /a frequent action shows its result at once, before the server answers/, /frequent action[^.]*at once, before the server answers/],
    ];
    for (const [rule, inRow, inChecklist] of folds) {
      expect(row(rule), `${rule} row`).toMatch(inRow);
      expect(item(rule), `${rule} checklist`).toMatch(inChecklist);
    }
    const findings = read("plugin", "docs", "research", "ux-rules-sources.md");
    const candidates = (findings.split(/^## Candidates for missing rules$/m)[1] ?? "").split(/^## /m)[0];
    const adopted = candidates.split("\n").filter((l) => /\*\*Adopted, folded into R\d\b/.test(l));
    expect(adopted.map((l) => l.match(/folded into (R\d)/)[1]).sort()).toEqual(folds.map((f) => f[0]).sort());
    expect(candidates).not.toMatch(/Not applied/);
  });

  // Motion has no record line: a screenshot cannot show it. Step 7 of the grill carries
  // four checks for it (3 December 2026, factory 0.6.10, Apple's Motion page); M3 and M4
  // are R4's and R6's clauses, R4's row names durations, and the record keeps nine lines.
  test("grill step 7 carries the five motion checks, M3 and M4 as R4's and R6's clauses", () => {
    const skill = read("plugin", "skills", "ux-grill", "SKILL.md").replace(/\s+/g, " ");
    const step7 = skill.split(/ (?=\d+\. \*\*)/).find((s) => s.startsWith("7. **")) ?? "";
    const checks = [
      ["M1", /M1\. Motion explains a change/],
      ["M2", /M2\. The more often an action is used, the less it moves/],
      ["M3", /M3\. Durations and easings are short tokens, never typed by hand \(R4's clause\)/],
      ["M4", /M4\. Under R6, every animation has its reduced-motion path/],
      ["M5", /M5\. A card or row that opens grows into its detail view rather than swapping to a new screen \(R8\)/],
    ];
    for (const [id, c] of checks) expect(step7, id).toMatch(c);
    expect(step7).toMatch(/write any miss and its fix into the spec/);
    // What a mockup cannot show is timed on the built screen (0.6.11): R1's 400 ms wait and
    // R9's frequent action, a miss graded P2 like any rule broken on a built screen.
    expect(step7).not.toMatch(/Motion stays under rule R6/);
    const doc = read("plugin", "docs", "conventions", "ux-design.md");
    const reviewer = (doc.split(/^## What a reviewer does$/m)[1] ?? "").split(/^## /m)[0].replace(/\s+/g, " ");
    expect(doc.split("\n").find((l) => l.startsWith("| R4 |"))).toMatch(/No colour, spacing, radius or duration typed by hand/);
    expect(doc.replace(/\s+/g, " ")).toMatch(/A second reading \(3 December 2026\) folded six more into R1, R2, R3 and R9/);
    expect(reviewer).toMatch(/R1's 400 ms wait and R9's frequent action are timed on the built screen, since a mockup cannot show them; a miss is P2/);
    const findings = read("plugin", "docs", "research", "ux-rules-sources.md");
    expect(findings.split("\n").find((l) => l.startsWith("| Motion: "))).toMatch(/\*\*Leave out\*\* as a record line/);
    expect([...doc.matchAll(/^\| (R\d+) \|/gm)].map((m) => m[1])).toEqual(RULES);
    expect(doc).not.toMatch(/^\| M\d \|/m);
  });

  // The writing rule holds in the research records and the changelog too, not only
  // in the convention and the skill.
  test("no em or en dash in the research records or the changelog", () => {
    const dir = path.join(root, "plugin", "docs", "research");
    const files = readdirSync(dir).filter((f) => f.endsWith(".md")).map((f) => ["plugin", "docs", "research", f]);
    expect(files.length).toBeGreaterThan(0);
    for (const p of [...files, ["CHANGELOG.md"]]) expect(read(...p), p.join("/")).not.toMatch(/[\u2013\u2014]/);
  });

  // The third-party skills the grill may use (plugin/docs/research/drawing-skills.md):
  // each one vetted carries its licence, the commit read and a verdict, and the record
  // hands no one a command to install anything, since none was run.
  test("every vetted drawing skill carries a licence, its commit and a verdict, and no install command", () => {
    const text = read("plugin", "docs", "research", "drawing-skills.md");
    const summary = (text.split(/^## Summary$/m)[1] ?? "").split(/^## /m)[0];
    const rows = summary.split("\n").filter((l) => /^\| `/.test(l));
    expect(rows.length).toBeGreaterThan(0);
    const sections = text.split(/^## /m).slice(1);
    for (const row of rows) {
      const name = row.match(/^\| `([^`]+)`/)[1];
      const commit = row.match(/commit `([0-9a-f]{7,40})`/)?.[1];
      expect(commit, `${name} commit in the summary`).toBeTruthy();
      const body = sections.find((s) => s.startsWith(name) && !/[\w-]/.test(s[name.length]));
      expect(body, `${name} section`).toBeTruthy();
      expect(body, `${name} licence`).toMatch(/^- \*\*Licence\.\*\* \S/m);
      expect(body, `${name} commit`).toContain(`commit \`${commit}\``);
      expect(body, `${name} verdict`).toMatch(/^- \*\*Verdict: (recommended|not vetted)\b/m);
    }
    expect(text).not.toMatch(/\bnpx\b|npm install|pip install|claude plugin install|\bcurl\b/i);
  });
});
