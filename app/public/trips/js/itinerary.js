// ---------- Initial State/ Default Configs----------

// The calendar component in trip.html
const calendar = document.getElementById("itinerary-calendar");
const unscheduledList = document.getElementById("unscheduled-activities");

// Static headings for the days of the week
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

// The trip's range, set in trip.js once the trip loads
let tripStartDate = null;
let tripEndDate = null;

// The activity being edited or null when adding a new activity
// Allows me to reuse the same logic (just changing the method POST (for new) and PUT (for edit))
let editingActivityId = null;
let editingButton = null;

// ---------- Small helpers ----------

// Every day from the trip's start to its end, as day keys: ["2026-12-04", "2026-12-05", ...]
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
    days.push(dateToYearMonthDay(day));
    day.setDate(day.getDate() + 1);
  }
  return days;
}

// Pads a list of days to the whole weeks (Sun-Sat)
function getCalendarDays(days) {
  let day = yearMonthDayToDate(days[0]);
  let lastDay = yearMonthDayToDate(days[days.length - 1]);
  day.setDate(day.getDate() - day.getDay());
  lastDay.setDate(lastDay.getDate() + (6 - lastDay.getDay()));

  let calendarDays = [];
  while (day <= lastDay) {
    calendarDays.push(dateToYearMonthDay(day));
    day.setDate(day.getDate() + 1);
  }
  return calendarDays;
}

function getCheckedMemberIds() {
  // Gets a NodeList of all the selected members
  let checkboxes = document.querySelectorAll("#activity-members input:checked");
  // [...checkboxes] adds all the values to a real array and map grabs the value (which is the userid)
  return [...checkboxes].map((checkbox) => checkbox.value);
}

// Helper to easily get all the fields
function readActivityForm() {
  return {
    activityName: document.getElementById("activity-name").value,
    category: getCategoryValue("activity-category", "activity-category-new") || null,
    locationId: document.getElementById("activity-location").value || null,
    activityDate: document.getElementById("activity-date").value || null,
    startTime: document.getElementById("activity-time").value || null,
    durationMinutes: document.getElementById("activity-duration").value || 30,
    cost: document.getElementById("activity-cost").value || 0,
    memberIds: getCheckedMemberIds(),
  };
}

// When editing a activity, pre-populates all the field (that have values)
function fillActivityForm(activity) {
  document.getElementById("activity-name").value = activity.activityname;
  selectCategory("activity-category", activity.category || "");
  document.getElementById("activity-location").value = activity.locationid || "";
  document.getElementById("activity-date").value = activity.activitydate
    ? dateToYearMonthDay(activity.activitydate)
    : "";
  document.getElementById("activity-time").value = activity.starttime
    ? activity.starttime.slice(0, 5)
    : "";
  document.getElementById("activity-duration").value = activity.durationminutes;
  document.getElementById("activity-cost").value = activity.cost;

  let memberIds = activity.members.map((member) => String(member.userid));
  document.querySelectorAll("#activity-members input").forEach((checkbox) => {
    checkbox.checked = memberIds.includes(checkbox.value);
  });
}

// When a user switches back to adding (after editing), this just resets all the form fields.
function resetActivityForm() {
  editingActivityId = null;
  if (editingButton) {
    editingButton.textContent = "Edit";
    editingButton = null;
  }

  document.getElementById("activity-name").value = "";
  document.getElementById("activity-category").value = "";
  document.getElementById("activity-category-new").value = "";
  document.getElementById("activity-category-new-field").hidden = true;
  document.getElementById("activity-location").value = "";
  document.getElementById("activity-date").value = "";
  document.getElementById("activity-time").value = "";
  document.getElementById("activity-duration").value = 30;
  document.getElementById("activity-cost").value = 0;
  document.querySelectorAll("#activity-members input").forEach((checkbox) => {
    checkbox.checked = true;
  });

  document.getElementById("activity-form-title").textContent = "Add an activity";
  document.getElementById("add-activity-button").textContent = "Add activity";
  document.getElementById("cancel-edit-button").hidden = true;
}

// ---------- Calendar logic ----------

/*
 Populates the activities themselves in the cards. Styling is done with trip-style.css.
 */
function getCardWithActivityInfo(activity) {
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

  // Displays which trip member are apart of the specific activity
  let names = activity.members.map((member) => member.username);
  let forText = names.length > 0 ? "For: " + names.join(", ") : "Not assigned to anyone";
  card.appendChild(createTextElement("div", forText, "calendar-details"));

  if (activity.ismyactivity) {
    // Lambda to set the edit on/off.
    let editButton = createButton(
      "Edit",
      () => toggleEditing(activity, editButton),
      "calendar-edit",
    );
    card.appendChild(editButton);
    card.appendChild(createButton("Delete", () => deleteActivity(activity), "calendar-delete"));
  }
  return card;
}

// Creates the day card on the calendar.
function createDayElements(title, activities, isTripDay) {
  let day = document.createElement("div");
  // To make the cards feel like a calendar, it adds extra (non-trip days) to the grid.
  // If isTripDay is false then it gives it a faded style since its technically outside the range.
  day.className = isTripDay ? "calendar-day" : "calendar-day calendar-outside";
  day.appendChild(createTextElement("h3", title));

  if (activities.length === 0 && isTripDay) {
    day.appendChild(createTextElement("p", "Nothing planned", "calendar-empty"));
  }
  activities.forEach((activity) => day.appendChild(getCardWithActivityInfo(activity)));
  return day;
}

// ---------- Loading Data ----------

function loadActivities() {
  fetch(`/api/trips/${tripId}/activities`)
    .then((response) => response.json())
    .then((activities) => {
      clearChildren(calendar);
      clearChildren(unscheduledList);

      let scheduled = activities.filter((activity) => activity.activitydate);
      let unscheduled = activities.filter((activity) => !activity.activitydate);

      // The trip's days, plus any other day that has an activity on it
      let usedDays = getTripDays();
      scheduled.forEach((activity) => {
        let day = dateToYearMonthDay(activity.activitydate);
        if (!usedDays.includes(day)) {
          usedDays.push(day);
        }
      });
      usedDays.sort();

      // Sun-Sat headings, then every day of those weeks
      if (usedDays.length > 0) {
        WEEKDAYS.forEach((weekday) => {
          calendar.appendChild(createTextElement("div", weekday, "calendar-weekday"));
        });
        getCalendarDays(usedDays).forEach((day) => {
          let dayActivities = scheduled.filter(
            (activity) => dateToYearMonthDay(activity.activitydate) === day,
          );
          let isTripDay = usedDays.includes(day);
          calendar.appendChild(createDayElements(formatMonthDay(day), dayActivities, isTripDay));
        });
      }

      // Place no data activities at the end.
      if (unscheduled.length > 0) {
        unscheduledList.appendChild(createDayElements("Unscheduled", unscheduled, true));
      }

      document.getElementById("no-activities").hidden =
        activities.length > 0 || usedDays.length > 0;
    })
    .catch((error) => console.log(error));
}

// Fill the Location dropdown, with "None" first
function loadActivityLocations() {
  fetch("/api/locations")
    .then((response) => response.json())
    .then((locations) => {
      let select = document.getElementById("activity-location");
      [{ locationid: "", locationname: "None" }, ...locations].forEach((location) => {
        let option = createTextElement("option", location.locationname);
        option.value = location.locationid;
        select.appendChild(option);
      });
    })
    .catch((error) => console.log(error));
}

// Gets the member options when creating/editing a activity.
function loadMemberChoices() {
  fetch(`/api/trips/${tripId}/members`)
    .then((response) => response.json())
    .then((members) => {
      let container = document.getElementById("activity-members");
      clearChildren(container);
      members.forEach((member) => {
        let checkbox = document.createElement("input");
        checkbox.type = "checkbox";
        checkbox.value = member.userid;
        checkbox.checked = true;

        let memberName = document.createElement("label");
        memberName.appendChild(checkbox);
        memberName.append(" " + member.username);
        container.appendChild(memberName);
      });
    })
    .catch((error) => console.log(error));
}

// ---------- Actions ----------

/*
 * The Edit button on a card. The first click loads that activity into the form, so the next
 * save edits it. Clicking the same Edit button again ("Stop editing") goes back to adding.
 */
function toggleEditing(activity, button) {
  if (editingActivityId === activity.activityid) {
    resetActivityForm();
    return;
  }
  resetActivityForm(); // in case a different activity was being edited
  editingActivityId = activity.activityid;
  editingButton = button;
  button.textContent = "Stop editing";
  fillActivityForm(activity);

  document.getElementById("activity-form-title").textContent = `Edit "${activity.activityname}"`;
  document.getElementById("add-activity-button").textContent = "Save changes";
  document.getElementById("cancel-edit-button").hidden = false;
  document.getElementById("activity-message").textContent = "";
  document.getElementById("activity-form-title").scrollIntoView({ behavior: "smooth" });
}

/*
 * Sends the form to the server: a PUT to the activity being edited,
 * or a POST to add a new one when nothing is being edited.
 */
function saveActivity() {
  let message = document.getElementById("activity-message");
  let activity = readActivityForm();
  if (!activity.activityName) {
    message.textContent = "Please enter an activity name.";
    return;
  }
  if (activity.memberIds.length === 0) {
    message.textContent = "Pick at least one member the activity is for.";
    return;
  }
  message.textContent = "";

  // Select the request based on if your editing (put) or adding a new activity (post)
  let url = `/api/trips/${tripId}/activities`;
  let method = "POST";
  if (editingActivityId) {
    url = `/api/trips/${tripId}/activities/${editingActivityId}`;
    method = "PUT";
  }

  fetch(url, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(activity),
  })
    .then((response) => {
      if (response.ok) {
        // Refresh data with the new/updated activity
        resetActivityForm();
        loadActivities();
        loadBudget();
      } else {
        response
          .json()
          .then((body) => (message.textContent = body.error))
          .catch(() => (message.textContent = "Failed to save activity."));
      }
    })
    .catch((error) => console.log(error));
}

function deleteActivity(activity) {
  if (!confirm(`Delete "${activity.activityname}"?`)) return;

  fetch(`/api/trips/${tripId}/activities/${activity.activityid}`, { method: "DELETE" })
    .then((response) => {
      if (response.ok) {
        // Clear and refresh data to reflect deletion.
        resetActivityForm();
        loadActivities();
        loadBudget();
      } else {
        response.json().then((body) => console.log("Failed to delete activity:", body.error));
      }
    })
    .catch((error) => console.log(error));
}

setupCategoryDropdown("activity-category", "activity-category-new-field");
document.getElementById("add-activity-button").addEventListener("click", saveActivity);
document.getElementById("cancel-edit-button").addEventListener("click", resetActivityForm);
