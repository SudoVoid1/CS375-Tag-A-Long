
const savedFlightsTable = document.getElementById("travel-table");
const noSavedFlights = document.getElementById("no-saved-flights");
const savedFlightsMessage = document.getElementById("saved-flights-message");

function formatSavedFlightTime(text) {
  if (!text) return "";
  let date = new Date(text.replace(" ", "T"));
  if (isNaN(date)) return text;
  return date.toLocaleString([], {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function createSavedFlightRow(plan) {
  let row = document.createElement("tr");

  let travelers = plan.members.map((member) => member.username).join(", ");
  let carrier = plan.flightnumber ? `${plan.carrier} ${plan.flightnumber}` : plan.carrier || "";
  let route = plan.fromairport && plan.toairport ? ` (${plan.fromairport} to ${plan.toairport})` : "";
  let price = plan.price === null || plan.price === undefined ? "" : formatMoney(plan.price);

  row.appendChild(createTextElement("td", travelers));
  row.appendChild(createTextElement("td", plan.mode || ""));
  row.appendChild(createTextElement("td", carrier + route));
  row.appendChild(createTextElement("td", formatSavedFlightTime(plan.departs)));
  row.appendChild(createTextElement("td", formatSavedFlightTime(plan.arrives)));
  row.appendChild(createTextElement("td", price));

  let actionCell = document.createElement("td");
  if (plan.candelete) {
    let removeButton = document.createElement("button");
    removeButton.textContent = "Remove";
    removeButton.addEventListener("click", () => removeSavedFlight(plan));
    actionCell.appendChild(removeButton);
  }
  row.appendChild(actionCell);
  return row;
}

function removeSavedFlight(plan) {
  if (!confirm("Remove this flight from the trip?")) return;
  savedFlightsMessage.textContent = "";

  fetch(`/api/trips/${tripId}/travel/${plan.travelplanid}`, { method: "DELETE" })
    .then((response) => {
      if (response.ok) {
        loadSavedFlights();
        if (typeof loadBudget === "function") loadBudget();
        return;
      }
      return response
        .json()
        .catch(() => ({}))
        .then((body) => {
          savedFlightsMessage.textContent = body.error || "Could not remove that flight.";
        });
    })
    .catch((error) => {
      console.log(error);
      savedFlightsMessage.textContent = "Could not remove that flight.";
    });
}

function loadSavedFlights() {
  fetch(`/api/trips/${tripId}/travel`)
    .then((response) => {
      if (!response.ok) throw new Error("Could not load saved flights");
      return response.json();
    })
    .then((plans) => {
      clearChildren(savedFlightsTable);
      plans.forEach((plan) => savedFlightsTable.appendChild(createSavedFlightRow(plan)));
      noSavedFlights.hidden = plans.length > 0;
    })
    .catch((error) => {
      console.log(error);
      savedFlightsMessage.textContent = "Could not load the saved flights.";
    });
}