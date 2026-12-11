// ---------- Initial State/ Default Configs ----------
const budgetTable = document.getElementById("budget-table");
const everyoneBudgetsHead = document.getElementById("everyone-budgets-head");
const everyoneBudgetsTable = document.getElementById("everyone-budgets-table");

// The budget being edited (null when adding a new one), and its Edit button
let editingBudgetId = null;
let editingBudgetButton = null;

// ---------- Small helpers ----------

// Reads the budget form into the object the server expects
function readBudgetForm() {
  return {
    category: getCategoryValue("budget-category", "budget-category-new"),
    amount: document.getElementById("budget-amount").value,
  };
}

// Fills the budget form with the existing category information
function fillBudgetForm(row) {
  selectCategory("budget-category", row.category);
  document.getElementById("budget-category-new").value = "";
  document.getElementById("budget-category-new-field").hidden = true;
  document.getElementById("budget-amount").value = row.budget;
}

// Resets to "Add Budget" when not editing
function resetBudgetForm() {
  editingBudgetId = null;
  if (editingBudgetButton) {
    editingBudgetButton.textContent = "Edit";
    editingBudgetButton = null;
  }

  document.getElementById("budget-category").selectedIndex = 0;
  document.getElementById("budget-category-new").value = "";
  document.getElementById("budget-category-new-field").hidden = true;
  document.getElementById("budget-amount").value = "";

  document.getElementById("budget-form-title").textContent = "Add a budget";
  document.getElementById("save-budget-button").textContent = "Add budget";
  document.getElementById("cancel-budget-edit-button").hidden = true;
}

// ---------- Building Table Elements ----------

function createMyBudgetRow(row) {
  let tableRow = document.createElement("tr");

  // Add all the budget values
  tableRow.appendChild(createTextElement("td", row.category));
  tableRow.appendChild(createTextElement("td", formatMoney(row.budget)));
  tableRow.appendChild(createTextElement("td", ""));
  tableRow.appendChild(createTextElement("td", ""));

  // Add edit toggle
  let editButtonCell = createTextElement("td", "");
  let isBeingEdited = editingBudgetId === row.budgetid;
  let editButton = createButton(isBeingEdited ? "Stop editing" : "Edit", () =>
    toggleBudgetEditing(row, editButton),
  );
  if (isBeingEdited) {
    editingBudgetButton = editButton;
  }
  editButtonCell.appendChild(editButton);

  let removeButtonCell = createTextElement("td", "");
  removeButtonCell.appendChild(createButton("Remove", () => removeBudget(row)));
  tableRow.appendChild(removeButtonCell);
  return tableRow;
}

// ---------- Loading Data ----------

function loadBudget() {
  // Needs the members (budgets), activities (costs) and travel plans (prices)
  Promise.all([
    fetch(`/api/trips/${tripId}/budget/me`).then((response) => response.json()),
    fetch(`/api/trips/${tripId}/budget/shared`).then((response) => response.json()),
    fetch(`/api/trips/${tripId}/budget/everyone`).then((response) => response.json()),
  ])
    .then(([meRows, sharedRows, everyoneRows]) => {
      // Your budgets
      clearChildren(budgetTable);
      meRows.forEach((row) => budgetTable.appendChild(createMyBudgetRow(row)));
      document.getElementById("no-budgets").hidden = meRows.length > 0;

      // Your total budget card
      let totalBudget = 0;
      meRows.forEach((row) => (totalBudget += Number(row.budget)));
      document.getElementById("total-budget").textContent = formatMoney(totalBudget);
    })
    .catch((error) => console.log(error));
}

// ---------- Actions ----------

// Toggles editing for the selected category.
function toggleBudgetEditing(row, button) {
  if (editingBudgetId === row.budgetid) {
    resetBudgetForm();
    return;
  }
  resetBudgetForm();
  editingBudgetId = row.budgetid;
  editingBudgetButton = button;
  button.textContent = "Stop editing";
  fillBudgetForm(row);

  document.getElementById("budget-form-title").textContent = `Edit your ${row.category} budget`;
  document.getElementById("save-budget-button").textContent = "Save changes";
  document.getElementById("cancel-budget-edit-button").hidden = false;
  document.getElementById("budget-message").textContent = "";
}

function saveBudget() {
  let message = document.getElementById("budget-message");
  message.textContent = "";
  let budget = readBudgetForm();

  // Select the request based on if your editing (put) or adding a new budget (post)
  let url = `/api/trips/${tripId}/budgets`;
  let method = "POST";
  if (editingBudgetId) {
    url = `/api/trips/${tripId}/budgets/${editingBudgetId}`;
    method = "PUT";
  }

  fetch(url, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(budget),
  })
    .then((response) => {
      if (response.ok) {
        message.textContent = `Saved your ${budget.category} budget`;
        // Refresh data with the new/updated budget
        resetBudgetForm();
        loadBudget();
      } else {
        response
          .json()
          .then((body) => (message.textContent = body.error))
          .catch(() => (message.textContent = "Failed to save budget."));
      }
    })
    .catch((error) => console.log(error));
}

function removeBudget(row) {
  if (!confirm(`Remove your ${row.category} budget?`)) return;

  fetch(`/api/trips/${tripId}/budgets?category=${row.category}`, {
    method: "DELETE",
  })
    .then((response) => {
      if (response.ok) {
        resetBudgetForm();
        loadBudget();
      } else {
        response
          .json()
          .then((body) => console.log("Failed to remove budget category:", body.error));
      }
    })
    .catch((error) => console.log(error));
}

setupCategoryDropdown("budget-category", "budget-category-new-field");
document.getElementById("save-budget-button").addEventListener("click", saveBudget);
document.getElementById("cancel-budget-edit-button").addEventListener("click", resetBudgetForm);
