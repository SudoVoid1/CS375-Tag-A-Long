require("dotenv").config({ path: __dirname + "/../.env" });
const pg = require("pg");
const express = require("express");
const app = express();
const PORT = process.env.web_port || 3000;

const Pool = pg.Pool;
const pool = new Pool(process.env);
pool.connect().then(function () {
  console.log(`Connected to database ${process.env.database}`);
});

//Login/Hasing Utilities
const argon2 = require("argon2");
const cookieParser = require("cookie-parser");
const crypto = require("crypto");
const SESSION_MS = 24 * 60 * 60 * 1000;
let cookieOptions = {
  httpOnly: true,
  secure: true,
  sameSite: "strict",
  maxAge: SESSION_MS,
};

app.use(express.json());
app.use(cookieParser());
app.use(express.static("public"));
app.use(express.static("trips"));
app.use("/css", express.static("../node_modules/water.css/out"));
app.use("/css", express.static("public/globalComponents/css"));
app.use("/js", express.static("public/globalComponents/js"));

const {
  requireLogin,
  checkTripId,
  checkUserId,
  requireMember,
  requireCreator,
  checkActivityId,
  requireActivityCreator,
} = require("./middleware")(pool);

const { useSampleData, getFlightSearchError, loadDepartures, buildFlightList } =
  require("./flights");
const { parseFlightsToSave, airportsExist, getAirportLocationId, saveFlights } =
  require("./travelPlans");
const { getLiveDepartures } = require("./liveFlights");

/*
 * pool.query returns a object with potentially multiple rows (even if querying one thing),
 * thus, this helper just validates that the query returns only 1 entry.
 */
function getOneRow(result) {
  if (result.rows.length > 1) {
    throw new Error(`Expected 1 row but got ${result.rows.length}`);
  }
  return result.rows[0];
}

function makeToken() {
  return crypto.randomBytes(32).toString("hex");
}

function getLoginError(body) {
  let { username, password } = body;
  if (typeof username !== "string" || username.length < 1 || username.length > 50) {
    return "Please enter a username (up to 50 characters)";
  }
  if (typeof password !== "string" || password.length < 1 || password.length > 200) {
    return "Please enter a password (up to 200 characters)";
  }
  return null;
}

function getSignupError(body) {
  let { username, email, password } = body;
  if (typeof username !== "string" || !/^\w{3,50}$/.test(username)) {
    return "Username must be 3-50 letters, numbers or underscores";
  }
  if (typeof email !== "string" || !/^\S+@\S+$/.test(email) || email.length > 255) {
    return "Please enter a valid email";
  }
  if (typeof password !== "string" || password.length < 8 || password.length > 200) {
    return "Password must be 8-200 characters";
  }
  return null;
}

// Optional fields count as empty when they're missing or left blank
function wasPopulated(value) {
  return value === undefined || value === null || value === "";
}

function getActivityError(body) {
  let {
    activityName,
    category,
    locationId,
    activityDate,
    startTime,
    durationMinutes,
    cost,
    memberIds,
  } = body;
  if (typeof activityName !== "string" || activityName.trim() === "" || activityName.length > 255) {
    return "Activity name is required (up to 255 characters)";
  }
  // Everything else is optional, so before doing validation check if it was even populated.

  if (!wasPopulated(category) && (typeof category !== "string" || category.length > 30)) {
    return "Category must be up to 30 characters";
  }
  if (!wasPopulated(locationId) && !/^\d+$/.test(String(locationId))) {
    return "Location is not valid";
  }
  if (!wasPopulated(activityDate) && !/^\d{4}-\d{2}-\d{2}$/.test(String(activityDate))) {
    return "Date is not valid";
  }
  if (!wasPopulated(startTime) && !/^\d{2}:\d{2}(:\d{2})?$/.test(String(startTime))) {
    return "Time is not valid";
  }
  if (
    !wasPopulated(durationMinutes) &&
    !(Number.isInteger(Number(durationMinutes)) && Number(durationMinutes) > 0)
  ) {
    return "Duration must be a whole number of minutes above 0";
  }
  if (!wasPopulated(cost) && !(Number(cost) >= 0)) {
    return "Cost must be a number 0 or more";
  }
  if (
    !Array.isArray(memberIds) ||
    memberIds.length === 0 ||
    !memberIds.every((memberId) => /^\d+$/.test(String(memberId)))
  ) {
    return "Pick at least one member the activity is for";
  }
  return null;
}

// The activity's values from a request body that passed getActivityError, with defaults filled in
function getActivityValues(body) {
  return {
    activityName: body.activityName.trim(),
    category: wasPopulated(body.category) ? null : body.category,
    locationId: wasPopulated(body.locationId) ? null : body.locationId,
    activityDate: wasPopulated(body.activityDate) ? null : body.activityDate,
    startTime: wasPopulated(body.startTime) ? null : body.startTime,
    durationMinutes: wasPopulated(body.durationMinutes) ? 30 : Number(body.durationMinutes),
    cost: wasPopulated(body.cost) ? 0 : Number(body.cost),
    // Each member once, as numbers
    memberIds: [...new Set(body.memberIds.map(Number))],
    isItem: body.isItem === true,
  };
}

// Resolves to true if every id in memberIds is a member of the trip
function areTripMembers(tripId, memberIds) {
  return pool
    .query(`SELECT count(*) FROM tripMembers WHERE tripId = $1 AND userId = ANY($2::bigint[])`, [
      tripId,
      memberIds,
    ])
    .then((result) => Number(getOneRow(result).count) === memberIds.length);
}

function getBudgetError(body) {
  let { category, amount } = body;
  if (typeof category !== "string" || category.trim() === "" || category.length > 30) {
    return "Category is required (up to 30 characters)";
  }
  if (wasPopulated(amount) || !(Number(amount) >= 0)) {
    return "Budget must be a number 0 or more";
  }
  return null;
}

/*
 * Saves a new session for the user and token.
 */
async function startSession(userId) {
  let token = makeToken();
  await pool.query(`INSERT INTO sessions (token, userId) VALUES ($1, $2)`, [token, userId]);
  console.log(`Started a new session for user ${userId}`);
  return token;
}

// API: Signup for a new account, then log the new user in
app.post("/api/signup", async (req, res) => {
  let body = req.body || {};
  let signupError = getSignupError(body);
  if (signupError) {
    console.log(`Invalid signup: ${signupError}`);
    return res.status(400).json({ error: signupError });
  }
  let { username, email, password } = body;

  // Check the username and email aren't already used.
  let result;
  let existingUser;
  try {
    result = await pool.query(
      `SELECT userId FROM users WHERE username = $1 OR email = $2 LIMIT 1`,
      [username, email],
    );
    existingUser = getOneRow(result);
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }
  if (existingUser) {
    console.log(`Username ${username} or email ${email} is already taken`);
    return res.status(409).json({ error: "That username or email is already taken" });
  }

  // Only the hash is stored, never the password itself
  let passwordHash;
  try {
    passwordHash = await argon2.hash(password);
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }

  let newUserId;
  try {
    result = await pool.query(
      `INSERT INTO users (username, email, passwordHash) VALUES ($1, $2, $3)
       RETURNING userId`,
      [username, email, passwordHash],
    );
    newUserId = getOneRow(result).userid;
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }
  console.log(`Created user ${username} with id ${newUserId}`);

  let token;
  try {
    token = await startSession(newUserId);
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }
  return res.status(201).cookie("token", token, cookieOptions).json({ username });
});

// API: Login to an existing account
app.post("/api/login", async (req, res) => {
  let body = req.body || {};
  let loginError = getLoginError(body);
  if (loginError) {
    console.log(`Invalid login: ${loginError}`);
    return res.status(400).json({ error: loginError });
  }
  let { username, password } = body;
  console.log(`Login attempt for ${username}`);

  // Get the stored password hash
  let user;
  try {
    let result = await pool.query(`SELECT userId, passwordHash FROM users WHERE username = $1`, [
      username,
    ]);
    user = getOneRow(result);
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }

  if (!user) {
    console.log(`No user named ${username}`);
    return res.status(401).json({ error: "Wrong username or password" });
  }

  try {
    if (!(await argon2.verify(user.passwordhash, password))) {
      console.log(`Wrong password for ${username}`);
      return res.status(401).json({ error: "Wrong username or password" });
    }
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }

  let token;
  try {
    token = await startSession(user.userid);
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }
  console.log(`${username} logged in`);
  return res.cookie("token", token, cookieOptions).json({ username });
});

// API: Logs out and deletes the session and cookie.
app.post("/api/logout", (req, res) => {
  let { token } = req.cookies;
  pool
    .query(`DELETE FROM sessions WHERE token = $1 RETURNING userId`, [token || ""])
    .then((result) => getOneRow(result))
    .then((session) => {
      if (session) {
        console.log(`User ${session.userid} logged out`);
      } else {
        console.log("Logout with no active session");
      }
      res.clearCookie("token", cookieOptions).json({ message: "Success" });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).json({ error: "Something went wrong" });
    });
});

// Every /api route below this requires a logged in user.
app.use("/api", requireLogin);

/* Applies the middleware on every trip/* request.
 * First checks if a tripId is even valid, then if the current user is the owner/member of the requested trip (if not then they are blocked).
 */
app.use("/api/trips/:tripId", checkTripId, requireMember);

/* Applies the middleware on every activity/* request (edit or deleting).
 * Checks that activityId is valid, and that the
 * current user is the creator.
 */
app.use("/api/trips/:tripId/activities/:activityId", checkActivityId, requireActivityCreator);

// API: User name for the logged in user
app.get("/api/userInfo", (req, res) => {
  pool
    .query(`SELECT userId, username, email FROM users WHERE userId = $1`, [req.userId])
    .then((result) => res.json(getOneRow(result)))
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).json({ error: "Something went wrong" });
    });
});

// API: Get ALL the trips the current user is a member of
app.get("/api/trips", (req, res) => {
  console.log(`Getting trips for user ${req.userId}`);
  pool
    .query(
      `SELECT trips.*, s.locationName AS startLocation, e.locationName AS endLocation
       FROM trips
       NATURAL JOIN tripMembers
       JOIN locations s ON s.locationId = trips.startLocationId
       JOIN locations e ON e.locationId = trips.endLocationId
       WHERE tripMembers.userId = $1
       ORDER BY trips.startDateTime`,
      [req.userId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} trips for user ${req.userId}:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Get a specific trip
app.get("/api/trips/:tripId", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting trip ${tripId}`);
  pool
    .query(
      // isCreator is true/false: whether the current user made this trip
      `SELECT trips.*, s.locationName AS startLocation, e.locationName AS endLocation,
              trips.createdByUser = $2 AS isCreator
       FROM trips
       JOIN locations s ON s.locationId = trips.startLocationId
       JOIN locations e ON e.locationId = trips.endLocationId
       WHERE tripId = $1`,
      [tripId, req.userId],
    )
    .then((result) => getOneRow(result))
    .then((trip) => {
      console.log(`Found trip ${tripId}:`, trip);
      res.json(trip);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Get all locations (for the From / To / Location dropdowns)
app.get("/api/locations", (req, res) => {
  console.log("Getting all locations");
  pool
    .query(`SELECT * FROM locations ORDER BY locationName`)
    .then((result) => {
      console.log(`Found ${result.rows.length} locations:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Search airports for the Travel page autocomplete.
// Matches the start of the code, city or country, or any part of the airport name.
app.get("/api/airports", (req, res) => {
  let q = req.query.q;

  // q must be a plain string (?q=a&q=b would make it an array)
  if (typeof q !== "string") {
    return res.status(400).json({ error: "Please give a search term" });
  }
  q = q.trim();
  if (q.length > 50) {
    return res.status(400).json({ error: "Search term is too long" });
  }
  // Nothing typed yet, so nothing to suggest
  if (q === "") {
    return res.json([]);
  }

  // Escape % and _ so they are searched for literally instead of acting as wildcards
  let term = q.replace(/[\\%_]/g, "\\$&");

  console.log(`Searching airports for "${q}"`);
  pool
    .query(
      `SELECT iataCode, airportName, city, region, country, latitude, longitude, timezone
       FROM airports
       WHERE iataCode ILIKE $1 || '%'
          OR city ILIKE $1 || '%'
          OR country ILIKE $1 || '%'
          OR airportName ILIKE '%' || $1 || '%'
       ORDER BY (iataCode ILIKE $1) DESC,
                (iataCode ILIKE $1 || '%') DESC,
                (city ILIKE $1 || '%') DESC,
                city, airportName
       LIMIT 8`,
      [term],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} airports for "${q}"`);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Search airports for the Travel page autocomplete.
// Matches the start of the code, city or country, or any part of the airport name.
app.get("/api/airports", (req, res) => {
  let q = req.query.q;

  // q must be a plain string (?q=a&q=b would make it an array)
  if (typeof q !== "string") {
    return res.status(400).json({ error: "Please give a search term" });
  }
  q = q.trim();
  if (q.length > 50) {
    return res.status(400).json({ error: "Search term is too long" });
  }
  // Nothing typed yet, so nothing to suggest
  if (q === "") {
    return res.json([]);
  }

  // Escape % and _ so they are searched for literally instead of acting as wildcards
  let term = q.replace(/[\\%_]/g, "\\$&");

  console.log(`Searching airports for "${q}"`);
  pool
    .query(
      `SELECT iataCode, airportName, city, region, country, latitude, longitude, timezone
       FROM airports
       WHERE iataCode ILIKE $1 || '%'
          OR city ILIKE $1 || '%'
          OR country ILIKE $1 || '%'
          OR airportName ILIKE '%' || $1 || '%'
       ORDER BY (iataCode ILIKE $1) DESC,
                (iataCode ILIKE $1 || '%') DESC,
                (city ILIKE $1 || '%') DESC,
                city, airportName
       LIMIT 8`,
      [term],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} airports for "${q}"`);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Search flights from one airport to another on a date.
app.get("/api/flights", async (req, res) => {
  let searchError = getFlightSearchError(req.query);
  if (searchError) {
    console.log(`Invalid flight search: ${searchError}`);
    return res.status(400).json({ error: searchError });
  }
  let from = req.query.from.toUpperCase();
  let to = req.query.to.toUpperCase();
  let date = req.query.date;
  console.log(`Searching flights from ${from} to ${to} on ${date}`);

  // Both airports must be in our airports table (this also gives us their timezones)
  let airports;
  try {
    let result = await pool.query(
      `SELECT iataCode, timezone FROM airports WHERE iataCode IN ($1, $2)`,
      [from, to],
    );
    airports = result.rows;
  } catch (error) {
    console.log("The following error occured:", error);
    return res.status(500).json({ error: "Something went wrong" });
  }
  let fromAirport = airports.find((airport) => airport.iatacode === from);
  let toAirport = airports.find((airport) => airport.iatacode === to);
  if (!fromAirport || !toAirport) {
    console.log(`Unknown airport in ${from} to ${to}`);
    return res.status(404).json({ error: "We don't have that airport yet" });
  }

  try {
    let rows;
    if (useSampleData()) {
      rows = await loadDepartures(from, date);
    } else {
      let live = await getLiveDepartures(pool, from, date);
      if (live.loading) {
        // Still being fetched in the background, the page asks again in a few seconds
        return res.status(202).json({ loading: true, ...live.loading });
      }
      rows = live.rows;
    }
    let flights = buildFlightList(rows, to, fromAirport.timezone, toAirport.timezone);
    console.log(`Found ${flights.length} flights from ${from} to ${to}`);
    res.json({ sample: useSampleData(), flights });
  } catch (error) {
    console.log("The following error occured:", error);
    // Errors we made on purpose carry a status and a message that is safe to show
    if (error.status) {
      return res.status(error.status).json({ error: error.message });
    }
    res.status(500).json({ error: "Something went wrong" });
  }
});

// API: Get the flights saved to a trip (one row per ticket, with who it covers).
app.get("/api/trips/:tripId/travel", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting saved flights for trip ${tripId}`);
  pool
    .query(
      // canDelete is true for whoever saved the flight and for the trip's creator
      `SELECT p.travelPlanId, p.mode, p.carrier, p.flightNumber, p.fromAirport, p.toAirport,
              to_char(p.departsAt, 'YYYY-MM-DD HH24:MI:SS') AS departs,
              to_char(p.arrivesAt, 'YYYY-MM-DD HH24:MI:SS') AS arrives,
              p.durationMinutes, p.totalPrice AS price,
              (p.createdByUser = $2 OR t.createdByUser = $2) AS canDelete,
              json_agg(json_build_object('userid', u.userId, 'username', u.username)
                       ORDER BY u.username) AS members
       FROM travelPlans p
       JOIN trips t ON t.tripId = p.tripId
       JOIN travelPlanMembers m ON m.travelPlanId = p.travelPlanId
       JOIN users u ON u.userId = m.userId
       WHERE p.tripId = $1
       GROUP BY p.travelPlanId, t.tripId
       ORDER BY p.departsAt, p.travelPlanId`,
      [tripId, req.userId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} saved flights for trip ${tripId}`);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Save a flight (and its return flight, if it has one) to a trip the user is already in,
// for one or more of its members.
app.post("/api/trips/:tripId/travel", async (req, res) => {
  let tripId = req.params.tripId;
  let parsed = parseFlightsToSave(req.body);
  if (parsed.error) {
    console.log(`Invalid flight to save: ${parsed.error}`);
    return res.status(400).json({ error: parsed.error });
  }
  let flights = parsed.flights;
  // If the page didn't say who the ticket is for, it is just for the person saving it
  let memberIds = parsed.memberIds || [req.userId];
  console.log(`User ${req.userId} saving ${flights.length} flight(s) to trip ${tripId}`);

  let client;
  try {
    // Everyone on the ticket has to be a member of this trip
    let members = await pool.query(
      `SELECT userId FROM tripMembers WHERE tripId = $1 AND userId = ANY($2::bigint[])`,
      [tripId, memberIds],
    );
    if (members.rows.length !== memberIds.length) {
      console.log(`Some of ${memberIds} are not members of trip ${tripId}`);
      return res.status(400).json({ error: "Everyone on a ticket has to be a member of the trip" });
    }
    // (a return flight uses the same two airports, so checking the first flight is enough)
    if (!(await airportsExist(pool, flights[0].from, flights[0].to))) {
      return res.status(404).json({ error: "We don't have that airport yet" });
    }

    // A transaction so a round trip saves both of its flights, or neither
    client = await pool.connect();
    await client.query("BEGIN");
    let ids = await saveFlights(client, tripId, req.userId, flights, memberIds);
    await client.query("COMMIT");
    console.log(`Saved ${ids.length} flight(s) to trip ${tripId} as ${ids}`);
    res.status(201).json({ travelplanid: ids[0], returnplanid: ids[1] });
  } catch (error) {
    console.log("The following error occured:", error);
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }
    res.status(500).json({ error: "Something went wrong" });
  } finally {
    if (client) {
      client.release();
    }
  }
});

// API: Remove a saved flight. Only whoever saved it, or the trip's creator, can do that.
app.delete("/api/trips/:tripId/travel/:travelPlanId", (req, res) => {
  let tripId = req.params.tripId;
  let travelPlanId = req.params.travelPlanId;

  // travelPlanId must be only digits, same check as checkTripId
  if (!/^\d+$/.test(travelPlanId)) {
    console.log(`Invalid travel plan id: ${travelPlanId}`);
    return res.status(400).json({ error: "Travel plan id must be a whole number" });
  }

  console.log(`User ${req.userId} removing saved flight ${travelPlanId} from trip ${tripId}`);
  pool
    .query(
      `SELECT p.createdByUser, t.createdByUser AS tripCreator
       FROM travelPlans p
       JOIN trips t ON t.tripId = p.tripId
       WHERE p.travelPlanId = $1 AND p.tripId = $2`,
      [travelPlanId, tripId],
    )
    .then((result) => getOneRow(result))
    .then((plan) => {
      if (!plan) {
        console.log(`No saved flight ${travelPlanId} in trip ${tripId}`);
        return res.status(404).json({ error: "Flight not found" });
      }
      // Postgres sends BIGINT ids back as strings, so compare as numbers
      if (Number(plan.createdbyuser) !== req.userId && Number(plan.tripcreator) !== req.userId) {
        console.log(`User ${req.userId} tried to remove someone else's flight ${travelPlanId}`);
        return res
          .status(403)
          .json({ error: "Only the person who saved a flight or the trip creator can remove it" });
      }
      return pool.query(`DELETE FROM travelPlans WHERE travelPlanId = $1`, [travelPlanId]).then(() => {
        console.log(`Removed saved flight ${travelPlanId}`);
        res.status(204).send();
      });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Create a brand new trip from a chosen flight (and its return flight, if it has one),
// with the flights saved to it.
// (Not under /api/trips/ because the checks on that path need an existing trip id.)
app.post("/api/flight-trips", async (req, res) => {
  let parsed = parseFlightsToSave(req.body);
  if (parsed.error) {
    console.log(`Invalid flight to save: ${parsed.error}`);
    return res.status(400).json({ error: parsed.error });
  }
  let flights = parsed.flights;

  let tripName = req.body.tripName;
  if (typeof tripName !== "string" || tripName.trim() === "" || tripName.length > 255) {
    return res.status(400).json({ error: "Please give the trip a name (up to 255 characters)" });
  }
  tripName = tripName.trim();
  console.log(`User ${req.userId} creating trip ${tripName} from flight ${flights[0].flightNumber}`);

  // The trip starts when the first flight leaves and ends when the return flight lands
  let startsAt = flights[0].departsAt;
  let endsAt = flights.length > 1 ? flights[1].arrivesAt : null;
  if (endsAt !== null && endsAt < startsAt) {
    endsAt = null; // (an end before the start isn't allowed, so leave it empty)
  }

  // A transaction so the trip, its member and the flights are all saved, or none of them are
  let client;
  try {
    client = await pool.connect();
    await client.query("BEGIN");

    let startLocationId = await getAirportLocationId(client, flights[0].from);
    let endLocationId = await getAirportLocationId(client, flights[0].to);
    if (!startLocationId || !endLocationId) {
      await client.query("ROLLBACK");
      return res.status(404).json({ error: "We don't have that airport yet" });
    }

    let tripResult = await client.query(
      `INSERT INTO trips (tripName, startLocationId, endLocationId, startDateTime, endDateTime, createdByUser)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING tripId`,
      [tripName, startLocationId, endLocationId, startsAt, endsAt, req.userId],
    );
    let newTripId = tripResult.rows[0].tripid;
    await client.query(`INSERT INTO tripMembers (tripId, userId) VALUES ($1, $2)`, [
      newTripId,
      req.userId,
    ]);
    await saveFlights(client, newTripId, req.userId, flights, [req.userId]);

    await client.query("COMMIT");
    console.log(`Created trip ${newTripId} from flight ${flights[0].flightNumber}`);
    res.status(201).json({ tripid: newTripId });
  } catch (error) {
    console.log("The following error occured:", error);
    if (client) {
      await client.query("ROLLBACK").catch(() => {});
    }
    res.status(500).json({ error: "Something went wrong" });
  } finally {
    if (client) {
      client.release();
    }
  }
});

// API: Gets a specific trip's activities
app.get("/api/trips/:tripId/activities", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting activities for trip ${tripId}`);
  pool
    .query(
      // isMyActivity enables/disables deletion for the activity.
      // members: who to apply the cost for the activity for.
      `WITH memberLists AS (
         SELECT activityMembers.activityId,
                json_agg(json_build_object('userid', users.userId, 'username', users.username)
                         ORDER BY users.username) AS members
         FROM activityMembers
         JOIN users ON users.userId = activityMembers.userId
         GROUP BY activityMembers.activityId
       )
       SELECT activities.*, locations.locationName,
              activities.createdByUser = $2 AS isMyActivity,
              COALESCE(memberLists.members, '[]') AS members
       FROM activities
       LEFT JOIN locations ON locations.locationId = activities.locationId
       LEFT JOIN memberLists ON memberLists.activityId = activities.activityId
       WHERE tripId = $1
       ORDER BY activityDate, startTime`,
      [tripId, req.userId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} activities for trip ${tripId}:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Get the members of a specific trip.
app.get("/api/trips/:tripId/members", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting members for trip ${tripId}`);
  pool
    .query(
      // If isCreator is true it allows the user to add/remove people.
      `SELECT users.userId, users.username, tripMembers.joinedOn,
              trips.createdByUser = users.userId AS isCreator
       FROM tripMembers
       NATURAL JOIN users
       JOIN trips ON trips.tripId = tripMembers.tripId
       WHERE tripMembers.tripId = $1
       ORDER BY tripMembers.joinedOn`,
      [tripId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} members for trip ${tripId}:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Get the notes for a specific trip
app.get("/api/trips/:tripId/notes", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting notes for trip ${tripId}`);
  pool
    .query(
      `SELECT tripNotes.*, users.username, tripNotes.userId = $2 AS isMyNote
       FROM tripNotes NATURAL JOIN users
       WHERE tripId = $1
       ORDER BY tripNotes.createdAt DESC`,
      [tripId, req.userId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} notes for trip ${tripId}:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

/* API: Gets the individual budget categories (for the current user).
 * {budgetId, category, budget}
 */
app.get("/api/trips/:tripId/budget/me", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting budgets for user ${req.userId} on trip ${tripId}`);
  pool
    .query(
      `SELECT budgetId, category, amount AS budget
       FROM categoryBudgets
       WHERE tripId = $1 AND userId = $2
       ORDER BY category`,
      [tripId, req.userId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} budgets for user ${req.userId}:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

/* API: Gets the shared amount to do an activity (activity / included trip members).
 */
app.get("/api/trips/:tripId/budget/shared", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting shared costs for trip ${tripId}`);
  pool
    .query(
      `
      WITH memberCounts AS (
         SELECT activityId, count(*) AS memberCount
         FROM activityMembers
         WHERE tripId = $1
         GROUP BY activityId
       ),
       travelCounts AS (
         SELECT travelPlanMembers.travelPlanId, count(*) AS memberCount
         FROM travelPlanMembers
         JOIN travelPlans ON travelPlans.travelPlanId = travelPlanMembers.travelPlanId
         WHERE travelPlans.tripId = $1
         GROUP BY travelPlanMembers.travelPlanId
       ),
       shares AS (
         SELECT activityMembers.userId,
                lower(COALESCE(activities.category, 'Uncategorized')) AS category,
                activities.cost / memberCounts.memberCount AS share
         FROM activityMembers
         JOIN activities ON activities.activityId = activityMembers.activityId
         JOIN memberCounts ON memberCounts.activityId = activityMembers.activityId
         WHERE activityMembers.tripId = $1

         UNION ALL

         SELECT travelPlanMembers.userId,
                'travel' AS category,
                COALESCE(travelPlans.totalPrice, 0) / travelCounts.memberCount AS share
         FROM travelPlanMembers
         JOIN travelPlans ON travelPlans.travelPlanId = travelPlanMembers.travelPlanId
         JOIN travelCounts ON travelCounts.travelPlanId = travelPlanMembers.travelPlanId
         WHERE travelPlans.tripId = $1
       )
       SELECT userId,
              userId = $2 AS isMe,
              category,
              round(sum(share), 2) AS share
       FROM shares
       GROUP BY userId, category
       ORDER BY userId, category`,
      [tripId, req.userId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} shared costs for trip ${tripId}:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

/*
 * API: Gets the individual budget categories (for all the trip members).
 *   { userid, username, isme, budgetid, category, budget }
 */
app.get("/api/trips/:tripId/budget/everyone", (req, res) => {
  let tripId = req.params.tripId;
  console.log(`Getting everyone's budgets on trip ${tripId}`);
  pool
    .query(
      // Keeps members with no set budgets as null entries
      `SELECT users.userId, users.username, users.userId = $2 AS isMe,
              categoryBudgets.budgetId, categoryBudgets.category,
              categoryBudgets.amount AS budget
       FROM tripMembers
       JOIN users ON users.userId = tripMembers.userId
       LEFT JOIN categoryBudgets ON categoryBudgets.tripId = tripMembers.tripId AND categoryBudgets.userId = tripMembers.userId
       WHERE tripMembers.tripId = $1
      ORDER BY tripMembers.joinedOn, users.userId, categoryBudgets.category`,
      [tripId, req.userId],
    )
    .then((result) => {
      console.log(`Found ${result.rows.length} budget rows for trip ${tripId}:`, result.rows);
      res.json(result.rows);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Add a trip
app.post("/api/trips", (req, res) => {
  let { tripName, startLocationId, endLocationId, startDateTime, endDateTime } = req.body;
  console.log(`Adding trip ${tripName} for user ${req.userId}`);
  pool
    .query(
      `WITH newTrip AS (
        INSERT INTO trips (tripName, startLocationId, endLocationId, startDateTime, endDateTime, createdByUser)
        VALUES ($1, $2, $3, $4, $5, $6)
        RETURNING tripId
      )
      INSERT INTO tripMembers (tripId, userId)
      SELECT tripId, $6 FROM newTrip
      RETURNING tripId`,
      [tripName, startLocationId, endLocationId, startDateTime, endDateTime, req.userId],
    )
    .then((result) => getOneRow(result).tripid)
    .then((newTripId) => {
      console.log(`Added trip ${tripName} with id ${newTripId}`);
      res.status(201).json({ tripid: newTripId });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Add a location
app.post("/api/locations", (req, res) => {
  let { locationName, city, region, country, latitude, longitude } = req.body;
  console.log(`Adding location ${locationName}`);
  pool
    .query(
      `INSERT INTO locations (locationName, city, region, country, latitude, longitude)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING locationId`,
      [locationName, city, region, country, latitude, longitude],
    )
    .then((result) => getOneRow(result).locationid)
    .then((newLocationId) => {
      console.log(`Added location ${locationName} with id ${newLocationId}`);
      res.status(201).json({ locationid: newLocationId });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Add a tripMember by username, restricts this functionality to the owner only.
app.post("/api/trips/:tripId/members", requireCreator, (req, res) => {
  let tripId = req.params.tripId;
  let username = req.body.username;
  console.log(`Adding ${username} to trip ${tripId}`);
  pool
    .query(`SELECT userId FROM users WHERE username = $1`, [username])
    .then((result) => getOneRow(result))
    .then((user) => {
      // Maybe we add a friend system so its easier to add members?
      if (!user) {
        console.log(`No user with name ${username} found `);
        return res.status(404).json({ error: "No user with that username" });
      }
      // ON CONFLICT DO NOTHING cleanly informs the user of a duplicate.
      // Whereras, removing it will throw a 500 code because Postgres will error out.
      return pool
        .query(
          `INSERT INTO tripMembers (tripId, userId) VALUES ($1, $2)
          ON CONFLICT DO NOTHING
          RETURNING userId`,
          [tripId, user.userid],
        )
        .then((result) => getOneRow(result))
        .then((newMember) => {
          // No row back means ON CONFLICT skipped it
          if (!newMember) {
            // code 409 is built in to signify conflict.
            console.log(`${username} is already a member`);
            res.status(409).json({ error: "Already a member of this trip" });
          } else {
            console.log(`Added ${username} as a trip member`);
            res.status(201).json(newMember);
          }
        });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Add a note to a trip (from the current user)
app.post("/api/trips/:tripId/notes", (req, res) => {
  let tripId = req.params.tripId;
  let { noteText } = req.body || {};

  // Check that noteText is populated and a string
  if (typeof noteText !== "string" || noteText.trim() === "") {
    console.log(`Invalid note text: ${noteText}`);
    return res.status(400).json({ error: "Note can't be empty" });
  }
  noteText = noteText.trim();

  console.log(`Adding a note to tripId: ${tripId}`);
  pool
    .query(
      `INSERT INTO tripNotes (tripId, userId, noteText) 
      VALUES ($1, $2, $3) 
      RETURNING noteId`,
      [tripId, req.userId, noteText],
    )
    .then((result) => getOneRow(result).noteid)
    .then((createdNoteId) => {
      console.log(`A new note "${noteText}" was created with id ${createdNoteId}`);
      res.status(201).json({ noteId: createdNoteId });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Add an activity to a trip's itinerary
app.post("/api/trips/:tripId/activities", (req, res) => {
  let tripId = req.params.tripId;
  let body = req.body || {};
  let activityError = getActivityError(body);
  if (activityError) {
    console.log(`Invalid activity: ${activityError}`);
    return res.status(400).json({ error: activityError });
  }
  let activity = getActivityValues(body);

  console.log(`Adding activity ${activity.activityName} to trip ${tripId}`);
  areTripMembers(tripId, activity.memberIds)
    .then((allOnTrip) => {
      if (!allOnTrip) {
        console.log(`Some of ${activity.memberIds} aren't on trip ${tripId}`);
        return res.status(400).json({ error: "Everyone picked must be a member of this trip" });
      }
      return pool
        .query(
          // Adds the activity, then one activityMembers row per member, in one query.
          // unnest turns the list of member ids into rows.
          `WITH newActivity AS (
             INSERT INTO activities
               (tripId, createdByUser, activityName, category, locationId, activityDate, startTime, durationMinutes, cost, isItem)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $11)
             RETURNING activityId
           ),
           newMembers AS (
             INSERT INTO activityMembers (activityId, tripId, userId)
             SELECT newActivity.activityId, $1, memberId
             FROM newActivity, unnest($10::bigint[]) AS memberId
           )
           SELECT activityId FROM newActivity`,
          [
            tripId,
            req.userId,
            activity.activityName,
            activity.category,
            activity.locationId,
            activity.activityDate,
            activity.startTime,
            activity.durationMinutes,
            activity.cost,
            activity.memberIds,
            activity.isItem,
          ],
        )
        .then((result) => getOneRow(result).activityid)
        .then((newActivityId) => {
          console.log(`Added activity ${activity.activityName} with id ${newActivityId}`);
          res.status(201).json({ activityId: newActivityId });
        });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Add a budget category
app.post("/api/trips/:tripId/budgets", (req, res) => {
  let tripId = req.params.tripId;
  let body = req.body || {};
  let budgetError = getBudgetError(body);
  if (budgetError) {
    console.log(`Invalid budget: ${budgetError}`);
    return res.status(400).json({ error: budgetError });
  }
  let category = body.category.trim();
  let amount = Number(body.amount);

  console.log(`Adding ${category} budget of ${amount} for user ${req.userId} on trip ${tripId}`);
  pool
    .query(
      `INSERT INTO categoryBudgets (tripId, userId, category, amount)
       VALUES ($1, $2, $3, $4)
       RETURNING budgetId, category, amount`,
      [tripId, req.userId, category, amount],
    )
    .then((result) => getOneRow(result))
    .then((savedBudget) => {
      console.log(`Added budget:`, savedBudget);
      res.status(201).json(savedBudget);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Edit an existing activity, (only the person who added it can edit)
app.put("/api/trips/:tripId/activities/:activityId", (req, res) => {
  // activityId was checked, and the user confirmed as the activity's creator, by the middleware
  let tripId = req.params.tripId;
  let activityId = req.params.activityId;

  let body = req.body || {};
  let activityError = getActivityError(body);
  if (activityError) {
    console.log(`Invalid activity: ${activityError}`);
    return res.status(400).json({ error: activityError });
  }
  let activity = getActivityValues(body);

  console.log(`User ${req.userId} editing activity ${activityId} on trip ${tripId}`);
  areTripMembers(tripId, activity.memberIds)
    .then((allOnTrip) => {
      if (!allOnTrip) {
        console.log(`Some of ${activity.memberIds} aren't on trip ${tripId}`);
        return res.status(400).json({ error: "Everyone picked must be a member of this trip" });
      }
      return pool
        .query(
          // Updates the activity, removes or adds members who where selected/deselected
          `WITH updated AS (
             UPDATE activities
             SET activityName = $3, category = $4, locationId = $5, activityDate = $6,
                 startTime = $7, durationMinutes = $8, cost = $9
             WHERE activityId = $1 AND tripId = $2
             RETURNING activityId
           ),
           removedMembers AS (
             DELETE FROM activityMembers
             WHERE activityId = $1 AND NOT (userId = ANY($10::bigint[]))
           ),
           addedMembers AS (
             INSERT INTO activityMembers (activityId, tripId, userId)
             SELECT $1, $2, memberId FROM unnest($10::bigint[]) AS memberId
             ON CONFLICT DO NOTHING
           )
           SELECT activityId FROM updated`,
          [
            activityId,
            tripId,
            activity.activityName,
            activity.category,
            activity.locationId,
            activity.activityDate,
            activity.startTime,
            activity.durationMinutes,
            activity.cost,
            activity.memberIds,
          ],
        )
        .then(() => {
          console.log(`Updated activity ${activityId}`);
          res.json({ activityId });
        });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Edit an existing budget category, (only the person who added it can edit)
app.put("/api/trips/:tripId/budgets/:budgetId", (req, res) => {
  let tripId = req.params.tripId;
  let budgetId = req.params.budgetId;

  if (!/^\d+$/.test(budgetId)) {
    console.log(`Invalid budget id: ${budgetId}`);
    return res.status(400).json({ error: "Budget id must be a whole number" });
  }

  let body = req.body || {};
  let budgetError = getBudgetError(body);

  if (budgetError) {
    console.log(`Invalid budget: ${budgetError}`);
    return res.status(400).json({ error: budgetError });
  }

  let category = body.category.trim();
  let amount = Number(body.amount);

  console.log(`User ${req.userId} changing budget ${budgetId} to ${category}: ${amount}`);
  pool
    .query(
      `UPDATE categoryBudgets SET category = $4, amount = $5
       WHERE budgetId = $1 AND tripId = $2 AND userId = $3
       RETURNING budgetId, category, amount`,
      [budgetId, tripId, req.userId, category, amount],
    )
    .then((result) => getOneRow(result))
    .then((savedBudget) => {
      if (!savedBudget) {
        console.log(
          `No budget ${budgetId} or ${category} for user ${req.userId} on trip ${tripId}`,
        );
        return res.status(404).json({ error: "Budget not found" });
      }
      console.log(`Changed budget:`, savedBudget);
      res.json(savedBudget);
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Remove the current user's budget for a category
app.delete("/api/trips/:tripId/budgets", (req, res) => {
  let tripId = req.params.tripId;
  let category = req.query.category;

  if (typeof category !== "string" || category.trim() === "") {
    console.log(`Invalid category to remove: ${category}`);
    return res.status(400).json({ error: "Category is required" });
  }

  console.log(`Removing ${category} budget for user ${req.userId} on trip ${tripId}`);
  pool
    .query(
      `DELETE FROM categoryBudgets
       WHERE tripId = $1 AND userId = $2 AND lower(category) = lower($3)
       RETURNING category`,
      [tripId, req.userId, category.trim()],
    )
    .then((result) => getOneRow(result))
    .then((removedBudget) => {
      if (!removedBudget) {
        console.log(`No ${category} budget to remove`);
        return res.status(404).json({ error: "You don't have a budget for that category" });
      }
      console.log(`Removed ${category} budget`);
      res.status(204).send();
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Delete an activity. Only the person who added it can delete it.
app.delete("/api/trips/:tripId/activities/:activityId", (req, res) => {
  let tripId = req.params.tripId;
  let activityId = req.params.activityId;

  console.log(`User ${req.userId} deleting activity ${activityId} from trip ${tripId}`);
  pool
    .query(`DELETE FROM activities WHERE activityId = $1`, [activityId])
    .then(() => {
      console.log(`Deleted activity ${activityId}`);
      res.status(204).send();
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Delete a note. Only the person who wrote it can delete it.
app.delete("/api/trips/:tripId/notes/:noteId", (req, res) => {
  let tripId = req.params.tripId;
  let noteId = req.params.noteId;

  // noteId must be only digits, same check as checkTripId
  if (!/^\d+$/.test(noteId)) {
    console.log(`Invalid note id: ${noteId}`);
    return res.status(400).json({ error: "Note id must be a whole number" });
  }

  console.log(`User ${req.userId} deleting note ${noteId} from trip ${tripId}`);
  pool
    .query(`SELECT userId FROM tripNotes WHERE noteId = $1 AND tripId = $2`, [noteId, tripId])
    .then((result) => getOneRow(result))
    .then((note) => {
      if (!note) {
        console.log(`No note ${noteId} in trip ${tripId}`);
        return res.status(404).json({ error: "Note not found" });
      }
      // Postgres sends BIGINT ids back as strings, so compare as numbers
      if (Number(note.userid) !== req.userId) {
        console.log(`User ${req.userId} tried to delete someone else's note ${noteId}`);
        return res.status(403).json({ error: "You can only delete your own notes" });
      }
      return pool.query(`DELETE FROM tripNotes WHERE noteId = $1`, [noteId]).then(() => {
        console.log(`Deleted note ${noteId}`);
        res.status(204).send();
      });
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// API: Remove a trip member and everything they added.
app.delete("/api/trips/:tripId/members/:userId", [requireCreator, checkUserId], (req, res) => {
  let tripId = req.params.tripId;
  let userId = req.params.userId;

  // Check the creater isnt removing themselves
  if (Number(userId) === req.userId) {
    console.log(`Creator tried to remove themselves from trip ${tripId}`);
    return res.status(400).json({ error: "The creator can't be removed" });
  }

  console.log(`Removing user ${userId} from trip ${tripId}`);
  pool
    .query(
      `DELETE FROM tripMembers WHERE tripId = $1 AND userId = $2
       RETURNING userId`,
      [tripId, userId],
    )
    .then((result) => getOneRow(result))
    .then((removedMember) => {
      // No row back means they weren't a member of this trip
      if (!removedMember) {
        console.log(`User ${userId} is not a member of trip ${tripId}`);
        return res.status(404).json({ error: "That user isn't a member of this trip" });
      }
      console.log(`Removed user ${userId} from trip ${tripId}`);
      res.status(204).send();
    })
    .catch((error) => {
      console.log("The following error occured:", error);
      res.status(500).send();
    });
});

// Routing: send the user to trip.html page.
app.get("/trips/:tripId", (req, res) => {
  res.sendFile(__dirname + "/public/trips/trip.html");
});

// Routing: send the user to login.html page.
app.get("/login", (req, res) => {
  res.sendFile(__dirname + "/public/userAuth/login.html");
});

// Routing: send the user to signup.html page.
app.get("/signup", (req, res) => {
  res.sendFile(__dirname + "/public/userAuth/signup.html");
});

// Routing: send the user to profile.html page.
app.get("/profile", (req, res) => {
  res.sendFile(__dirname + "/public/userProfile/profile.html");
});

app.listen(PORT, () => console.log(`Server running on http://localhost:${PORT}`));
