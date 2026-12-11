require("dotenv").config({ path: __dirname + "/../.env" });
const pg = require("pg");
const { getLiveDepartures } = require("./liveFlights");

const pool = new pg.Pool(process.env);
const CHECK_EVERY_MS = 5000;
const MAX_CHECKS = 120;

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function warm(airportCode, date) {
  let known = await pool.query(`SELECT 1 FROM airports WHERE iataCode = $1`, [airportCode]);
  if (known.rows.length === 0) {
    throw new Error(`${airportCode} isn't in the airports table`);
  }

  console.log(`Fetching ${airportCode} on ${date} (the first one can take a couple of minutes)...`);
  for (let check = 0; check < MAX_CHECKS; check++) {
    let result = await getLiveDepartures(pool, airportCode, date);
    if (result.rows) {
      console.log(`Saved ${result.rows.length} flights for ${airportCode} on ${date}`);
      return;
    }
    console.log(`  ${result.loading.fetched} of ${result.loading.total ?? "?"} flights loaded`);
    await sleep(CHECK_EVERY_MS);
  }
  throw new Error(`Gave up waiting for ${airportCode} on ${date}`);
}

async function main() {
  let args = process.argv.slice(2);
  if (args.length === 0 || args.length % 2 !== 0) {
    console.log("Usage: npm run warm -- PHL 2026-12-20 JFK 2026-12-21");
    process.exitCode = 1;
    return;
  }

  try {
    for (let i = 0; i < args.length; i += 2) {
      if (!/^[A-Za-z]{3}$/.test(args[i]) || !/^\d{4}-\d{2}-\d{2}$/.test(args[i + 1])) {
        throw new Error(`"${args[i]} ${args[i + 1]}" should be an airport code and a date like 2026-12-20`);
      }
      await warm(args[i].toUpperCase(), args[i + 1]);
    }
  } catch (error) {
    console.log(`Stopped: ${error.message}`);
    process.exitCode = 1;
  } finally {
    await pool.end();
  }
}

main();