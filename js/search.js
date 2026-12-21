/**
 * search.js
 * Logique principale du module "Recherche et réservation de trajets" :
 * - Recherche par départ, destination et date (+ autocomplétion et inversion)
 * - Filtrage dynamique (places minimum, contribution maximum, date) et tri
 * - Affichage des cartes pastel avec itinéraire visuel
 * - Modale de détails avec aperçu cartographique SVG sans bibliothèque externe
 * - Confirmation d'annulation via modale dédiée
 */

(function (global) {
  "use strict";

  const Storage = global.CampusRideStorage;
  const Utils = global.CampusRideUtils;
  const Bookings = global.CampusRideBookings;

  let activeModalRideId = null;
  let pendingCancelBookingId = null;

  /**
   * Normalise un texte pour une recherche insensible à la casse et aux accents.
   * @param {unknown} value
   * @returns {string}
   */
  function normalizeText(value) {
    return String(value ?? "")
      .trim()
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "");
  }

  /**
   * Récupère les références vers les éléments du DOM.
   */
  function getElements() {
    return {
      currentUserName: document.getElementById("current-user-name"),
      globalFeedback: document.getElementById("global-feedback"),
      searchForm: document.getElementById("search-form"),
      searchDeparture: document.getElementById("search-departure"),
      searchDestination: document.getElementById("search-destination"),
      searchDate: document.getElementById("search-date"),
      swapLocationsBtn: document.getElementById("swap-locations-btn"),
      locationsDatalist: document.getElementById("locations-datalist"),
      resetSearchBtn: document.getElementById("reset-search-btn"),
      filterMinSeats: document.getElementById("filter-min-seats"),
      filterMaxContribution: document.getElementById("filter-max-contribution"),
      filterDate: document.getElementById("filter-date"),
      sortRides: document.getElementById("sort-rides"),
      activeFiltersBadge: document.getElementById("active-filters-badge"),
      resetFiltersBtn: document.getElementById("reset-filters-btn"),
      resultsCount: document.getElementById("results-count"),
      searchResults: document.getElementById("search-results"),
      reservationsFeedback: document.getElementById("reservations-feedback"),
      reservationsList: document.getElementById("my-reservations-list"),
      modal: document.getElementById("ride-details-modal"),
      modalFeedback: document.getElementById("modal-feedback"),
      modalBody: document.getElementById("modal-ride-body"),
      closeModalBtn: document.getElementById("close-modal-btn"),
      modalCloseFooterBtn: document.getElementById("modal-close-footer-btn"),
      reserveRideBtn: document.getElementById("reserve-ride-btn"),
      cancelConfirmModal: document.getElementById("cancel-confirm-modal"),
      cancelModalMessage: document.getElementById("cancel-modal-message"),
      closeCancelModalBtn: document.getElementById("close-cancel-modal-btn"),
      keepBookingBtn: document.getElementById("keep-booking-btn"),
      confirmCancelBtn: document.getElementById("confirm-cancel-btn"),
      loadDemoRidesBtn: document.getElementById("load-demo-rides-btn"),
      clearDemoDataBtn: document.getElementById("clear-demo-data-btn")
    };
  }

  /**
   * Lit les critères actuels du formulaire de recherche et des filtres.
   * @param {ReturnType<typeof getElements>} els
   */
  function getCriteria(els) {
    const minSeatsRaw = els.filterMinSeats.value.trim();
    const maxContributionRaw = els.filterMaxContribution.value.trim();

    const parsedMinSeats = minSeatsRaw === "" ? null : Number(minSeatsRaw);
    const parsedMaxContribution = maxContributionRaw === "" ? null : Number(maxContributionRaw);

    return {
      departure: normalizeText(els.searchDeparture.value),
      destination: normalizeText(els.searchDestination.value),
      searchDate: els.searchDate.value.trim(),
      filterDate: els.filterDate.value.trim(),
      minSeats:
        parsedMinSeats !== null && Number.isFinite(parsedMinSeats) && parsedMinSeats > 0
          ? parsedMinSeats
          : null,
      maxContribution:
        parsedMaxContribution !== null &&
        Number.isFinite(parsedMaxContribution) &&
        parsedMaxContribution >= 0
          ? parsedMaxContribution
          : null,
      sortBy: els.sortRides ? els.sortRides.value : "date-asc"
    };
  }

  /**
   * Met à jour le badge indiquant le nombre de filtres actifs.
   * @param {ReturnType<typeof getElements>} els
   * @param {ReturnType<typeof getCriteria>} criteria
   */
  function updateActiveFiltersBadge(els, criteria) {
    if (!els.activeFiltersBadge) {
      return;
    }
    let count = 0;
    if (criteria.minSeats !== null) count += 1;
    if (criteria.maxContribution !== null) count += 1;
    if (criteria.filterDate) count += 1;

    if (count === 0) {
      els.activeFiltersBadge.hidden = true;
    } else {
      els.activeFiltersBadge.textContent = `${count} filtre${count > 1 ? "s" : ""} actif${
        count > 1 ? "s" : ""
      }`;
      els.activeFiltersBadge.hidden = false;
    }
  }

  /**
   * Filtre et trie les trajets disponibles selon les critères combinés.
   * N'affiche que les trajets ayant au moins 1 place disponible.
   * @param {Array<Object>} rides
   * @param {ReturnType<typeof getCriteria>} criteria
   * @returns {Array<Object>}
   */
  function filterRides(rides, criteria) {
    const filtered = rides.filter((ride) => {
      const seats = Number(ride.seats);
      const contribution = Number(ride.contribution);

      // Règle métier : afficher uniquement les trajets avec au moins 1 place
      if (!Number.isFinite(seats) || seats < 1) {
        return false;
      }

      if (
        criteria.departure &&
        !normalizeText(ride.departure).includes(criteria.departure)
      ) {
        return false;
      }

      if (
        criteria.destination &&
        !normalizeText(ride.destination).includes(criteria.destination)
      ) {
        return false;
      }

      if (criteria.searchDate && ride.date !== criteria.searchDate) {
        return false;
      }

      if (criteria.filterDate && ride.date !== criteria.filterDate) {
        return false;
      }

      if (criteria.minSeats !== null && seats < criteria.minSeats) {
        return false;
      }

      if (
        criteria.maxContribution !== null &&
        (!Number.isFinite(contribution) || contribution > criteria.maxContribution)
      ) {
        return false;
      }

      return true;
    });

    const sortBy = criteria.sortBy || "date-asc";
    return filtered.sort((a, b) => {
      if (sortBy === "price-asc") {
        return Number(a.contribution || 0) - Number(b.contribution || 0);
      }
      if (sortBy === "seats-desc") {
        return Number(b.seats || 0) - Number(a.seats || 0);
      }
      const keyA = `${a.date || ""} ${a.time || ""}`;
      const keyB = `${b.date || ""} ${b.time || ""}`;
      return keyA.localeCompare(keyB);
    });
  }

  /**
   * Met à jour les suggestions <datalist> à partir des lieux disponibles dans campusRides.
   * @param {ReturnType<typeof getElements>} els
   * @param {Array<Object>} rides
   */
  function updateLocationSuggestions(els, rides) {
    if (!els.locationsDatalist) {
      return;
    }
    const uniqueLocations = new Set();
    rides.forEach((ride) => {
      if (ride.departure) uniqueLocations.add(String(ride.departure).trim());
      if (ride.destination) uniqueLocations.add(String(ride.destination).trim());
    });

    els.locationsDatalist.innerHTML = Array.from(uniqueLocations)
      .sort((a, b) => a.localeCompare(b, "fr"))
      .map((loc) => `<option value="${Utils.escapeHtml(loc)}"></option>`)
      .join("");
  }

  /**
   * Construit le HTML d'une carte de trajet disponible avec timeline verticale pastel.
   * @param {Object} ride
   * @param {boolean} isBookedByCurrentUser
   * @returns {string}
   */
  function buildRideCardHtml(ride, isBookedByCurrentUser) {
    const safeId = Utils.escapeHtml(ride.id);
    const departure = Utils.escapeHtml(ride.departure || "Départ non précisé");
    const destination = Utils.escapeHtml(ride.destination || "Destination non précisée");
    const dateText = Utils.escapeHtml(Utils.formatDate(ride.date));
    const timeText = Utils.escapeHtml(ride.time || "—");
    const driver = Utils.escapeHtml(ride.driver || "Conducteur");
    const initials = Utils.escapeHtml(Utils.getInitials(ride.driver));
    const seats = Number(ride.seats);
    const contribution = Utils.escapeHtml(Utils.formatContribution(ride.contribution));
    const distance = Number.isFinite(Number(ride.distance))
      ? `${Math.round(Number(ride.distance))} km`
      : "Distance n.c.";
    const duration = Utils.escapeHtml(Utils.formatDuration(ride.duration));

    const seatChipClass = seats === 1 ? "chip-peach" : "chip-mint";
    const seatLabel = `${seats} place${seats > 1 ? "s" : ""} disponible${seats > 1 ? "s" : ""}`;
    const bookedTag = isBookedByCurrentUser
      ? `<span class="pastel-chip chip-lavender">Déjà réservé</span>`
      : "";

    return `
      <article class="ride-card" data-ride-id="${safeId}">
        <div class="ride-card-top">
          <span class="ride-datetime">${dateText} &bull; ${timeText}</span>
          <span class="ride-price">${contribution}</span>
        </div>

        <div class="route-visual">
          <div class="route-point">
            <span class="pin-dot pin-start" aria-hidden="true"></span>
            <span class="route-point-text">${departure}</span>
          </div>
          <div class="route-connector" aria-hidden="true"></div>
          <div class="route-point">
            <span class="pin-dot pin-end" aria-hidden="true"></span>
            <span class="route-point-text">${destination}</span>
          </div>
        </div>

        <div class="ride-chips">
          <span class="pastel-chip ${seatChipClass}">${Utils.escapeHtml(seatLabel)}</span>
          <span class="pastel-chip chip-sky">${Utils.escapeHtml(distance)}</span>
          <span class="pastel-chip chip-butter">${duration}</span>
          ${bookedTag}
        </div>

        <div class="ride-card-footer">
          <div class="driver-mini">
            <span class="avatar-circle" aria-hidden="true">${initials}</span>
            <div class="driver-meta">
              <span class="driver-name">${driver}</span>
              <span class="driver-role">Conducteur étudiant</span>
            </div>
          </div>

          <button
            type="button"
            class="btn btn-primary btn-sm btn-view-details"
            data-ride-id="${safeId}"
          >
            Voir les détails
          </button>
        </div>
      </article>
    `;
  }

  /**
   * Relit LocalStorage, applique recherche + filtres et affiche les résultats.
   * @param {ReturnType<typeof getElements>} els
   */
  function renderSearchResults(els) {
    const allRides = Storage.getRides();
    updateLocationSuggestions(els, allRides);

    const criteria = getCriteria(els);
    updateActiveFiltersBadge(els, criteria);

    const matchingRides = filterRides(allRides, criteria);
    const userBookings = Storage.getUserBookings(Storage.DEMO_USER);
    const bookedRideIds = new Set(userBookings.map((booking) => booking.rideId));

    els.resultsCount.textContent = `${matchingRides.length} trajet${
      matchingRides.length > 1 ? "s" : ""
    }`;

    if (allRides.length === 0) {
      els.searchResults.innerHTML = `
        <div class="empty-state">
          <p><strong>Aucun trajet n'est encore enregistré dans <code>campusRides</code>.</strong></p>
          <p>Les trajets publiés depuis le module « Proposition de trajets » apparaissent ici automatiquement.</p>
          <div class="empty-state-actions">
            <button type="button" class="btn btn-primary btn-sm btn-load-demo-inline">
              Charger des trajets d'exemple
            </button>
          </div>
        </div>
      `;
      return;
    }

    if (matchingRides.length === 0) {
      els.searchResults.innerHTML = `
        <div class="empty-state">
          <p><strong>Aucun trajet disponible ne correspond à vos critères.</strong></p>
          <p>Essayez d'élargir les filtres ou de vérifier l'orthographe des villes.</p>
        </div>
      `;
      return;
    }

    els.searchResults.innerHTML = matchingRides
      .map((ride) => buildRideCardHtml(ride, bookedRideIds.has(ride.id)))
      .join("");
  }

  /**
   * Formate des coordonnées géographiques pour l'affichage textuel.
   * @param {{ latitude?: number, longitude?: number }|undefined} coords
   * @returns {string}
   */
  function formatCoordinates(coords) {
    if (
      !coords ||
      !Number.isFinite(Number(coords.latitude)) ||
      !Number.isFinite(Number(coords.longitude))
    ) {
      return "Non renseignées";
    }
    return `${Number(coords.latitude).toFixed(4)}, ${Number(coords.longitude).toFixed(4)}`;
  }

  /**
   * Génère une carte vectorielle SVG pastel illustrant la position relative
   * du départ et de la destination à partir des coordonnées GPS réelles.
   * @param {Object} ride
   * @returns {string}
   */
  function buildRouteMapSvg(ride) {
    const dep = ride.departureCoordinates;
    const dst = ride.destinationCoordinates;

    const hasCoords =
      dep &&
      dst &&
      Number.isFinite(Number(dep.latitude)) &&
      Number.isFinite(Number(dep.longitude)) &&
      Number.isFinite(Number(dst.latitude)) &&
      Number.isFinite(Number(dst.longitude));

    let x1 = 105;
    let y1 = 112;
    let x2 = 375;
    let y2 = 48;

    if (hasCoords) {
      const lat1 = Number(dep.latitude);
      const lon1 = Number(dep.longitude);
      const lat2 = Number(dst.latitude);
      const lon2 = Number(dst.longitude);

      const dLon = lon2 - lon1;
      const dLat = lat2 - lat1;
      const span = Math.max(Math.abs(dLon), Math.abs(dLat), 0.05);

      // Projection relative centrée dans un canvas 480x165 avec marges
      const centerX = 240;
      const centerY = 82;
      const scale = 175 / span;

      x1 = Math.max(65, Math.min(415, centerX - (dLon * scale) / 2));
      y1 = Math.max(36, Math.min(126, centerY + (dLat * scale) / 2));
      x2 = Math.max(65, Math.min(415, centerX + (dLon * scale) / 2));
      y2 = Math.max(36, Math.min(126, centerY - (dLat * scale) / 2));
    }

    const ctrlX = (x1 + x2) / 2;
    const ctrlY = Math.max(20, Math.min(y1, y2) - 26);

    const depLabel = Utils.escapeHtml(String(ride.departure || "Départ").slice(0, 18));
    const dstLabel = Utils.escapeHtml(String(ride.destination || "Destination").slice(0, 18));

    return `
      <svg class="route-map-svg" viewBox="0 0 480 165" role="img" aria-label="Aperçu visuel de l'itinéraire entre ${depLabel} et ${dstLabel}">
        <!-- Fond carte pastel doux (inspiré d'une carte urbaine) -->
        <rect width="480" height="165" fill="#eef4ef"/>
        <path d="M0 120 Q130 95 245 125 T480 105 L480 165 L0 165 Z" fill="#dcebf7" opacity="0.75"/>
        <rect x="34" y="20" width="90" height="52" rx="12" fill="#e1eee4"/>
        <rect x="320" y="18" width="115" height="44" rx="10" fill="#ebe7f5" opacity="0.7"/>
        <rect x="175" y="72" width="108" height="40" rx="10" fill="#e2efe5"/>

        <!-- Routes pastel d'arrière-plan -->
        <path d="M0 52 L480 88" stroke="#ffffff" stroke-width="6" opacity="0.85"/>
        <path d="M140 0 L190 165" stroke="#ffffff" stroke-width="5" opacity="0.85"/>
        <path d="M335 0 L285 165" stroke="#ffffff" stroke-width="5" opacity="0.85"/>

        <!-- Tracé d'itinéraire -->
        <path
          d="M ${x1} ${y1} Q ${ctrlX} ${ctrlY} ${x2} ${y2}"
          fill="none"
          stroke="#5b9a82"
          stroke-width="4"
          stroke-linecap="round"
          stroke-dasharray="7 6"
        />

        <!-- Point Départ -->
        <circle cx="${x1}" cy="${y1}" r="11" fill="#e8f4ef" stroke="#5b9a82" stroke-width="2"/>
        <circle cx="${x1}" cy="${y1}" r="5" fill="#1f2a26"/>
        <rect x="${Math.max(8, x1 - 36)}" y="${Math.max(6, y1 - 29)}" width="78" height="17" rx="8" fill="#ffffff" stroke="#dbe5df"/>
        <text x="${Math.max(47, x1 + 3)}" y="${Math.max(18, y1 - 17)}" text-anchor="middle" font-size="10" font-weight="600" fill="#1f2a26">${depLabel}</text>

        <!-- Point Destination -->
        <circle cx="${x2}" cy="${y2}" r="11" fill="#efebf9" stroke="#655294" stroke-width="2"/>
        <circle cx="${x2}" cy="${y2}" r="5" fill="#5b9a82"/>
        <rect x="${Math.min(394, Math.max(8, x2 - 39))}" y="${Math.min(142, y2 + 13)}" width="78" height="17" rx="8" fill="#ffffff" stroke="#dbe5df"/>
        <text x="${Math.min(433, Math.max(47, x2))}" y="${Math.min(154, y2 + 25)}" text-anchor="middle" font-size="10" font-weight="600" fill="#1f2a26">${dstLabel}</text>
      </svg>
    `;
  }

  /**
   * Met à jour le contenu et l'état du bouton de la modale pour un trajet donné.
   * @param {ReturnType<typeof getElements>} els
   * @param {Object} ride
   */
  function populateModal(els, ride) {
    const seats = Number(ride.seats);
    const alreadyBooked = Storage.hasUserBookedRide(ride.id, Storage.DEMO_USER);
    const distance = Number.isFinite(Number(ride.distance))
      ? `${Math.round(Number(ride.distance))} km`
      : "Non calculée";
    const duration = Utils.formatDuration(ride.duration);
    const driverInitials = Utils.escapeHtml(Utils.getInitials(ride.driver));

    els.modalBody.innerHTML = `
      <div class="modal-summary-card">
        <div class="ride-card-top" style="margin-bottom: 0.7rem;">
          <span class="ride-datetime">${Utils.escapeHtml(Utils.formatDate(ride.date))} &bull; ${Utils.escapeHtml(ride.time || "—")}</span>
          <span class="ride-price">${Utils.escapeHtml(Utils.formatContribution(ride.contribution))}</span>
        </div>

        <div class="route-visual" style="background: #ffffff;">
          <div class="route-point">
            <span class="pin-dot pin-start" aria-hidden="true"></span>
            <span class="route-point-text">${Utils.escapeHtml(ride.departure || "—")}</span>
          </div>
          <div class="route-connector" aria-hidden="true"></div>
          <div class="route-point">
            <span class="pin-dot pin-end" aria-hidden="true"></span>
            <span class="route-point-text">${Utils.escapeHtml(ride.destination || "—")}</span>
          </div>
        </div>
      </div>

      <div class="modal-map-wrapper">
        <p class="modal-section-label">Aperçu de l'itinéraire</p>
        <div class="route-map-box">
          ${buildRouteMapSvg(ride)}
          <div class="route-map-overlay">
            <span class="map-pill">${Utils.escapeHtml(distance)}</span>
            <span class="map-pill">Durée estimée : ${Utils.escapeHtml(duration)}</span>
          </div>
        </div>
      </div>

      <p class="modal-section-label">Informations conducteur &amp; trajet</p>
      <dl class="modal-details-list">
        <div class="modal-detail-item full-width">
          <dt>Conducteur</dt>
          <dd class="driver-mini" style="margin-top: 0.2rem;">
            <span class="avatar-circle avatar-sm" aria-hidden="true">${driverInitials}</span>
            <span>${Utils.escapeHtml(ride.driver || "—")}</span>
          </dd>
        </div>
        <div class="modal-detail-item">
          <dt>Places disponibles</dt>
          <dd>${Number.isFinite(seats) ? seats : "—"}</dd>
        </div>
        <div class="modal-detail-item">
          <dt>Publié le</dt>
          <dd>${Utils.escapeHtml(Utils.formatDate(ride.createdAt))}</dd>
        </div>
        <div class="modal-detail-item">
          <dt>Coordonnées départ</dt>
          <dd>${Utils.escapeHtml(formatCoordinates(ride.departureCoordinates))}</dd>
        </div>
        <div class="modal-detail-item">
          <dt>Coordonnées destination</dt>
          <dd>${Utils.escapeHtml(formatCoordinates(ride.destinationCoordinates))}</dd>
        </div>
        <div class="modal-detail-item full-width">
          <dt>Identifiant partagé du trajet</dt>
          <dd><code>${Utils.escapeHtml(ride.id)}</code></dd>
        </div>
      </dl>
    `;

    if (alreadyBooked) {
      els.reserveRideBtn.disabled = true;
      els.reserveRideBtn.textContent = "Déjà réservé";
    } else if (!Number.isFinite(seats) || seats < 1) {
      els.reserveRideBtn.disabled = true;
      els.reserveRideBtn.textContent = "Complet";
    } else {
      els.reserveRideBtn.disabled = false;
      els.reserveRideBtn.textContent = "Réserver une place";
    }
  }

  /**
   * Ouvre la modale de détails pour le trajet demandé.
   * Vérifie que le trajet existe toujours dans LocalStorage.
   * @param {ReturnType<typeof getElements>} els
   * @param {string} rideId
   */
  function openRideDetailsModal(els, rideId) {
    Utils.hideFeedback(els.modalFeedback);
    const ride = Storage.getRideById(rideId);

    if (!ride) {
      Utils.showFeedback(
        els.globalFeedback,
        "Ce trajet n'existe plus ou vient d'être supprimé.",
        "error"
      );
      renderSearchResults(els);
      return;
    }

    activeModalRideId = ride.id;
    populateModal(els, ride);
    els.modal.hidden = false;
    els.closeModalBtn.focus();
  }

  /**
   * Ferme la modale de détails.
   * @param {ReturnType<typeof getElements>} els
   */
  function closeRideDetailsModal(els) {
    activeModalRideId = null;
    els.modal.hidden = true;
    Utils.hideFeedback(els.modalFeedback);
  }

  /**
   * Ouvre la modale personnalisée de confirmation d'annulation.
   * @param {ReturnType<typeof getElements>} els
   * @param {string} bookingId
   */
  function openCancelConfirmModal(els, bookingId) {
    pendingCancelBookingId = bookingId;
    els.cancelModalMessage.textContent = Bookings.getCancellationPromptText(bookingId);
    els.cancelConfirmModal.hidden = false;
    els.keepBookingBtn.focus();
  }

  /**
   * Ferme la modale de confirmation d'annulation.
   * @param {ReturnType<typeof getElements>} els
   */
  function closeCancelConfirmModal(els) {
    pendingCancelBookingId = null;
    els.cancelConfirmModal.hidden = true;
  }

  /**
   * Rafraîchit toutes les vues dépendantes de LocalStorage.
   * @param {ReturnType<typeof getElements>} els
   */
  function refreshAllViews(els) {
    renderSearchResults(els);
    Bookings.renderMyReservations();

    if (activeModalRideId && !els.modal.hidden) {
      const updatedRide = Storage.getRideById(activeModalRideId);
      if (updatedRide) {
        populateModal(els, updatedRide);
      } else {
        closeRideDetailsModal(els);
        Utils.showFeedback(
          els.globalFeedback,
          "Le trajet consulté a été supprimé.",
          "warning"
        );
      }
    }
  }

  /**
   * Charge des trajets de démonstration réalistes dans campusRides.
   * @param {ReturnType<typeof getElements>} els
   */
  function loadDemoRides(els) {
    const existingRides = Storage.getRides();
    const demoRides = [
      {
        id: "ride_demo_tunis_sousse",
        departure: "Tunis (Campus El Manar)",
        destination: "Sousse (Pôle Universitaire)",
        departureCoordinates: { latitude: 36.8358, longitude: 10.1466 },
        destinationCoordinates: { latitude: 35.8256, longitude: 10.6369 },
        date: "2026-12-25",
        time: "08:00",
        driver: "Student 1",
        seats: 3,
        contribution: 10,
        distance: 145,
        duration: 110,
        createdAt: new Date().toISOString()
      },
      {
        id: "ride_demo_ariana_bizerte",
        departure: "Ariana (Technopole El Ghazala)",
        destination: "Bizerte (ISET)",
        departureCoordinates: { latitude: 36.8951, longitude: 10.1887 },
        destinationCoordinates: { latitude: 37.2746, longitude: 9.8739 },
        date: "2026-12-26",
        time: "09:30",
        driver: "Yasmine Ben Ali",
        seats: 2,
        contribution: 7,
        distance: 65,
        duration: 55,
        createdAt: new Date().toISOString()
      },
      {
        id: "ride_demo_sfax_monastir",
        departure: "Sfax (Centre)",
        destination: "Monastir (Faculté des Sciences)",
        departureCoordinates: { latitude: 34.7406, longitude: 10.7603 },
        destinationCoordinates: { latitude: 35.7643, longitude: 10.8113 },
        date: "2026-12-27",
        time: "14:00",
        driver: "Mehdi Trabelsi",
        seats: 1,
        contribution: 12,
        distance: 132,
        duration: 105,
        createdAt: new Date().toISOString()
      },
      {
        id: "ride_demo_tunis_nabeul",
        departure: "Tunis (INSAT)",
        destination: "Nabeul (Campus Universitaire)",
        departureCoordinates: { latitude: 36.8431, longitude: 10.1965 },
        destinationCoordinates: { latitude: 36.4561, longitude: 10.7376 },
        date: "2026-12-25",
        time: "17:15",
        driver: "Sami Gharbi",
        seats: 4,
        contribution: 6,
        distance: 75,
        duration: 65,
        createdAt: new Date().toISOString()
      }
    ];

    const existingIds = new Set(existingRides.map((ride) => ride.id));
    const ridesToAdd = demoRides.filter((ride) => !existingIds.has(ride.id));

    if (ridesToAdd.length === 0) {
      Utils.showFeedback(
        els.globalFeedback,
        "Les trajets d'exemple sont déjà présents dans LocalStorage.",
        "warning"
      );
      return;
    }

    const saveResult = Storage.saveRides([...existingRides, ...ridesToAdd]);
    if (saveResult.success) {
      Utils.showFeedback(
        els.globalFeedback,
        `${ridesToAdd.length} trajet(s) d'exemple chargés dans "campusRides".`,
        "success"
      );
      refreshAllViews(els);
    } else {
      Utils.showFeedback(els.globalFeedback, saveResult.error, "error");
    }
  }

  /**
   * Initialise les écouteurs d'événements et l'affichage initial.
   */
  function init() {
    const els = getElements();

    if (els.currentUserName) {
      els.currentUserName.textContent = Storage.DEMO_USER;
    }

    // Soumission du formulaire de recherche
    els.searchForm.addEventListener("submit", (event) => {
      event.preventDefault();
      Utils.hideFeedback(els.globalFeedback);
      renderSearchResults(els);
    });

    // Inversion départ / destination
    if (els.swapLocationsBtn) {
      els.swapLocationsBtn.addEventListener("click", () => {
        const temp = els.searchDeparture.value;
        els.searchDeparture.value = els.searchDestination.value;
        els.searchDestination.value = temp;
        renderSearchResults(els);
      });
    }

    // Réinitialisation du formulaire de recherche
    els.resetSearchBtn.addEventListener("click", () => {
      els.searchForm.reset();
      Utils.hideFeedback(els.globalFeedback);
      renderSearchResults(els);
    });

    // Mise à jour dynamique dès qu'un filtre ou le tri change
    [els.filterMinSeats, els.filterMaxContribution, els.filterDate, els.sortRides].forEach(
      (control) => {
        if (!control) return;
        control.addEventListener("input", () => renderSearchResults(els));
        control.addEventListener("change", () => renderSearchResults(els));
      }
    );

    // Réinitialisation des filtres uniquement
    els.resetFiltersBtn.addEventListener("click", () => {
      els.filterMinSeats.value = "";
      els.filterMaxContribution.value = "";
      els.filterDate.value = "";
      if (els.sortRides) {
        els.sortRides.value = "date-asc";
      }
      renderSearchResults(els);
    });

    // Délégation d'événement sur les résultats ("Voir les détails" & bouton démo inline)
    els.searchResults.addEventListener("click", (event) => {
      const demoBtn = event.target.closest(".btn-load-demo-inline");
      if (demoBtn) {
        loadDemoRides(els);
        return;
      }
      const detailsBtn = event.target.closest(".btn-view-details");
      if (!detailsBtn) {
        return;
      }
      const rideId = detailsBtn.dataset.rideId;
      if (rideId) {
        openRideDetailsModal(els, rideId);
      }
    });

    // Fermeture de la modale de détails
    els.closeModalBtn.addEventListener("click", () => closeRideDetailsModal(els));
    els.modalCloseFooterBtn.addEventListener("click", () => closeRideDetailsModal(els));
    els.modal.addEventListener("click", (event) => {
      if (event.target === els.modal) {
        closeRideDetailsModal(els);
      }
    });

    // Modale de confirmation d'annulation
    els.closeCancelModalBtn.addEventListener("click", () => closeCancelConfirmModal(els));
    els.keepBookingBtn.addEventListener("click", () => closeCancelConfirmModal(els));
    els.cancelConfirmModal.addEventListener("click", (event) => {
      if (event.target === els.cancelConfirmModal) {
        closeCancelConfirmModal(els);
      }
    });
    els.confirmCancelBtn.addEventListener("click", () => {
      if (!pendingCancelBookingId) {
        closeCancelConfirmModal(els);
        return;
      }
      const targetId = pendingCancelBookingId;
      closeCancelConfirmModal(els);

      const result = Bookings.cancelBooking(targetId, { skipConfirm: true });
      if (result.cancelled) {
        Utils.showFeedback(els.reservationsFeedback, result.message, "success");
        Utils.hideFeedback(els.globalFeedback);
        refreshAllViews(els);
      } else if (result.message) {
        Utils.showFeedback(els.reservationsFeedback, result.message, "error");
        refreshAllViews(els);
      }
    });

    // Touche Échap pour fermer la modale active
    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") {
        return;
      }
      if (!els.cancelConfirmModal.hidden) {
        closeCancelConfirmModal(els);
      } else if (!els.modal.hidden) {
        closeRideDetailsModal(els);
      }
    });

    // Réservation depuis la modale
    els.reserveRideBtn.addEventListener("click", () => {
      if (!activeModalRideId) {
        return;
      }
      const result = Bookings.reserveRide(activeModalRideId);

      if (result.success) {
        Utils.showFeedback(els.modalFeedback, result.message, "success");
        Utils.showFeedback(els.globalFeedback, result.message, "success");
        Utils.hideFeedback(els.reservationsFeedback);
        refreshAllViews(els);
      } else {
        Utils.showFeedback(els.modalFeedback, result.message, "error");
        refreshAllViews(els);
      }
    });

    // Délégation d'événement sur "Mes réservations" ("Annuler" / "Retirer")
    els.reservationsList.addEventListener("click", (event) => {
      const cancelBtn = event.target.closest(".btn-cancel-booking");
      if (!cancelBtn) {
        return;
      }
      const bookingId = cancelBtn.dataset.bookingId;
      if (bookingId) {
        openCancelConfirmModal(els, bookingId);
      }
    });

    // Outils optionnels de test dans le footer
    if (els.loadDemoRidesBtn) {
      els.loadDemoRidesBtn.addEventListener("click", () => loadDemoRides(els));
    }
    if (els.clearDemoDataBtn) {
      els.clearDemoDataBtn.addEventListener("click", () => {
        Storage.saveRides([]);
        Storage.saveBookings([]);
        Utils.showFeedback(
          els.globalFeedback,
          "LocalStorage réinitialisé (campusRides et campusBookings vidés).",
          "warning"
        );
        Utils.hideFeedback(els.reservationsFeedback);
        refreshAllViews(els);
      });
    }

    // Synchronisation automatique si le module Proposition modifie LocalStorage dans un autre onglet
    global.addEventListener("storage", (event) => {
      if (event.key === Storage.RIDES_KEY || event.key === Storage.BOOKINGS_KEY) {
        refreshAllViews(els);
      }
    });

    // Affichage initial
    refreshAllViews(els);
  }

  global.CampusRideSearch = {
    normalizeText,
    filterRides
  };

  document.addEventListener("DOMContentLoaded", init);
})(window);
