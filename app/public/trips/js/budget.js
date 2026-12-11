// ---------- Initial State/ Default Configs ----------
const membersTable = document.getElementById("members-table");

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
  document.getElementById("budget-category").value = row.category;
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

// ---------- Loading Data ----------

function loadBudget() {
  // Needs the members (budgets), activities (costs) and travel plans (prices)
  Promise.all([
    fetch(`/api/trips/${tripId}/members`).then((response) => response.json()),
    fetch(`/api/trips/${tripId}/activities`).then((response) => response.json()),
    fetch(`/api/trips/${tripId}/travel`).then((response) => response.json()),
  ])
    .then(([members, activities, travelPlans]) => {
      membersTable.replaceChildren();
      let totalBudget = 0;
      members.forEach((member) => {
        totalBudget += Number(member.budget || 0);

        // Fill in "Your budget" with the current user's budget
        if (member.isme) {
          document.getElementById("my-budget").value = member.budget ?? "";
        }

        let row = document.createElement("tr");
        ["username", "budget"].forEach((field) => {
          let cell = document.createElement("td");
          if (field === "budget") {
            cell.textContent = formatMoney(member.budget);
          } else {
            cell.textContent = member.isme ? `${member.username} (you)` : member.username;
          }
          row.appendChild(cell);
        });
        membersTable.appendChild(row);
      });

      let totalSpent = 0;
      activities.forEach((activity) => (totalSpent += Number(activity.cost)));
      travelPlans.forEach((plan) => (totalSpent += Number(plan.price || 0)));

      document.getElementById("total-budget").textContent = formatMoney(totalBudget);
      document.getElementById("total-spent").textContent = formatMoney(totalSpent);
      document.getElementById("remaining").textContent = formatMoney(totalBudget - totalSpent);
    })
    .catch((error) => console.log(error));
}

// ---------- Actions ----------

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
