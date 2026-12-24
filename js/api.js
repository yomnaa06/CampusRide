/** api.js : appels AJAX vers Nominatim (lieux) et OSRM (itinéraire). */
(function (global) {
  "use strict";

  async function getJson(url) {
    let response;
    try {
      response = await fetch(url, { signal: AbortSignal.timeout(10000) });
    } catch {
      throw new Error("Le service ne répond pas. Vérifiez votre connexion et réessayez.");
    }
    if (!response.ok) {
      throw new Error(`Le service a refusé la demande (code ${response.status}). Réessayez plus tard.`);
    }
    return response.json();
  }

  async function findPlace(name) {
    const params = new URLSearchParams({ q: name, format: "json", limit: "1", countrycodes: "tn" });
    const places = await getJson(`https://nominatim.openstreetmap.org/search?${params}`);
    if (!places.length) {
      throw new Error(`Lieu introuvable en Tunisie : « ${name} ». Vérifiez l'orthographe.`);
    }
    return { latitude: Number(places[0].lat), longitude: Number(places[0].lon) };
  }

  async function getRoute(from, to) {
    // OSRM attend la longitude avant la latitude
    const points = `${from.longitude},${from.latitude};${to.longitude},${to.latitude}`;
    const data = await getJson(`https://router.project-osrm.org/route/v1/driving/${points}?overview=false`);
    if (data.code !== "Ok" || !data.routes.length) {
      throw new Error("Aucun itinéraire trouvé entre ces deux lieux.");
    }
    return {
      distance: Math.round(data.routes[0].distance / 1000), // mètres -> km
      duration: Math.round(data.routes[0].duration / 60) // secondes -> minutes
    };
  }

  global.CampusRideApi = { findPlace, getRoute };
})(window);
