const albums = [
  {name:'Understory: Live at the Village Vanguard', artist:'Ben Wendel', cover:'understory.jpg', id:'1070383402', tracks:['Lu', 'Proof']},
  {name:'You Me Bullets Love', artist:'The Bombay Royale', cover:'you-me-bullets-love.jpg', id:'1134246551', tracks:['Monkey Fight Snake', 'You Me Bullets Love']},
];

function art(a) { return `<img class="art" src="assets/${a.cover}" alt="">`; }
function albumView(a) {
  return `<div class="album">${art(a)}<div><h2>${a.name}</h2><p class="artist">${a.artist}</p>
    <ol aria-label="Opening tracks">${a.tracks.map((t,i)=>`<li><span class="track-no">0${i+1}</span>${t}</li>`).join('')}</ol></div></div>`;
}

// Each row is checked by the same event that changes the player.
const switchSteps = {
  request: 'Request Ben Wendel from Home.',
  switch: 'Tap The Bombay Royale and cancel the Ben Wendel visit.',
  discard: 'Ignore Ben Wendel’s reply and stay on the shelf.',
  open: 'Open The Bombay Royale when its tracks and cover are ready.',
};
const tapSteps = {
  request: 'Open Ben Wendel’s route and show its skeleton.',
  open: 'Fill the album page when the tracks arrive.',
};
const studySteps = {
  launch: [
    {request:'Show placeholders while the feed loads.', feed:'Mount the shelf as soon as the feed arrives.', covers:'Fill in the covers on the mounted shelf.'},
    {request:'Keep the launch mark on screen.', feed:'Receive the feed and start decoding covers offscreen.', covers:'Reveal Home with its opening covers ready.'},
  ],
  navigation: [tapSteps, {request:'Request Ben Wendel and keep Home interactive.', open:'Open the album and update its URL together.'}],
  interruption: [tapSteps, switchSteps],
  artwork: [
    {request:'Open the album route with placeholders.', tracks:'Show the tracks beside an empty cover slot.', covers:'Fill the slot with the finished cover.'},
    {request:'Start loading the album from its sleeve.', tracks:'Receive the tracks and give the cover 300 ms.', preview:'Open the album with its ThumbHash preview.', covers:'Replace the preview with the decoded cover.'},
  ],
  return: [
    {back:'Go back and rebuild Home with placeholders.', refresh:'Show the refreshed shelf at its starting position.'},
    {back:'Reveal the same shelf at its saved position.', refresh:'Update the changed record and preserve the scroll position.'},
  ],
};

function mountPairStudy(section) {
  const chapter = {id: section.id, name: section.dataset.name, action: section.dataset.action};
  const automaticSwitch = chapter.id === 'interruption';
  section.insertAdjacentHTML('beforeend', `
    <div class="pair-driver"><div class="driver-copy"><strong>Both players<span class="run-state" hidden> · Running</span></strong>
    <p class="driver-note" role="status"></p></div>
    <button type="button" class="action drive"></button></div>
    <section class="pair" aria-label="Compare loading policies">${['Open on tap','Open when ready'].map((name,i) => playerMarkup(name,i)).join('')}</section>
    ${chapter.id==='launch'?`<p class="cache-detail">The Worker checks isolate memory first, then shared KV. A 45-minute-old feed can be served during a background refresh. At 24 hours the next visit waits for fresh data.</p>`:''}
    ${chapter.id==='launch'?'<button type="button" class="warm-visit" hidden>Open Home with a warm cache</button>':''}`);

  const [left,right] = section.querySelectorAll('.policy');
  const drive = section.querySelector('.drive');
  const warmVisit = section.querySelector('.warm-visit');
  const timers = new Set();
  const runState = section.querySelector('.run-state');
  let hasStarted = false;
  let pending = null;
  let requestNumber = 0;
  const firstAlbum = albums[0];

  function playerMarkup(name,side) {
    const retained = chapter.id === 'return';
    const showSwitch = automaticSwitch && side === 1;
    const pointer = '<span class="tap-gesture" aria-hidden="true"><svg viewBox="-12 -13 26 28"><path d="M-4 1v-9a2 2 0 0 1 4 0v5a1.7 1.7 0 0 1 3.4 0v1a1.6 1.6 0 0 1 3.2 0v1a1.5 1.5 0 0 1 3 0v5c0 5-2.5 7.5-6 7.5h-2c-2.2 0-3.5-1-5.1-3L-8 2.8C-9.5.7-7.4-1.4-5.6.2L-4 1Z"/></svg></span>';
    return `<article class="policy"><h3 class="policy-name">${name}</h3><div class="player">
      <div class="player-head"><h4>Home</h4><code class="route">/</code></div><div class="screen">
      <div class="mini-shelf${retained?' long-shelf':''}" data-view="home">${albums.map((a,i) => `<button disabled type="button" data-choice="${i}" aria-label="Choose ${a.artist} instead">
        <span class="jacket"><span class="disc-carriage" aria-hidden="true"><i class="vinyl"></i></span>${art(a)}${showSwitch && i===1 ? pointer : ''}</span>
        ${showSwitch ? `<span class="selection-state">${i===0?'Cancelled':'Loading'}</span>` : ''}
        <span class="artist-name">${a.artist}</span>${side===1?'<span class="switch-hint">Switch ↗</span>':''}</button>`).join('')}
        ${retained?'<figure class="tail"><img src="assets/shelf-before-refresh.jpg" alt=""><figcaption>Aped Flair &amp; Hijacked Ideas</figcaption></figure>':''}</div>
      <div class="empty-album" data-view="loading" inert role="img" aria-label="Loading placeholders"><span class="empty-cover"></span><span class="bones"><i></i><i></i><i></i></span></div>
      <div data-view="launch" class="launch-mark" role="img" aria-label="Bafle launch mark" inert></div>
      <div data-view="closed" class="closed-player" inert>Player closed</div>
      <div data-view="ready" inert></div></div></div><div class="policy-caption"><ol class="study-checklist" role="list" aria-label="${name} steps" tabindex="-1"></ol>
      ${retained?'<output class="offset"></output>':''}</div></article>`;
  }

  function checklistRows(steps) {
    return Object.entries(steps).map(([event,label]) =>
      `<li data-event="${event}"><span class="step-mark" aria-hidden="true"></span><span><span class="step-state">Pending. </span>${label}</span></li>`
    ).join('');
  }
  function check(player,event) {
    const row = player.querySelector(`[data-event="${event}"]`);
    row.classList.add('done');
    row.querySelector('.step-state').textContent = 'Completed. ';
  }
  function resetLists() {
    [left,right].forEach((player,side) => {
      player.querySelector('.study-checklist').innerHTML = checklistRows(studySteps[chapter.id][side]);
    });
  }
  function narrate(note) {
    section.querySelector('.driver-note').textContent = note;
  }
  function run() {
    reset();
    hasStarted = true;
    drive.innerHTML = '<span class="retry-mark" aria-hidden="true">↻</span> Retry';
    drive.setAttribute('aria-label','Retry · ' + chapter.name);
    if (warmVisit) warmVisit.hidden = true;
    switch (chapter.id) {
      case 'launch': firstLoad(); break;
      case 'return': backHome(); break;
      case 'artwork': lateCover(); break;
      default: albumTap();
    }
  }
  drive.onclick = run;
  function later(ms, fn) {
    section.setAttribute('data-running','');
    runState.hidden = false;
    const timer = setTimeout(() => {
      timers.delete(timer);
      fn();
      if (!timers.size) {
        section.removeAttribute('data-running');
        runState.hidden = true;
      }
    }, ms);
    timers.add(timer);
  }
  function view(player, state, album, event) {
    const url = album ? '/album/' + album.id : state === 'closed' ? '—' : '/';
    player.querySelector('.route').textContent = url;
    player.querySelector('.player-head h4').textContent = album ? 'Album' : state === 'closed' ? 'Bafle' : 'Home';
    for (const layer of player.querySelectorAll('[data-view]')) {
      layer.inert = layer.dataset.view !== state;
      layer.classList.toggle('on-screen', !layer.inert);
    }
    if (event) check(player,event);
  }

  function albumPage(player, album, event, cover) {
    const panel = player.querySelector('[data-view="ready"]');
    panel.innerHTML = albumView(album);
    if (cover) panel.querySelector('img').src = cover;
    view(player,'ready',album,event);
  }
  function home(player, event) {view(player,'home',null,event);}
  function standby() {
    home(left);
    home(right);
  }
  function chooseOnRight(i, allowSwitch) {
    pending = {id:++requestNumber, album:albums[i]};
    right.querySelectorAll('[data-choice]').forEach((sleeve,j)=>{
      sleeve.classList.toggle('pending', i===j);
      sleeve.disabled = !allowSwitch || i===j;
    });
    return pending;
  }
  function finishRight(request) {
    if (request !== pending) return;
    pending = null;
    const hadFocus = right.querySelector('.mini-shelf').contains(document.activeElement);
    albumPage(right,request.album,'open');
    if (hadFocus) drive.focus({preventScroll:true});
  }
  function firstReply(first) {
    albumPage(left,first.album,'open');
    if (pending === first) {
      finishRight(first);
      narrate('Both players have Ben Wendel. Only the player on the right kept Home available during the wait.');
    } else if (pending) {
      home(right,'discard');
    }
  }
  function albumTap() {
    const first = chooseOnRight(0,!automaticSwitch);
    view(left,'loading',firstAlbum,'request');
    home(right,'request');
    narrate('Both players requested Ben Wendel at the same instant.');
    if (automaticSwitch) {
      later(1000, () => right.classList.add('aiming'));
      later(1900, () => {
        right.classList.add('switched');
        switchAlbum(1);
      });
    }
    later(automaticSwitch ? 3600 : 2300, () => firstReply(first));
  }
  function switchAlbum(i) {
    if (!automaticSwitch) {
      right.querySelector('.study-checklist').innerHTML = checklistRows(switchSteps);
      check(right,'request');
    }
    const replacement = chooseOnRight(i,false);
    home(right,'switch');
    narrate('The second tap switches the right player from Ben Wendel to The Bombay Royale. The left player is already on Ben Wendel’s route.');
    later(automaticSwitch ? 3000 : 2300, ()=>{
      finishRight(replacement);
      narrate('The left player opened Ben Wendel. The right player opened The Bombay Royale after the second tap.');
    });
  }
  right.querySelectorAll('[data-choice]').forEach((sleeve,i)=>sleeve.onclick=()=>{
    if (!pending || sleeve.disabled) return;
    const usedKeyboard = sleeve.matches(':focus-visible');
    switchAlbum(i);
    if (usedKeyboard) right.querySelector('.study-checklist').focus({preventScroll:true});
  });

  function firstLoad(warm=false) {
    if (warm) resetLists();
    view(left,'loading',null,'request');
    view(right,'launch',null,'request');
    narrate(warm ? 'A new Worker isolate reads the fresh feed from shared KV and warms its own memory.' :
      'The Worker has no cached feed. It requests albums, artists and playlists from the Music Service in parallel.');
    later(warm ? 500 : 1750, ()=>{
      home(left,'feed');
      left.classList.add('covers-loading');
      view(right,'launch',null,'feed');
      narrate(warm ? 'Both browsers received the cached feed. Each still prepares its own images.' :
        'The Worker saves the first responses in memory and schedules a write to shared KV as it replies.');
      later(260, ()=>{
        left.classList.remove('covers-loading');
        home(left,'covers');
        home(right,'covers');
        warmVisit.disabled = false;
        warmVisit.textContent = 'Open Home with a warm cache';
        warmVisit.hidden = false;
      });
    });
  }
  function lateCover() {
    chooseOnRight(0,false);
    view(left,'loading',firstAlbum,'request');
    home(right,'request');
    narrate('Both players requested the same album. Its cover is slower than its tracks.');
    later(1600, ()=>{
      albumPage(left,firstAlbum,'tracks');
      left.classList.add('missing-art');
      home(right,'tracks');
      later(300, ()=>{
        pending=null;
        albumPage(right,firstAlbum,'preview','assets/understory-thumbhash.png');
        later(1750, ()=>{
          left.classList.remove('missing-art');
          right.querySelector('[data-view="ready"] img').src='assets/'+firstAlbum.cover;
          check(left,'covers');
          check(right,'covers');
          narrate('Both covers have arrived. The tracks were already available in both players.');
        });
      });
    });
  }

  function shelfOffset(player) {
    const shelf=player.querySelector('.mini-shelf');
    player.querySelector('.offset').textContent='Shelf position · '+Math.round(shelf.scrollLeft)+' px';
  }
  function backHome() {
    view(left,'loading',null,'back');
    const old=left.querySelector('.mini-shelf');
    const rebuilt=old.cloneNode(true);
    old.replaceWith(rebuilt); rebuilt.onscroll=()=>shelfOffset(left); rebuilt.scrollLeft=0; shelfOffset(left);
    home(right,'back');
    narrate('Both players are refreshing Home. You can already scroll the shelf on the right.');
    later(2000,()=>{
      for (const player of [left,right]) {
        const tail=player.querySelector('.tail');
        tail.querySelector('img').src='assets/shelf-after-refresh.jpg';
        tail.querySelector('figcaption').textContent='AYV Sunset Trajectory';
      }
      home(left,'refresh');
      home(right,'refresh');
      narrate('The refresh finished in both players. Only the shelf on the right kept its position.');
    });
  }
  function reset() {
    resetLists();
    timers.forEach(clearTimeout);timers.clear();pending=null;requestNumber=0;
    for (const player of [left,right]) {
      player.classList.remove('covers-loading','missing-art');
      for (const sleeve of player.querySelectorAll('[data-choice]')) {
        sleeve.disabled=true;sleeve.classList.remove('pending');
      }
    }
    right.classList.remove('aiming','switched');
    if (chapter.id==='launch') {
      for (const player of [left,right]) view(player,'closed',null);
      narrate('Open Home to request the first shelf.');
    } else if (chapter.id==='return') {
      for(const player of [left,right]) {
        albumPage(player,firstAlbum);
        const shelf=player.querySelector('.mini-shelf');
        const tail=shelf.querySelector('.tail');
        tail.querySelector('img').src='assets/shelf-before-refresh.jpg';tail.querySelector('figcaption').textContent='Aped Flair & Hijacked Ideas';
        shelf.tabIndex=0;shelf.setAttribute('role','region');shelf.setAttribute('aria-label','Scrollable Home shelf');
        shelf.scrollLeft=38;shelf.onscroll=()=>shelfOffset(player);shelfOffset(player);
      }
      narrate('Use Back once to return to Home in both players.');
    } else {
      standby();
      narrate('Tap the cover to open the same album in both players.');
    }
  }
  reset();
  if (['navigation','interruption','artwork'].includes(chapter.id)) {
    drive.insertAdjacentHTML('afterbegin',art(firstAlbum));
  }
  drive.append(chapter.action);
  if (warmVisit) {
    warmVisit.onclick = () => {
      warmVisit.disabled = true;
      warmVisit.textContent = 'Opening Home…';
      firstLoad(true);
    };
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      if (!hasStarted) run();
    });
    observer.observe(drive);
  }
}

document.querySelectorAll('.pair-study').forEach(mountPairStudy);
