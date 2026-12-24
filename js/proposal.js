/** proposal.js : formulaire, validation, publication et suppression des trajets. */
(function () {
  "use strict";

  const Storage = window.CampusRideStorage;
  const Utils = window.CampusRideUtils;
  const Api = window.CampusRideApi;
  // Conducteur démo. Le passager démo est "Student 2" (storage.js).
  const DRIVER = "Student 1";
  const $ = (id) => document.getElementById(id);
  const form = $("proposal-form");
  let route = null; // dernier itinéraire calculé

  const value = (id) => $(id).value.trim();
  const placesKey = () => `${value("departure")}|${value("destination")}`.toLowerCase();
  const say = (message, type) => Utils.showFeedback($("form-feedback"), message, type);

  function resetRoute() {
    route = null;
    $("route-result").hidden = true;
  }

  function checkPlaces() {
    if (value("departure").length < 2 || value("destination").length < 2) {
      return "Saisissez la ville de départ et la ville de destination.";
    }
    if (value("departure").toLowerCase() === value("destination").toLowerCase()) {
      return "Le départ et la destination doivent être différents.";
    }
    return "";
  }

  function checkForm() {
    const seats = Number(value("seats"));
    const price = value("contribution");
    const placesError = checkPlaces();
    if (placesError) return placesError;
    if (!value("date") || !value("time")) return "Indiquez la date et l'heure du départ.";
    if (new Date(`${value("date")}T${value("time")}`) <= new Date()) return "Le départ doit être dans le futur.";
    if (!Number.isInteger(seats) || seats < 1 || seats > 8) return "Indiquez entre 1 et 8 places.";
    if (price === "" || !(Number(price) >= 0 && Number(price) <= 100)) return "La contribution doit être entre 0 et 100 DT.";
    return "";
  }

  let routeFailed = "";

  async function calculate() {
    const error = checkPlaces();
    if (error) return say(error, "error");
    const key = placesKey();
    $("route-btn").disabled = true;
    resetRoute();
    routeFailed = "";
    say("Calcul de l'itinéraire…", "warning");
    try {
      const from = await Api.findPlace(value("departure"));
      // Nominatim : une requête par seconde au maximum
      await new Promise((resolve) => setTimeout(resolve, 1100));
      const to = await Api.findPlace(value("destination"));
      const result = await Api.getRoute(from, to);
      if (key !== placesKey()) return say("Les villes ont changé. Recalculez l'itinéraire.", "warning");
      route = { key, from, to, ...result };
      $("route-result").textContent =
        `Distance : ${route.distance} km. Durée estimée : ${Utils.formatDuration(route.duration)}.`;
      $("route-result").hidden = false;
      Utils.hideFeedback($("form-feedback"));
    } catch (e) {
      routeFailed = key;
      say(`${e.message} Vous pouvez quand même publier le trajet, sans distance.`, "error");
    } finally {
      // Délai avant un nouvel appel à Nominatim
      setTimeout(() => { $("route-btn").disabled = false; }, 1100);
    }
  }

  async function publish(event) {
    event.preventDefault();
    const error = checkForm();
    if (error) return say(error, "error");
    // Calcul automatique si le bouton « Calculer » n'a pas été utilisé
    if ((!route || route.key !== placesKey()) && routeFailed !== placesKey()) {
      const button = event.submitter;
      if (button) button.disabled = true;
      await calculate();
      if (button) button.disabled = false;
    }
    const found = route && route.key === placesKey() ? route : null;
    if (!found && routeFailed !== placesKey()) return;

    const ride = {
      id: Storage.generateId("ride"),
      departure: value("departure"),
      destination: value("destination"),
      date: value("date"),
      time: value("time"),
      driver: DRIVER,
      seats: Number(value("seats")),
      contribution: Number(value("contribution")),
      createdAt: new Date().toISOString()
    };
    if (found) {
      ride.departureCoordinates = found.from;
      ride.destinationCoordinates = found.to;
      ride.distance = found.distance;
      ride.duration = found.duration;
    }
    const saved = Storage.saveRides([...Storage.getRides(), ride]);
    if (!saved.success) return say(saved.error, "error");

    form.reset();
    resetRoute();
    say("Trajet publié. Il apparaît dans « Rechercher un trajet ».", "success");
    render();
  }

  function render() {
    const mine = Storage.getRides().filter((ride) => ride.driver === DRIVER);
    $("my-rides-count").textContent = `${mine.length} trajet${mine.length > 1 ? "s" : ""}`;
    const e = Utils.escapeHtml;
    $("my-rides").innerHTML = mine.length
      ? mine.map((ride) => `
        <article class="reservation-card">
          <div class="reservation-info">
            <h3>${e(ride.departure)} &rarr; ${e(ride.destination)}</h3>
            <p class="reservation-details">
              <span>${e(Utils.formatDate(ride.date))} à ${e(ride.time)}</span>
              <span>${e(ride.seats)} place(s) restante(s)</span>
              <span>${e(Utils.formatContribution(ride.contribution))}</span>
              <span>${ride.distance ? `${e(ride.distance)} km, ${e(Utils.formatDuration(ride.duration))}` : "Distance non calculée"}</span>
            </p>
          </div>
          <button type="button" class="btn btn-danger-soft btn-sm" data-id="${e(ride.id)}">Supprimer le trajet</button>
        </article>`).join("")
      : `<div class="empty-state"><p>Aucun trajet proposé. Remplissez le formulaire pour publier le premier.</p></div>`;
  }

  function remove(event) {
    const button = event.target.closest("[data-id]");
    if (!button || !window.confirm("Supprimer ce trajet et les réservations liées ?")) return;
    const id = button.dataset.id;
    const saved = Storage.saveRides(Storage.getRides().filter((ride) => ride.id !== id));
    if (!saved.success) return say(saved.error, "error");
    Storage.removeBookingsByRideId(id);
    say("Trajet supprimé.", "success");
    render();
  }

  $("route-btn").addEventListener("click", calculate);
  $("departure").addEventListener("input", resetRoute);
  $("destination").addEventListener("input", resetRoute);
  form.addEventListener("submit", publish);
  $("my-rides").addEventListener("click", remove);
  window.addEventListener("storage", render);
  render();
})();
