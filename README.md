# Portail captif video wifi

Projet Node.js/Express pour afficher un portail captif qui oblige l'utilisateur
a regarder une video avant de demander l'acces a un reseau wifi.

> Important : cette application gere le parcours web, la validation et le
> webhook d'autorisation. L'association reelle au reseau wifi doit etre faite
> par votre routeur, controleur wifi ou pare-feu captif.

## Fonctionnalites

- Page captive responsive en francais.
- Lecture video HTML5 obligatoire avant activation du bouton d'acces.
- Validation serveur avec cookie signe et expiration de session.
- Endpoint optionnel pour appeler un controleur wifi ou pare-feu apres
  validation.
- Tests automatises de l'API avec `node:test` et `supertest`.

## Prerequis

- Node.js 18 ou superieur.
- Un equipement reseau capable de rediriger les clients non autorises vers ce
  portail captif.
- Une integration reseau qui autorise ensuite l'adresse IP ou MAC du client
  (webhook, API controleur, script pare-feu, etc.).

## Installation

```bash
npm install
cp .env.example .env
```

Placez votre video dans :

```text
public/media/intro.mp4
```

Ou configurez une URL differente avec `PORTAL_VIDEO_URL`.

## Demarrage

```bash
npm run dev
```

En production :

```bash
npm start
```

Par defaut, le portail ecoute sur `http://localhost:3000`.

## Configuration

Les variables principales sont definies dans `.env.example`.

| Variable | Description |
| --- | --- |
| `PORT` | Port HTTP du serveur Express. |
| `TRUST_PROXY` | Mettre `true` si l'application est derriere un reverse proxy. |
| `COOKIE_SECRET` | Secret long et aleatoire pour signer les cookies. |
| `SESSION_TTL_MINUTES` | Duree de validite de l'autorisation locale. |
| `PORTAL_TITLE` | Titre affiche sur la page captive. |
| `NETWORK_NAME` | Nom du reseau affiche a l'utilisateur. |
| `PORTAL_VIDEO_URL` | URL de la video obligatoire. |
| `MIN_WATCH_PERCENT` | Pourcentage minimum a regarder avant validation. |
| `ACCESS_GRANT_WEBHOOK_URL` | URL appelee pour autoriser le client cote reseau. |
| `ACCESS_GRANT_WEBHOOK_TOKEN` | Jeton bearer optionnel envoye au webhook. |
| `SUCCESS_REDIRECT_URL` | URL finale apres autorisation. Vide = `/connected`. |

## Flux utilisateur

1. Le client rejoint le wifi et le routeur le redirige vers le portail.
2. Le portail charge la video configuree.
3. Le bouton "Acceder au reseau" reste desactive tant que la video n'est pas
   terminee.
4. Le navigateur appelle `POST /api/video-complete`.
5. Le serveur emet un cookie signe temporaire.
6. Le navigateur appelle `POST /api/access/authorize`.
7. Si `ACCESS_GRANT_WEBHOOK_URL` est configure, le serveur appelle ce webhook
   pour demander l'ouverture d'acces.
8. L'utilisateur est redirige vers `/connected` ou `SUCCESS_REDIRECT_URL`.

## Webhook d'autorisation reseau

Quand `ACCESS_GRANT_WEBHOOK_URL` est renseigne, le portail envoie :

```json
{
  "sessionId": "uuid",
  "clientIp": "192.0.2.10",
  "userAgent": "Mozilla/5.0 ...",
  "completedAt": "2026-08-03T20:48:00.000Z",
  "expiresAt": "2026-08-03T22:48:00.000Z"
}
```

Le webhook doit repondre avec un statut HTTP 2xx. Il peut, par exemple :

- ajouter l'IP du client dans une allowlist pare-feu temporaire ;
- appeler l'API d'un controleur Unifi, Omada, OpenWrt, pfSense, etc. ;
- mettre a jour une table captive portal maintenue par l'equipement reseau.

## Endpoints utiles

- `GET /api/health` : verification de sante.
- `GET /api/config` : configuration publique du portail.
- `GET /api/session` : etat d'autorisation du navigateur courant.
- `POST /api/video-complete` : valide le visionnage et cree la session signee.
- `POST /api/access/authorize` : demande l'autorisation reseau.

## Tests

```bash
npm test
```

## Notes de securite

- Definissez toujours un `COOKIE_SECRET` unique en production.
- Servez le portail en HTTPS si le navigateur sort d'un environnement local.
- La validation de visionnage cote navigateur peut etre contournee par un
  utilisateur avance. Pour un besoin strict, couplez ce portail avec une
  politique reseau robuste et des controles cote controleur.
- Limitez l'acces au webhook d'autorisation avec `ACCESS_GRANT_WEBHOOK_TOKEN`,
  une ACL IP ou une authentification equivalente.
