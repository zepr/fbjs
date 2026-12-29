import './styles/main.css';
import { createAboutView, type ViewHandle } from './ui/about-view';
import { GameOverlayHost } from './ui/game-overlay';
import { createSoundController, parseRoute, ToastManager, type RouteId } from './ui/helpers';
import { createLocalView } from './ui/local-view';
import { createMultiView, type MultiViewHandle } from './ui/multi-view';
import { createSoloView } from './ui/solo-view';

const NAV_ITEMS: readonly { id: RouteId; label: string }[] = [
  { id: 'about', label: 'A PROPOS' },
  { id: 'solo', label: 'SOLO' },
  { id: 'local', label: 'LOCAL' },
  { id: 'multi', label: 'RESEAU' },
];

function bootstrap(): void {
  const appRoot = document.getElementById('app');
  if (!appRoot) {
    throw new Error('Élément #app introuvable.');
  }

  const sound = createSoundController();
  const toast = new ToastManager(document.body);
  const gameOverlay = new GameOverlayHost(sound);

  const container = document.createElement('div');
  container.className = 'container';

  const header = document.createElement('header');

  // Navigation utilitaire (joueur + son)
  const navCommon = document.createElement('nav');
  navCommon.id = 'nav-common';
  const navCommonList = document.createElement('ul');

  const playerLi = document.createElement('li');
  const playerBtn = document.createElement('button');
  playerBtn.id = 'config-player';
  playerBtn.type = 'button';
  playerBtn.title = 'Changer de pseudo';
  playerBtn.textContent = 'Joueur';
  playerBtn.hidden = true;
  playerLi.appendChild(playerBtn);

  const soundLi = document.createElement('li');
  const soundBtn = document.createElement('button');
  soundBtn.id = 'config-sound';
  soundBtn.type = 'button';
  soundBtn.title = 'Activer ou désactiver les effets sonores';
  soundBtn.textContent = 'Config son';
  soundBtn.classList.toggle('sound-enabled', sound.isEnabled());
  soundBtn.addEventListener('click', () => {
    const enabled = sound.toggle();
    soundBtn.classList.toggle('sound-enabled', enabled);
  });
  soundLi.appendChild(soundBtn);

  navCommonList.append(playerLi, soundLi);
  navCommon.appendChild(navCommonList);

  const title = document.createElement('h1');
  title.textContent = 'Frozen Bubble';
  const subtitle = document.createElement('h2');
  subtitle.textContent = '0.8 TS';
  const logo = document.createElement('img');
  logo.src = '/fb_logo.png';
  logo.alt = 'Logo Frozen Bubble';

  // Navigation principale
  const navSection = document.createElement('nav');
  navSection.id = 'nav-section';
  const navList = document.createElement('ul');
  navSection.appendChild(navList);

  header.append(navCommon, title, subtitle, logo, navSection);

  const mainOutlet = document.createElement('main');
  container.append(header, mainOutlet);

  const viewOverlays = document.createElement('div');
  viewOverlays.id = 'view-overlays';

  const backdrop = document.createElement('div');
  backdrop.id = 'overlay';
  backdrop.className = 'overlay';

  appRoot.replaceChildren(viewOverlays, gameOverlay.canvas, container, backdrop);

  let currentView: ViewHandle | null = null;
  let currentMultiHandle: MultiViewHandle | null = null;

  playerBtn.addEventListener('click', () => {
    currentMultiHandle?.openLogin();
  });

  const renderNav = (activeRoute: RouteId): void => {
    navList.replaceChildren();
    for (const item of NAV_ITEMS) {
      const li = document.createElement('li');
      if (item.id === activeRoute) {
        const div = document.createElement('div');
        div.className = 'selected';
        div.textContent = item.label;
        li.appendChild(div);
      } else {
        const link = document.createElement('a');
        link.href = `#/${item.id}`;
        link.textContent = item.label;
        li.appendChild(link);
      }
      navList.appendChild(li);
    }
  };

  const navigateTo = (route: RouteId): void => {
    gameOverlay.stop();
    currentView?.dispose?.();
    currentView = null;
    currentMultiHandle = null;
    viewOverlays.replaceChildren();

    renderNav(route);
    playerBtn.hidden = route !== 'multi';

    switch (route) {
      case 'about':
        currentView = createAboutView();
        break;
      case 'solo':
        currentView = createSoloView(gameOverlay, toast);
        break;
      case 'local':
        currentView = createLocalView(gameOverlay, toast);
        break;
      case 'multi': {
        const multi = createMultiView(gameOverlay, toast);
        currentMultiHandle = multi;
        currentView = multi;
        break;
      }
    }

    mainOutlet.replaceChildren(currentView.element);
    if (currentView.overlays?.length) {
      viewOverlays.replaceChildren(...currentView.overlays);
    }
  };

  window.addEventListener('hashchange', () => {
    navigateTo(parseRoute(window.location.hash));
  });

  navigateTo(parseRoute(window.location.hash));
}

bootstrap();
