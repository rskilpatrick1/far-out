// Included inside the sky engine only by the --ios build.
device = (() => {
  const send = (action, payload = {}) => window.webkit.messageHandlers.farOut.postMessage({action, ...payload});
  const settings = {night:false, haptics:true, favorites:[]};
  const save = () => send("settings",{state:settings});
  const tap = () => { if (settings.haptics) send("tap"); };
  const sheet = $("ios-sheet");
  let noticeTimer;
  function notice(text) {
    const status = $("device-status");
    status.textContent = text;
    status.hidden = false;
    clearTimeout(noticeTimer);
    noticeTimer = setTimeout(()=>{status.hidden=true;},5000);
  }
  const button = (id, text, action) => {
    const b = document.createElement("button");
    b.id = id;
    b.textContent = text;
    b.onclick = action;
    return b;
  };
  function applySettings() {
    document.documentElement.classList.toggle("night",settings.night);
    for (const k of ["night","haptics"]) $(k).setAttribute("aria-pressed",settings[k]);
    for (const b of document.querySelectorAll(".bookmark")) {
      const on = settings.favorites.some(f=>f.key === b.dataset.key);
      b.setAttribute("aria-pressed",on);
      b.textContent = on ? "★ Saved" : "☆ Save";
    }
  }
  for (const k of ["night","haptics"]) $(k).onclick = () => {
    settings[k] = !settings[k];
    applySettings();
    save();
    tap();
  };
  function resumeFavorite(f) {
    if ((f.kind === "far" && !far.ready) || $("free").disabled) {
      $("saved-note").textContent = "The catalog is still loading. Try again in a moment.";
      return;
    }
    sheet.close();
    if (f.kind === "planet") return openWorld(f.id);
    if (!started) begin("favorite");
    if (f.kind === "pattern") {
      const c = cons.find(c=>c.id===f.id);
      if (c) return selectPattern(c);
    } else {
      const i = f.hip ? byHip.get(f.hip) : f.id;
      if (Number.isInteger(i) && label(i) === f.name) return selectObject(i);
    }
    tab("star");
    $("q").value = f.name;
    searchSky();
  }
  function savedList() {
    const list = $("saved-list"), note = document.createElement("p");
    note.id = "saved-note";
    if (!settings.favorites.length) note.textContent = "Choose Save on a star, constellation, planet or galaxy to keep it here.";
    list.replaceChildren(note);
    settings.favorites.forEach((f,k)=>{
      const row = document.createElement("div"), kind = document.createElement("small");
      row.className = "saved-row";
      kind.textContent = f.type;
      const open = button("favorite-"+k,f.name,()=>resumeFavorite(f));
      open.append(kind);
      const remove = button("remove-"+k,"×",()=>{
        settings.favorites.splice(k,1);
        save(); applySettings(); savedList();
      });
      remove.setAttribute("aria-label","Remove "+f.name);
      row.append(open,remove);
      list.append(row);
    });
  }
  function bookmark(id, parent) {
    let item;
    const b = button(id,"☆ Save",()=>{
      if (!item) return;
      const index = settings.favorites.findIndex(f=>f.key===item.key);
      if (index >= 0) settings.favorites.splice(index,1);
      else settings.favorites.unshift(item);
      save(); applySettings(); tap();
    });
    b.className = "bookmark";
    parent.append(b);
    return (kind,id,name,type,hip=0) => {
      const key = kind+":"+(hip ? "hip"+hip : id);
      item = {kind,id,name,type,hip,key};
      b.dataset.key = key;
      b.setAttribute("aria-label","Favorite "+name);
      applySettings();
    };
  }
  const card = bookmark("save-card",$("card").querySelector(".row"));
  const pattern = bookmark("save-pattern",$("p-con"));
  const planet = bookmark("save-world",$("world-sound").parentNode);
  new MutationObserver(()=>{
    const w = solarSystem.worlds.find(w=>w.name===$("world-name").textContent);
    if (w) planet("planet",w.i,w.name,"Planet");
  }).observe($("world-name"),{childList:true});
  $("world-sound").addEventListener("click",tap);
  $("chear").addEventListener("click",tap);
  const tools = button("ios-tools","",()=>{
    savedList(); sheet.showModal(); sheet.scrollTop = 0;
  });
  tools.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M2 6h4m5 0h11M2 17h11m5 0h4"/><circle cx="8.5" cy="6" r="2.5"/><circle cx="15.5" cy="17" r="2.5"/></svg>';
  tools.setAttribute("aria-label","Sky tools and favorites");
  $("tr").append(tools);
  $("tools-x").onclick = () => sheet.close();
  $("ios-info").onclick = () => { sheet.close(); $("abt").click(); };
  $("gps").hidden = false;
  $("gps").textContent = "Use my location";
  $("gps").onclick = () => {
    $("pmsg").textContent = "Finding your location…";
    send("location");
  };
  $("place").addEventListener("close",()=>send("stop"));
  function locationFor(data) {
    return {lat:data.lat, lon:data.lon, short:"My location", full:"My location",
      tz:safeZone(Intl.DateTimeFormat().resolvedOptions().timeZone,data.lon)};
  }

  // Live mode temporarily substitutes the actual observer and clock. Never save this fix.
  let previous, observed = false, nextSky = 0, nextLabel = 0;
  const live = $("live"), output = $("live-output");
  function start() {
    if ($("free").disabled || touring || outOn || !live.hidden) return;
    sheet.close();
    initAudio();
    live.hidden = false;
    $("identify").hidden = $("aim").hidden = false;
    $("identify").disabled = true;
    $("direction").textContent = "";
    output.textContent = "Finding your location and true north…";
    send("point");
  }
  const point = button("point","Point at the sky",start);
  point.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5"/><path d="M12 1v5m0 12v5M1 12h5m12 0h5"/><circle cx="12" cy="12" r="1.5"/></svg>Point at the sky';
  $("intro").append(point);
  $("follow").onclick = start;
  function end() {
    send("stop");
    live.hidden = true;
    if (!previous) return;
    PLACE = previous.place;
    tonight();
    paintPlace();
    cam.U = ZEN;
    cam.f = previous.direction || groundLook();
    cam.fov = previous.fov;
    previous = null;
    observed = false;
    if (!started) $("sub").textContent = dateText;
    else say("");
  }
  $("end-live").onclick = end;
  function pointFrom(data) {
    if (live.hidden) return;
    previous = {place:PLACE,direction:grounded ? cam.f : null,fov:grounded ? cam.fov : 72};
    journey(); runs.earth++; leaving = null;
    stopMusic(); tab(""); showCard(-1); say(""); setMode("look");
    focus = null;
    vel = hold = 0;
    grounded = true;
    PLACE = locationFor(data);
    nextSky = nextLabel = 0;
    tonight(Date.now());
    Object.assign(cam,{p:[0,0,0],g:1,rho:Math.PI/2,fov:62,U:ZEN,f:NORTH});
    output.textContent = "Aim the back of your device at the sky.";
  }
  function orient({forward,up,uncertain}) {
    if (!previous || live.hidden) return;
    const time = Date.now();
    if (time >= nextSky) { tonight(time); nextSky = time+15000; }
    const vector = ([n,w,z]) => norm(add(add(mul(NORTH,n),EAST,-w),ZEN,z));
    cam.f = vector(forward);
    cam.U = vector(up);
    if (!observed) { observed = true; $("identify").disabled = false; }
    if (time >= nextLabel) {
      const altitude = Math.round(alt(cam.f));
      $("direction").textContent = (uncertain ? "≈ " : "")+Math.round(az(cam.f))%360+"° · "+Math.abs(altitude)+"° "+(altitude < 0 ? "down":"up");
      nextLabel = time+250;
    }
  }
  $("identify").onclick = () => {
    if (!observed) return;
    if (alt(cam.f)<0) { output.textContent = "Aim above the horizon."; return; }
    initAudio();
    const world = solarSystem.worlds.find(w=>planets[w.i].dir && dot(planets[w.i].dir,cam.f) > .9994 && alt(planets[w.i].dir)>0);
    if (world) {
      output.textContent = world.name+" · Planet";
      tone(S.sol,0,.78,world);
      tap();
      return;
    }
    const i = pick(W/2,CY,25);
    if (i<0) { output.textContent = "Center a star in the circle."; return; }
    output.textContent = label(i)+" · "+(groupOf(i)?.name || objectType(i));
    tone(i);
    rings.push({i,t:performance.now(),b:.6});
    tap();
  };

  // Draw the share card locally. It deliberately contains neither input date nor location.
  const share = button("share-light","Share image",()=>{
    const card = document.createElement("canvas");
    card.width = 1080; card.height = 1350;
    const ctx = card.getContext("2d"), g = ctx.createRadialGradient(540,565,10,540,565,830);
    g.addColorStop(0,"#324566"); g.addColorStop(.5,"#101e39"); g.addColorStop(1,"#040814");
    ctx.fillStyle=g; ctx.fillRect(0,0,1080,1350);
    for (let j=1;j<1000;j++) {
      const x=540+Math.sin(j*39)*((j*417)%900), y=565+Math.cos(j*39)*((j*417)%900);
      ctx.fillStyle=j%5 ? "#d0e4ff88" : "#ffcc9d";
      ctx.beginPath(); ctx.arc(x,y,1+j%3*.5,0,7); ctx.fill();
    }
    ctx.strokeStyle="#ffbf8ab0"; ctx.lineWidth=2;
    for (const r of [88,164,245,340]) { ctx.beginPath();ctx.arc(540,565,r,0,7);ctx.stroke(); }
    const glow=ctx.createRadialGradient(540,565,5,540,565,100);
    glow.addColorStop(0,"#fff9de"); glow.addColorStop(.18,"#ffc18c"); glow.addColorStop(1,"#ffbb8200");
    ctx.fillStyle=glow;ctx.fillRect(440,465,200,200);
    ctx.fillStyle="#fff4e8";ctx.textAlign="center";ctx.font="500 60px Jost, sans-serif";
    ctx.fillText("Far Out",540,126);
    ctx.font="500 84px Jost, sans-serif"; ctx.fillText(share.dataset.distance,540,1060,980);
    ctx.font="40px Jost, sans-serif";ctx.fillStyle="#ffbd92";
    ctx.fillText("My light has reached "+share.dataset.count+(share.dataset.count==="1" ? " star":" stars"),540,1146,970);
    ctx.fillStyle="#bacde7";ctx.font="30px Jost, sans-serif";
    ctx.fillText("Estimated from the Far Out star catalog",540,1260);
    send("share",{png:card.toDataURL().split(",")[1]});
  });
  share.hidden = true;
  $("p-light").append(share);
  $("lightForm").addEventListener("submit",()=>{share.hidden=true;},true);
  new MutationObserver(()=>{if ($("p-light").hidden) share.hidden=true;}).observe($("p-light"),{attributes:true,attributeFilter:["hidden"]});

  function receive(event,data) {
    switch (event) {
      case "state":
        settings.favorites = Array.isArray(data.favorites) ? data.favorites : [];
        settings.night = !!data.night;
        settings.haptics = data.haptics !== false;
        applySettings();
        if (data.probe) probe();
        break;
      case "location": if ($("place").open) pickPlace(locationFor(data)); break;
      case "point": pointFrom(data); break;
      case "attitude": orient(data); break;
      case "error":
        if ($("place").open) $("pmsg").textContent = data.message;
        else if (!live.hidden) {
          output.textContent = data.message;
          $("direction").textContent = "";
          $("identify").hidden = $("aim").hidden = true;
        } else notice(data.message);
        break;
      case "pause":
        if (!live.hidden) end();
        ac?.suspend();
        break;
      case "resume": if (ac?.state==="suspended") ac.resume(); break;
    }
  }
  async function probe() {
    const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
    try {
      for (let n=0;n<300 && !far.ready;n++) await wait(200);
      if (!far.ready || S.n!==109608 || !gl || gl.isContextLost()) throw Error("Sky failed: "+$("sub").textContent);
      const shot = async (name, settle = 4000) => {
        await wait(settle);
        // Hold the settled frame while simctl reads the display on a CPU renderer.
        const request = window.requestAnimationFrame;
        const pending = [];
        window.requestAnimationFrame = fn => -pending.push(fn);
        try {
          await wait(1000);
          send("probe", {result:"SHOT "+name});
          while (window.finishedShot !== name) {
            await wait(750);
            send("captureStatus");
          }
        } finally {
          window.requestAnimationFrame = request;
          pending.forEach(fn => window.requestAnimationFrame(fn));
        }
      };
      await shot("01-sky");
      $("planets").click();
      for (let n=0;n<80 && $("globe").style.opacity!=="1";n++) await wait(250);
      if ($("globe").style.opacity!=="1") throw Error("Planet failed: "+$("spin-hint").textContent);
      await shot("02-saturn");
      $("solar-close").click();
      $("free").click(); $("browse-cons").click();
      document.querySelector('[data-constellation="Ori"]').click();
      await shot("03-orion", 6500);
      $("members").click();
      [...$("matches").querySelectorAll("button")].find(b=>b.textContent.includes("Rigel")).click();
      await shot("04-rigel", 6500);
      document.querySelector('[data-p="light"]').click();
      $("bgo").click();
      await shot("05-light", 8500);
      send("probe",{result:"OK store captures complete"});
    } catch (error) { send("probe",{result:String(error)}); }
  }
  window.FarOutDevice = {receive};
  send("ready");
  return {
    card:i=>card(far.is(i) ? "far":"star",i,label(i),objectType(i),far.is(i) ? 0:S.hip[i]),
    pattern:c=>pattern("pattern",c.id,c.name,"Constellation"),
    light:(distance,count)=>{
      share.dataset.distance=distance;
      share.dataset.count=fmt(count);
      share.hidden=false;
    },
    tap,
  };
})();
