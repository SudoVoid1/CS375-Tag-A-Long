const tripId = window.location.pathname.split("/").pop();
const DEFAULT_CATEGORIES = [
  "Food",
  "Lodging",
  "Transportation",
  "Sightseeing",
  "Entertainment",
  "Shopping",
  "Other",
];
const NEW_CATEGORY = "new";

// see if categories match insensitively
function sameCategory(a, b) {
  return a.toLowerCase() === b.toLowerCase();
}

//Helper functions
function formatDateTime(value) {
  return value ? new Date(value).toLocaleString() : "";
}

function formatDate(value) {
  return value ? new Date(value).toLocaleDateString() : "";
}

function formatMoney(value) {
  return "$" + Number(value || 0).toFixed(2);
}

function formatTime(time) {
  let [hours, minutes] = time.split(":").map(Number);
  let suffix = hours >= 12 ? "PM" : "AM";
  return `${hours % 12 || 12}:${String(minutes).padStart(2, "0")} ${suffix}`;
}

// A date (or date string from the server) -> "2026-12-04", in the user's local time zone
function dateToYearMonthDay(value) {
  let date = new Date(value);
  let month = String(date.getMonth() + 1).padStart(2, "0");
  let day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// "2026-12-04" -> "Dec 4"
function formatMonthDay(yearMonthDay) {
  return yearMonthDayToDate(yearMonthDay).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

// Reverse dateToYearMonthDay
function yearMonthDayToDate(yearMonthDay) {
  let [year, month, day] = yearMonthDay.split("-").map(Number);
  return new Date(year, month - 1, day);
}

function clearChildren(element) {
  while (element.firstChild) {
    element.removeChild(element.firstChild);
  }
}

// Creates an element with text in it.
function createTextElement(tag, text, className) {
  let element = document.createElement(tag);
  element.textContent = text;
  if (className) {
    element.className = className;
  }
  return element;
}

// Creates a button that runs the onClick function.
function createButton(text, onClick, className) {
  let button = document.createElement("button");
  button.textContent = text;
  button.addEventListener("click", onClick);
  if (className) {
    button.className = className;
  }
  return button;
}

/*
 * Sets up a category dropdown: "None", the default categories, and "+ New category...".
 * Picking "+ New category..." shows the box to type one in; picking anything else hides it.
 */
function setupCategoryDropdown(selectId, newCategoryFieldId) {
  let select = document.getElementById(selectId);
  let options = ["None", ...DEFAULT_CATEGORIES, "+ New category..."];
  let values = ["", ...DEFAULT_CATEGORIES, NEW_CATEGORY];
  options.forEach((text, index) => {
    let option = document.createElement("option");
    option.textContent = text;
    option.value = values[index];
    select.appendChild(option);
  });

  select.addEventListener("change", () => {
    document.getElementById(newCategoryFieldId).hidden = select.value !== NEW_CATEGORY;
  });
}

/*
 * Selects a category in a dropdown. Adds the defaults, custom ones, and then "New"
 */
function selectCategory(selectId, category) {
  let select = document.getElementById(selectId);
  let alreadyListed = [...select.options].some((option) => option.value === category);
  if (!alreadyListed) {
    let option = document.createElement("option");
    option.textContent = category;
    option.value = category;
    select.insertBefore(option, select.lastElementChild);
  }
  select.value = category;
}

/*
 * Select either an existing category OR the new category in that text box.
 */
function getCategoryValue(selectId, newInputId) {
  let select = document.getElementById(selectId);
  if (select.value !== NEW_CATEGORY) {
    return select.value;
  }
  let typed = document.getElementById(newInputId).value.trim();
  let match = [...select.options].find(
    (option) => option.value !== NEW_CATEGORY && sameCategory(option.value, typed),
  );
  return match ? match.value : typed;
}
