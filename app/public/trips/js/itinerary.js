// The calendar component in trip.hmtl
const calendar = document.getElementById("itinerary-calendar");
let tripStartDate = null;
let tripEndDate = null;

function getTripDays() {
  let days = [];
  if (!tripStartDate) {
    return days;
  }
  let day = new Date(tripStartDate);
  let lastDay = new Date(tripEndDate || tripStartDate);
  day.setHours(0, 0, 0, 0);
  lastDay.setHours(0, 0, 0, 0);
  while (day <= lastDay) {
    days.push(toDayKey(day));
    day.setDate(day.getDate() + 1);
  }
  return days;
}

/*
 * Populates the activities themselves in the cards. Styling is done with trip-style.css.
 */
function createActivityCard(activity) {
  let card = document.createElement("div");
  card.className = "calendar-activity";

  let time = activity.starttime ? formatTime(activity.starttime) : "Any time";
  card.appendChild(createTextElement("div", time, "calendar-time"));
  card.appendChild(createTextElement("div", activity.activityname, "calendar-name"));

  let details = [activity.category, activity.locationname, activity.durationminutes + " min"];
  if (Number(activity.cost) > 0) {
    details.push(formatMoney(activity.cost));
  }
  details.forEach((detail) => {
    if (detail) {
      card.appendChild(createTextElement("div", detail, "calendar-details"));
    }
  });

  if (activity.ismyactivity) {
    card.appendChild(createButton("Delete", () => deleteActivity(activity), "calendar-delete"));
  }
  return card;
}

// Creates the full day's for a users activies.
function createDayColumn(title, activities) {
  let column = document.createElement("div");
  column.className = "calendar-day";
  column.appendChild(createTextElement("h3", title));

  if (activities.length === 0) {
    column.appendChild(createTextElement("p", "Nothing planned", "calendar-empty"));
  }
  activities.forEach((activity) => column.appendChild(createActivityCard(activity)));
  return column;
}

function deleteActivity(activity) {
  if (!confirm(`Delete "${activity.activityname}"?`)) return;

  fetch(`/api/trips/${tripId}/activities/${activity.activityid}`, { method: "DELETE" })
    .then((response) => {
      if (response.ok) {
        // Reload the calendar after deleting
        loadActivities();
      } else {
        response.json().then((body) => console.log("Failed to delete activity:", body.error));
      }
    })
    .catch((error) => console.log(error));
}

function loadActivities() {
  fetch(`/api/trips/${tripId}/activities`)
    .then((response) => response.json())
    .then((activities) => {
      clearChildren(calendar);

      let scheduled = activities.filter((activity) => activity.activitydate);
      let unscheduled = activities.filter((activity) => !activity.activitydate);

      // Stacks activities with the same day together or creates a new one.
      let days = getTripDays();
      scheduled.forEach((activity) => {
        let day = toDayKey(activity.activitydate);
        if (!days.includes(day)) {
          days.push(day);
        }
      });
      days.sort();

      // Add all the information to the card for each day.
      days.forEach((day) => {
        let dayActivities = scheduled.filter((activity) => toDayKey(activity.activitydate) === day);
        calendar.appendChild(createDayColumn(formatDayTitle(day), dayActivities));
      });
      if (unscheduled.length > 0) {
        calendar.appendChild(createDayColumn("Unscheduled", unscheduled));
      }

      document.getElementById("no-activities").hidden = activities.length > 0 || days.length > 0;
    })
    .catch((error) => console.log(error));
}

// Fill the Location dropdown, with "None" first
function loadActivityLocations() {
  fetch("/api/locations")
    .then((response) => response.json())
    .then((locations) => {
      const select = document.getElementById("activity-location");
      [{ locationid: "", locationname: "None" }, ...locations].forEach((location) => {
        const option = document.createElement("option");
        option.value = location.locationid;
        option.textContent = location.locationname;
        select.appendChild(option);
      });
    })
    .catch((error) => console.log(error));
}

function addActivity() {
  const nameField = document.getElementById("activity-name");
  const message = document.getElementById("activity-message");
  if (!nameField.value) {
    message.textContent = "Please enter an activity name.";
    return;
  }
  message.textContent = "";

  const activity = {
    activityName: nameField.value,
    category: document.getElementById("activity-category").value || null,
    locationId: document.getElementById("activity-location").value || null,
    activityDate: document.getElementById("activity-date").value || null,
    startTime: document.getElementById("activity-time").value || null,
    durationMinutes: document.getElementById("activity-duration").value || 30,
    cost: document.getElementById("activity-cost").value || 0,
  };

  fetch(`/api/trips/${tripId}/activities`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(activity),
  })
    .then((response) => {
      if (response.ok) {
        nameField.value = "";
        document.getElementById("activity-category").value = "";
        loadActivities();
      } else {
        response
          .json()
          .then((body) => (message.textContent = body.error))
          .catch(() => (message.textContent = "Failed to add activity."));
      }
    })
    .catch((error) => console.log(error));
}

document.getElementById("add-activity-button").addEventListener("click", addActivity);
