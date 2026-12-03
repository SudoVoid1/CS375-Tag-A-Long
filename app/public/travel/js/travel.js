// Travel page: pick airports, trip type and dates, then check the search.
// Calling the flight API comes in a later step.

const SEARCH_DELAY_MS = 200;

const form = document.getElementById("flight-form");
const message = document.getElementById("search-message");
const startDateField = document.getElementById("start-date");
const endDateField = document.getElementById("end-date");
const endDateWrapper = document.getElementById("end-date-field");

// The airport picked from the list in each box (null until one is picked)
const selectedAirports = { from: null, to: null };

function createTextElement(tag, text) {
  let element = document.createElement(tag);
  element.textContent = text;
  return element;
}

// Turns a Date into "YYYY-MM-DD" using the local date (what the date input uses)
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

// The flight API only allows dates from tomorrow up to 365 days from today.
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

  // Marks one suggestion as active (for the arrow keys)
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


/*
 * Returns the search ({ tripType, from, to, startDate, endDate }) if everything is
 * filled in correctly. Otherwise shows what is wrong and returns null.
 * The server will check all of this again once it handles the search.
 */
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

form.addEventListener("submit", (event) => {
  event.preventDefault();
  message.textContent = "";

  let search = getSearch();
  if (!search) return;

  console.log("Flight search:", search);
  message.textContent = `Ready to search ${search.from} to ${search.to} on ${search.startDate}. Flight results are the next step.`;
});