const SEARCH_DELAY_MS = 200;

const form = document.getElementById("flight-form");
const message = document.getElementById("search-message");
const startDateField = document.getElementById("start-date");
const endDateField = document.getElementById("end-date");
const endDateWrapper = document.getElementById("end-date-field");

const selectedAirports = { from: null, to: null };

function createTextElement(tag, text) {
  let element = document.createElement(tag);
  element.textContent = text;
  return element;
}

function toDateString(date) {
  let month = String(date.getMonth() + 1).padStart(2, "0");
  let day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function dateFromToday(days) {
  let date = new Date();
  date.setDate(date.getDate() + days);
  return toDateString(date);
}

const earliestDate = dateFromToday(1);
const latestDate = dateFromToday(365);



function setupAirportPicker(key, input, list) {
  let airports = [];
  let activeIndex = -1;
  let latestRequest = 0;
  let timer = null;

  function closeList() {
    list.hidden = true;
    activeIndex = -1;
  }

  function chooseAirport(airport) {
    selectedAirports[key] = airport;
    input.value = `${airport.city} (${airport.iatacode})`;
    closeList();
  }

  function highlight(index) {
    activeIndex = index;
    Array.from(list.children).forEach((item, i) => {
      item.classList.toggle("active", i === index);
    });
  }

  function showAirports(results) {
    airports = results;
    activeIndex = -1;
    list.replaceChildren();

    if (results.length === 0) {
      let empty = createTextElement("li", "No matching airports");
      empty.className = "empty";
      list.appendChild(empty);
    }

    results.forEach((airport) => {
      let item = document.createElement("li");
      item.setAttribute("role", "option");
      item.appendChild(createTextElement("strong", `${airport.city} (${airport.iatacode})`));
      item.appendChild(createTextElement("small", `${airport.airportname}, ${airport.country}`));
      item.addEventListener("click", () => chooseAirport(airport));
      list.appendChild(item);
    });
    list.hidden = false;
  }

  function search(text) {
    let requestNumber = ++latestRequest;
    fetch(`/api/airports?q=${encodeURIComponent(text)}`)
      .then((response) => response.json())
      .then((results) => {
        if (requestNumber !== latestRequest || !Array.isArray(results)) return;
        showAirports(results);
      })
      .catch((error) => console.log(error));
  }

  input.addEventListener("input", () => {
    selectedAirports[key] = null;
    clearTimeout(timer);

    let text = input.value.trim();
    if (text === "") {
      latestRequest++;
      closeList();
      return;
    }
    timer = setTimeout(() => search(text), SEARCH_DELAY_MS);
  });

  input.addEventListener("keydown", (event) => {
    if (list.hidden) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      highlight(Math.min(activeIndex + 1, airports.length - 1));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      highlight(Math.max(activeIndex - 1, 0));
    } else if (event.key === "Enter") {
      event.preventDefault();
      let airport = airports[Math.max(activeIndex, 0)];
      if (airport) chooseAirport(airport);
    } else if (event.key === "Escape") {
      closeList();
    }
  });

  document.addEventListener("click", (event) => {
    if (event.target !== input && !list.contains(event.target)) {
      closeList();
    }
  });
}

setupAirportPicker(
  "from",
  document.getElementById("from-airport"),
  document.getElementById("from-suggestions"),
);
setupAirportPicker(
  "to",
  document.getElementById("to-airport"),
  document.getElementById("to-suggestions"),
);


function getTripType() {
  return form.elements["trip-type"].value;
}

function updateTripType() {
  let roundTrip = getTripType() === "round-trip";
  endDateWrapper.hidden = !roundTrip;
  if (!roundTrip) {
    endDateField.value = "";
  }
}

document.querySelectorAll('input[name="trip-type"]').forEach((radio) => {
  radio.addEventListener("change", updateTripType);
});

startDateField.min = earliestDate;
startDateField.max = latestDate;
endDateField.min = earliestDate;
endDateField.max = latestDate;

startDateField.addEventListener("change", () => {
  endDateField.min = startDateField.value || earliestDate;
});

updateTripType();

function getSearch() {
  let tripType = getTripType();
  let from = selectedAirports.from;
  let to = selectedAirports.to;
  let startDate = startDateField.value;
  let endDate = null;

  if (!from) {
    message.textContent = "Please pick a starting airport from the list.";
    return null;
  }
  if (!to) {
    message.textContent = "Please pick a destination airport from the list.";
    return null;
  }
  if (from.iatacode === to.iatacode) {
    message.textContent = "The starting airport and destination can't be the same.";
    return null;
  }
  if (!startDate) {
    message.textContent = "Please pick a departure date.";
    return null;
  }
  if (startDate < earliestDate || startDate > latestDate) {
    message.textContent = "Please pick a departure date from tomorrow up to a year from now.";
    return null;
  }

  if (tripType === "round-trip") {
    endDate = endDateField.value;
    if (!endDate) {
      message.textContent = "Please pick a return date.";
      return null;
    }
    if (endDate < startDate) {
      message.textContent = "The return date can't be before the departure date.";
      return null;
    }
    if (endDate > latestDate) {
      message.textContent = "Please pick a return date within a year from now.";
      return null;
    }
  }

  return { tripType, from: from.iatacode, to: to.iatacode, startDate, endDate };
}


const searchButton = form.querySelector("button");
const resultsSection = document.getElementById("results");
const resultsTitle = document.getElementById("results-title");
const resultsTable = document.getElementById("results-table");
const noResults = document.getElementById("no-results");
const sampleNote = document.getElementById("sample-note");

function parseLocalTime(value) {
  let [datePart, timePart] = value.split(" ");
  let [year, month, day] = datePart.split("-").map(Number);
  let [hour, minute] = timePart.split(":").map(Number);
  return new Date(year, month - 1, day, hour, minute);
}

function formatTime(value) {
  return parseLocalTime(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

function formatDay(value) {
  return parseLocalTime(value).toLocaleDateString([], { month: "short", day: "numeric" });
}

function formatDuration(minutes) {
  if (minutes === null) return "";
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function createFlightRow(flight) {
  let row = document.createElement("tr");
  row.appendChild(
    createTextElement("td", `${formatDay(flight.departs)}, ${formatTime(flight.departs)}`),
  );

  let arrival = formatTime(flight.arrives);
  if (flight.dayOffset > 0) {
    arrival += ` (+${flight.dayOffset})`;
  }
  row.appendChild(createTextElement("td", arrival));

  row.appendChild(createTextElement("td", formatDuration(flight.durationMinutes)));
  row.appendChild(createTextElement("td", flight.airline));

  let flightCell = createTextElement("td", flight.flightNumber);
  if (flight.alsoSoldAs.length > 0) {
    let alsoSold = createTextElement("small", `Also sold as ${flight.alsoSoldAs.join(", ")}`);
    alsoSold.className = "also-sold";
    flightCell.appendChild(alsoSold);
  }
  row.appendChild(flightCell);

  row.appendChild(createTextElement("td", flight.aircraft || ""));

  let chooseCell = document.createElement("td");
  let chooseButton = createTextElement("button", "Choose");
  chooseButton.type = "button";
  chooseButton.addEventListener("click", () => chooseFlight(flight));
  chooseCell.appendChild(chooseButton);
  row.appendChild(chooseCell);
  return row;
}

function showResults(search, data) {
  activeSearch = search;
  let dateText = search.startDate;
  if (data.sample && data.flights.length > 0) {
    dateText = data.flights[0].departs.slice(0, 10);
  }
  let day = new Date(dateText + "T00:00:00").toLocaleDateString([], {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  let roundTrip = search.tripType === "round-trip";
  if (search.leg === "return") {
    resultsTitle.textContent = `Step 2 of 2: return flights from ${search.from} to ${search.to} on ${day}`;
  } else if (roundTrip) {
    resultsTitle.textContent = `Step 1 of 2: outbound flights from ${search.from} to ${search.to} on ${day}`;
  } else {
    resultsTitle.textContent = `Flights from ${search.from} to ${search.to} on ${day}`;
  }
  if (search.leg !== "return") {
    outboundSearch = search;
    outboundData = data;
  }  sampleNote.hidden = !data.sample;

  resultsTable.replaceChildren();
  data.flights.forEach((flight) => resultsTable.appendChild(createFlightRow(flight)));
  noResults.hidden = data.flights.length > 0;
  resultsSection.hidden = false;
}

const POLL_MS = 4000;
let latestSearch = 0;

function getLoadingText(search, body) {
  if (!body.total) {
    return `Contacting the flight service for ${search.from}... the first search for an airport and day can take a couple of minutes.`;
  }
  return `Loading the ${search.from} schedule (${body.fetched} of ${body.total} flights)... this only takes a while the first time.`;
}

function searchFlights(search) {
  let searchNumber = ++latestSearch;
  message.textContent = "Searching for flights...";
  resultsSection.hidden = true;

  let query = new URLSearchParams({ from: search.from, to: search.to, date: search.startDate });

  function askServer() {
    if (searchNumber !== latestSearch) return;

    searchButton.disabled = true;
    fetch(`/api/flights?${query}`)
      .then((response) =>
        response.json().then((body) => {
          if (searchNumber !== latestSearch) return;

          if (response.status === 202) {
            message.textContent = getLoadingText(search, body);
            setTimeout(askServer, POLL_MS);
            return;
          }
          if (!response.ok) {
            message.textContent = body.error || "Something went wrong, please try again.";
            return;
          }
          message.textContent = "";
          showResults(search, body);
        }),
      )
      .catch((error) => {
        console.log(error);
        if (searchNumber === latestSearch) {
          message.textContent = "Something went wrong, please try again.";
        }
      })
      .finally(() => {
        searchButton.disabled = false;
      });
  }
  askServer();
}

form.addEventListener("submit", (event) => {
  event.preventDefault();
  message.textContent = "";

  let search = getSearch();
  if (!search) return;

  searchFlights(search);
});

const savePanel = document.getElementById("save-panel");
const chosenFlightText = document.getElementById("chosen-flight");
const existingTripField = document.getElementById("existing-trip-field");
const existingTripSelect = document.getElementById("existing-trip");
const newTripField = document.getElementById("new-trip-field");
const newTripName = document.getElementById("new-trip-name");
const ticketPrice = document.getElementById("ticket-price");
const ticketMembersField = document.getElementById("ticket-members-field");
const ticketMembers = document.getElementById("ticket-members");
const splitNote = document.getElementById("split-note");
const saveMessage = document.getElementById("save-message");
const saveButton = document.getElementById("save-flight-button");

let chosenFlight = null;
let chosenReturn = null;
let activeSearch = null;
let outboundSearch = null;
let outboundData = null;
let outboundFlight = null;
const chosenReturnText = document.getElementById("chosen-return");
const returnPriceField = document.getElementById("return-price-field");
const returnPrice = document.getElementById("return-price");
const ticketPriceLabel = document.querySelector('label[for="ticket-price"]');
const returnOptions = document.getElementById("return-options");
const chosenOutboundText = document.getElementById("chosen-outbound");
let myTrips = null;
let myUserId = null;

function getSaveTarget() {
  return document.querySelector('input[name="save-target"]:checked').value;
}

function loadMyTrips() {
  if (myTrips !== null) return Promise.resolve();

  return Promise.all([
    fetch("/api/trips").then((response) => response.json()),
    fetch("/api/userInfo").then((response) => response.json()),
  ]).then(([trips, user]) => {
    if (!Array.isArray(trips) || !user.userid) {
      throw new Error("Could not load your trips");
    }
    myTrips = trips;
    myUserId = user.userid;

    existingTripSelect.replaceChildren();
    trips.forEach((trip) => {
      let option = document.createElement("option");
      option.value = trip.tripid;
      option.textContent = `${trip.tripname} (${trip.startlocation} to ${trip.endlocation})`;
      existingTripSelect.appendChild(option);
    });
  });
}

function loadTripMembers() {
  let selectedTrip = existingTripSelect.value;
  ticketMembers.replaceChildren();
  updateSplitNote();
  if (!selectedTrip) return;

  fetch(`/api/trips/${selectedTrip}/members`)
    .then((response) => response.json())
    .then((members) => {
      if (existingTripSelect.value !== selectedTrip || !Array.isArray(members)) return;

      members.forEach((member) => {
        let isMe = String(member.userid) === String(myUserId);
        let label = document.createElement("label");
        let box = document.createElement("input");
        box.type = "checkbox";
        box.value = member.userid;
        box.checked = isMe;
        box.addEventListener("change", updateSplitNote);
        label.appendChild(box);
        label.appendChild(document.createTextNode(isMe ? ` ${member.username} (you)` : ` ${member.username}`));
        ticketMembers.appendChild(label);
      });
      updateSplitNote();
    })
    .catch((error) => console.log(error));
}

function getTicketHolderIds() {
  return Array.from(ticketMembers.querySelectorAll("input:checked")).map((box) => box.value);
}

function updateSplitNote() {
  let price = Number(ticketPrice.value);
  let missingPrice = ticketPrice.value === "";
  if (chosenReturn) {
    price += Number(returnPrice.value);
    missingPrice = missingPrice || returnPrice.value === "";
  }
  let people = getSaveTarget() === "new" ? 1 : getTicketHolderIds().length;

  if (missingPrice || Number.isNaN(price) || price < 0 || people === 0) {
    splitNote.textContent = "";
  } else if (people === 1) {
    splitNote.textContent = `$${price.toFixed(2)} for 1 person`;
  } else {
    splitNote.textContent = `$${price.toFixed(2)} total, $${(price / people).toFixed(2)} each for ${people} people`;
  }
}

function updateSaveTarget() {
  let existing = getSaveTarget() === "existing";
  existingTripField.hidden = !existing;
  ticketMembersField.hidden = !existing;
  newTripField.hidden = existing;
  if (existing) {
    loadTripMembers();
  }
  updateSplitNote();
}

function chooseFlight(flight) {
  if (activeSearch.leg === "return") {
    chosenReturn = flight;
    openSavePanel(outboundFlight);
  } else if (activeSearch.tripType === "round-trip") {
    chooseOutbound(flight);
  } else {
    openSavePanel(flight);
  }
}

function openSavePanel(flight) {
  chosenFlight = flight;
  saveMessage.textContent = "";
  saveButton.disabled = false;
  chosenFlightText.textContent = describeFlight(flight);
  chosenReturnText.hidden = chosenReturn === null;
  if (chosenReturn) {
    chosenReturnText.textContent = `Return: ${describeFlight(chosenReturn)}`;
  }
  returnPriceField.hidden = chosenReturn === null;
  ticketPriceLabel.textContent = chosenReturn
    ? "Outbound flight price (USD)"
    : "Total ticket price (USD)";
  newTripName.value = `${flight.from} to ${flight.to}`;
  ticketPrice.value = "";
  returnPrice.value = "";
  savePanel.hidden = false;
  savePanel.scrollIntoView({ behavior: "smooth" });

  loadMyTrips()
    .then(() => {
      let hasTrips = myTrips.length > 0;
      let existingRadio = document.querySelector('input[name="save-target"][value="existing"]');
      let newRadio = document.querySelector('input[name="save-target"][value="new"]');
      existingRadio.disabled = !hasTrips;
      (hasTrips ? existingRadio : newRadio).checked = true;
      updateSaveTarget();
    })
    .catch((error) => {
      console.log(error);
      saveMessage.textContent = "Couldn't load your trips. You can still create a new trip.";
    });
}

function closeSavePanel() {
  savePanel.hidden = true;
  chosenFlight = null;
  chosenReturn = null;
}

function getArrivalDateTime(flight) {
  let [datePart, timePart] = flight.arrives.split(" ");
  let [year, month, day] = datePart.split("-").map(Number);
  let [hour, minute] = timePart.split(":").map(Number);
  let arrival = new Date(Date.UTC(year, month - 1, day + flight.dayOffset, hour, minute));

  let pad = (number) => String(number).padStart(2, "0");
  return (
    `${arrival.getUTCFullYear()}-${pad(arrival.getUTCMonth() + 1)}-${pad(arrival.getUTCDate())} ` +
    `${pad(arrival.getUTCHours())}:${pad(arrival.getUTCMinutes())}:00`
  );
}

function saveFlight() {
  saveMessage.textContent = "";
  if (!chosenFlight) return;

  let target = getSaveTarget();
  let body = {
    carrier: chosenFlight.airline,
    flightNumber: chosenFlight.flightNumber,
    from: chosenFlight.from,
    to: chosenFlight.to,
    departsAt: chosenFlight.departs,
    arrivesAt: getArrivalDateTime(chosenFlight),
    durationMinutes: chosenFlight.durationMinutes,
    price: ticketPrice.value,
  };
    if (chosenReturn) {
    body.returnFlight = {
      carrier: chosenReturn.airline,
      flightNumber: chosenReturn.flightNumber,
      from: chosenReturn.from,
      to: chosenReturn.to,
      departsAt: chosenReturn.departs,
      arrivesAt: getArrivalDateTime(chosenReturn),
      durationMinutes: chosenReturn.durationMinutes,
      price: returnPrice.value,
    };
  }

  let url;
  let selectedTrip = existingTripSelect.value;
  if (target === "new") {
    body.tripName = newTripName.value.trim();
    if (body.tripName === "") {
      saveMessage.textContent = "Please give your new trip a name.";
      return;
    }
    url = "/api/flight-trips";
  } else {
    if (!selectedTrip) {
      saveMessage.textContent = "Please pick a trip.";
      return;
    }
    body.memberIds = getTicketHolderIds();
    if (body.memberIds.length === 0) {
      saveMessage.textContent = "Pick at least one person this ticket is for.";
      return;
    }
    url = `/api/trips/${selectedTrip}/travel`;
  }

  let saved = false;
  saveButton.disabled = true;
  fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  })
    .then((response) =>
      response
        .json()
        .catch(() => ({}))
        .then((result) => {
          if (!response.ok) {
            saveMessage.textContent = result.error || "Something went wrong, please try again.";
            return;
          }
          saved = true;
          myTrips = null;
          let link = document.createElement("a");
          link.href = `/trips/${target === "new" ? result.tripid : selectedTrip}`;
          link.textContent = "View the trip";
          saveMessage.replaceChildren(
            document.createTextNode(body.returnFlight ? "Both flights saved! " : "Flight saved! "),
            link,
          );
        }),
    )
    .catch((error) => {
      console.log(error);
      saveMessage.textContent = "Something went wrong, please try again.";
    })
    .finally(() => {
      saveButton.disabled = saved;
    });
}

document.querySelectorAll('input[name="save-target"]').forEach((radio) => {
  radio.addEventListener("change", updateSaveTarget);
});
existingTripSelect.addEventListener("change", loadTripMembers);
ticketPrice.addEventListener("input", updateSplitNote);
saveButton.addEventListener("click", saveFlight);
document.getElementById("cancel-save-button").addEventListener("click", closeSavePanel);
form.addEventListener("submit", closeSavePanel);

function describeFlight(flight) {
  return (
    `${flight.airline} ${flight.flightNumber}, ${flight.from} to ${flight.to}, ` +
    `${formatDay(flight.departs)} at ${formatTime(flight.departs)}`
  );
}

function chooseOutbound(flight) {
  outboundFlight = flight;
  chosenOutboundText.textContent = `Outbound flight: ${describeFlight(flight)}`;
  returnOptions.hidden = false;
  searchFlights({
    tripType: "round-trip",
    leg: "return",
    from: flight.to,
    to: flight.from,
    startDate: outboundSearch.endDate,
    endDate: null,
  });
}

document.getElementById("back-to-outbound-button").addEventListener("click", () => {
  latestSearch++; // forget a return search that is still loading
  searchButton.disabled = false;
  message.textContent = "";
  closeSavePanel();
  returnOptions.hidden = true;
  outboundFlight = null;
  showResults(outboundSearch, outboundData);
});

document.getElementById("skip-return-button").addEventListener("click", () => {
  latestSearch++;
  searchButton.disabled = false;
  message.textContent = "";
  chosenReturn = null;
  openSavePanel(outboundFlight);
});

returnPrice.addEventListener("input", updateSplitNote);

form.addEventListener("submit", () => {
  returnOptions.hidden = true;
  outboundFlight = null;
  chosenReturn = null;
});