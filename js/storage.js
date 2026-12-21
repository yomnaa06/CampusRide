/**
 * storage.js
 * Couche partagée d'accès au LocalStorage pour CampusRide.
 *
 * Clés utilisées :
 * - "campusRides"    : partagée avec le module "Proposition de trajets"
 * - "campusBookings" : réservations du module "Recherche et réservation"
 */

(function (global) {
  "use strict";

  const RIDES_KEY = "campusRides";
  const BOOKINGS_KEY = "campusBookings";
  const DEMO_USER = "Student 2";

  /**
   * Lit un tableau JSON depuis LocalStorage en toute sécurité.
   * Retourne [] si la clé est absente, corrompue ou ne contient pas un tableau.
   * @param {string} key
   * @returns {Array}
   */
  function readArrayFromStorage(key) {
    try {
      const raw = global.localStorage.getItem(key);
      if (!raw) {
        return [];
      }
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch (error) {
      console.error(`Erreur lors de la lecture de LocalStorage (${key}) :`, error);
      return [];
    }
  }

  /**
   * Enregistre un tableau JSON dans LocalStorage.
   * @param {string} key
   * @param {Array} items
   * @returns {{ success: boolean, error?: string }}
   */
  function writeArrayToStorage(key, items) {
    if (!Array.isArray(items)) {
      return { success: false, error: "Les données à enregistrer doivent être un tableau." };
    }
    try {
      global.localStorage.setItem(key, JSON.stringify(items));
      return { success: true };
    } catch (error) {
      console.error(`Erreur lors de l'écriture dans LocalStorage (${key}) :`, error);
      return {
        success: false,
        error: "Impossible de sauvegarder les données dans LocalStorage."
      };
    }
  }

  /**
   * Vérifie qu'un objet trajet possède au minimum un identifiant valide.
   * @param {unknown} ride
   * @returns {boolean}
   */
  function isValidRideRecord(ride) {
    return Boolean(
      ride &&
      typeof ride === "object" &&
      typeof ride.id === "string" &&
      ride.id.trim() !== ""
    );
  }

  /**
   * Vérifie qu'un objet réservation possède les champs essentiels.
   * @param {unknown} booking
   * @returns {boolean}
   */
  function isValidBookingRecord(booking) {
    return Boolean(
      booking &&
      typeof booking === "object" &&
      typeof booking.id === "string" &&
      booking.id.trim() !== "" &&
      typeof booking.rideId === "string" &&
      booking.rideId.trim() !== "" &&
      typeof booking.user === "string" &&
      booking.user.trim() !== ""
    );
  }

  /**
   * Récupère la liste la plus récente des trajets depuis "campusRides".
   * @returns {Array<Object>}
   */
  function getRides() {
    return readArrayFromStorage(RIDES_KEY).filter(isValidRideRecord);
  }

  /**
   * Sauvegarde la liste des trajets dans "campusRides".
   * @param {Array<Object>} rides
   * @returns {{ success: boolean, error?: string }}
   */
  function saveRides(rides) {
    return writeArrayToStorage(RIDES_KEY, rides);
  }

  /**
   * Recherche un trajet par son identifiant unique en relisant LocalStorage.
   * @param {string} rideId
   * @returns {Object|null}
   */
  function getRideById(rideId) {
    if (!rideId) {
      return null;
    }
    const rides = getRides();
    return rides.find((ride) => ride.id === rideId) || null;
  }

  /**
   * Met à jour le nombre de places d'un trajet de manière sûre.
   * Relit toujours la dernière version de "campusRides" avant de modifier.
   * @param {string} rideId
   * @param {number} delta (-1 pour réserver, +1 pour annuler)
   * @returns {{ success: boolean, ride?: Object, error?: string }}
   */
  function updateRideSeats(rideId, delta) {
    const rides = getRides();
    const index = rides.findIndex((ride) => ride.id === rideId);

    if (index === -1) {
      return { success: false, error: "Ce trajet n'existe plus ou a été supprimé." };
    }

    const currentSeats = Number(rides[index].seats);
    if (!Number.isFinite(currentSeats)) {
      return { success: false, error: "Nombre de places invalide pour ce trajet." };
    }

    const updatedSeats = currentSeats + delta;
    if (updatedSeats < 0) {
      return { success: false, error: "Aucune place disponible pour ce trajet." };
    }

    const updatedRide = {
      ...rides[index],
      seats: updatedSeats
    };

    const nextRides = [...rides];
    nextRides[index] = updatedRide;

    const saveResult = saveRides(nextRides);
    if (!saveResult.success) {
      return { success: false, error: saveResult.error };
    }

    return { success: true, ride: updatedRide };
  }

  /**
   * Récupère la liste la plus récente des réservations depuis "campusBookings".
   * @returns {Array<Object>}
   */
  function getBookings() {
    return readArrayFromStorage(BOOKINGS_KEY).filter(isValidBookingRecord);
  }

  /**
   * Sauvegarde la liste des réservations dans "campusBookings".
   * @param {Array<Object>} bookings
   * @returns {{ success: boolean, error?: string }}
   */
  function saveBookings(bookings) {
    return writeArrayToStorage(BOOKINGS_KEY, bookings);
  }

  /**
   * Retourne les réservations d'un utilisateur donné (par défaut DEMO_USER).
   * @param {string} [user]
   * @returns {Array<Object>}
   */
  function getUserBookings(user = DEMO_USER) {
    return getBookings().filter((booking) => booking.user === user);
  }

  /**
   * Vérifie si un utilisateur a déjà réservé un trajet spécifique.
   * @param {string} rideId
   * @param {string} [user]
   * @returns {boolean}
   */
  function hasUserBookedRide(rideId, user = DEMO_USER) {
    return getBookings().some(
      (booking) => booking.rideId === rideId && booking.user === user
    );
  }

  /**
   * Supprime toutes les réservations liées à un trajet supprimé.
   * Utile lors de l'intégration avec le module "Proposition de trajets".
   * @param {string} rideId
   * @returns {{ success: boolean, removedCount: number }}
   */
  function removeBookingsByRideId(rideId) {
    const bookings = getBookings();
    const filtered = bookings.filter((booking) => booking.rideId !== rideId);
    const removedCount = bookings.length - filtered.length;
    if (removedCount === 0) {
      return { success: true, removedCount: 0 };
    }
    const saveResult = saveBookings(filtered);
    return {
      success: saveResult.success,
      removedCount: saveResult.success ? removedCount : 0
    };
  }

  /**
   * Génère un identifiant unique lisible avec un préfixe.
   * @param {string} [prefix]
   * @returns {string}
   */
  function generateId(prefix = "id") {
    const randomPart = Math.random().toString(36).slice(2, 8);
    return `${prefix}_${Date.now()}_${randomPart}`;
  }

  /* ---------- Fonctions utilitaires partagées d'affichage ---------- */

  /**
   * Échappe les caractères spéciaux HTML pour éviter toute injection XSS.
   * @param {unknown} value
   * @returns {string}
   */
  function escapeHtml(value) {
    const str = String(value ?? "");
    return str
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  /**
   * Formate une date ISO (YYYY-MM-DD ou ISO timestamp) en format lisible français.
   * @param {string} dateStr
   * @returns {string}
   */
  function formatDate(dateStr) {
    if (!dateStr || typeof dateStr !== "string") {
      return "Date non précisée";
    }
    // Si format YYYY-MM-DD, on évite le décalage de fuseau horaire en le découpant
    const isoDateMatch = dateStr.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    let dateObj;
    if (isoDateMatch) {
      const year = Number(isoDateMatch[1]);
      const month = Number(isoDateMatch[2]) - 1;
      const day = Number(isoDateMatch[3]);
      dateObj = new Date(year, month, day);
    } else {
      dateObj = new Date(dateStr);
    }

    if (Number.isNaN(dateObj.getTime())) {
      return dateStr;
    }

    return dateObj.toLocaleDateString("fr-FR", {
      day: "2-digit",
      month: "short",
      year: "numeric"
    });
  }

  /**
   * Convertit une durée en minutes en texte "X h Y min".
   * @param {number|string} totalMinutes
   * @returns {string}
   */
  function formatDuration(totalMinutes) {
    const minutesNumber = Number(totalMinutes);
    if (!Number.isFinite(minutesNumber) || minutesNumber < 0) {
      return "Non calculée";
    }
    const rounded = Math.round(minutesNumber);
    const hours = Math.floor(rounded / 60);
    const minutes = rounded % 60;

    if (hours === 0) {
      return `${minutes} min`;
    }
    if (minutes === 0) {
      return `${hours} h`;
    }
    return `${hours} h ${String(minutes).padStart(2, "0")} min`;
  }

  /**
   * Formate un montant de contribution en dinars (DT).
   * @param {number|string} amount
   * @returns {string}
   */
  function formatContribution(amount) {
    const value = Number(amount);
    if (!Number.isFinite(value) || value < 0) {
      return "Non précisée";
    }
    return `${value} DT`;
  }

  /**
   * Affiche un message temporaire dans un conteneur de feedback.
   * @param {HTMLElement|null} element
   * @param {string} message
   * @param {"success"|"error"|"warning"} type
   */
  function showFeedback(element, message, type = "success") {
    if (!element) {
      return;
    }
    element.textContent = message;
    element.className = `feedback-banner ${type}`;
    element.hidden = false;
  }

  /**
   * Masque un conteneur de feedback.
   * @param {HTMLElement|null} element
   */
  function hideFeedback(element) {
    if (!element) {
      return;
    }
    element.textContent = "";
    element.className = "feedback-banner";
    element.hidden = true;
  }

  /**
   * Extrait des initiales courtes pour les avatars (ex: "Student 1" -> "S1").
   * @param {unknown} name
   * @returns {string}
   */
  function getInitials(name) {
    const cleaned = String(name ?? "").trim();
    if (!cleaned) {
      return "CR";
    }
    const parts = cleaned.split(/\s+/);
    if (parts.length === 1) {
      return parts[0].slice(0, 2).toUpperCase();
    }
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }

  global.CampusRideStorage = {
    RIDES_KEY,
    BOOKINGS_KEY,
    DEMO_USER,
    getRides,
    saveRides,
    getRideById,
    updateRideSeats,
    getBookings,
    saveBookings,
    getUserBookings,
    hasUserBookedRide,
    removeBookingsByRideId,
    generateId
  };

  global.CampusRideUtils = {
    escapeHtml,
    formatDate,
    formatDuration,
    formatContribution,
    showFeedback,
    hideFeedback,
    getInitials
  };
})(window);
