let sectionNames = ["travel", "budget", "itinerary", "notes", "members"];

function selectSectionToDisplay(selected) {
  sectionNames.forEach((sectionName) => {
    let section = document.getElementById(sectionName);
    let tab = document.getElementById(sectionName + "-tab");

    if (sectionName === selected) {
      section.hidden = false;
      tab.classList.add("active");
    } else {
      section.hidden = true;
      tab.classList.remove("active");
    }
  });
}

function loadTrip() {
  let name = document.getElementById("name");
  let subtitle = document.getElementById("subtitle");
  let tabs = document.getElementById("tabs");
  let main = document.querySelector("main");
  let travelRoute = document.getElementById("travel-route");
  let addMemberCard = document.getElementById("add-member-card");

  fetch(`/api/trips/${tripId}`)
    .then((response) => {
      if (!response.ok) {
        name.textContent = "Cannot Display Trip Information";
        subtitle.textContent = "Please contact the owner if you belive this is a mistake";
        tabs.hidden = true;
        main.hidden = true;

        throw new Error(`Can't load trip ${tripId} (status ${response.status})`);
      }
      return response.json();
    })
    .then((trip) => {
      document.title = trip.tripname;
      name.textContent = trip.tripname;
      let startDate = formatDate(trip.startdatetime);
      let endDate = formatDate(trip.enddatetime);

      if (startDate) {
        subtitle.textContent = `${trip.startlocation} - ${trip.endlocation} ${startDate} - ${endDate}`;
        travelRoute.textContent = `From ${trip.startlocation} to ${trip.endlocation}, leaving ${startDate}`;
      } else {
        subtitle.textContent = `${trip.startlocation} - ${trip.endlocation}`;
        travelRoute.textContent = `From ${trip.startlocation} to ${trip.endlocation}`;
      }

      isCreator = trip.iscreator;

      // Define the start/end of the trip for itinerary to use.
      tripStartDate = trip.startdatetime;
      tripEndDate = trip.enddatetime;
      addMemberCard.hidden = !isCreator;
    })
    .then(() => {
      loadMembers();
      loadNotes();
<<<<<<< HEAD
      loadActivities();
      loadBudget();
      loadActivityLocations();
      loadMemberChoices();
=======
      loadSavedFlights();
>>>>>>> ffabcc2530ede46c2ec63078533c879329b79ee5
    })
    .catch((error) => console.log(error));
}

sectionNames.forEach((sectionName) => {
  document.getElementById(sectionName + "-tab").addEventListener("click", () => {
    selectSectionToDisplay(sectionName);
  });
});

selectSectionToDisplay("travel");
loadTrip();
