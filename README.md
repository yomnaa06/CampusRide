# CampusRide — Module Recherche & Réservation de trajets

Application web universitaire de covoiturage étudiant développée en **HTML5**, **CSS3** et **JavaScript Vanilla (ES6+)** avec persistance via **LocalStorage** (sans backend ni framework).

Ce dépôt contient le module complet **Recherche et réservation de trajets** (`index.html`) ainsi qu'une page d'accueil prête à intégrer pour le module **Proposition de trajets** (`propose.html`).

---

## Structure du projet

```text
CampusRide/
├── index.html          # Module Recherche & Réservation (complet et fonctionnel)
├── propose.html        # Page d'accueil prête pour l'intégration du module Proposition
├── css/
│   └── search.css      # Design pastel doux, épuré et responsive (Desktop / Tablette / Mobile)
├── js/
│   ├── storage.js      # Couche partagée LocalStorage (campusRides & campusBookings)
│   ├── bookings.js     # Logique de réservation, d'annulation et d'affichage de "Mes réservations"
│   └── search.js       # Recherche, filtres, tri, modale de détails avec carte SVG et événements
├── .gitignore
└── README.md
```

---

## Fonctionnalités implémentées

1. **Recherche avancée (`search.js`)**
   - Recherche multi-critères par **départ**, **destination** (avec bouton d'inversion `⇅` et suggestions automatiques) et **date**.
   - Correspondance partielle insensible à la casse et aux accents (`normalizeText`).
   - Affichage uniquement des trajets ayant au moins 1 place disponible (`seats >= 1`).

2. **Filtres dynamiques et tri (`search.js`)**
   - Places disponibles minimum.
   - Contribution maximum par passager (`DT`).
   - Filtre par date exacte.
   - Tri par date la plus proche, contribution croissante ou nombre de places.
   - Compteur de filtres actifs et réinitialisation rapide.

3. **Détails d'un trajet et aperçu d'itinéraire SVG (`search.js`)**
   - Modale accessible (`Échap`, clic extérieur, bouton fermer) avec résumé visuel de l'itinéraire, **carte vectorielle SVG sans bibliothèque externe** calculée à partir des coordonnées GPS, informations du conducteur et identifiant partagé.
   - Vérification en temps réel que le trajet existe toujours dans `campusRides`.

4. **Réservation et annulation simulées (`bookings.js`)**
   - Utilisateur démo statique : `Student 2`.
   - Vérification de disponibilité, protection anti-doublon, décrémentation atomique des places dans `campusRides` et sauvegarde dans `campusBookings` (avec rollback si l'écriture échoue).
   - Confirmation d'annulation via modale dédiée, suppression de la réservation et restauration d'une seule place.
   - Gestion sécurisée des réservations orphelines si un trajet est supprimé depuis le module *Proposition*.

---

## Contrat de données pour l'intégration (Travail en binôme)

### 1. Clé partagée `campusRides`

```json
{
  "id": "ride_1700000000000_abc123",
  "departure": "Tunis (Campus El Manar)",
  "destination": "Sousse (Pôle Universitaire)",
  "departureCoordinates": { "latitude": 36.8358, "longitude": 10.1466 },
  "destinationCoordinates": { "latitude": 35.8256, "longitude": 10.6369 },
  "date": "2026-12-25",
  "time": "08:00",
  "driver": "Student 1",
  "seats": 3,
  "contribution": 10,
  "distance": 145,
  "duration": 110,
  "createdAt": "2026-12-21T18:00:00.000Z"
}
```

### 2. Clé `campusBookings`

```json
{
  "id": "booking_1700000000000_xyz789",
  "rideId": "ride_1700000000000_abc123",
  "user": "Student 2",
  "bookingDate": "2026-12-21T18:05:00.000Z"
}
```

### 3. Guide pour la coéquipière (Module Proposition)

1. Récupérer le dépôt avec `git clone <URL_DU_REPO>`.
2. Développer le formulaire de proposition, l'autocomplétion Nominatim et le calcul OSRM dans `propose.html` (avec par exemple `js/api.js` et `js/proposal.js`), en conservant `js/storage.js` déjà inclus.
3. Toujours relire `CampusRideStorage.getRides()` avant d'ajouter ou de supprimer un trajet pour ne jamais écraser les places mises à jour lors des réservations.
4. Lors de la suppression d'un trajet, appeler `CampusRideStorage.removeBookingsByRideId(rideId)` si vous souhaitez nettoyer les réservations liées.

---

## Lancer et tester en local

1. Ouvrir `index.html` dans un navigateur moderne (ou lancer un serveur statique comme `python -m http.server` / Live Server).
2. Cliquer sur **« Charger des trajets d'exemple »** pour tester immédiatement la recherche, les filtres, la modale avec carte SVG, la réservation, la persistance après rafraîchissement (`F5`) et l'annulation.
