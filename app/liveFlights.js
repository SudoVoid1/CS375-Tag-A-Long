const MIN_GAP_MS = Number(process.env.AVIATIONSTACK_MIN_GAP_MS) || 61000;
const MONTHLY_LIMIT = Number(process.env.AVIATIONSTACK_MONTHLY_LIMIT) || 90;
const CACHE_DAYS = 30;
const ERROR_SECONDS = 60;
const MAX_PAGES = 30;

const runningJobs = new Set();
let lastRequestAt = null;
let queueTail = Promise.resolve();

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function makeError(status, message) {
  let error = new Error(message);
  error.status = status;
  return error;
}

function inQueue(task) {
  let result = queueTail.then(task);
  queueTail = result.catch(() => {});
  return result;
}

function getBaseUrl() {
  if (process.env.AVIATIONSTACK_BASE_URL) {
    return process.env.AVIATIONSTACK_BASE_URL;
  }
  let protocol = process.env.AVIATIONSTACK_HTTPS === "false" ? "http" : "https";
  return `${protocol}://api.aviationstack.com/v1`;
}

function makeApiError(response, body) {
  let apiError = body && body.error;
  let code = apiError && typeof apiError === "object" ? apiError.code : null;
  let text = apiError && typeof apiError === "object" ? apiError.message : apiError;
  console.log(`Flight API error ${response.status} ${code || ""}: ${text || "no message"}`);

  if (response.status === 429 || code === "rate_limit_reached") {
    let error = makeError(429, "The flight data service is busy, please try again in a minute");
    let seconds = Number(response.headers.get("retry-after"));
    error.retryAfterMs = Number.isFinite(seconds) && seconds > 0 ? Math.min(seconds, 120) * 1000 : MIN_GAP_MS;
    return error;
  }
  if (response.status === 503) {
    return makeError(503, "The flight schedule for that date isn't ready yet, please try again later");
  }
  if (code === "usage_limit_reached") {
    return makeError(503, "The flight search limit for this month has been reached");
  }
  if (code === "function_access_restricted") {
    return makeError(502, "Flight schedules aren't available on our current flight data plan");
  }
  if (code === "invalid_access_key" || code === "missing_access_key") {
    return makeError(502, "The flight data key isn't working, please tell the site owner");
  }
  return makeError(502, "The flight data service had a problem, please try again later");
}

async function fetchPage(airportCode, date, offset) {
  let key = process.env.AVIATIONSTACK_KEY;
  if (!key) {
    throw makeError(503, "The flight data key isn't set up on the server");
  }

  let url = new URL(`${getBaseUrl()}/flightsFuture`);
  url.search = new URLSearchParams({
    access_key: key,
    iataCode: airportCode,
    type: "departure",
    date,
    limit: "100",
    offset: String(offset),
  }).toString();

  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(30000) });
  } catch (error) {
    console.log("Could not reach the flight API");
    throw makeError(502, "Couldn't reach the flight data service, please try again");
  }

  let body = null;
  try {
    body = await response.json();
  } catch (error) {
  }
  if (!response.ok || (body && body.error)) {
    throw makeApiError(response, body);
  }
  if (!body || !Array.isArray(body.data) || !body.pagination) {
    console.log("The flight API sent something unexpected");
    throw makeError(502, "The flight data service sent something unexpected");
  }
  return body;
}

async function waitForGap(pool) {
  if (lastRequestAt === null) {
    let result = await pool.query(`SELECT max(lastRequestAt) AS last FROM apiUsage`);
    lastRequestAt = result.rows[0].last ? new Date(result.rows[0].last).getTime() : 0;
  }
  let wait = lastRequestAt + MIN_GAP_MS - Date.now();
  if (wait > 0) {
    await sleep(wait);
  }
}

async function recordRequest(pool) {
  let month = new Date().toISOString().slice(0, 7);
  let result = await pool.query(
    `INSERT INTO apiUsage (month, requests, lastRequestAt) VALUES ($1, 1, now())
     ON CONFLICT (month) DO UPDATE
       SET requests = apiUsage.requests + 1, lastRequestAt = now()
       WHERE apiUsage.requests < $2
     RETURNING requests`,
    [month, MONTHLY_LIMIT],
  );
  if (result.rows.length === 0) {
    console.log(`Monthly flight API limit of ${MONTHLY_LIMIT} requests reached`);
    throw makeError(503, "The flight search limit for this month has been reached");
  }
  lastRequestAt = Date.now();
  console.log(`Flight API request ${result.rows[0].requests} of ${MONTHLY_LIMIT} this month`);
}

function requestPage(pool, airportCode, date, offset) {
  return inQueue(async () => {
    for (let attempt = 1; ; attempt++) {
      await waitForGap(pool);
      await recordRequest(pool);
      try {
        return await fetchPage(airportCode, date, offset);
      } catch (error) {
        if (error.status !== 429 || attempt >= 3) {
          throw error;
        }
        await sleep(error.retryAfterMs);
      }
    }
  });
}

async function prepareRow(pool, airportCode, date) {
  await pool.query(
    `INSERT INTO departureCache (iataCode, flightDate) VALUES ($1, $2)
     ON CONFLICT DO NOTHING`,
    [airportCode, date],
  );
  await pool.query(
    `UPDATE departureCache
     SET rows = '[]', nextOffset = 0, totalRows = NULL, complete = false, completedAt = NULL
     WHERE iataCode = $1 AND flightDate = $2
       AND ((complete AND completedAt <= now() - ($3 * interval '1 day'))
            OR (NOT complete AND fetchedAt <= now() - interval '1 day'))`,
    [airportCode, date, CACHE_DAYS],
  );
  await pool.query(
    `UPDATE departureCache SET errorStatus = NULL, errorMessage = NULL, errorAt = NULL
     WHERE iataCode = $1 AND flightDate = $2`,
    [airportCode, date],
  );
}

async function runJob(pool, airportCode, date) {
  let key = `${airportCode}|${date}`;
  console.log(`Starting to fetch ${key}`);
  try {
    await prepareRow(pool, airportCode, date);

    for (let page = 0; page < MAX_PAGES; page++) {
      let saved = await pool.query(
        `SELECT nextOffset, complete FROM departureCache WHERE iataCode = $1 AND flightDate = $2`,
        [airportCode, date],
      );
      if (saved.rows[0].complete) break;

      let offset = saved.rows[0].nextoffset;
      let body = await requestPage(pool, airportCode, date, offset);
      let count = body.data.length;
      let total = Number(body.pagination.total) || 0;
      let complete = count === 0 || offset + count >= total;

      await pool.query(
        `UPDATE departureCache
         SET rows = rows || $3::jsonb, nextOffset = $4, totalRows = $5, complete = $6::boolean,
             completedAt = CASE WHEN $6::boolean THEN now() ELSE NULL END, fetchedAt = now()
         WHERE iataCode = $1 AND flightDate = $2`,
        [airportCode, date, JSON.stringify(body.data), offset + count, total, complete],
      );
      console.log(`Saved ${offset + count} of ${total} flights for ${key}`);
      if (complete) break;
    }
    console.log(`Finished fetching ${key}`);
  } catch (error) {
    console.log(`Fetching ${key} stopped: ${error.message}`);
    await pool
      .query(
        `UPDATE departureCache SET errorStatus = $3, errorMessage = $4, errorAt = now()
         WHERE iataCode = $1 AND flightDate = $2`,
        [airportCode, date, error.status || 502, error.status ? error.message : "Something went wrong"],
      )
      .catch((saveError) => console.log("The following error occured:", saveError));
  } finally {
    runningJobs.delete(key);
  }
}


async function getLiveDepartures(pool, airportCode, date) {
  let key = `${airportCode}|${date}`;
  let result = await pool.query(
    `SELECT CASE WHEN complete AND completedAt > now() - ($3 * interval '1 day') THEN rows END AS rows,
            jsonb_array_length(rows) AS fetched, totalRows,
            errorStatus, errorMessage,
            (errorAt > now() - ($4 * interval '1 second')) AS errorRecent
     FROM departureCache WHERE iataCode = $1 AND flightDate = $2`,
    [airportCode, date, CACHE_DAYS, ERROR_SECONDS],
  );
  let row = result.rows[0];

  if (row && row.rows) {
    return { rows: row.rows };
  }
  let progress = { fetched: row ? row.fetched : 0, total: row ? row.totalrows : null };
  if (runningJobs.has(key)) {
    return { loading: progress };
  }
  if (row && row.errorstatus && row.errorrecent) {
    throw makeError(row.errorstatus, row.errormessage);
  }

  runningJobs.add(key);
  runJob(pool, airportCode, date);
  return { loading: progress };
}

module.exports = { getLiveDepartures };