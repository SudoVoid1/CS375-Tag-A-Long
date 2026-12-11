function cleanDateTime(value) {
  if (typeof value !== "string") return null;

  let match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})(?::(\d{2}))?$/.exec(value.trim());
  if (!match) return null;

  let [, year, month, day, hour, minute, second = "00"] = match;
  let expected = `${year}-${month}-${day} ${hour}:${minute}:${second}`;

  let date = new Date(Date.UTC(+year, +month - 1, +day, +hour, +minute, +second));
  let rebuilt = date.toISOString().slice(0, 19).replace("T", " ");
  return rebuilt === expected ? expected : null;
}

function parseSavedFlight(body) {
  if (!body || typeof body !== "object") {
    return { error: "Please choose a flight to save" };
  }
  let { carrier, flightNumber, from, to, departsAt, arrivesAt, durationMinutes, price } = body;

  if (typeof carrier !== "string" || carrier.trim() === "" || carrier.length > 100) {
    return { error: "The flight needs an airline name (up to 100 characters)" };
  }
  if (typeof flightNumber !== "string" || !/^[A-Za-z0-9]{2,10}$/.test(flightNumber.trim())) {
    return { error: "The flight needs a valid flight number" };
  }
  if (typeof from !== "string" || !/^[A-Za-z]{3}$/.test(from)) {
    return { error: "Please pick a valid starting airport" };
  }
  if (typeof to !== "string" || !/^[A-Za-z]{3}$/.test(to)) {
    return { error: "Please pick a valid destination airport" };
  }
  if (from.toUpperCase() === to.toUpperCase()) {
    return { error: "The starting airport and destination can't be the same" };
  }

  let departs = cleanDateTime(departsAt);
  let arrives = cleanDateTime(arrivesAt);
  if (!departs || !arrives) {
    return { error: "The flight needs valid departure and arrival times" };
  }

  let minutes = null;
  if (durationMinutes !== undefined && durationMinutes !== null) {
    if (!Number.isInteger(durationMinutes) || durationMinutes < 1 || durationMinutes > 5000) {
      return { error: "The flight duration isn't valid" };
    }
    minutes = durationMinutes;
  }

  let cost = 0;
  if (price !== undefined && price !== null && String(price).trim() !== "") {
    let priceText = String(price).trim();
    if (!/^\d{1,6}(\.\d{1,2})?$/.test(priceText)) {
      return { error: "The price must be a number like 250 or 250.50" };
    }
    cost = Number(priceText);
  }

  let memberIds = null;
  if (body.memberIds !== undefined) {
    if (!Array.isArray(body.memberIds) || body.memberIds.length > 50) {
      return { error: "The list of people for this ticket isn't valid" };
    }
    let ids = new Set();
    for (let id of body.memberIds) {
      if (!/^\d{1,15}$/.test(String(id))) {
        return { error: "The list of people for this ticket isn't valid" };
      }
      ids.add(Number(id));
    }
    if (ids.size === 0) {
      return { error: "Pick at least one person for this ticket" };
    }
    memberIds = Array.from(ids);
  }

  return {
    flight: {
      carrier: carrier.trim(),
      flightNumber: flightNumber.trim().toUpperCase(),
      from: from.toUpperCase(),
      to: to.toUpperCase(),
      departsAt: departs,
      arrivesAt: arrives,
      durationMinutes: minutes,
      price: cost,
    },
    memberIds,
  };
}

async function airportsExist(db, from, to) {
  let result = await db.query(`SELECT iataCode FROM airports WHERE iataCode IN ($1, $2)`, [
    from,
    to,
  ]);
  return result.rows.length === 2;
}

async function getAirportLocationId(db, airportCode) {
  let result = await db.query(
    `INSERT INTO locations (locationName, city, region, country, latitude, longitude)
     SELECT airportName, city, region, country, latitude, longitude
     FROM airports WHERE iataCode = $1
     ON CONFLICT (locationName, city, country) DO UPDATE SET locationName = EXCLUDED.locationName
     RETURNING locationId`,
    [airportCode],
  );
  return result.rows.length > 0 ? result.rows[0].locationid : null;
}

async function saveTravelPlan(db, tripId, userId, flight, memberIds) {
  let result = await db.query(
    `WITH newPlan AS (
       INSERT INTO travelPlans (tripId, createdByUser, carrier, flightNumber, fromAirport, toAirport,
                                departsAt, arrivesAt, durationMinutes, totalPrice)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
       RETURNING travelPlanId, tripId
     )
     INSERT INTO travelPlanMembers (travelPlanId, tripId, userId)
     SELECT travelPlanId, tripId, unnest($11::bigint[]) FROM newPlan
     RETURNING travelPlanId`,
    [
      tripId,
      userId,
      flight.carrier,
      flight.flightNumber,
      flight.from,
      flight.to,
      flight.departsAt,
      flight.arrivesAt,
      flight.durationMinutes,
      flight.price,
      memberIds,
    ],
  );
  return result.rows[0].travelplanid;
}

function parseFlightsToSave(body) {
  let parsed = parseSavedFlight(body);
  if (parsed.error) {
    return parsed;
  }
  let flights = [parsed.flight];

  if (body.returnFlight !== undefined && body.returnFlight !== null) {
    let returned = parseSavedFlight(body.returnFlight);
    if (returned.error) {
      return { error: `Return flight: ${returned.error}` };
    }
    let out = parsed.flight;
    let back = returned.flight;
    if (back.from !== out.to || back.to !== out.from) {
      return { error: "The return flight has to go back to where you started" };
    }
    if (back.departsAt <= out.arrivesAt) {
      return { error: "The return flight has to leave after the first flight lands" };
    }
    flights.push(back);
  }
  return { flights, memberIds: parsed.memberIds };
}

async function saveFlights(db, tripId, userId, flights, memberIds) {
  let ids = [];
  for (let flight of flights) {
    ids.push(await saveTravelPlan(db, tripId, userId, flight, memberIds));
  }
  return ids;
}

module.exports = {
  parseSavedFlight,
  parseFlightsToSave,
  airportsExist,
  getAirportLocationId,
  saveTravelPlan,
  saveFlights,
};