export interface ViewHandle {
  readonly element: HTMLElement;
  readonly overlays?: readonly HTMLElement[];
  dispose?(): void;
}

export function createAboutView(): ViewHandle {
  const wrapper = document.createElement('div');
  wrapper.id = 'content';

  const hero = document.createElement('img');
  hero.id = 'fbgr';
  hero.src = '/fb_graph.png';
  hero.alt = 'Frozen Bubble';
  wrapper.appendChild(hero);

  // Qu'est-ce que c'est ?
  const intro = document.createElement('section');
  const introTitle = document.createElement('h2');
  introTitle.textContent = "Qu'est-ce que c'est?";
  intro.appendChild(introTitle);

  const wiki = document.createElement('a');
  wiki.href = 'https://fr.wikipedia.org/wiki/Frozen_Bubble';
  wiki.target = '_blank';
  wiki.rel = 'noopener noreferrer';
  wiki.textContent = 'Frozen Bubble';

  const drMario = document.createElement('a');
  drMario.href = 'https://fr.wikipedia.org/wiki/Dr._Mario';
  drMario.target = '_blank';
  drMario.rel = 'noopener noreferrer';
  drMario.textContent = 'Dr. Mario';

  const candy = document.createElement('a');
  candy.href = 'https://fr.wikipedia.org/wiki/Candy_Crush_Saga';
  candy.target = '_blank';
  candy.rel = 'noopener noreferrer';
  candy.textContent = 'Candy Crush';

  const puzzle = document.createElement('a');
  puzzle.href = 'https://fr.wikipedia.org/wiki/Puzzle_Bobble';
  puzzle.target = '_blank';
  puzzle.rel = 'noopener noreferrer';
  puzzle.textContent = 'Puzzle Bubble';

  const official = document.createElement('a');
  official.href = 'http://www.frozen-bubble.org/';
  official.target = '_blank';
  official.rel = 'noopener noreferrer';
  official.textContent = 'site officiel';

  intro.append(
    wiki,
    ' est un jeu de "match 3" : L\'objectif est de regrouper 3 bulles ou plus de même couleur afin de les éliminer. C\'est le même concept de base que pour ',
    drMario,
    ' (match 4), ',
    candy,
    ' ou beaucoup plus proche, ',
    puzzle,
    '.',
    document.createElement('br'),
    'Frozen Bubble est un jeu développé en 2003 par Guillaume Cottenceau et qui a depuis été porté sur de nombreuses plateformes. Toutes les informations sur le jeu sont disponibles sur le ',
    official,
    '.',
    document.createElement('br'),
    'Cette version TypeScript reprend les différents modes proposés par Frozen Bubble 2.2.0 directement dans un navigateur.',
  );
  wrapper.appendChild(intro);

  // Comment jouer ?
  const howTo = document.createElement('section');
  const howToTitle = document.createElement('h2');
  howToTitle.textContent = 'Comment jouer?';
  howTo.appendChild(howToTitle);
  howTo.append('Utilisez le clavier ou le tactile.');

  const row1 = document.createElement('div');
  row1.className = 'controls';
  const kS = document.createElement('span');
  kS.textContent = 'S';
  row1.appendChild(kS);

  const row2 = document.createElement('div');
  row2.className = 'controls';
  const kW = document.createElement('span');
  kW.textContent = 'W';
  const kGap = document.createElement('span');
  kGap.textContent = '\u00a0';
  const kC = document.createElement('span');
  kC.textContent = 'C';
  row2.append(kW, kGap, kC);

  const legend = document.createElement('div');
  legend.className = 'center';
  legend.textContent = '[W/Z] = Tourner à gauche, [C] = Tourner à droite, [S] = Tirer';

  howTo.append(row1, row2, legend);
  wrapper.appendChild(howTo);

  // 3 modes de jeu
  const modes = document.createElement('section');
  const modesTitle = document.createElement('h2');
  modesTitle.textContent = '3 modes de jeu';
  modes.appendChild(modesTitle);

  const modeList: readonly { title: string; desc: string; img: string; alt: string }[] = [
    {
      title: 'Jeu solo',
      desc: '100 niveaux de difficulté progressive pour apprendre à maîtriser le jeu',
      img: '/fb_solo.jpg',
      alt: 'Illustration de jeu solo',
    },
    {
      title: 'Jeu local',
      desc: "A deux sur le même clavier ou seul contre l'ordinateur",
      img: '/fb_local.jpg',
      alt: 'Illustration de jeu en local',
    },
    {
      title: 'Jeu réseau',
      desc: "Le mode ultime, jusqu'à 5 joueurs en réseau",
      img: '/fb_multi.jpg',
      alt: 'Illustration de jeu en réseau',
    },
  ];

  for (const mode of modeList) {
    const block = document.createElement('div');
    block.className = 'mode';
    const h3 = document.createElement('h3');
    h3.textContent = mode.title;
    const span = document.createElement('span');
    span.textContent = mode.desc;
    const img = document.createElement('img');
    img.src = mode.img;
    img.alt = mode.alt;
    block.append(h3, span, img);
    modes.appendChild(block);
  }
  wrapper.appendChild(modes);

  // Auteurs
  const authors = document.createElement('section');
  const authorsTitle = document.createElement('h2');
  authorsTitle.textContent = 'Auteurs';
  authors.appendChild(authorsTitle);

  const authorList: readonly { name: string; role: string; href?: string }[] = [
    { name: 'Guillaume Cottenceau', role: 'Concept, développement Perl/SDL', href: 'http://zarb.org/~gc/' },
    { name: 'Alexis Younes', role: 'Design graphique', href: 'http://www.73lab.com/' },
    { name: 'Matthias le Bidan (Matths)', role: 'Sons et musique' },
    { name: 'Amaury Amblard-Ladurantie', role: 'Design graphique' },
    { name: 'Caroline Vic', role: 'Logo "Gorfou badass"', href: 'http://vicoline.tumblr.com/' },
    { name: 'Glenn Sanson', role: 'Développement JavaScript', href: 'https://zepr.fr' },
  ];

  for (const author of authorList) {
    const row = document.createElement('div');
    row.className = 'author';
    if (author.href) {
      const link = document.createElement('a');
      link.href = author.href;
      link.target = '_blank';
      link.rel = 'noopener noreferrer';
      link.textContent = author.name;
      row.appendChild(link);
    } else {
      const nameSpan = document.createElement('span');
      nameSpan.textContent = author.name;
      row.appendChild(nameSpan);
    }
    const roleSpan = document.createElement('span');
    roleSpan.textContent = author.role;
    row.appendChild(roleSpan);
    authors.appendChild(row);
  }
  wrapper.appendChild(authors);

  // Licence
  const license = document.createElement('section');
  const licenseTitle = document.createElement('h2');
  licenseTitle.textContent = 'Licence';
  license.append(licenseTitle, 'Cette version de Frozen Bubble est disponible sous licence GPL v3');
  wrapper.appendChild(license);

  return { element: wrapper };
}
