import assert from "node:assert/strict";
import { access, readFile } from "node:fs/promises";
import test from "node:test";

const templateRoot = new URL("../", import.meta.url);

test("publishes only the four new articles from the supplied collection", async () => {
  const slugs = [
    "ib-vs-british-vs-american-curriculum",
    "how-to-tell-if-an-international-school-is-good",
    "is-my-child-falling-behind-at-school",
    "eal-explained-for-parents-of-multilingual-children",
  ];
  const listing = await (await render("/articles")).text();
  const sitemap = await (await render("/sitemap.xml")).text();
  for (const slug of slugs) {
    assert.ok(listing.includes(`/articles/${slug}`));
    assert.ok(sitemap.includes(`/articles/${slug}`));
    const response = await render(`/articles/${slug}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /rel="canonical"/);
    assert.match(html, /<h2 id=/);
    assert.doesNotMatch(html, /Suggested Website Use|WordPress-ready versions/);
  }
});

test("publishes the report, fees and short IB articles", async () => {
  const slugs = ["how-to-read-your-childs-school-report", "understanding-international-school-fees", "what-is-the-ib-curriculum"];
  const listing = await (await render("/articles")).text();
  const sitemap = await (await render("/sitemap.xml")).text();
  for (const slug of slugs) {
    assert.ok(listing.includes(`/articles/${slug}`));
    assert.ok(sitemap.includes(`/articles/${slug}`));
    const response = await render(`/articles/${slug}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /rel="canonical"/);
    assert.doesNotMatch(html, /## |### |\*\*/);
    if (slug.startsWith("how-to-read")) {
      assert.match(html, /getparentbridge.com/);
      assert.match(html, /start of a conversation, not the end/);
    } else if (slug.startsWith("understanding")) {
      assert.match(html, /refund policy carefully/);
      assert.match(html, /What am I actually getting for that cost/);
    } else {
      assert.match(html, /Primary Years Programme, Middle Years Programme and Diploma Programme/);
      assert.match(html, /quality of the teaching still matters enormously/);
      assert.doesNotMatch(html, /<nav aria-label="In this article"/);
    }
  }
});

test("articles are discoverable and both supplied texts render", async () => {
  const listing = await render("/articles");
  assert.equal(listing.status, 200);
  const listHtml = await listing.text();
  for (const slug of ["how-to-choose-an-international-school", "what-to-really-look-for-on-an-international-school-tour"]) {
    assert.ok(listHtml.includes(`/articles/${slug}`));
    const response = await render(`/articles/${slug}`);
    assert.equal(response.status, 200);
    const html = await response.text();
    assert.match(html, /In this article/);
    assert.match(html, /rel="canonical"/);
    assert.match(html, /<h2 id=/);
    assert.doesNotMatch(html, /## |\*\*A useful question/);
    if (slug.startsWith("how-to")) {
      assert.match(html, /getparentbridge.com/);
      assert.match(html, /<table>/);
      assert.match(html, /feel that they belong/);
    } else {
      assert.match(html, /ordinary Tuesday morning/);
      assert.match(html, /everyday life really be like here/);
    }
  }
  assert.equal((await render("/articles/not-a-real-article")).status, 404);
});

test("article URLs are included in the sitemap", async () => {
  const response = await render("/sitemap.xml");
  assert.equal(response.status, 200);
  const xml = await response.text();
  assert.match(xml, /worldschoolindex.com\/articles<\/loc>/);
  assert.match(xml, /articles\/how-to-choose-an-international-school/);
  assert.match(xml, /articles\/what-to-really-look-for-on-an-international-school-tour/);
});

async function render(pathname = "/") {
  const workerUrl = new URL("../dist/server/index.js", import.meta.url);
  workerUrl.searchParams.set("test", `${process.pid}-${Date.now()}-${pathname}`);
  const { default: worker } = await import(workerUrl.href);

  return worker.fetch(
    new Request(`http://localhost${pathname}`, {
      headers: { accept: "text/html" },
    }),
    {
      ASSETS: {
        fetch: async () => new Response("Not found", { status: 404 }),
      },
    },
    {
      waitUntil() {},
      passThroughOnException() {},
    },
  );
}

async function checkedLabel(country, slug) {
  const record = JSON.parse(await readFile(
    new URL(`../data/schools/${country}/${slug}.json`, import.meta.url),
    "utf8",
  ));
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(`${record.last_verified}T00:00:00Z`));
}

test("server-renders the global coverage roadmap", async () => {
  const response = await render();
  assert.equal(response.status, 200);
  assert.match(response.headers.get("content-type") ?? "", /^text\/html\b/i);

  const html = await response.text();
  assert.match(html, /<title>World School Index/i);
  assert.match(html, /Find the right international school, anywhere\./);
  assert.match(html, /Global coverage roadmap/);
  assert.match(html, /Vietnam, Thailand, Singapore, and Malaysia live\. Southeast Asia expanding\./);
  assert.match(html, /Thailand/);
  assert.match(html, /Singapore/);
  assert.match(html, /href="\/countries\/malaysia"/);
  assert.doesNotMatch(html, /codex-preview|react-loading-skeleton/i);
});

test("ships normalized entities in the public data export", async () => {
  const [layout, packageJson, dataExport] = await Promise.all([
    readFile(new URL("../app/layout.tsx", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../public/data/vietnam-schools.json", import.meta.url), "utf8"),
  ]);

  const parsed = JSON.parse(dataExport);
  assert.equal(parsed.schemaVersion, "2.0");
  assert.equal(parsed.recordCount, 36);
  assert.equal(parsed.entities.schools.length, 36);
  assert.equal(parsed.entities.campuses.length, 36);
  assert.equal(parsed.entities.sources.length, 36);
  assert.equal(parsed.entities.verifications.length, 36);
  assert.ok(parsed.records.every((record) => !("summary" in record)));
  assert.match(layout, /World School Index/);
  assert.doesNotMatch(packageJson, /react-loading-skeleton/);
  assert.doesNotMatch(layout, /codex-preview|_sites-preview|themeColor|\bViewport\b/);

  await assert.rejects(access(new URL("../app/_sites-preview/", import.meta.url)));
  await assert.rejects(access(new URL("public/_sites-preview", templateRoot)));
});

test("ships the first source-checked Thailand collection", async () => {
  const dataExport = await readFile(
    new URL("../public/data/thailand-schools.json", import.meta.url),
    "utf8",
  );
  const parsed = JSON.parse(dataExport);
  assert.equal(parsed.schemaVersion, "2.0");
  assert.equal(parsed.recordCount, parsed.records.length);
  assert.equal(parsed.entities.schools.length, parsed.recordCount);
  assert.equal(parsed.entities.campuses.length, parsed.recordCount);
  assert.equal(parsed.entities.sources.length, parsed.recordCount);
  assert.equal(parsed.entities.verifications.length, parsed.recordCount);
});

test("renders Phuket schools with their existing index gate", async () => {
  const [bcis, kinderville, sitemap] = await Promise.all([
    render("/schools/bcis-international-school-phuket"),
    render("/schools/kinderville-nova-international-school"),
    render("/sitemap.xml"),
  ]);
  assert.equal(bcis.status, 200);
  assert.equal(kinderville.status, 200);
  assert.match(await bcis.text(), /name="robots" content="index,\s*follow"/);
  assert.match(await kinderville.text(), /name="robots" content="noindex,\s*follow"/);
  const xml = await sitemap.text();
  assert.match(xml, /\/schools\/bcis-international-school-phuket/);
  assert.doesNotMatch(xml, /\/schools\/kinderville-nova-international-school/);
});

test("keeps the Vietnam country directory available", async () => {
  const response = await render("/countries/vietnam");
  assert.equal(response.status, 200);
  const html = await response.text();
  assert.match(html, /<title>International Schools in Vietnam/);
  assert.match(html, /36/);
  assert.match(html, /href="\/data\/vietnam-schools\.json"/);
});

test("renders the Thailand country directory and Thailand school records", async () => {
  const [countryResponse, schoolResponse, blockedSchoolResponse, conflictingSchoolResponse] = await Promise.all([
    render("/countries/thailand"),
    render("/schools/international-school-bangkok"),
    render("/schools/singapore-international-school-nonthaburi"),
    render("/schools/new-american-chinese-international-school"),
  ]);
  assert.equal(countryResponse.status, 200);
  assert.equal(schoolResponse.status, 200);
  assert.equal(blockedSchoolResponse.status, 200);
  assert.equal(conflictingSchoolResponse.status, 200);

  const countryHtml = await countryResponse.text();
  assert.match(countryHtml, /<title>International Schools in Thailand/);
  const listedCount = countryHtml.match(/<strong>(\d+)<\/strong><span>school profiles<\/span>/)?.[1];
  const thailandExport = JSON.parse(await readFile(new URL("../public/data/thailand-schools.json", import.meta.url), "utf8"));
  assert.equal(Number(listedCount), thailandExport.recordCount);
  assert.match(countryHtml, /href="\/data\/thailand-schools\.json"/);
  assert.match(countryHtml, /Bangkok/);
  assert.match(countryHtml, /Chiang Mai/);
  assert.match(countryHtml, /Phuket/);

  const schoolHtml = await schoolResponse.text();
  assert.match(schoolHtml, /International School Bangkok/);
  assert.match(schoolHtml, /Nonthaburi[\s\S]*Thailand/);
  assert.match(schoolHtml, /School profile/);
  assert.match(schoolHtml, /Official sources checked/);
  assert.doesNotMatch(schoolHtml, /Evidence capture pending/i);
  assert.doesNotMatch(schoolHtml, /application\/ld\+json/);
  assert.match(schoolHtml, /name="robots" content="noindex,\s*follow"/);

  const blockedSchoolHtml = await blockedSchoolResponse.text();
  assert.match(blockedSchoolHtml, /SISB Nonthaburi Campus/);
  assert.doesNotMatch(blockedSchoolHtml, /application\/ld\+json/);
  assert.match(blockedSchoolHtml, /name="robots" content="noindex,\s*follow"/);

  const conflictingSchoolHtml = await conflictingSchoolResponse.text();
  assert.match(conflictingSchoolHtml, /New American Chinese International School/);
  assert.match(conflictingSchoolHtml, /School profile/);
  assert.match(conflictingSchoolHtml, /name="robots" content="noindex,\s*follow"/);
  assert.doesNotMatch(conflictingSchoolHtml, /Grades 5–8|Grades 6–8/);
});

test("publishes directory hubs and a clear data disclaimer", async () => {
  const [homeResponse, disclaimerResponse] = await Promise.all([
    render("/"),
    render("/disclaimer"),
  ]);
  const homeHtml = await homeResponse.text();
  const disclaimerHtml = await disclaimerResponse.text();

  assert.match(homeHtml, /name="robots" content="index,\s*follow"/);
  assert.match(homeHtml, /official-source-linked profiles/);
  assert.match(disclaimerHtml, /Use the directory as a starting point/);
  assert.match(disclaimerHtml, /Always confirm important details directly with the school/);
});

test("surfaces the source-backed Hanoi open-day answer on the existing city hub", async () => {
  const response = await render("/cities/hanoi");
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /What open day is published for a Hanoi international school\?/);
  assert.match(html, /Open Day \(9 am, 4th August\) - Application Fee Waiver/);
  assert.match(html, /Official open-day notice/);
  assert.match(html, /Checked[\s\S]*Aug 3, 2026/);
  assert.match(html, /href="\/schools\/british-international-school-hanoi"/);
  assert.match(html, /16[\s\S]*official-source-linked profiles/);
  assert.match(html, /Dwight School Hanoi/);
  assert.match(html, /Westlink International School/);
  assert.match(html, /The International School @ ParkCity Hanoi/);
  assert.match(html, /True North International School/);
  assert.match(html, /Reigate Grammar School Vietnam/);
  assert.match(html, /Fairmont International School \(Formerly Hanoi Toronto School\)/);
  assert.match(html, /Singapore International School @ Ciputra/);
  assert.match(html, /Singapore International School @ Van Phuc/);
  assert.match(html, /Singapore International School @ Gamuda Gardens/);
  assert.doesNotMatch(html, /Evidence capture pending/i);
});

test("indexes Hanoi profiles only after their evidence gate is met", async () => {
  const [response, indexedResponse] = await Promise.all([
    render("/schools/dwight-school-hanoi"),
    render("/schools/british-international-school-hanoi"),
  ]);
  const [html, indexedHtml] = await Promise.all([response.text(), indexedResponse.text()]);

  assert.equal(response.status, 200);
  assert.match(html, /Dwight School Hanoi/);
  assert.match(html, /Official sources checked/);
  assert.match(html, /name="robots" content="index,\s*follow"/);
  assert.match(html, /Verified school profile/);
  assert.doesNotMatch(html, /Verification status|Search indexing|core fields/);
  assert.match(html, /href="https:\/\/dwighthanoi\.org\/"[^>]*>Visit school website/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /Evidence review|\b4\/12\b/);
  assert.match(indexedHtml, /application\/ld\+json/);
  assert.match(indexedHtml, /name="robots" content="index,\s*follow"/);
  assert.match(indexedHtml, /Verified school profile/);
  assert.doesNotMatch(indexedHtml, /Verification status|Search indexing|core fields/);
});

test("shows True North's sourced tuition bands without claiming an academic year", async () => {
  const response = await render("/schools/true-north-international-school");
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /Tuition schedule/);
  assert.match(html, /Foundation Year[\s\S]*300,000,000/);
  assert.match(html, /International Track[\s\S]*650,000,000/);
  assert.match(html, /MOET Track[\s\S]*290,000,000/);
  assert.match(html, /href="https:\/\/truenorth\.edu\.vn\/"[^>]*>Visit school website/);
  assert.match(html, /name="robots" content="index,\s*follow"/);
  assert.match(html, /Verified school profile/);
  assert.doesNotMatch(html, /2026-2027 tuition/);
});

test("renders the supplied SIS and Fairmont fee schedules with each official source", async () => {
  const [ciputra, gamuda, fairmont] = await Promise.all([
    render("/schools/singapore-international-school-ciputra"),
    render("/schools/singapore-international-school-gamuda-gardens"),
    render("/schools/fairmont-international-school-vietnam"),
  ]);
  const [ciputraHtml, gamudaHtml, fairmontHtml] = await Promise.all([
    ciputra.text(), gamuda.text(), fairmont.text(),
  ]);

  assert.match(ciputraHtml, /498,380,000/);
  assert.match(ciputraHtml, /338,488,000/);
  assert.match(ciputraHtml, /208,593,000/);
  assert.match(ciputraHtml, /International-Programme-Feb-2026-EN\.pdf/);
  assert.match(ciputraHtml, /Integrated-Kindergarten-Programme\.pdf/);
  assert.match(ciputraHtml, /Attendance/);
  assert.match(ciputraHtml, /Yearly Payment Plan/);
  assert.match(gamudaHtml, /267,999,000/);
  assert.match(gamudaHtml, /Half Day with Lunch/);
  assert.match(gamudaHtml, /663,575,000/);
  assert.match(gamudaHtml, /International-Kindergarten-Programme_-10-Feb-2026-EN\.pdf/);
  assert.match(gamudaHtml, /Integrated-Programme_-10-Feb-2026-EN\.pdf/);
  assert.match(fairmontHtml, /2026 - 2027 tuition/);
  assert.match(fairmontHtml, /Yearly Plan/);
  assert.match(fairmontHtml, /225,060,000/);
  assert.match(fairmontHtml, /655,987,500/);
  assert.match(fairmontHtml, /379,933,500/);
  assert.match(fairmontHtml, /fairmontschools\.edu\.vn\/admissions\/tuition-fees/);
  for (const html of [ciputraHtml, gamudaHtml]) {
    assert.match(html, /name="robots" content="index,\s*follow"/);
  }
  assert.match(fairmontHtml, /name="robots" content="noindex,\s*follow"/);
});

test("surfaces the source-backed Ho Chi Minh City fee answer on the existing city hub", async () => {
  const response = await render("/cities/ho-chi-minh-city");
  const html = await response.text();
  const checked = await checkedLabel("vietnam", "saigon-south-international-school");

  assert.equal(response.status, 200);
  assert.match(html, /Which listed Ho Chi Minh City school publishes 2026–27 fees\?/);
  assert.match(html, /listed profiles has a verified 2026-2027 tuition schedule/);
  assert.match(html, /530,192,000[\s\S]*EC 3-4[\s\S]*924,546,000[\s\S]*Grade 11-12/);
  assert.match(html, /Official 2026-2027 fee schedule/);
  assert.match(html, new RegExp(`Checked[\\s\\S]*${checked}`));
  assert.match(html, /href="\/schools\/saigon-south-international-school"/);
  assert.doesNotMatch(html, /Evidence capture pending/i);
});

test("ships the first source-checked Singapore collection", async () => {
  const dataExport = await readFile(
    new URL("../public/data/singapore-schools.json", import.meta.url),
    "utf8",
  );
  const parsed = JSON.parse(dataExport);
  assert.equal(parsed.schemaVersion, "2.0");
  assert.equal(parsed.recordCount, 17);
  assert.equal(parsed.entities.schools.length, 17);
  assert.equal(parsed.entities.campuses.length, 17);
  assert.equal(parsed.entities.sources.length, 17);
  assert.equal(parsed.entities.verifications.length, 17);
});

test("renders the Singapore country directory and a provisional Singapore record", async () => {
  const [countryResponse, schoolResponse] = await Promise.all([
    render("/countries/singapore"),
    render("/schools/uwc-south-east-asia"),
  ]);
  assert.equal(countryResponse.status, 200);
  assert.equal(schoolResponse.status, 200);
  const countryHtml = await countryResponse.text();
  const schoolHtml = await schoolResponse.text();
  assert.match(countryHtml, /International Schools in Singapore/);
  assert.match(countryHtml, /17<\/strong><span>school profiles/);
  assert.match(countryHtml, /href="\/data\/singapore-schools\.json"/);
  assert.match(schoolHtml, /UWC South East Asia/);
  assert.match(schoolHtml, /noindex/);
});

test("renders the nine new Singapore provisional profiles without indexing them", async () => {
  const slugs = [
    "iss-international-school", "integrated-international-school",
    "international-community-school-singapore", "perse-school-singapore",
    "hwa-chong-international-school", "astor-international-school",
    "xcl-world-academy", "gess-international-school",
    "chatsworth-international-school",
  ];
  for (const slug of slugs) {
    const response = await render(`/schools/${slug}`);
    assert.equal(response.status, 200, slug);
    const html = await response.text();
    assert.match(html, /name="robots" content="noindex,\s*follow"/);
    assert.match(html, /Official sources checked/);
  }
});

test("exports and renders the Malaysia city collections without indexing thin records", async () => {
  const dataExport = JSON.parse(await readFile(
    new URL("../public/data/malaysia-schools.json", import.meta.url),
    "utf8",
  ));
  const [countryResponse, cityResponse, penangResponse, johorResponse, schoolResponse, penangSchoolResponse, pelitaResponse, johorSchoolResponse, realResponse] = await Promise.all([
    render("/countries/malaysia"),
    render("/cities/kuala-lumpur"),
    render("/cities/penang"),
    render("/cities/johor-bahru"),
    render("/schools/cempaka-damansara-heights"),
    render("/schools/straits-international-school-penang"),
    render("/schools/pelita-international-school"),
    render("/schools/marlborough-college-malaysia"),
    render("/schools/real-international-school-johor-bahru"),
  ]);
  assert.equal(dataExport.schemaVersion, "2.0");
  assert.equal(dataExport.recordCount, 51);
  assert.equal(dataExport.entities.schools.length, 51);
  assert.equal(countryResponse.status, 200);
  assert.equal(cityResponse.status, 200);
  assert.equal(penangResponse.status, 200);
  assert.equal(johorResponse.status, 200);
  assert.equal(schoolResponse.status, 200);
  assert.equal(penangSchoolResponse.status, 200);
  assert.equal(pelitaResponse.status, 200);
  assert.equal(johorSchoolResponse.status, 200);
  assert.equal(realResponse.status, 200);
  const countryHtml = await countryResponse.text();
  const schoolHtml = await schoolResponse.text();
  const penangHtml = await penangResponse.text();
  const johorHtml = await johorResponse.text();
  const penangSchoolHtml = await penangSchoolResponse.text();
  const pelitaHtml = await pelitaResponse.text();
  const johorSchoolHtml = await johorSchoolResponse.text();
  const realHtml = await realResponse.text();
  assert.match(countryHtml, /International Schools in Malaysia/);
  assert.match(countryHtml, /51<\/strong><span>school profiles/);
  assert.match(countryHtml, /href="\/data\/malaysia-schools\.json"/);
  assert.match(schoolHtml, /Cempaka Damansara Heights/);
  assert.match(schoolHtml, /name="robots" content="noindex,\s*follow"/);
  assert.match(schoolHtml, /Official sources checked/);
  assert.match(penangHtml, /International Schools in Penang/);
  assert.match(penangHtml, /12<!-- --> official-source-linked profiles/);
  assert.match(penangSchoolHtml, /Straits International School Penang/);
  assert.match(penangSchoolHtml, /name="robots" content="noindex,\s*follow"/);
  assert.match(penangSchoolHtml, /Official sources checked/);
  assert.match(pelitaHtml, /Pelita International School/);
  assert.match(pelitaHtml, /Tuition \(<!-- -->as published<!-- -->\)/);
  assert.match(pelitaHtml, />10,320<\/td>/);
  assert.match(pelitaHtml, /name="robots" content="noindex,\s*follow"/);
  assert.match(johorHtml, /International Schools in Johor Bahru/);
  assert.match(johorHtml, /10<!-- --> official-source-linked profiles/);
  assert.match(johorSchoolHtml, /Marlborough College Malaysia/);
  assert.match(johorSchoolHtml, /name="robots" content="noindex,\s*follow"/);
  assert.match(johorSchoolHtml, /Official sources checked/);
  assert.match(realHtml, /REAL International School Johor Bahru/);
  assert.match(realHtml, /Tuition \(<!-- -->as published<!-- -->\)/);
  assert.match(realHtml, />30,210<\/td>/);
  assert.match(realHtml, /name="robots" content="index,\s*follow"/);
});

test("publishes the Ipoh hub and applies the school index gate", async () => {
  const [city, tenby, fairview, wesley] = await Promise.all([
    render("/cities/ipoh"),
    render("/schools/tenby-schools-ipoh"),
    render("/schools/fairview-international-school-ipoh"),
    render("/schools/wesley-methodist-school-ipoh-international"),
  ]);
  assert.equal(city.status, 200);
  assert.equal(tenby.status, 200);
  assert.equal(fairview.status, 200);
  assert.equal(wesley.status, 404);
  const cityHtml = await city.text();
  const tenbyHtml = await tenby.text();
  const fairviewHtml = await fairview.text();
  assert.match(cityHtml, /International Schools in Ipoh/);
  assert.match(cityHtml, /6<!-- --> official-source-linked profiles/);
  assert.match(tenbyHtml, /name="robots" content="index,\s*follow"/);
  assert.match(tenbyHtml, />18,633<\/td>/);
  assert.match(fairviewHtml, /name="robots" content="noindex,\s*follow"/);
});

test("publishes the Melaka hub and keeps all four provisional schools out of the sitemap", async () => {
  const slugs = [
    "malacca-expatriate-school",
    "melaka-international-school",
    "uum-international-secondary-school-melaka",
    "planetarium-international-school-melaka",
  ];
  const [city, sitemap, ...schools] = await Promise.all([
    render("/cities/melaka"),
    render("/sitemap.xml"),
    ...slugs.map((slug) => render("/schools/" + slug)),
  ]);
  assert.equal(city.status, 200);
  assert.equal(sitemap.status, 200);
  const cityHtml = await city.text();
  const sitemapXml = await sitemap.text();
  assert.match(cityHtml, /International Schools in Melaka/);
  assert.match(cityHtml, /4<!-- --> official-source-linked profiles/);
  assert.match(cityHtml, /name="robots" content="index,\s*follow"/);
  for (const [index, slug] of slugs.entries()) {
    assert.ok(cityHtml.includes('href="/schools/' + slug + '"'), slug);
    assert.equal(schools[index].status, 200, slug);
    assert.match(await schools[index].text(), /name="robots" content="noindex,\s*follow"/, slug);
    assert.ok(!sitemapXml.includes("/schools/" + slug), slug);
  }
});

test("renders the Miri hub and keeps its provisional schools out of the sitemap", async () => {
  const slugs = [
    "knewton-global-schools-miri",
    "riam-hill-international-secondary-school",
  ];
  const [city, sitemap, ...schools] = await Promise.all([
    render("/cities/miri"),
    render("/sitemap.xml"),
    ...slugs.map((slug) => render("/schools/" + slug)),
  ]);
  assert.equal(city.status, 200);
  assert.equal(sitemap.status, 200);
  const cityHtml = await city.text();
  const sitemapXml = await sitemap.text();
  assert.match(cityHtml, /International Schools in Miri/);
  assert.match(cityHtml, /2<!-- --> official-source-linked profiles/);
  assert.ok(!cityHtml.includes("/schools/ysiss-miri"));
  for (const [index, slug] of slugs.entries()) {
    assert.ok(cityHtml.includes("/schools/" + slug), slug);
    assert.equal(schools[index].status, 200, slug);
    assert.match(await schools[index].text(), /name="robots" content="noindex,\s*follow"/, slug);
    assert.ok(!sitemapXml.includes("/schools/" + slug), slug);
  }
});

test("publishes the Kuching hub and keeps its two Yayasan campuses distinct", async () => {
  const [city, sitemap, borneo, petraJaya, twelfthMile] = await Promise.all([
    render("/cities/kuching"),
    render("/sitemap.xml"),
    render("/schools/borneo-international-school"),
    render("/schools/ysiss-petra-jaya"),
    render("/schools/ysiss-kuching-12th-mile"),
  ]);
  for (const response of [city, sitemap, borneo, petraJaya, twelfthMile]) {
    assert.equal(response.status, 200);
  }
  const cityHtml = await city.text();
  const sitemapXml = await sitemap.text();
  assert.match(cityHtml, /International Schools in Kuching/);
  assert.match(cityHtml, /6<!-- --> official-source-linked profiles/);
  assert.match(await borneo.text(), /name="robots" content="index, *follow"/);
  const petraJayaHtml = await petraJaya.text();
  const twelfthMileHtml = await twelfthMile.text();
  assert.match(petraJayaHtml, /<h1>YSISS Petra Jaya<\/h1>/);
  assert.match(twelfthMileHtml, /<h1>YSISS Kuching \(12th Mile Campus\)<\/h1>/);
  for (const html of [petraJayaHtml, twelfthMileHtml]) {
    assert.match(html, /name="robots" content="noindex, *follow"/);
  }
  assert.ok(sitemapXml.includes("/schools/borneo-international-school"));
  assert.ok(!sitemapXml.includes("/schools/ysiss-petra-jaya"));
  assert.ok(!sitemapXml.includes("/schools/ysiss-kuching-12th-mile"));
});

test("surfaces the source-backed Bangkok fee answer on the existing city hub", async () => {
  const response = await render("/cities/bangkok");
  const html = await response.text();
  const checked = await checkedLabel("thailand", "bangkok-international-preparatory-secondary-school");

  assert.equal(response.status, 200);
  assert.match(html, /Which listed Bangkok school publishes 2026–27 fees\?/);
  assert.match(html, /listed profiles has a verified 2026–27 annual tuition schedule/);
  assert.match(html, /384,800[\s\S]*Pre-Nursery[\s\S]*771,200[\s\S]*Year 13/);
  assert.match(html, /Official 2026–27 fee schedule/);
  assert.match(html, new RegExp(`Checked[\\s\\S]*${checked}`));
  assert.match(html, /href="\/schools\/bangkok-international-preparatory-secondary-school"/);
  assert.match(html, /listed profiles, not every school in Bangkok/);
  assert.doesNotMatch(html, /Evidence capture pending/i);
});

test("surfaces the source-backed Da Nang programme answer on the existing city hub", async () => {
  const response = await render("/cities/da-nang");
  const html = await response.text();
  const checked = await checkedLabel("vietnam", "sakura-olympia-school-system");

  assert.equal(response.status, 200);
  assert.match(html, /What programme change is published for a listed Da Nang school\?/);
  assert.match(html, /Enhanced Dual-Diploma Preparatory Program/);
  assert.match(html, /Grades 9–10 \(from the 2025–2026 school year\)/);
  assert.match(html, /Official programme pathway/);
  assert.match(html, new RegExp(`Checked[\\s\\S]*${checked}`));
  assert.match(html, /href="\/schools\/sakura-olympia-school-system"/);
  assert.match(html, /listed profiles, not every school in Da Nang/);
  assert.doesNotMatch(html, /Evidence capture pending/i);
});

test("shows evidence-backed facts without exposing internal review progress", async () => {
  const response = await render("/schools/united-nations-international-school-hanoi");
  const html = await response.text();

  assert.match(html, /Official sources checked/);
  assert.match(html, /Evidence-backed/);
  assert.doesNotMatch(html, /Open conflicts|Verification status|Verified school profile/);
  assert.match(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /Evidence review|\b7\/12\b/);
  assert.match(html, /name="robots" content="index,\s*follow"/);
});

test("renders supplied Hanoi tuition schedules with official PDF links", async () => {
  const cases = [
    ["dwight-school-hanoi", "360,100,000", "dwighthanoi.org"],
    ["westlink-international-school-hanoi", "404,000,000", "westlink.edu.vn"],
    ["reigate-grammar-school-vietnam", "401,625,000", "reigategrammar.edu.vn"],
    ["international-school-parkcity-hanoi", "211,565,750", "isph.edu.vn"],
    ["united-nations-international-school-hanoi", "17,460", "resources.finalsite.net"],
    ["hanoi-international-school", "440,000,000", "hisvietnam.com"],
  ];
  for (const [slug, amount, domain] of cases) {
    const response = await render(`/schools/${slug}`);
    const html = await response.text();
    assert.equal(response.status, 200, slug);
    assert.match(html, /Published school fees/);
    assert.ok(html.includes(amount), `${slug}: amount is shown`);
    assert.ok(html.includes(domain), `${slug}: official PDF is linked`);
  }
  const westlink = await (await render("/schools/westlink-international-school-hanoi")).text();
  assert.match(westlink, /IB PROGRAM/);
  assert.match(westlink, /BILINGUAL PROGRAM/);
});

test("renders a strict provisional Ho Chi Minh City profile without indexing it", async () => {
  const response = await render("/schools/european-international-school-ho-chi-minh-city");
  const html = await response.text();

  assert.match(html, /Official sources checked/);
  assert.match(html, /Evidence-backed/);
  assert.doesNotMatch(html, /application\/ld\+json/);
  assert.doesNotMatch(html, /Evidence review|\b6\/12\b/);
  assert.match(html, /name="robots" content="noindex,\s*follow"/);
});

test("does not label a partial composite location as evidence-backed", async () => {
  const response = await render("/schools/apu-american-international-school-ho-chi-minh-city");
  const html = await response.text();

  assert.match(html, /Official sources checked/);
  assert.match(html, /Ho Chi Minh City, Vietnam/);
  assert.doesNotMatch(html, /Evidence review|\b2\/12\b/);
  assert.doesNotMatch(html, /Evidence capture pending/i);
  assert.match(html, /name="robots" content="noindex,\s*follow"/);
});

test("keeps pending evidence status private on thin provisional profiles", async () => {
  const response = await render("/schools/sakura-olympia-school-system");
  const html = await response.text();

  assert.match(html, /Not published by the school/);
  assert.doesNotMatch(html, /Evidence capture pending/i);
  assert.match(html, /name="robots" content="noindex,\s*follow"/);
});

test("adds a moderated parent-perspective submission path to every school profile", async () => {
  const response = await render("/schools/sakura-olympia-school-system");
  const html = await response.text();

  assert.equal(response.status, 200);
  assert.match(html, /Parent perspectives/);
  assert.match(html, /Parent-submitted, moderated, and not independently verified/);
  assert.match(html, /No parent perspectives have been published yet/);
  assert.match(html, /action="\/api\/parent-perspectives"/);
  assert.match(html, /Email for moderation only/);
  assert.match(html, /never affect completeness scores, indexing, or school schema/);
  assert.doesNotMatch(html, /aggregateRating|Review/);
});

test("renders the completed Ho Chi Minh City provisional collection without indexing thin profiles", async () => {
  const [abcResponse, tasResponse] = await Promise.all([
    render("/schools/abc-international-school-ho-chi-minh-city"),
    render("/schools/the-american-school-ho-chi-minh-city"),
  ]);
  const [abcHtml, tasHtml] = await Promise.all([abcResponse.text(), tasResponse.text()]);

  assert.match(abcHtml, /Official sources checked/);
  assert.match(abcHtml, /Evidence-backed/);
  assert.match(abcHtml, /name="robots" content="noindex,\s*follow"/);
  assert.doesNotMatch(abcHtml, /application\/ld\+json/);
  assert.doesNotMatch(abcHtml, /Evidence review|\b6\/12\b/);

  assert.match(tasHtml, /Official sources checked/);
  assert.match(tasHtml, /Evidence-backed/);
  assert.match(tasHtml, /name="robots" content="noindex,\s*follow"/);
  assert.doesNotMatch(tasHtml, /application\/ld\+json/);
  assert.doesNotMatch(tasHtml, /Evidence review|\b5\/12\b/);
});

test("renders the Da Nang provisional collection without indexing thin profiles", async () => {
  const [apuResponse, odysseyResponse] = await Promise.all([
    render("/schools/apu-american-international-school-da-nang"),
    render("/schools/odyssey-international-school"),
  ]);
  const [apuHtml, odysseyHtml] = await Promise.all([apuResponse.text(), odysseyResponse.text()]);

  assert.match(apuHtml, /Official sources checked/);
  assert.match(apuHtml, /Evidence-backed/);
  assert.match(apuHtml, /name="robots" content="noindex,\s*follow"/);
  assert.doesNotMatch(apuHtml, /Evidence review|\b5\/12\b/);

  assert.match(odysseyHtml, /Official sources checked/);
  assert.match(odysseyHtml, /Evidence-backed/);
  assert.match(odysseyHtml, /name="robots" content="noindex,\s*follow"/);
  assert.doesNotMatch(odysseyHtml, /Evidence review|\b5\/12\b/);
});
