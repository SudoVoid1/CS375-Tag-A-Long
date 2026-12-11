// ---------- Initial State/ Default Configs ----------
const budgetTable = document.getElementById("budget-table");
const everyoneBudgetsTable = document.getElementById("everyone-budgets-table");

// The budget being edited (null when adding a new one), and its Edit button
let editingBudgetId = null;
let editingBudgetButton = null;

// Items: costs with no date (train tickets, passes, ...), saved as activities with isItem = true
const itemsTable = document.getElementById("items-table");

// The item being edited (null when adding a new one), and its Edit button
let editingItemId = null;
let editingItemButton = null;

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

// A member's budget for a category from /budget/everyone (or null if they don't have one)
function memberBudgetForCategory(everyoneRows, userid, category) {
  let row = everyoneRows.find(
    (row) => row.userid === userid && row.category && sameCategory(row.category, category),
  );
  return row ? row.budget : null;
}

// Based on the infomation from activities fill in the amount your spending and the remaining budget after
function fillSpending(tableRow, budget, share) {
  tableRow.querySelector(".budget-currently-spending").textContent = formatMoney(share);
  let remainingCell = tableRow.querySelector(".budget-remaining");
  if (budget === null) {
    return;
  }
  let remaining = Number(budget) - Number(share);
  if (remaining >= 0) {
    remainingCell.textContent = formatMoney(remaining);
    remainingCell.className = "budget-remaining";
  } else {
    remainingCell.textContent = `${formatMoney(-remaining)} over`;
    remainingCell.className = "budget-remaining over-budget";
  }
}

// Finds the row in a table for a given category (and member if searching everyone table).
function findBudgetRow(table, category, userid) {
  return [...table.rows].find(
    (tableRow) =>
      sameCategory(tableRow.dataset.category, category) &&
      (userid === undefined || tableRow.dataset.userid === userid),
  );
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

// Reads the item form into the activity the server expects (no date, time or duration)
function readItemForm() {
  return {
    activityName: document.getElementById("item-name").value,
    category: getCategoryValue("item-category", "item-category-new") || null,
    cost: document.getElementById("item-cost").value || 0,
    memberIds: getCheckedMemberIds("item-members"),
    isItem: true,
  };
}

// Fills the item form with an existing item when editing it
function fillItemForm(item) {
  document.getElementById("item-name").value = item.activityname;
  selectCategory("item-category", item.category || "");
  document.getElementById("item-category-new").value = "";
  document.getElementById("item-category-new-field").hidden = true;
  document.getElementById("item-cost").value = item.cost;
  checkMembers("item-members", item.members);
}

// Resets to "Add an item" when not editing
function resetItemForm() {
  editingItemId = null;
  if (editingItemButton) {
    editingItemButton.textContent = "Edit";
    editingItemButton = null;
  }

  document.getElementById("item-name").value = "";
  document.getElementById("item-category").selectedIndex = 0;
  document.getElementById("item-category-new").value = "";
  document.getElementById("item-category-new-field").hidden = true;
  document.getElementById("item-cost").value = "";
  checkMembers("item-members");

  document.getElementById("item-form-title").textContent = "Add an item";
  document.getElementById("save-item-button").textContent = "Add item";
  document.getElementById("cancel-item-edit-button").hidden = true;
}

function populateBudgetTotals(meRows, sharedRows) {
  let totalBudget = 0;
  meRows.forEach((row) => (totalBudget += Number(row.budget)));
  let totalShare = 0;
  sharedRows.forEach((row) => {
    if (row.isme) totalShare += Number(row.share);
  });
  document.getElementById("total-budget").textContent = formatMoney(totalBudget);
  document.getElementById("total-share").textContent = formatMoney(totalShare);
  let remainingCard = document.getElementById("remaining");
  let remaining = totalBudget - totalShare;
  remainingCard.textContent =
    remaining >= 0 ? formatMoney(remaining) : `${formatMoney(-remaining)} over`;
  remainingCard.className = remaining >= 0 ? "" : "over-budget";
}

// ---------- Building Table Elements ----------

function createMyBudgetRow(row) {
  let tableRow = document.createElement("tr");
  tableRow.dataset.category = row.category;

  // Add all the budget values to the row
  let hasBudget = row.budget !== null;
  tableRow.appendChild(createTextElement("td", row.category));
  tableRow.appendChild(createTextElement("td", hasBudget ? formatMoney(row.budget) : "No budget"));
  tableRow.appendChild(createTextElement("td", formatMoney(0), "budget-currently-spending"));
  tableRow.appendChild(
    createTextElement("td", hasBudget ? formatMoney(row.budget) : "", "budget-remaining"),
  );

  if (!hasBudget) {
    tableRow.appendChild(createTextElement("td", ""));
    tableRow.appendChild(createTextElement("td", ""));
    return tableRow;
  }

  // Add edit toggle
  let editButtonCell = createTextElement("td", "");
  let isBeingEdited = editingBudgetId === row.budgetid;
  let editButton = createButton(
    isBeingEdited ? "Stop editing" : "Edit",
    () => toggleBudgetEditing(row, editButton),
    "budget-edit",
  );
  if (isBeingEdited) {
    editingBudgetButton = editButton;
  }
  editButtonCell.appendChild(editButton);
  tableRow.appendChild(editButtonCell);

  let removeButtonCell = createTextElement("td", "");
  removeButtonCell.appendChild(createButton("Remove", () => removeBudget(row), "budget-remove"));
  tableRow.appendChild(removeButtonCell);
  return tableRow;
}

function createTripMemberBudgetRow(row) {
  let tableRow = document.createElement("tr");
  tableRow.dataset.userid = row.userid;
  tableRow.dataset.category = row.category || "";

  let name = row.isme ? `${row.username} (you)` : row.username;
  tableRow.appendChild(createTextElement("td", name));

  if (!row.category) {
    tableRow.appendChild(createTextElement("td", "No budgets yet"));
    tableRow.appendChild(createTextElement("td", ""));
    tableRow.appendChild(createTextElement("td", "", "budget-currently-spending"));
    tableRow.appendChild(createTextElement("td", "", "budget-remaining"));
    return tableRow;
  }

  // Add all the budget values to the row.
  let hasBudget = row.budget !== null;
  tableRow.appendChild(createTextElement("td", row.category));
  tableRow.appendChild(createTextElement("td", hasBudget ? formatMoney(row.budget) : "No budget"));
  tableRow.appendChild(createTextElement("td", formatMoney(0), "budget-currently-spending"));
  tableRow.appendChild(
    createTextElement("td", hasBudget ? formatMoney(row.budget) : "", "budget-remaining"),
  );
  return tableRow;
}

function createItemRow(item) {
  let tableRow = document.createElement("tr");
  let names = item.members.map((member) => member.username);
  tableRow.appendChild(createTextElement("td", item.activityname));
  tableRow.appendChild(createTextElement("td", item.category || ""));
  tableRow.appendChild(createTextElement("td", formatMoney(item.cost)));
  tableRow.appendChild(createTextElement("td", names.join(", ")));

  // Only the person who added the item can edit or remove it
  if (!item.ismyactivity) {
    tableRow.appendChild(createTextElement("td", ""));
    tableRow.appendChild(createTextElement("td", ""));
    return tableRow;
  }

  let editButtonCell = createTextElement("td", "");
  let isBeingEdited = editingItemId === item.activityid;
  let editButton = createButton(
    isBeingEdited ? "Stop editing" : "Edit",
    () => toggleItemEditing(item, editButton),
    "budget-edit",
  );
  if (isBeingEdited) {
    editingItemButton = editButton;
  }
  editButtonCell.appendChild(editButton);
  tableRow.appendChild(editButtonCell);

  let removeButtonCell = createTextElement("td", "");
  removeButtonCell.appendChild(createButton("Remove", () => removeItem(item), "budget-remove"));
  tableRow.appendChild(removeButtonCell);
  return tableRow;
}

/*
 * Fills in one shared cost (one member's share of a category from the activities)
 * in the current user and member table
 */
function addSharedValues(row, everyoneRows) {
  let budget = memberBudgetForCategory(everyoneRows, row.userid, row.category);

  // current user table
  if (row.isme) {
    let myRow = findBudgetRow(budgetTable, row.category);
    if (!myRow) {
      myRow = createMyBudgetRow({ category: row.category, budget: null });
      budgetTable.appendChild(myRow);
    }
    fillSpending(myRow, budget, row.share);
    return;
  }

  // trip members table (exludes the current user)
  let memberRow = findBudgetRow(everyoneBudgetsTable, row.category, row.userid);
  if (!memberRow) {
    let member = everyoneRows.find((everyoneRow) => everyoneRow.userid === row.userid);
    memberRow = createTripMemberBudgetRow({
      userid: row.userid,
      username: member.username,
      isme: false,
      category: row.category,
      budget: null,
    });
    let theirRows = [...everyoneBudgetsTable.rows].filter(
      (tableRow) => tableRow.dataset.userid === row.userid,
    );
    let lastRow = theirRows[theirRows.length - 1];
    if (lastRow.dataset.category === "") {
      lastRow.replaceWith(memberRow);
    } else {
      lastRow.after(memberRow);
    }
  }
  fillSpending(memberRow, budget, row.share);
}

// ---------- Loading Data ----------

function loadBudget() {
  // Needs the members (budgets), activities (costs) and travel plans (prices)
  Promise.all([
    fetch(`/api/trips/${tripId}/budget/me`).then((response) => response.json()),
    fetch(`/api/trips/${tripId}/budget/shared`).then((response) => response.json()),
    fetch(`/api/trips/${tripId}/budget/everyone`).then((response) => response.json()),
    fetch(`/api/trips/${tripId}/activities`).then((response) => response.json()),
  ])
    .then(([meRows, sharedRows, everyoneRows, activities]) => {
      // Your budgets
      clearChildren(budgetTable);
      meRows.forEach((row) => budgetTable.appendChild(createMyBudgetRow(row)));

      // The other trip members' budgets (yours are already in the table above)
      clearChildren(everyoneBudgetsTable);
      everyoneRows
        .filter((row) => !row.isme)
        .forEach((row) => everyoneBudgetsTable.appendChild(createTripMemberBudgetRow(row)));

      // The spending amounts from activities (potentially split between members)
      sharedRows.forEach((row) => addSharedValues(row, everyoneRows));

      document.getElementById("no-budgets").hidden = budgetTable.rows.length > 0;

      populateBudgetTotals(meRows, sharedRows);

      // Items (the activities added from the Budget tab)
      let items = activities.filter((activity) => activity.isitem);
      clearChildren(itemsTable);
      items.forEach((item) => itemsTable.appendChild(createItemRow(item)));
      document.getElementById("no-items").hidden = items.length > 0;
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

// Toggles editing for the selected item.
function toggleItemEditing(item, button) {
  if (editingItemId === item.activityid) {
    resetItemForm();
    return;
  }
  resetItemForm();
  editingItemId = item.activityid;
  editingItemButton = button;
  button.textContent = "Stop editing";
  fillItemForm(item);

  document.getElementById("item-form-title").textContent = `Edit "${item.activityname}"`;
  document.getElementById("save-item-button").textContent = "Save changes";
  document.getElementById("cancel-item-edit-button").hidden = false;
  document.getElementById("item-message").textContent = "";
  document.getElementById("item-form-title").scrollIntoView({ behavior: "smooth" });
}

// Items are saved as activities, so this uses the same activity routes as the itinerary
function saveItem() {
  let message = document.getElementById("item-message");
  let item = readItemForm();
  if (!item.activityName) {
    message.textContent = "Please enter an item name.";
    return;
  }
  if (item.memberIds.length === 0) {
    message.textContent = "Pick at least one member the item is for.";
    return;
  }
  message.textContent = "";

  // Select the request based on if your editing (put) or adding a new item (post)
  let url = `/api/trips/${tripId}/activities`;
  let method = "POST";
  if (editingItemId) {
    url = `/api/trips/${tripId}/activities/${editingItemId}`;
    method = "PUT";
  }

  fetch(url, {
    method: method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(item),
  })
    .then((response) => {
      if (response.ok) {
        message.textContent = `Saved ${item.activityName}`;
        // Refresh data with the new/updated item
        resetItemForm();
        loadBudget();
      } else {
        response
          .json()
          .then((body) => (message.textContent = body.error))
          .catch(() => (message.textContent = "Failed to save item."));
      }
    })
    .catch((error) => console.log(error));
}

function removeItem(item) {
  if (!confirm(`Remove "${item.activityname}"?`)) return;

  fetch(`/api/trips/${tripId}/activities/${item.activityid}`, { method: "DELETE" })
    .then((response) => {
      if (response.ok) {
        resetItemForm();
        loadBudget();
      } else {
        response.json().then((body) => console.log("Failed to remove item:", body.error));
      }
    })
    .catch((error) => console.log(error));
}

setupCategoryDropdown("budget-category", "budget-category-new-field");
document.getElementById("save-budget-button").addEventListener("click", saveBudget);
document.getElementById("cancel-budget-edit-button").addEventListener("click", resetBudgetForm);
setupCategoryDropdown("item-category", "item-category-new-field");
document.getElementById("save-item-button").addEventListener("click", saveItem);
document.getElementById("cancel-item-edit-button").addEventListener("click", resetItemForm);
