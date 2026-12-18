import fs from "node:fs/promises";
import path from "node:path";
import { countries, schools } from "../data/schools.ts";
import { countryCoverage } from "../data/coverage.ts";
import { normalizeSchoolRecords } from "../data/model.ts";
import { globalSourceRegistry } from "../data/source-registry.ts";

const outputDirectory = path.resolve("public", "data");
await fs.mkdir(outputDirectory, { recursive: true });

function publishableRecord(record) {
  return Object.fromEntries(Object.entries(record).filter(([key]) => key !== "summary"));
}

async function writeExport(filename, payload) {
  const destination = path.join(outputDirectory, filename);
  const generatedOn = new Date().toISOString().slice(0, 10);
  const content = (date) => `${JSON.stringify({
    schemaVersion: payload.schemaVersion,
    generatedOn: date,
    ...payload,
  }, null, 2)}\n`;
  try {
    const previous = await fs.readFile(destination, "utf8");
    const previousDate = JSON.parse(previous).generatedOn;
    if (typeof previousDate === "string" && previous.replaceAll("\r\n", "\n") === content(previousDate)) return;
  } catch (error) {
    if (error.code !== "ENOENT" && !(error instanceof SyntaxError)) throw error;
  }
  await fs.writeFile(destination, content(generatedOn), "utf8");
}

for (const country of countries) {
  const records = schools.filter((school) => school.countryCode === country.code);
  const coverage = countryCoverage.find((item) => item.code === country.code);
  await writeExport(`${country.slug}-schools.json`, {
    schemaVersion: "2.0",
    country: country.name,
    recordCount: records.length,
    coverage,
    entities: normalizeSchoolRecords(records),
    records: records.map(publishableRecord),
  });
  console.log(`Exported ${records.length} ${country.name} school records.`);
}

await writeExport("all-schools.json", {
  schemaVersion: "2.0",
  recordCount: schools.length,
  entities: normalizeSchoolRecords(schools),
  records: schools.map(publishableRecord),
});

await writeExport("global-coverage-plan.json", {
  schemaVersion: "1.0",
  countries: countryCoverage,
  sourceRegistry: globalSourceRegistry,
});

console.log(`Exported ${countryCoverage.length} country coverage stages and ${globalSourceRegistry.length} discovery sources.`);
