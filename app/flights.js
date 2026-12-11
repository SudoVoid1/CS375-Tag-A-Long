// Helpers for the flight search: loading a day of departures and cleaning them up.
const fs = require("fs");
const path = require("path");

const DAY_MS = 24 * 60 * 60 * 1000;

const SAMPLE_FILES = { PHL: "phl-2026-12-20.json" };

function useSampleData() {
  return process.env.USE_SAMPLE_DATA === "true";
}

function makeError(status, message) {
  let error = new Error(message);
  error.status = status;
  return error;
}

function getFlightSearchError(query) {
  let { from, to, date } = query;

  if (typeof from !== "string" || !/^[A-Za-z]{3}$/.test(from)) {
    return "Please pick a valid starting airport";
  }
  if (typeof to !== "string" || !/^[A-Za-z]{3}$/.test(to)) {
    return "Please pick a valid destination airport";
  }
  if (from.toUpperCase() === to.toUpperCase()) {
    return "The starting airport and destination can't be the same";
  }
  if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return "Please pick a valid date";
  }

  let parsed = new Date(date + "T00:00:00Z");
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== date) {
    return "That date doesn't exist";
  }

  let today = new Date().toISOString().slice(0, 10);
  let lastDay = new Date(Date.now() + 366 * DAY_MS).toISOString().slice(0, 10);
  if (date < today || date > lastDay) {
    return "Please pick a date from tomorrow up to a year from now";
  }
  return null;
}

async function loadDepartures(airportCode, date) {
  if (!useSampleData()) {
    throw makeError(503, "Live flight search isn't set up yet");
  }

  let file = SAMPLE_FILES[airportCode];
  if (!file) {
    throw makeError(404, `No sample flights are saved for ${airportCode} yet. Try PHL.`);
  }

  let text;
  try {
    text = await fs.promises.readFile(path.join(__dirname, "sample", file), "utf8");
  } catch (error) {
    throw makeError(500, `The sample file app/sample/${file} is missing`);
  }

  let rows = JSON.parse(text).data;
  if (!Array.isArray(rows)) {
    throw makeError(500, `app/sample/${file} should be the full API response (with a data list)`);
  }
  return rows;
}

function localTimeToUtcMs(localTime, timeZone) {
  let asUtc = Date.parse(localTime.replace(" ", "T") + "Z");
  if (Number.isNaN(asUtc)) return NaN;

  let parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(asUtc));
  let get = (type) => Number(parts.find((part) => part.type === type).value);
  let shown = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - (shown - asUtc);
}

function getTripLength(departs, arrives, fromTimezone, toTimezone) {
  let departUtc = localTimeToUtcMs(departs, fromTimezone);
  let arriveUtc = localTimeToUtcMs(arrives, toTimezone);
  if (Number.isNaN(departUtc) || Number.isNaN(arriveUtc)) {
    return { durationMinutes: null, dayOffset: 0 };
  }

  let daysAdded = 0;
  while (arriveUtc <= departUtc && daysAdded < 3) {
    arriveUtc += DAY_MS;
    daysAdded++;
  }
  if (arriveUtc <= departUtc) {
    return { durationMinutes: null, dayOffset: 0 };
  }

  let departDay = Date.parse(departs.slice(0, 10));
  let arriveDay = Date.parse(arrives.slice(0, 10)) + daysAdded * DAY_MS;
  return {
    durationMinutes: Math.round((arriveUtc - departUtc) / 60000),
    dayOffset: Math.round((arriveDay - departDay) / DAY_MS),
  };
}

function buildFlightList(rows, toCode, fromTimezone, toTimezone) {
  let alsoSoldAs = {};
  rows.forEach((row) => {
    if (row.codeshared && row.codeshared.flight) {
      let key = `${row.codeshared.flight.iataNumber}|${row.departure.scheduledTime}`;
      if (!alsoSoldAs[key]) {
        alsoSoldAs[key] = [];
      }
      alsoSoldAs[key].push(row.flight.iataNumber);
    }
  });

  return rows
    .filter((row) => !row.codeshared)
    .filter((row) => row.arrival.iataCode === toCode)
    .filter((row) => row.departure.scheduledTime && row.arrival.scheduledTime)
    .map((row) => {
      let departs = row.departure.scheduledTime;
      let arrives = row.arrival.scheduledTime;
      let length = getTripLength(departs, arrives, fromTimezone, toTimezone);
      return {
        airline: row.airline.name,
        flightNumber: row.flight.iataNumber,
        from: row.departure.iataCode,
        to: row.arrival.iataCode,
        departs,
        arrives,
        durationMinutes: length.durationMinutes,
        dayOffset: length.dayOffset,
        aircraft: row.aircraft ? row.aircraft.modelText : null,
        alsoSoldAs: alsoSoldAs[`${row.flight.iataNumber}|${departs}`] || [],
      };
    })
    .sort((a, b) => a.departs.localeCompare(b.departs));
}

module.exports = { useSampleData, getFlightSearchError, loadDepartures, buildFlightList };