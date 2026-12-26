"use strict";

// Keep distances here in astronomical units. Only unit directions reach the star camera.
const solarSystem = (() => {
  const rad = Math.PI / 180, earth = 2;
  // JPL Approximate Positions, Table 1 (1800–2050). a, e, I, L, perihelion,
  // ascending node at J2000 followed by their rates per Julian century.
  // https://ssd.jpl.nasa.gov/planets/approx_pos.html
  const elements = [
    [.38709927,.20563593,7.00497902,252.2503235,77.45779628,48.33076593,
     .00000037,.00001906,-.00594749,149472.67411175,.16047689,-.12534081],
    [.72333566,.00677672,3.39467605,181.9790995,131.60246718,76.67984255,
     .0000039,-.00004107,-.0007889,58517.81538729,.00268329,-.27769418],
    [1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0,
     .00000562,-.00004392,-.01294668,35999.37244981,.32327364,0],
    [1.52371034,.0933941,1.84969142,-4.55343205,-23.94362959,49.55953891,
     .00001847,.00007882,-.00813131,19140.30268499,.44441088,-.29257343],
    [5.202887,.04838624,1.30439695,34.39644051,14.72847983,100.47390909,
     -.00011607,-.00013253,-.00183714,3034.74612775,.21252668,.20469106],
    [9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448,
     -.0012506,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794],
    [19.18916464,.04725744,.77263783,313.23810451,170.9542763,74.01692503,
     -.00196176,-.00004397,-.00242939,428.48202785,.40805281,.04240589],
    [30.06992276,.00859048,1.77004347,-55.12002969,44.96476227,131.78422574,
     .00026291,.00005105,.00035372,218.45945325,-.32241464,-.00508664],
  ];
  // Mean diameters (km) and orbital periods from JPL Planetary Physical Parameters.
  const worlds = [
    ["Mercury","mercury",4879,"88 days","#d0c3b9","Two trips around the Sun take about as long as one sunrise to the next on Mercury."],
    ["Venus","venus_atmosphere",12104,"225 days","#fff1c3","Venus spins backward. One turn on its axis takes longer than a trip around the Sun."],
    ["Earth","earth_daymap",12742,"365 days","#96d3ff","Every star you’ve played in tonight’s sky is seen from this moving point of blue."],
    ["Mars","mars",6779,"687 days","#ff9d77","A day on Mars lasts about 24 hours and 40 minutes. Its year is nearly twice as long as ours."],
    ["Jupiter","jupiter",139822,"11.9 years","#f7dab7","Eleven Earths could fit across Jupiter. Even at that size, it spins around in less than ten hours."],
    ["Saturn","saturn",116464,"29.4 years","#f9daa6","Each piece of ice in Saturn’s rings follows its own orbit. The inner rings race ahead of the outer ones."],
    ["Uranus","uranus",50724,"84 years","#aceff7","Uranus spins on its side. At either pole, summer brings about 42 Earth years of sunlight."],
    ["Neptune","neptune",49244,"165 years","#93b2ff","A year on Neptune lasts almost two human lifetimes. Sunlight takes more than four hours to get there."],
  ].map(([name,map,km,year,color,fact],i) => ({
    name, map, km, year, color, fact, i, type: i < 4 ? "Rocky planet" : i < 6 ? "Gas giant" : "Ice giant",
  }));

  function heliocentric(i, days) {
    const row = elements[i];
    const [a,e,inc,L,peri,node] = row.slice(0,6).map((v,k) =>
      (v + row[k + 6] * days / 36525) * (k < 2 ? 1 : rad));
    const M = (L - peri) % (2 * Math.PI);
    let E = M;
    for (let k = 0; k < 6; k++) E -= (E - e*Math.sin(E) - M) / (1 - e*Math.cos(E));
    const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e*e) * Math.sin(E);
    const w = peri - node, u = x*Math.cos(w) - y*Math.sin(w), v = x*Math.sin(w) + y*Math.cos(w);
    const X = u*Math.cos(node) - v*Math.cos(inc)*Math.sin(node);
    const Y = u*Math.sin(node) + v*Math.cos(inc)*Math.cos(node), Z = v*Math.sin(inc);
    const tilt = 23.43928 * rad;
    return [X, Y*Math.cos(tilt) - Z*Math.sin(tilt), Y*Math.sin(tilt) + Z*Math.cos(tilt)];
  }
  function positions(ms) {
    const days = (ms - Date.UTC(2000,0,1,12)) / 86400000;
    const home = heliocentric(earth, days);
    return worlds.map(({i}) => {
      if (i === earth) return { dir: null, seconds: Math.hypot(...home) * 499.005 };
      const relative = (t) => heliocentric(i, t).map((x,k) => x - home[k]);
      const v = relative(days - Math.hypot(...relative(days)) * 499.005 / 86400);
      const au = Math.hypot(...v);
      return { dir: v.map(x => x / au), seconds: au * 499.005 };
    });
  }

  // Orthographic ray intersections with a sphere and Saturn's ring plane.
  // Light, pole orientation and rotation speed are for exploring the maps.
  function renderer(canvas) {
    const gl = canvas.getContext("webgl2", {alpha:true, antialias:false, premultipliedAlpha:true});
    if (!gl) throw new Error("WebGL unavailable");
    const program = gl.createProgram();
    function shader(type, source) {
      const s = gl.createShader(type);
      gl.shaderSource(s, source);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s));
      gl.attachShader(program, s);
      gl.deleteShader(s);
    }
    shader(gl.VERTEX_SHADER, `#version 300 es
      void main() {
        gl_Position = vec4(gl_VertexID==1 ? 3. : -1., gl_VertexID==2 ? 3. : -1., 0., 1.);
      }`);
    shader(gl.FRAGMENT_SHADER, `#version 300 es
      precision highp float;
      uniform vec2 size;
      uniform sampler2D surface, clouds;
      uniform vec3 tint;
      uniform int world;
      uniform float spin, latitude, angle;
      out vec4 pixel;
      float bands(float r) {
        float opacity = .9;
        if(r < 1.52) opacity = .28;
        if(r > 1.94) opacity = .68;
        if((r > 1.94 && r < 2.018) || abs(r-2.21)<.008) opacity = .08;
        return opacity * smoothstep(1.23,1.28,r)*(1.-smoothstep(2.29,2.31,r));
      }
      void main() {
        bool saturn = world==5;
        float scale = saturn ? min(size.x*.207,size.y*.32) : min(size.x,size.y)*.433;
        vec2 p = (gl_FragCoord.xy-size*.5)/scale;
        p = mat2(cos(angle),-sin(angle),sin(angle),cos(angle))*p;
        float r=length(p);
        vec3 light=normalize(vec3(-.85,.55,.53));
        vec3 axis=vec3(0.,cos(latitude),sin(latitude));
        vec3 point=vec3(p,sqrt(max(0.,1.-r*r)));
        float sun=dot(point,light);
        float rim=pow(1.-point.z,3.);
        float aura=world==0 ? .05 : .44;
        pixel=vec4(tint, aura*exp(-max(0.,r-1.)*23.)*clamp(sun+.25,.04,1.));
        if (r<=1.) {
          vec2 uv=vec2(atan(point.x, point.z*axis.y-point.y*axis.z)/6.2831853+spin,
            .5-asin(clamp(dot(point,axis),-1.,1.))/3.14159265);
          vec3 base=texture(surface,uv).rgb;
          if(world==2) base=mix(base,vec3(1.),texture(clouds,uv).r*.84);
          float shadow=0.;
          if(saturn) {
            float t=-dot(axis,point)/dot(axis,light);
            if(t>0.) shadow=bands(length(point+t*light));
          }
          float diffuse=pow(max(0.,sun*.95+.05),.53)*(1.-shadow*.73);
          vec3 color=base*(.057+1.14*diffuse) + tint*rim*aura*smoothstep(-.48,.6,sun);
          pixel=vec4(color,1.);
        }
        if(saturn) {
          vec3 ring=vec3(p,-p.y*axis.y/axis.z);
          float d=length(ring);
          if(d>1.23 && d<2.31 && (r>1. || ring.z>point.z)) {
            float t=max(0.,-dot(ring,light));
            float shade=.17+.83*smoothstep(.96,1.04,length(ring+t*light));
            vec3 ice=mix(vec3(.77,.63,.48),vec3(1.,.94,.82),.5+.45*sin(d*24.));
            ice*=shade*(.85+.07*sin(d*297.)+.04*sin(d*123.)+.05*cos(d*63.));
            float alpha=bands(d);
            pixel=r<=1. ? vec4(mix(pixel.rgb,ice,alpha),1.) : vec4(ice,alpha);
          }
        }
        // Supply premultiplied colors to the compositor, including the transparent sky.
        pixel.rgb *= pixel.a;
      }`);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    gl.useProgram(program);
    const uniform = key => gl.getUniformLocation(program,key);
    const layers = [gl.createTexture(),gl.createTexture()];
    function upload(image,k) {
      gl.activeTexture(gl.TEXTURE0+k);
      gl.bindTexture(gl.TEXTURE_2D,layers[k]);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGB,gl.RGB,gl.UNSIGNED_BYTE,image);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      gl.generateMipmap(gl.TEXTURE_2D);
    }
    return {
      load(world, images) {
        images.forEach(upload);
        gl.uniform1i(uniform("clouds"),images.length-1);
        gl.uniform1i(uniform("world"),world.i);
        gl.uniform3fv(uniform("tint"),world.color.slice(1).match(/../g).map(x=>parseInt(x,16)/255));
        gl.uniform1f(uniform("angle"),[0,.05,.33,.36,.07,.38,1.4,.42][world.i]);
      },
      draw(spin, latitude) {
        gl.viewport(0,0,canvas.width,canvas.height);
        gl.uniform2f(uniform("size"),canvas.width,canvas.height);
        gl.uniform1f(uniform("spin"),spin);
        gl.uniform1f(uniform("latitude"),latitude);
        gl.drawArrays(gl.TRIANGLES,0,3);
      },
    };
  }

  const $ = id => document.getElementById(id);
  const dialog = $("solar"), canvas = $("globe"), list = $("world-list");
  const url = name => $("file-"+name)?.textContent.trim() || "planets/"+name+".jpg";
  const image = async name => {
    const img = new Image();
    img.src = url(name);
    await img.decode();
    return img;
  };
  let api, current = 5, globe, spin, latitude, ready = false, token = 0, drag = null;
  function draw() {
    if (!ready || !dialog.open) return;
    const scale = 2, w = Math.round(canvas.clientWidth*scale), h = Math.round(canvas.clientHeight*scale);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
    globe.draw(spin,latitude);
  }
  function duration(seconds) {
    const minutes = Math.round(seconds / 60);
    return seconds >= 3600 ? Math.floor(minutes/60)+" h "+minutes%60+" m" :
      Math.floor(seconds/60)+" m "+Math.floor(seconds%60)+" s";
  }
  async function select(i) {
    const id = ++token, world = worlds[i], home = i === earth;
    current = i;
    const {seconds,dir} = api.at(i), height = dir && api.alt(dir);
    for (const b of list.children) b.setAttribute("aria-pressed", +b.dataset.index === i);
    $("world-name").textContent = world.name;
    $("world-type").textContent = "0"+(i+1)+" / 08   ·   "+world.type;
    $("world-fact").textContent = world.fact;
    $("world-size").textContent = world.km.toLocaleString("en-US")+" km";
    $("world-year").textContent = world.year;
    $("light-label").textContent = home ? "Light from Sun" : "Light to Earth";
    $("world-light").textContent = duration(seconds);
    $("world-sky").textContent = api.place()+" · 9 pm · "+(home ? "You are here" :
      height < 0 ? Math.round(-height)+"° below the horizon" : Math.round(height)+"° up in the "+api.direction(dir));
    $("locate-world").hidden = !home && height < 0;
    $("locate-world").textContent = home ? "Back to Earth" : "Find in sky";
    $("world-sound").querySelector("span").textContent = api.sound() ? "Hear it" : "Unmute & hear";
    canvas.setAttribute("aria-label",world.name+" globe. Use arrow keys to rotate.");
    spin = home ? .46 : .5;
    latitude = i === 5 ? .39 : .13;
    drag = null;
    ready = false;
    canvas.style.opacity = 0;
    $("spin-hint").textContent = "Loading "+world.name+"…";
    try {
      const images = await Promise.all((home ? [world.map,"earth_clouds"] : [world.map]).map(image));
      if (id !== token) return;
      globe ??= renderer(canvas);
      globe.load(world,images);
      ready = true;
      draw();
      canvas.style.opacity = 1;
      $("spin-hint").textContent = "Drag to turn the globe";
    } catch (e) {
      if (id !== token) return;
      console.warn(e);
      $("spin-hint").textContent = "Globe unavailable. Select the planet again to retry.";
    }
  }
  function open(callbacks,i=current) {
    api = callbacks;
    if (!list.children.length) for (const w of worlds) {
      const b = document.createElement("button"), dot = document.createElement("span");
      dot.style.backgroundImage = 'url("'+url(w.map)+'")';
      b.append(dot,w.name);
      b.dataset.index = w.i;
      b.onclick = () => select(w.i);
      list.append(b);
    }
    dialog.showModal();
    dialog.scrollTop = 0;
    select(i);
  }
  $("solar-close").onclick = () => dialog.close();
  dialog.onclose = () => { token++; ready = false; drag = null; };
  $("locate-world").onclick = () => { dialog.close(); api.locate(current); };
  $("world-sound").onclick = () => {
    api.hear(worlds[current]);
    $("world-sound").querySelector("span").textContent = "Hear it";
  };
  function rotate(dx,dy) {
    spin -= dx;
    latitude = Math.min(1.35,Math.max(current === 5 ? .08 : -1.35,latitude+dy));
    draw();
  }
  canvas.onpointerdown = e => {
    if (!e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    drag = e;
  };
  canvas.onpointermove = e => {
    if (!drag || drag.pointerId !== e.pointerId) return;
    rotate((e.clientX-drag.clientX)/canvas.clientWidth*.65,(e.clientY-drag.clientY)/canvas.clientHeight*2);
    drag = e;
  };
  canvas.onlostpointercapture = () => { drag = null; };
  dialog.onkeydown = e => {
    if (!e.key.startsWith("Arrow")) return;
    e.preventDefault();
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
    if (e.target === canvas) {
      if (e.key === "ArrowUp" || e.key === "ArrowDown") rotate(0,.12*step);
      else rotate(.05*step,0);
    } else {
      select((current+step+8)%8);
      list.children[current].focus({preventScroll:true});
    }
  };
  new ResizeObserver(draw).observe(canvas);
  canvas.onwebglcontextlost = e => { e.preventDefault(); ready = false; globe = null; };
  canvas.onwebglcontextrestored = () => { if (dialog.open) select(current); };
  return {worlds,positions,open,earth};
})();
