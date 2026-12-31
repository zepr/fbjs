import { ConnectScreen } from '../game/connect-screen';
import { ArenaWebSocketClient } from '../network/arena-client';
import { WebSocketGameTransport } from '../network/game-transport';
import { isSlotColor } from '../network/parsers';
import type {
  ArenaServerMessage,
  SlotColor,
  SlotData,
} from '../network/protocol';
import type { ViewHandle } from './about-view';
import type { GameOverlayHost } from './game-overlay';
import type { ToastManager } from './helpers';

const NB_SLOTS = 12;
const MAX_PLAYERS = 5;
const MULTI_ARENA_CONFIG_KEY = 'multi.arenaConfig';
const MAX_TITLE_LENGTH = 16;

interface ArenaFormConfig {
  title: string;
  color: SlotColor;
  chain: boolean;
  robot: boolean;
}

const DEFAULT_ARENA_CONFIG: ArenaFormConfig = {
  title: '',
  color: 'pink',
  chain: true,
  robot: false,
};

function loadArenaFormConfig(): ArenaFormConfig {
  const raw = sessionStorage.getItem(MULTI_ARENA_CONFIG_KEY);
  if (!raw) {
    return { ...DEFAULT_ARENA_CONFIG };
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return { ...DEFAULT_ARENA_CONFIG };
    }
    const record = parsed as Record<string, unknown>;
    const rawTitle = record['title'];
    const rawColor = record['color'];
    const rawChain = record['chain'];
    const rawRobot = record['robot'];
    return {
      title: typeof rawTitle === 'string' ? rawTitle.slice(0, MAX_TITLE_LENGTH) : DEFAULT_ARENA_CONFIG.title,
      color: isSlotColor(rawColor) ? rawColor : DEFAULT_ARENA_CONFIG.color,
      chain: typeof rawChain === 'boolean' ? rawChain : DEFAULT_ARENA_CONFIG.chain,
      robot: typeof rawRobot === 'boolean' ? rawRobot : DEFAULT_ARENA_CONFIG.robot,
    };
  } catch {
    return { ...DEFAULT_ARENA_CONFIG };
  }
}

function saveArenaFormConfig(config: ArenaFormConfig): void {
  sessionStorage.setItem(MULTI_ARENA_CONFIG_KEY, JSON.stringify(config));
}

const COLOR_OPTIONS: readonly { value: SlotColor; label: string }[] = [
  { value: 'pink', label: 'Rose' },
  { value: 'yellow', label: 'Jaune' },
  { value: 'red', label: 'Rouge' },
  { value: 'green', label: 'Vert' },
  { value: 'blue', label: 'Bleu' },
];

interface ActiveSlotContext {
  id: number;
  owner: boolean;
  color: SlotColor;
}

export interface MultiViewHandle extends ViewHandle {
  openLogin(): void;
}

function buildPlayerList(ul: HTMLUListElement, players: readonly string[]): void {
  ul.replaceChildren();
  for (let i = 0; i < MAX_PLAYERS; i++) {
    const li = document.createElement('li');
    li.textContent = players[i] ?? '\u00a0';
    ul.appendChild(li);
  }
}

export function createMultiView(overlay: GameOverlayHost, toast: ToastManager): MultiViewHandle {
  const root = document.createElement('div');

  let playerName = sessionStorage.getItem('player') ?? 'Anonymous';
  let clientId = '';
  let activeSlot: ActiveSlotContext | null = null;
  let playerBadgeTimer: number | null = null;
  let gameInProgress = false;
  let disposed = false;

  // Badge "Connecté en tant que"
  const playerBadge = document.createElement('div');
  playerBadge.id = 'popup-show-player';
  const badgeLabel = document.createElement('div');
  badgeLabel.textContent = 'Connecté en tant que';
  const badgeName = document.createElement('div');
  badgeName.id = 'show-player';
  playerBadge.append(badgeLabel, badgeName);

  const showPlayerBadge = (): void => {
    badgeName.textContent = playerName;
    playerBadge.style.opacity = '1';
    if (playerBadgeTimer !== null) {
      window.clearTimeout(playerBadgeTimer);
    }
    playerBadgeTimer = window.setTimeout(() => {
      playerBadge.style.opacity = '0';
      playerBadgeTimer = null;
    }, 3000);
  };

  // Gestion des modales
  const updateBodyModalState = (): void => {
    const hasOpen =
      loginPopup.classList.contains('popup-show') ||
      createPopup.classList.contains('popup-show') ||
      joinPopup.classList.contains('popup-show') ||
      gameInProgress;
    document.body.classList.toggle('has-modal', hasOpen);
  };

  const setPopupOpen = (popup: HTMLElement, open: boolean): void => {
    popup.classList.toggle('popup-show', open);
    updateBodyModalState();
  };

  // Popup Login
  const loginPopup = document.createElement('div');
  loginPopup.id = 'popup-login';
  loginPopup.className = 'popup';
  const loginContent = document.createElement('div');
  loginContent.className = 'popup-content purple';
  const loginClose = document.createElement('div');
  loginClose.className = 'popup-close';
  const loginHeading = document.createElement('h1');
  loginHeading.textContent = 'Choix de pseudo';
  const usernameInput = document.createElement('input');
  usernameInput.id = 'username';
  usernameInput.type = 'text';
  usernameInput.name = 'player_name';
  usernameInput.placeholder = 'Mon pseudo';
  usernameInput.maxLength = 16;
  const loginAction = document.createElement('div');
  loginAction.id = 'action-login';
  loginAction.className = 'popup-action';
  loginAction.textContent = "C'est parti!";
  loginContent.append(loginClose, loginHeading, usernameInput, loginAction);
  loginPopup.appendChild(loginContent);

  // Popup Create
  const arenaConfig = loadArenaFormConfig();

  const createPopup = document.createElement('div');
  createPopup.id = 'popup-create';
  createPopup.className = 'popup';
  const createContent = document.createElement('div');
  createContent.className = `popup-content ${arenaConfig.color}`;
  const createClose = document.createElement('div');
  createClose.className = 'popup-close';
  const createHeading = document.createElement('h1');
  createHeading.textContent = 'Nouvelle partie';
  const titleInput = document.createElement('input');
  titleInput.id = 'game-title';
  titleInput.type = 'text';
  titleInput.name = 'title';
  titleInput.placeholder = 'Titre';
  titleInput.maxLength = MAX_TITLE_LENGTH;
  titleInput.value = arenaConfig.title;
  titleInput.addEventListener('input', () => {
    arenaConfig.title = titleInput.value;
    saveArenaFormConfig(arenaConfig);
  });

  let selectedColor: SlotColor = arenaConfig.color;
  const colorGroup = document.createElement('div');
  for (const option of COLOR_OPTIONS) {
    const radio = document.createElement('input');
    radio.id = `c_${option.value}`;
    radio.type = 'radio';
    radio.className = option.value;
    radio.name = 'color';
    radio.checked = option.value === selectedColor;
    radio.addEventListener('click', () => {
      selectedColor = option.value;
      arenaConfig.color = option.value;
      saveArenaFormConfig(arenaConfig);
      if (activeSlot) {
        activeSlot.color = option.value;
      }
      createContent.className = `popup-content ${option.value}`;
    });

    const label = document.createElement('label');
    label.htmlFor = radio.id;
    const swatch = document.createElement('span');
    swatch.textContent = option.label;
    label.appendChild(swatch);

    colorGroup.append(radio, label);
  }

  const chainInput = document.createElement('input');
  chainInput.type = 'checkbox';
  chainInput.id = 'chain';
  chainInput.checked = arenaConfig.chain;
  chainInput.addEventListener('change', () => {
    arenaConfig.chain = chainInput.checked;
    saveArenaFormConfig(arenaConfig);
  });
  const chainLabel = document.createElement('label');
  chainLabel.htmlFor = 'chain';
  const chainText = document.createElement('span');
  chainText.textContent = 'Chain';
  chainLabel.appendChild(chainText);

  const robotInput = document.createElement('input');
  robotInput.type = 'checkbox';
  robotInput.id = 'robot';
  robotInput.checked = arenaConfig.robot;
  robotInput.addEventListener('change', () => {
    arenaConfig.robot = robotInput.checked;
    saveArenaFormConfig(arenaConfig);
  });
  const robotLabel = document.createElement('label');
  robotLabel.htmlFor = 'robot';
  const robotText = document.createElement('span');
  robotText.textContent = 'Robot';
  robotLabel.appendChild(robotText);

  const createAction = document.createElement('div');
  createAction.id = 'action-create';
  createAction.className = 'popup-action';
  createAction.textContent = 'Créer';

  createContent.append(
    createClose,
    createHeading,
    titleInput,
    colorGroup,
    chainInput,
    chainLabel,
    robotInput,
    robotLabel,
    createAction,
  );
  createPopup.appendChild(createContent);

  // Popup Join / Salle d'attente
  const joinPopup = document.createElement('div');
  joinPopup.id = 'popup-join';
  joinPopup.className = 'popup';
  const joinContent = document.createElement('div');
  joinContent.className = 'popup-content yellow';
  const joinClose = document.createElement('div');
  joinClose.className = 'popup-close';
  const joinTitle = document.createElement('h1');
  joinTitle.textContent = 'Non défini';
  const joinPlayers = document.createElement('ul');
  joinPlayers.id = 'popup-players';
  buildPlayerList(joinPlayers, []);
  const waitPlayers = document.createElement('div');
  waitPlayers.id = 'wait_players';
  waitPlayers.textContent = 'En attente de joueurs';
  const startAction = document.createElement('div');
  startAction.id = 'action-start';
  startAction.className = 'popup-action';
  startAction.textContent = 'Démarrer';
  startAction.style.visibility = 'hidden';

  joinContent.append(joinClose, joinTitle, joinPlayers, waitPlayers, startAction);
  joinPopup.appendChild(joinContent);

  // Grille des 12 slots
  const cardsSection = document.createElement('section');
  cardsSection.className = 'cards';
  const slotElements: { card: HTMLDivElement; title: HTMLHeadingElement; list: HTMLUListElement; state: SlotData['state'] }[] = [];

  const updateSlotUI = (slot: SlotData): void => {
    const slotUi = slotElements[slot.id];
    if (!slotUi) return;

    slotUi.state = slot.state;
    const classes = ['slot-card', `state-${slot.state}`];
    if (slot.state === 'join' && slot.color) {
      classes.push(slot.color);
    }
    slotUi.card.className = classes.join(' ');

    switch (slot.state) {
      case 'empty':
        slotUi.title.textContent = 'Emplacement libre';
        buildPlayerList(slotUi.list, []);
        break;
      case 'config':
        slotUi.title.textContent = 'Configuration';
        buildPlayerList(slotUi.list, slot.players);
        break;
      case 'join':
      case 'full':
      case 'run':
        slotUi.title.textContent = slot.title ?? 'Partie';
        buildPlayerList(slotUi.list, slot.players);
        break;
    }

    if (joinPopup.classList.contains('popup-show') && activeSlot?.id === slot.id) {
      const canStart = activeSlot.owner && slot.players.length >= 2;
      startAction.style.visibility = canStart ? 'visible' : 'hidden';
      waitPlayers.style.visibility = canStart || slot.state === 'full' ? 'hidden' : 'visible';

      joinTitle.textContent = slot.title ?? 'Non défini';
      buildPlayerList(joinPlayers, slot.players);
      joinContent.className = `popup-content ${slot.color ?? 'yellow'}`;

      if (slot.state === 'empty') {
        setPopupOpen(joinPopup, false);
        activeSlot = null;
      }
    }
  };

  // Client WebSocket Arena
  const handleArenaMessage = (data: ArenaServerMessage): void => {
    switch (data.cmd) {
      case 'connect':
        clientId = data.message ?? '';
        arenaClient.send({ cmd: 'list' });
        break;
      case 'auth':
        if (data.success) {
          setPopupOpen(loginPopup, false);
          sessionStorage.setItem('player', playerName);
          showPlayerBadge();
        } else {
          playerName = sessionStorage.getItem('player') ?? 'Anonymous';
          toast.show(data.message ?? 'Échec de connexion.');
        }
        break;
      case 'list':
        for (const slot of data.payload) {
          updateSlotUI(slot);
        }
        break;
      case 'update':
        updateSlotUI(data.payload);
        break;
      case 'own':
        if (data.success) {
          if (activeSlot) {
            activeSlot.owner = true;
          }
          setPopupOpen(createPopup, true);
        } else {
          activeSlot = null;
          toast.show(data.message ?? 'Impossible de créer cette partie.');
        }
        break;
      case 'set':
        if (data.success) {
          setPopupOpen(createPopup, false);
          setPopupOpen(joinPopup, true);
        } else {
          toast.show(data.message ?? 'Erreur lors de la configuration.');
        }
        break;
      case 'join':
        if (data.success) {
          setPopupOpen(joinPopup, true);
        } else {
          activeSlot = null;
          toast.show(data.message ?? 'Impossible de rejoindre ce salon.');
        }
        break;
      case 'dismiss':
        if (data.success) {
          setPopupOpen(createPopup, false);
          setPopupOpen(joinPopup, false);
          activeSlot = null;
        } else {
          toast.show(data.message ?? 'Erreur lors de la fermeture du salon.');
        }
        break;
      case 'start':
        if (data.success) {
          setPopupOpen(joinPopup, false);
          gameInProgress = true;
          updateBodyModalState();

          const transport = new WebSocketGameTransport();
          const connectScreen = new ConnectScreen(clientId, transport, (msg) => {
            toast.show(msg);
          });
          overlay.launch(connectScreen, () => {
            gameInProgress = false;
            activeSlot = null;
            updateBodyModalState();
          });
        } else {
          toast.show(data.message ?? 'Impossible de démarrer la partie.');
        }
        break;
    }
  };

  const arenaClient = new ArenaWebSocketClient({
    onOpen: () => {
      arenaClient.send({ cmd: 'connect', name: playerName });
    },
    onClose: () => {
      if (disposed) {
        return;
      }
      // Le serveur libère le salon associé à la session Arena fermée : on réinitialise l'état local
      if (!gameInProgress) {
        setPopupOpen(createPopup, false);
        setPopupOpen(joinPopup, false);
        activeSlot = null;
      }
    },
    onError: (msg) => {
      toast.show(msg);
    },
    onMessage: handleArenaMessage,
  });

  for (let i = 0; i < NB_SLOTS; i++) {
    const card = document.createElement('div');
    card.id = `slot${i}`;
    card.className = 'slot-card state-empty';
    const h1 = document.createElement('h1');
    h1.textContent = 'Emplacement libre';
    const ul = document.createElement('ul');
    buildPlayerList(ul, []);
    card.append(h1, ul);

    const slotEntry = { card, title: h1, list: ul, state: 'empty' as SlotData['state'] };
    slotElements.push(slotEntry);

    card.addEventListener('click', () => {
      if (activeSlot) {
        toast.show('Un salon est déjà sélectionné.');
        return;
      }

      if (slotEntry.state === 'empty') {
        activeSlot = { id: i, owner: false, color: selectedColor };
        if (!arenaClient.send({ cmd: 'own', idx: String(i) })) {
          activeSlot = null;
          arenaClient.reconnectNow();
        }
      } else if (slotEntry.state === 'join') {
        activeSlot = { id: i, owner: false, color: selectedColor };
        if (!arenaClient.send({ cmd: 'join', idx: String(i) })) {
          activeSlot = null;
          arenaClient.reconnectNow();
        }
      } else {
        toast.show('Ce salon n’est pas accessible.');
      }
    });

    cardsSection.appendChild(card);
  }
  root.appendChild(cardsSection);

  // Actions des modales
  loginAction.addEventListener('click', () => {
    const nextName = usernameInput.value.trim();
    playerName = nextName;
    arenaClient.send({ cmd: 'auth', name: nextName, anon: true });
  });

  usernameInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      loginAction.click();
    }
  });

  loginClose.addEventListener('click', () => {
    setPopupOpen(loginPopup, false);
    showPlayerBadge();
  });

  createAction.addEventListener('click', () => {
    const color = activeSlot?.color ?? selectedColor;
    const title = titleInput.value.trim();
    arenaConfig.title = titleInput.value;
    arenaConfig.color = color;
    arenaConfig.chain = chainInput.checked;
    arenaConfig.robot = robotInput.checked;
    saveArenaFormConfig(arenaConfig);
    arenaClient.send({
      cmd: 'set',
      title,
      color,
      chain: arenaConfig.chain,
      robot: arenaConfig.robot,
    });
  });

  titleInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') {
      createAction.click();
    }
  });

  createClose.addEventListener('click', () => {
    if (!arenaClient.send({ cmd: 'dismiss' })) {
      setPopupOpen(createPopup, false);
      activeSlot = null;
      arenaClient.reconnectNow();
    }
  });

  joinClose.addEventListener('click', () => {
    if (!arenaClient.send({ cmd: 'dismiss' })) {
      setPopupOpen(joinPopup, false);
      activeSlot = null;
      arenaClient.reconnectNow();
    }
  });

  startAction.addEventListener('click', () => {
    arenaClient.send({ cmd: 'start' });
  });

  // Initialisation pseudo + connexion WebSocket
  if (sessionStorage.getItem('player')) {
    showPlayerBadge();
  } else {
    setPopupOpen(loginPopup, true);
  }
  arenaClient.connect('/fb/multi/websocket/arena');

  return {
    element: root,
    overlays: [playerBadge, loginPopup, createPopup, joinPopup],
    openLogin(): void {
      usernameInput.value = playerName === 'Anonymous' ? '' : playerName;
      setPopupOpen(loginPopup, true);
    },
    dispose(): void {
      disposed = true;
      if (playerBadgeTimer !== null) {
        window.clearTimeout(playerBadgeTimer);
        playerBadgeTimer = null;
      }
      arenaClient.disconnect();
      playerBadge.remove();
      loginPopup.remove();
      createPopup.remove();
      joinPopup.remove();
      document.body.classList.remove('has-modal');
    },
  };
}
