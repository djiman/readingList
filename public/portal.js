const video = document.querySelector('#portal-video');
const continueButton = document.querySelector('#continue-button');
const progress = document.querySelector('#watch-progress');
const statusText = document.querySelector('#video-status');
const formMessage = document.querySelector('#form-message');
const title = document.querySelector('#portal-title');
const networkName = document.querySelector('#network-name');

let portalConfig = {
  minWatchPercent: 95,
};

function setMessage(message, isSuccess = false) {
  formMessage.textContent = message;
  formMessage.classList.toggle('success', isSuccess);
}

function watchedPercent() {
  if (!Number.isFinite(video.duration) || video.duration <= 0) {
    return 0;
  }

  return Math.min(100, Math.floor((video.currentTime / video.duration) * 100));
}

function updateProgress() {
  const percent = watchedPercent();
  progress.style.width = `${percent}%`;

  if (percent >= portalConfig.minWatchPercent && video.ended) {
    continueButton.disabled = false;
    statusText.textContent = 'Video terminee. Vous pouvez demander l acces au reseau.';
    return;
  }

  statusText.textContent = `Progression : ${percent}%`;
}

async function loadConfig() {
  const response = await fetch('/api/config');
  if (!response.ok) {
    throw new Error('Impossible de charger la configuration du portail.');
  }

  portalConfig = await response.json();
  document.title = portalConfig.portalTitle;
  title.textContent = portalConfig.portalTitle;
  networkName.textContent = portalConfig.networkName;
  video.src = portalConfig.videoUrl;
}

async function completeVideo() {
  continueButton.disabled = true;
  setMessage('Validation du visionnage en cours...');

  const completionResponse = await fetch('/api/video-complete', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      duration: video.duration,
      currentTime: video.currentTime,
      ended: video.ended,
    }),
  });

  if (!completionResponse.ok) {
    continueButton.disabled = false;
    throw new Error('La video n a pas encore ete validee.');
  }

  setMessage('Visionnage valide. Autorisation reseau en cours...', true);

  const authorizeResponse = await fetch('/api/access/authorize', {
    method: 'POST',
  });

  if (!authorizeResponse.ok) {
    continueButton.disabled = false;
    throw new Error('Le controleur wifi a refuse l autorisation.');
  }

  const result = await authorizeResponse.json();
  window.location.assign(result.redirectUrl || '/connected');
}

video.addEventListener('loadedmetadata', updateProgress);
video.addEventListener('timeupdate', updateProgress);
video.addEventListener('ended', updateProgress);
video.addEventListener('error', () => {
  setMessage('Video introuvable. Ajoutez votre fichier dans public/media ou configurez PORTAL_VIDEO_URL.');
});

continueButton.addEventListener('click', () => {
  completeVideo().catch((error) => {
    setMessage(error.message);
  });
});

loadConfig().catch((error) => {
  setMessage(error.message);
});
