/*
 * Fills in the profile page with the logged in user's info.
 * accountOptions.js already redirects logged-out visitors to /login,
 * so this script only has to show the data.
 *
 * Also lists the user's trips from /api/trips (same data as the My Trips page).
 *
 * Expects /api/userInfo to return at least { username }.
 * email and createdAt are optional; they are skipped if missing.
 */

function setText(id, text) {
  let element = document.getElementById(id);
  if (element && text) {
    element.textContent = text;
  }
}

function formatDate(dateString) {
  let date = new Date(dateString);
  if (isNaN(date)) {
    return "";
  }
  return date.toLocaleDateString(undefined, { year: "numeric", month: "long" });
}

function formatTripDate(value) {
  return value ? new Date(value).toLocaleString() : "";
}

function showTrips(trips) {
  if (trips.length === 0) {
    document.getElementById("no-trips").hidden = false;
    return;
  }

  let tableBody = document.getElementById("profile-trips-table");
  trips.forEach((trip) => {
    let row = document.createElement("tr");

    ["tripname", "startlocation", "endlocation", "startdatetime", "enddatetime"].forEach(
      (field) => {
        let cell = document.createElement("td");
        if (field === "tripname") {
          let link = document.createElement("a");
          link.href = `/trips/${trip.tripid}`;
          link.textContent = trip.tripname;
          cell.appendChild(link);
        } else if (field === "startdatetime" || field === "enddatetime") {
          cell.textContent = formatTripDate(trip[field]);
        } else {
          cell.textContent = trip[field];
        }
        row.appendChild(cell);
      },
    );

    tableBody.appendChild(row);
  });
  document.getElementById("profile-trips").hidden = false;
}

function loadTrips() {
  fetch("/api/trips")
    .then((response) => {
      if (!response.ok) {
        throw new Error("Could not load trips");
      }
      return response.json();
    })
    .then((trips) => showTrips(trips))
    .catch((error) => console.log(error));
}

const AVATAR_SIZE = 256;
let avatarKey = "profilePicture";

function avatarImage() {
  return document.getElementById("profile-avatar");
}

function setAvatarMessage(text) {
  document.getElementById("avatar-message").textContent = text;
}

// Shows the picture this user chose earlier. Otherwise the default one stays.
function showSavedAvatar(userId) {
  avatarKey = "profilePicture-" + userId;
  try {
    let saved = localStorage.getItem(avatarKey);
    if (saved) {
      avatarImage().src = saved;
    }
  } catch (error) {
    console.log(error);
  }
}

// Crops the picture to a square and shrinks it so it is small enough to save.
function shrinkImage(image) {
  let canvas = document.createElement("canvas");
  canvas.width = AVATAR_SIZE;
  canvas.height = AVATAR_SIZE;
  let side = Math.min(image.width, image.height);
  let x = (image.width - side) / 2;
  let y = (image.height - side) / 2;
  canvas.getContext("2d").drawImage(image, x, y, side, side, 0, 0, AVATAR_SIZE, AVATAR_SIZE);
  return canvas.toDataURL("image/jpeg", 0.85);
}

function changeAvatar(event) {
  let input = event.target;
  let file = input.files[0];
  if (!file) {
    return;
  }
  if (!file.type.startsWith("image/")) {
    setAvatarMessage("Please choose an image file.");
    return;
  }

  let reader = new FileReader();
  reader.onload = () => {
    let image = new Image();
    image.onload = () => {
      // Show the new picture right away, then try to remember it.
      let picture = shrinkImage(image);
      avatarImage().src = picture;
      try {
        localStorage.setItem(avatarKey, picture);
        setAvatarMessage("Profile picture updated.");
      } catch (error) {
        console.log(error);
        setAvatarMessage("Picture updated, but it could not be saved for next time.");
      }
    };
    image.onerror = () => setAvatarMessage("That image could not be read.");
    image.src = reader.result;
  };
  reader.onerror = () => setAvatarMessage("That file could not be read.");
  reader.readAsDataURL(file);

  // Lets the user pick the same file again later.
  input.value = "";
}

function showProfile(user) {
  setText("profile-username", user.username);
  showSavedAvatar(user.userid);
  setText("detail-username", user.username);
  setText("detail-email", user.email);

  if (user.createdAt) {
    setText("profile-member-since", "Member since " + formatDate(user.createdAt));
  }
}

function loadProfile() {
  fetch("/api/userInfo")
    .then((response) => {
      if (response.status === 401) {
        throw new Error("Not logged in");
      }
      return response.json();
    })
    .then((user) => showProfile(user))
    .catch((error) => console.log(error));
}

document.getElementById("change-avatar-button").addEventListener("click", () => {
  document.getElementById("avatar-input").click();
});
document.getElementById("avatar-input").addEventListener("change", changeAvatar);

loadProfile();
loadTrips();
