import { STORAGE_KEYS } from './constants.js';
import { PENS, DEFAULT_PEN, reinkAll } from './ink.js';
import { setVolume, setEnabled, installUnlock } from './sound.js';

// darkTheme: false = Quaderno (penna), true = Lavagna (gesso).
const DEFAULT_SETTINGS = {
        volume: 0.5,
        darkTheme: false,
        fullscreen: false,
        animations: true,
        pen: DEFAULT_PEN,
        sound: true,
        liveInk: false,
        sway: true
    };

    const STORAGE_KEY = STORAGE_KEYS.SETTINGS;
    let currentSettings = { ...DEFAULT_SETTINGS };
    let fullscreenToggleInput = null;
    let fullscreenGroupElement = null;
    let settingsReturnTarget = 'menu';
    const loadSettings = () => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY);
            if (!stored) {
                return { ...DEFAULT_SETTINGS };
            }

            const parsed = JSON.parse(stored);
            return {
                volume: typeof parsed.volume === 'number' ? parsed.volume : DEFAULT_SETTINGS.volume,
                darkTheme: typeof parsed.darkTheme === 'boolean' ? parsed.darkTheme : DEFAULT_SETTINGS.darkTheme,
                fullscreen: typeof parsed.fullscreen === 'boolean' ? parsed.fullscreen : DEFAULT_SETTINGS.fullscreen,
                animations: typeof parsed.animations === 'boolean' ? parsed.animations : DEFAULT_SETTINGS.animations,
                // penna, suoni e tratto che trema non si scelgono più: sempre biro,
                // suoni accesi (per il silenzio basta il volume a zero), tratto fermo
                pen: DEFAULT_SETTINGS.pen,
                sound: true,
                liveInk: false,
                sway: typeof parsed.sway === 'boolean' ? parsed.sway : DEFAULT_SETTINGS.sway
            };
        } catch (error) {
            console.warn('Impossibile caricare le impostazioni, uso i valori predefiniti.', error);
            return { ...DEFAULT_SETTINGS };
        }
    };

    const saveSettings = () => {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(currentSettings));
        } catch (error) {
            console.warn('Impossibile salvare le impostazioni.', error);
        }
    };

    const applyTheme = () => {
        if (!document.body) {
            return;
        }
        document.body.classList.toggle('dark-theme', Boolean(currentSettings.darkTheme));
        document.body.classList.toggle('no-anim', !currentSettings.animations);
        document.body.classList.toggle('ink-live', Boolean(currentSettings.liveInk));
        // le onde dei robot pulsano quando i pezzi possono muoversi
        document.body.classList.toggle('sway', Boolean(currentSettings.animations));
        document.body.dataset.pen = currentSettings.pen;
        // Penna e gesso hanno spessori diversi: i disegni già a schermo vanno
        // reinchiostrati quando cambiano.
        const inkKey = `${currentSettings.darkTheme ? 'gesso' : currentSettings.pen}`;
        if (appliedInkKey !== null && appliedInkKey !== inkKey) reinkAll();
        appliedInkKey = inkKey;
    };
    let appliedInkKey = null;

    const applyVolume = () => {
        setVolume(Math.min(1, Math.max(0, currentSettings.volume)));
        setEnabled(currentSettings.sound);
    };

    const isFullscreenSupported = () => {
        const root = document.documentElement;
        return Boolean(root && (root.requestFullscreen || root.webkitRequestFullscreen));
    };

    const isFullscreenActive = () => Boolean(document.fullscreenElement || document.webkitFullscreenElement);

    const requestFullscreen = async () => {
        if (isFullscreenActive()) {
            return true;
        }
        const root = document.documentElement;
        const request =
            root?.requestFullscreen ||
            root?.webkitRequestFullscreen ||
            root?.mozRequestFullScreen ||
            root?.msRequestFullscreen;

        if (!request) {
            console.warn('La Modalità schermo intero non è supportata dal browser.');
            return false;
        }

        try {
            await request.call(root);
            return true;
        } catch (error) {
            console.warn('Impossibile attivare la Modalità schermo intero.', error);
            return false;
        }
    };

    const exitFullscreen = async () => {
        if (!isFullscreenActive()) {
            return true;
        }

        const exit =
            document.exitFullscreen ||
            document.webkitExitFullscreen ||
            document.mozCancelFullScreen ||
            document.msExitFullscreen;

        if (!exit) {
            console.warn('Impossibile disattivare la Modalità schermo intero: API non disponibile.');
            return false;
        }

        try {
            await exit.call(document);
            return true;
        } catch (error) {
            console.warn('Errore durante la chiusura della Modalità schermo intero.', error);
            return false;
        }
    };

    const synchronizeFullscreenToggle = (isActive) => {
        if (fullscreenToggleInput) {
            fullscreenToggleInput.checked = Boolean(isActive);
        }
    };

    const handleFullscreenPreference = async (shouldEnable) => {
        if (!isFullscreenSupported()) {
            currentSettings.fullscreen = false;
            synchronizeFullscreenToggle(false);
            applySettings();
            saveSettings();
            return;
        }

        let success = true;

        if (shouldEnable) {
            success = await requestFullscreen();
        } else {
            success = await exitFullscreen();
        }

        if (!success) {
            const actualState = isFullscreenActive();
            currentSettings.fullscreen = actualState;
            synchronizeFullscreenToggle(actualState);
        } else {
            currentSettings.fullscreen = shouldEnable;
        }

        applySettings();
        saveSettings();
    };

    const handleFullscreenChange = () => {
        const isActive = isFullscreenActive();
        if (currentSettings.fullscreen !== isActive) {
            currentSettings.fullscreen = isActive;
            saveSettings();
        }
        applySettings();
        synchronizeFullscreenToggle(isActive);
    };

    const applySettings = () => {
        window.appSettings = { ...currentSettings, fullscreen: isFullscreenActive() };
        applyTheme();
        applyVolume();
    };

    const updateVolumeDisplay = (slider, label) => {
        if (!slider || !label) {
            return;
        }
        const volumePercent = Math.round(slider.value * 100);
        label.textContent = `${volumePercent}%`;
    };

    const showSettingsPage = () => {
        const settingsPage = document.getElementById('settings-page');
        if (!settingsPage)
            return;

        const mainMenu = document.getElementById('main-menu');
        const llmMenu = document.getElementById('llm-menu');
        const friendMenu = document.getElementById('friend-menu');
        const gameContainer = document.querySelector('.container');
        const mobileLayout = document.querySelector('.mobile-layout');

        const gameContainerVisible = gameContainer && window.getComputedStyle(gameContainer).display !== 'none';
        const mobileLayoutVisible = mobileLayout && window.getComputedStyle(mobileLayout).display !== 'none';

        if (gameContainerVisible) {
            settingsReturnTarget = 'game-desktop';
            gameContainer.style.display = 'none';
        } else if (mobileLayoutVisible) {
            settingsReturnTarget = 'game-mobile';
            mobileLayout.style.display = 'none';
        } else {
            settingsReturnTarget = 'menu';
            if (mainMenu) {
                const menuButtons = mainMenu.querySelector('.menu-buttons');
                if (menuButtons)
                    menuButtons.style.display = 'flex';
                mainMenu.style.display = 'none';
            }
        }

        if (llmMenu)
            llmMenu.style.display = 'none';
        if (friendMenu)
            friendMenu.style.display = 'none';

        settingsPage.style.display = 'flex';
    };

    const hideSettingsPage = () => {
        const settingsPage = document.getElementById('settings-page');
        if (settingsPage)
            settingsPage.style.display = 'none';

        if (settingsReturnTarget === 'game-desktop') {
            const gameContainer = document.querySelector('.container');
            if (gameContainer) {
                gameContainer.style.display = 'block';
                if (window.uiInstance && typeof window.uiInstance.syncDOMWithGameState === 'function')
                    window.uiInstance.syncDOMWithGameState();
            }
        } else if (settingsReturnTarget === 'game-mobile') {
            const mobileLayout = document.querySelector('.mobile-layout');
            if (mobileLayout) {
                mobileLayout.style.display = 'flex';
                if (window.uiInstance && typeof window.uiInstance.syncDOMWithGameState === 'function')
                    window.uiInstance.syncDOMWithGameState();
            }
        } else {
            const mainMenu = document.getElementById('main-menu');
            if (mainMenu) {
                const menuButtons = mainMenu.querySelector('.menu-buttons');
                if (menuButtons)
                    menuButtons.style.display = 'flex';
                mainMenu.style.display = 'flex';
            }
        }

        settingsReturnTarget = 'menu';
    };

    const initializeControls = () => {
        const settingsButton = document.getElementById('settings-btn');
        const inGameSettingsButton = document.getElementById('open-settings-btn');
        const settingsBackButton = document.getElementById('settings-back-btn');
        const volumeSlider = document.getElementById('settings-volume');
        const volumeLabel = document.getElementById('settings-volume-value');
        const themeRadios = document.querySelectorAll('input[name="settings-theme"]');
        const penSelect = document.getElementById('settings-pen');
        const soundToggle = document.getElementById('settings-sound');
        const liveInkToggle = document.getElementById('settings-live-ink');
        const swayToggle = document.getElementById('settings-sway');
        const animationsToggle = document.getElementById('settings-animations');
        fullscreenToggleInput = document.getElementById('settings-fullscreen');
        fullscreenGroupElement = document.getElementById('settings-fullscreen-group');
        const tutorialButton = document.getElementById('settings-start-tutorial');
        const fullscreenSupported = isFullscreenSupported();

        if (fullscreenGroupElement && !fullscreenSupported) {
            fullscreenGroupElement.style.display = 'none';
        }

        if (fullscreenToggleInput) {
            if (!fullscreenSupported) {
                fullscreenToggleInput.checked = false;
                fullscreenToggleInput.disabled = true;
            } else {
                synchronizeFullscreenToggle(currentSettings.fullscreen);
                fullscreenToggleInput.addEventListener('change', (event) => {
                    handleFullscreenPreference(Boolean(event.target.checked));
                });
            }
        }

        if (settingsButton) {
            settingsButton.addEventListener('click', showSettingsPage);
        }
        if (inGameSettingsButton) {
            inGameSettingsButton.addEventListener('click', showSettingsPage);
        }

        if (settingsBackButton) {
            settingsBackButton.addEventListener('click', hideSettingsPage);
        }

        if (volumeSlider) {
            volumeSlider.value = currentSettings.volume;
            updateVolumeDisplay(volumeSlider, volumeLabel);
            volumeSlider.addEventListener('input', (event) => {
                const newValue = Number.parseFloat(event.target.value);
                if (!Number.isNaN(newValue)) {
                    currentSettings.volume = newValue;
                    updateVolumeDisplay(volumeSlider, volumeLabel);
                    applySettings();
                    saveSettings();
                }
            });
        }

        const bindToggle = (input, key) => {
            if (!input) return;
            input.checked = Boolean(currentSettings[key]);
            input.addEventListener('change', (event) => {
                currentSettings[key] = Boolean(event.target.checked);
                applySettings();
                saveSettings();
            });
        };

        themeRadios.forEach(radio => {
            radio.checked = (radio.value === 'lavagna') === Boolean(currentSettings.darkTheme);
            radio.addEventListener('change', (event) => {
                if (!event.target.checked) return;
                currentSettings.darkTheme = event.target.value === 'lavagna';
                applySettings();
                saveSettings();
            });
        });

        if (penSelect) {
            penSelect.value = currentSettings.pen;
            penSelect.addEventListener('change', (event) => {
                if (!PENS[event.target.value]) return;
                currentSettings.pen = event.target.value;
                applySettings();
                saveSettings();
            });
        }

        bindToggle(soundToggle, 'sound');
        bindToggle(liveInkToggle, 'liveInk');
        bindToggle(swayToggle, 'sway');

        if (animationsToggle) {
            animationsToggle.checked = Boolean(currentSettings.animations);
            animationsToggle.addEventListener('change', (event) => {
                currentSettings.animations = Boolean(event.target.checked);
                applySettings();
                saveSettings();
            });
        }

        if (tutorialButton) {
            tutorialButton.addEventListener('click', () => {
                hideSettingsPage();
                if (window.TutorialController && typeof window.TutorialController.open === 'function') {
                    window.TutorialController.open();
                }
            });
        }
    };

    const initializeSettings = () => {
        currentSettings = loadSettings();
        if (currentSettings.fullscreen && !isFullscreenActive()) {
            currentSettings.fullscreen = false;
            saveSettings();
        }
        document.addEventListener('fullscreenchange', handleFullscreenChange);
        document.addEventListener('webkitfullscreenchange', handleFullscreenChange);
        document.addEventListener('mozfullscreenchange', handleFullscreenChange);
        document.addEventListener('MSFullscreenChange', handleFullscreenChange);
        applySettings();
        installUnlock();
        initializeControls();
    };

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', initializeSettings, { once: true });
    } else {
        initializeSettings();
    }

