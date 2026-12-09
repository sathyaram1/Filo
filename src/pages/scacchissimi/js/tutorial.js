// Il tutorial: due video registrati dal gioco vero, con la voce
// (tools/video-tutorial). I file finiti stanno in public/tutorial/:
// <id>.mp4 e <id>.jpg, il primo fotogramma, mostrato prima di partire.
//
// La finestra si apre dalle impostazioni ("rivedi il tutorial"); la ×, il
// clic fuori (main.js) ed Esc la chiudono, e chiuderla ferma il video.

const BASE = new URL('../tutorial/', import.meta.url).href;
const VIDEOS = ['generale', 'insetti'];

const $ = id => document.getElementById(id);
let current = null;

function choose(id) {
    const video = $('tutorial-video');
    if (!video || !VIDEOS.includes(id)) return;
    document.querySelectorAll('.tutorial-video__choice').forEach(b => {
        b.setAttribute('aria-checked', String(b.dataset.video === id));
    });
    if (current === id) return;
    current = id;
    video.pause();
    video.poster = `${BASE}${id}.jpg`;
    video.src = `${BASE}${id}.mp4`;
}

function openTutorial() {
    const modal = $('tutorial-modal');
    if (!modal) return;
    choose(current || VIDEOS[0]);
    modal.style.display = 'block';
}

function closeTutorial() {
    const modal = $('tutorial-modal');
    if (modal) modal.style.display = 'none';
}

function initialize() {
    const modal = $('tutorial-modal');
    const video = $('tutorial-video');
    if (!modal || !video) return;

    modal.addEventListener('click', e => {
        const b = e.target.closest('.tutorial-video__choice');
        if (!b) return;
        const wasPlaying = !video.paused;
        choose(b.dataset.video);
        if (wasPlaying) video.play().catch(() => {});
    });

    // chiusa in qualunque modo (anche dal codice generico delle finestre): il video si ferma
    new MutationObserver(() => {
        if (modal.style.display === 'none') video.pause();
    }).observe(modal, { attributes: true, attributeFilter: ['style'] });

    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && modal.style.display === 'block') closeTutorial();
    });
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, { once: true });
else initialize();

window.TutorialController = { open: openTutorial, close: closeTutorial };

export const TutorialController = window.TutorialController;
