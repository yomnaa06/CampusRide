/**
 * bookings.js
 * Gestion des réservations simulées et annulations pour CampusRide.
 *
 * Responsabilités :
 * - Créer une réservation (vérification disponibilité + anti-doublon + décrémentation des places)
 * - Annuler une réservation (confirmation + suppression + restauration d'une seule place)
 * - Afficher la section "Mes réservations"
 */

(function (global) {
  "use strict";

  const Storage = global.CampusRideStorage;
  const Utils = global.CampusRideUtils;

  /**
   * Indique si la date et l'heure (locales) d'un trajet sont dépassées.
   * @param {Object} ride
   * @returns {boolean}
   */
  function isPastRide(ride) {
    const departureAt = new Date(`${ride.date}T${ride.time || "23:59"}`);
    return !Number.isNaN(departureAt.getTime()) && departureAt.getTime() < Date.now();
  }

  /**
   * Réserve une place sur un trajet pour l'utilisateur démo courant.
   * @param {string} rideId
   * @returns {{ success: boolean, message: string, booking?: Object, ride?: Object }}
   */
  function reserveRide(rideId) {
    // 1. Toujours relire les données les plus récentes depuis LocalStorage
    const ride = Storage.getRideById(rideId);
    if (!ride) {
      return {
        success: false,
        message: "Impossible de réserver : ce trajet n'existe plus ou a été supprimé."
      };
    }

    if (ride.driver === Storage.DEMO_USER) {
      return {
        success: false,
        message: "Vous ne pouvez pas réserver votre propre trajet."
      };
    }

    if (isPastRide(ride)) {
      return {
        success: false,
        message: "Ce trajet est déjà passé."
      };
    }

    // 2. Vérifier qu'au moins une place est disponible
    const availableSeats = Number(ride.seats);
    if (!Number.isFinite(availableSeats) || availableSeats < 1) {
      return {
        success: false,
        message: "Aucune place disponible pour ce trajet."
      };
    }

    // 3. Empêcher l'utilisateur démo de réserver deux fois le même trajet
    if (Storage.hasUserBookedRide(rideId, Storage.DEMO_USER)) {
      return {
        success: false,
        message: "Vous avez déjà réservé ce trajet."
      };
    }

    // 4. Décrémenter les places disponibles dans "campusRides"
    const seatUpdate = Storage.updateRideSeats(rideId, -1);
    if (!seatUpdate.success) {
      return {
        success: false,
        message: seatUpdate.error || "Erreur lors de la mise à jour des places."
      };
    }

    // 5. Créer et sauvegarder la réservation dans "campusBookings"
    const newBooking = {
      id: Storage.generateId("booking"),
      rideId: ride.id,
      user: Storage.DEMO_USER,
      bookingDate: new Date().toISOString()
    };

    const latestBookings = Storage.getBookings();
    const nextBookings = [...latestBookings, newBooking];
    const bookingSave = Storage.saveBookings(nextBookings);

    // Si l'écriture de campusBookings échoue, on restaure la place pour garder la cohérence
    if (!bookingSave.success) {
      Storage.updateRideSeats(rideId, 1);
      return {
        success: false,
        message: bookingSave.error || "Erreur lors de l'enregistrement de la réservation."
      };
    }

    return {
      success: true,
      booking: newBooking,
      ride: seatUpdate.ride,
      message: `Réservation confirmée pour le trajet ${ride.departure} → ${ride.destination} !`
    };
  }

  /**
   * Annule une réservation existante après confirmation.
   * Garantit qu'on ne restaure jamais plus d'une place par réservation.
   * @param {string} bookingId
   * @param {{ skipConfirm?: boolean }} [options]
   * @returns {{ success: boolean, cancelled?: boolean, message: string }}
   */
  function cancelBooking(bookingId, options = {}) {
    // 1. Relire les réservations les plus récentes
    const bookings = Storage.getBookings();
    const targetBooking = bookings.find(
      (booking) => booking.id === bookingId && booking.user === Storage.DEMO_USER
    );

    if (!targetBooking) {
      return {
        success: false,
        message: "Cette réservation est introuvable ou a déjà été annulée."
      };
    }

    // 2. Demander confirmation (sauf si déjà confirmé via la modale personnalisée)
    if (!options.skipConfirm) {
      const linkedRide = Storage.getRideById(targetBooking.rideId);
      const label = linkedRide
        ? `${linkedRide.departure} → ${linkedRide.destination} (${Utils.formatDate(linkedRide.date)})`
        : "ce trajet";

      const confirmed = global.confirm(
        `Voulez-vous vraiment annuler votre réservation pour ${label} ?`
      );
      if (!confirmed) {
        return { success: false, cancelled: false, message: "" };
      }
    }

    // 3. Relire à nouveau juste avant suppression pour éviter toute double annulation
    const freshBookings = Storage.getBookings();
    const bookingExistsNow = freshBookings.some(
      (booking) => booking.id === bookingId && booking.user === Storage.DEMO_USER
    );

    if (!bookingExistsNow) {
      return {
        success: false,
        message: "Cette réservation a déjà été annulée."
      };
    }

    // 4. Retirer la réservation de "campusBookings"
    const remainingBookings = freshBookings.filter((booking) => booking.id !== bookingId);
    const saveResult = Storage.saveBookings(remainingBookings);
    if (!saveResult.success) {
      return {
        success: false,
        message: saveResult.error || "Erreur lors de l'annulation de la réservation."
      };
    }

    // 5. Restaurer une place sur le trajet correspondant s'il existe encore
    const currentRide = Storage.getRideById(targetBooking.rideId);
    if (!currentRide) {
      return {
        success: true,
        cancelled: true,
        message: "Réservation retirée (le trajet correspondant avait déjà été supprimé)."
      };
    }

    const seatRestore = Storage.updateRideSeats(targetBooking.rideId, 1);
    if (!seatRestore.success) {
      return {
        success: false,
        message: "Réservation annulée, mais impossible de restaurer la place."
      };
    }

    return {
      success: true,
      cancelled: true,
      message: `Réservation annulée pour ${currentRide.departure} → ${currentRide.destination}. Une place a été libérée.`
    };
  }

  /**
   * Construit un libellé de description pour la modale de confirmation d'annulation.
   * @param {string} bookingId
   * @returns {string}
   */
  function getCancellationPromptText(bookingId) {
    const bookings = Storage.getBookings();
    const booking = bookings.find(
      (item) => item.id === bookingId && item.user === Storage.DEMO_USER
    );
    if (!booking) {
      return "Voulez-vous vraiment annuler cette réservation ?";
    }
    const ride = Storage.getRideById(booking.rideId);
    if (!ride) {
      return "Ce trajet n'est plus disponible. Voulez-vous retirer cette réservation de votre liste ?";
    }
    return `Voulez-vous vraiment annuler votre place sur le trajet ${ride.departure} → ${ride.destination} du ${Utils.formatDate(ride.date)} à ${ride.time || "—"} ?`;
  }

  /**
   * Construit le HTML d'une carte de réservation.
   * Gère proprement le cas d'un trajet supprimé par le module Proposition.
   * @param {Object} booking
   * @param {Object|null} ride
   * @returns {string}
   */
  function buildReservationCardHtml(booking, ride) {
    const safeBookingId = Utils.escapeHtml(booking.id);
    const bookedAt = Utils.formatDate(booking.bookingDate);

    if (!ride) {
      return `
        <article class="reservation-card orphaned" data-booking-id="${safeBookingId}">
          <div class="reservation-info">
            <h3>Trajet indisponible</h3>
            <p class="reservation-details">
              <span>Réservé le : ${Utils.escapeHtml(bookedAt)}</span>
            </p>
            <p class="orphaned-notice">
              Ce trajet a été supprimé par le conducteur dans le module Proposition.
            </p>
          </div>
          <button
            type="button"
            class="btn btn-secondary btn-sm btn-cancel-booking"
            data-booking-id="${safeBookingId}"
          >
            Retirer
          </button>
        </article>
      `;
    }

    const departure = Utils.escapeHtml(ride.departure);
    const destination = Utils.escapeHtml(ride.destination);
    const date = Utils.escapeHtml(Utils.formatDate(ride.date));
    const time = Utils.escapeHtml(ride.time || "—");
    const driver = Utils.escapeHtml(ride.driver || "Conducteur");
    const contribution = Utils.escapeHtml(Utils.formatContribution(ride.contribution));

    return `
      <article class="reservation-card" data-booking-id="${safeBookingId}">
        <div class="reservation-info">
          <h3>${departure} &rarr; ${destination}</h3>
          <p class="reservation-details">
            <span><strong>Date :</strong> ${date} à ${time}</span>
            <span><strong>Conducteur :</strong> ${driver}</span>
            <span><strong>Contribution :</strong> ${contribution}</span>
            <span><strong>Réservé le :</strong> ${Utils.escapeHtml(bookedAt)}</span>
          </p>
        </div>
        <button
          type="button"
          class="btn btn-danger-soft btn-sm btn-cancel-booking"
          data-booking-id="${safeBookingId}"
        >
          Annuler la réservation
        </button>
      </article>
    `;
  }

  /**
   * Affiche la liste des réservations de l'utilisateur démo dans "Mes réservations".
   */
  function renderMyReservations() {
    const listContainer = document.getElementById("my-reservations-list");
    const countBadge = document.getElementById("reservations-count");
    if (!listContainer) {
      return;
    }

    const userBookings = Storage.getUserBookings(Storage.DEMO_USER);
    const rides = Storage.getRides();
    const ridesById = new Map(rides.map((ride) => [ride.id, ride]));

    if (countBadge) {
      const total = userBookings.length;
      countBadge.textContent = `${total} réservation${total > 1 ? "s" : ""}`;
    }

    if (userBookings.length === 0) {
      listContainer.innerHTML = `
        <div class="empty-state">
          <p><strong>Vous n'avez aucune réservation pour le moment.</strong></p>
          <p>Explorez les trajets disponibles ci-dessus et cliquez sur « Voir les détails » pour réserver une place.</p>
        </div>
      `;
      return;
    }

    // Trier les réservations de la plus récente à la plus ancienne
    const sortedBookings = [...userBookings].sort((a, b) =>
      String(b.bookingDate || "").localeCompare(String(a.bookingDate || ""))
    );

    listContainer.innerHTML = sortedBookings
      .map((booking) => buildReservationCardHtml(booking, ridesById.get(booking.rideId) || null))
      .join("");
  }

  global.CampusRideBookings = {
    isPastRide,
    reserveRide,
    cancelBooking,
    getCancellationPromptText,
    renderMyReservations
  };
})(window);
