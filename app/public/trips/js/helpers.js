const tripId = window.location.pathname.split("/").pop();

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

function toDayKey(value) {
  let date = new Date(value);
  let month = String(date.getMonth() + 1).padStart(2, "0");
  let day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

// UTC time to Weekday, Month Day
function formatDayTitle(dayKey) {
  let [year, month, day] = dayKey.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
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
